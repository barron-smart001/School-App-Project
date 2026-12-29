
import {
  isSupabaseConfigured,
  supabase,
} from "../lib/supabase";

import { FunctionsHttpError } from "@supabase/supabase-js";

export interface CheckoutRequest {
  amount: number;
  callbackUrl: string;
}

export interface CheckoutSession {
  authorizationUrl: string;
  reference: string;
}

export interface PaymentsService {
  createCheckoutSession(request: CheckoutRequest): Promise<CheckoutSession>;
  verifyPayment(reference: string): Promise<{ status: string }>;
}

export class PaymentsNotConfiguredError extends Error {
  constructor() {
    super(
      "Payments are not configured. Paystack and Supabase secrets must be configured."
    );
    this.name = "PaymentsNotConfiguredError";
  }
}

export const paymentsService: PaymentsService = {
  async createCheckoutSession(request) {
    if (!supabase || !isSupabaseConfigured) {
      throw new PaymentsNotConfiguredError();
    }

    const { data, error } = await supabase.functions.invoke(
      "initialize-payment",
      { body: request }
    );

    if (error) {
      if (error instanceof FunctionsHttpError) {
        const details = await error.context.json().catch(() => null);

        console.error("Payment initialization error:", details);

        throw new Error(
          details?.error ??
            "Payment initialization failed. Check Supabase logs.",
          { cause: error }
        );
      }

      console.error("Payment request error:", error);

      throw new Error(
        error.message || "Unable to contact payment service.",
        { cause: error }
      );
    }

    const authorizationUrl =
      data?.authorization_url ?? data?.authorizationUrl;

    if (!authorizationUrl || !data?.reference) {
      console.error("Invalid Paystack response:", data);

      throw new Error(
        data?.error ?? "Paystack did not return a valid checkout URL."
      );
    }

    return {
      authorizationUrl,
      reference: data.reference,
    };
  },

  async verifyPayment(reference) {
    if (!supabase || !isSupabaseConfigured) {
      throw new PaymentsNotConfiguredError();
    }

    const { data, error } = await supabase.functions.invoke(
      "verify-payment",
      { body: { reference } }
    );

    if (error) {
      if (error instanceof FunctionsHttpError) {
        const details = await error.context.json().catch(() => null);

        console.error("Payment verification error:", details);

        throw new Error(
          details?.error ?? "Unable to verify the Paystack payment.",
          { cause: error }
        );
      }

      console.error("Verification request error:", error);

      throw new Error(
        error.message || "Unable to verify payment.",
        { cause: error }
      );
    }

    if (!data) {
      throw new Error("Unable to verify the Paystack payment.");
    }

    return data;
  },
};
