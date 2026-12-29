
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.119.2";

const encoder = new TextEncoder();

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!/^[0-9a-f]{128}$/i.test(hex)) return null;

  const bytes = new Uint8Array(64);

  for (let i = 0; i < 64; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }

  return bytes;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;

  let difference = 0;

  for (let i = 0; i < a.length; i++) {
    difference |= a[i] ^ b[i];
  }

  return difference === 0;
}

async function createHmac(
  secret: string,
  message: string,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"],
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(message),
  );

  return new Uint8Array(signature);
}

async function verifyPaystackSignature(
  rawBody: string,
  request: Request,
): Promise<boolean> {
  const signingSecret = Deno.env.get("PAYSTACK_WEBHOOK_SECRET");
  const paystackSecret = Deno.env.get("PAYSTACK_SECRET_KEY");

  // New Paystack signing-secret method.
  const paystackSignature = request.headers.get("paystack-signature");

  if (paystackSignature) {
    if (!signingSecret) {
      console.error("PAYSTACK_WEBHOOK_SECRET is missing.");
      return false;
    }

    const parts = paystackSignature.split(",");
    let timestamp: number | null = null;
    const signatures: string[] = [];

    for (const part of parts) {
      const [key, ...values] = part.trim().split("=");
      const value = values.join("=");

      if (key === "t") {
        timestamp = Number(value);
      }

      if (key === "v1") {
        const separator = value.indexOf(":");

        if (separator !== -1) {
          signatures.push(value.slice(separator + 1));
        }
      }
    }

    if (
      !timestamp ||
      !Number.isInteger(timestamp) ||
      Math.abs(Date.now() / 1000 - timestamp) > 300 ||
      signatures.length === 0
    ) {
      return false;
    }

    const expected = await createHmac(
      signingSecret,
      `${timestamp}.${rawBody}`,
    );

    return signatures.some((signature) => {
      const received = hexToBytes(signature);

      return received !== null &&
        constantTimeEqual(expected, received);
    });
  }

  // Legacy Paystack signature method.
  const legacySignature = request.headers.get("x-paystack-signature");

  if (!legacySignature || !paystackSecret) {
    return false;
  }

  const expected = await createHmac(paystackSecret, rawBody);
  const received = hexToBytes(legacySignature);

  return received !== null && constantTimeEqual(expected, received);
}

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const paystackSecret = Deno.env.get("PAYSTACK_SECRET_KEY");

    if (!supabaseUrl || !serviceRoleKey || !paystackSecret) {
      console.error("Required payment configuration is missing.");
      return jsonResponse({ error: "Payment configuration is incomplete." }, 500);
    }

    // Read the original request body before parsing JSON.
    const rawBody = await request.text();

    const signatureValid = await verifyPaystackSignature(
      rawBody,
      request,
    );

    if (!signatureValid) {
      return jsonResponse({ error: "Invalid Paystack signature." }, 401);
    }

    const event = JSON.parse(rawBody);

    // Only process successful charge events.
    if (event.event !== "charge.success") {
      return jsonResponse({ received: true, ignored: true });
    }

    const reference = String(event.data?.reference ?? "").trim();

    if (!reference || event.data?.status !== "success") {
      return jsonResponse({ error: "Invalid transaction details." }, 400);
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey);

    // Confirm the transaction directly with Paystack.
    const verificationResponse = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      {
        headers: {
          Authorization: `Bearer ${paystackSecret}`,
        },
      },
    );

    const verification = await verificationResponse.json();

    if (
      !verificationResponse.ok ||
      !verification.status ||
      verification.data?.status !== "success"
    ) {
      console.error("Paystack transaction verification failed:", verification.message);
      return jsonResponse({ error: "Transaction verification failed." }, 400);
    }

    const transaction = verification.data;

    if (
      transaction.reference !== reference ||
      transaction.currency !== "NGN" ||
      Number(transaction.amount) !== Number(event.data.amount)
    ) {
      return jsonResponse({ error: "Transaction details do not match." }, 400);
    }

    // Find the original payment record.
    const { data: payment, error: lookupError } = await supabase
      .from("payments")
      .select("auth_user_id, amount_kobo, currency, status")
      .eq("paystack_reference", reference)
      .maybeSingle();

    if (lookupError) {
      console.error("Payment lookup failed:", lookupError);
      return jsonResponse({ error: "Unable to find payment record." }, 500);
    }

    if (!payment) {
      return jsonResponse({ error: "Payment record not found." }, 404);
    }

    if (
      Number(payment.amount_kobo) !== Number(transaction.amount) ||
      payment.currency !== "NGN"
    ) {
      return jsonResponse({ error: "Payment amount or currency mismatch." }, 400);
    }

    // Avoid overwriting an already successful payment.
    if (payment.status === "success") {
      return jsonResponse({ received: true, status: "success" });
    }

    const { error: updateError } = await supabase
      .from("payments")
      .update({
        status: "success",
        paid_at: new Date().toISOString(),
      })
      .eq("paystack_reference", reference);

    if (updateError) {
      console.error("Payment update failed:", updateError);
      return jsonResponse({ error: "Unable to update payment record." }, 500);
    }

    return jsonResponse({
      received: true,
      status: "success",
      reference,
    });
  } catch (error) {
    console.error("Paystack webhook error:", error);

    return jsonResponse({
      error: "Unable to process Paystack webhook.",
    }, 500);
  }
});
