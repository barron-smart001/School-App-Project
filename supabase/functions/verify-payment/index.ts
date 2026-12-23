import { createClient } from "https://esm.sh/@supabase/supabase-js@2.119.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const paystackSecret = Deno.env.get("PAYSTACK_SECRET_KEY");
    if (!supabaseUrl || !serviceRoleKey || !paystackSecret) {
      throw new Error("Payment configuration is incomplete.");
    }

    const token = (request.headers.get("Authorization") ?? "").replace("Bearer ", "");
    const supabase = createClient(supabaseUrl, serviceRoleKey);
    const { data: authData, error: authError } = await supabase.auth.getUser(token);
    if (authError || !authData.user) {
      return new Response(JSON.stringify({ error: "Authentication required." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await request.json();
    const reference = String(body.reference ?? "").trim();
    if (!reference) throw new Error("Payment reference is required.");

    const paymentResponse = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: { Authorization: `Bearer ${paystackSecret}` },
    });
    const verification = await paymentResponse.json();
    if (!paymentResponse.ok || !verification.status) {
      throw new Error(verification.message ?? "Unable to verify payment.");
    }

    const transaction = verification.data;
    if (transaction.status !== "success") {
      return new Response(JSON.stringify({ status: transaction.status }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: payment, error: lookupError } = await supabase
      .from("payments")
      .select("auth_user_id, amount_kobo")
      .eq("paystack_reference", reference)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!payment || payment.auth_user_id !== authData.user.id) {
      throw new Error("This payment reference does not belong to the current user.");
    }
    if (transaction.currency !== "NGN" || Number(transaction.amount) !== payment.amount_kobo) {
      throw new Error("Verified Paystack amount or currency does not match the payment record.");
    }

    const { error: updateError } = await supabase
      .from("payments")
      .update({ status: "success", paid_at: new Date().toISOString() })
      .eq("paystack_reference", reference);
    if (updateError) throw updateError;

    return new Response(JSON.stringify({ status: "success", reference }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(JSON.stringify({
      error: error instanceof Error ? error.message : "Unable to verify payment.",
    }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
