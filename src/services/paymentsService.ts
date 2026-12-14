import { isSupabaseConfigured, supabase } from "../lib/supabase";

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
    super("Payments are not configured. Paystack and Supabase secrets must be configured.");
    this.name = "PaymentsNotConfiguredError";
  }
}

export const paymentsService: PaymentsService = {
  async createCheckoutSession(request) {
    if (!supabase || !isSupabaseConfigured) throw new PaymentsNotConfiguredError();

    const { data, error } = await supabase.functions.invoke("initialize-payment", {
      body: request,
    });
    if (error) throw error;
    if (!data?.authorizationUrl || !data?.reference) {
      throw new Error(data?.error ?? "Unable to start the Paystack payment.");
    }
    return data as CheckoutSession;
  },

  async verifyPayment(reference) {
    if (!supabase || !isSupabaseConfigured) throw new PaymentsNotConfiguredError();

    const { data, error } = await supabase.functions.invoke("verify-payment", {
      body: { reference },
    });
    if (error) throw error;
    if (!data) throw new Error("Unable to verify the Paystack payment.");
    return data;
  },
};
