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
    if (authError || !authData.user?.email) {
      return new Response(JSON.stringify({ error: "Authentication required." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await request.json();
    const amountNaira = Number(body.amount);
    if (!Number.isFinite(amountNaira) || amountNaira < 100) {  
      throw new Error("The minimum payment amount is ₦100.");
    }

    const callbackUrl = Deno.env.get("PAYSTACK_CALLBACK_URL") ?? body.callbackUrl;
    if (!callbackUrl) throw new Error("Payment callback URL is not configured.");

    const amountKobo = Math.round(amountNaira * 100);
    const paystackResponse = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${paystackSecret}`,
        "Content-Type": "application/json",
      }, 
      body: JSON.stringify({
        email: authData.user.email,
        amount: amountKobo,
        currency: "NGN",
        callback_url: callbackUrl,
        metadata: { auth_user_id: authData.user.id, app: "school-app" },
      }),
    });

    const paystack = await paystackResponse.json();
    if (!paystackResponse.ok || !paystack.status) {
      throw new Error(paystack.message ?? "Paystack could not initialize the payment.");
    }

    const { error: insertError } = await supabase.from("payments").insert({
      auth_user_id: authData.user.id,
      paystack_reference: paystack.data.reference,
      amount_kobo: amountKobo,
      currency: "NGN",
      status: "pending",
      email: authData.user.email,
      metadata: { app: "school-app" },
    });
    if (insertError) throw insertError;

    return new Response(JSON.stringify({
      authorizationUrl: paystack.data.authorization_url,
      reference: paystack.data.reference,
    }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (error) {
    return new Response(JSON.stringify({
      error: error instanceof Error ? error.message : "Unable to start payment.",
    }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
