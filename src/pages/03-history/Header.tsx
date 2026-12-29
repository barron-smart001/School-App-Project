import { useEffect, useState } from "react";
import { IoReceiptOutline } from "react-icons/io5";
import { isSupabaseConfigured, supabase } from "../../lib/supabase";

interface PaymentRecord {
  paystack_reference: string;
  amount_kobo: number;
  status: string;
  paid_at: string | null;
  created_at: string;
}

const Header = () => {
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [isLoading, setIsLoading] = useState(Boolean(supabase && isSupabaseConfigured));

  useEffect(() => {
    if (!supabase || !isSupabaseConfigured) return;

    void supabase
      .from("payments")
      .select("paystack_reference, amount_kobo, status, paid_at, created_at")
      .order("created_at", { ascending: false })
      .then(({ data, error }) => {
        if (!error && data) setPayments(data as PaymentRecord[]);
        setIsLoading(false);
      });
  }, []);

  return (
  <>
    <div className="relative h-25 w-full overflow-hidden bg-[#122354]">
      <div className="flex items-center justify-center pt-15">
        <h1 className="text-white text-[20px] font-semibold">History</h1>
      </div>
    </div>
    <div className="px-4 w-full pb-28">
      <p className="font-medium text-[14px] text-[#726F6F] text-center mt-3">
        Transaction history
      </p>
      {isLoading ? (
        <p className="mt-8 text-center text-[12px] text-[#726F6F]">Loading transactions…</p>
      ) : payments.length === 0 ? (
        <div className="mt-8 flex flex-col items-center rounded-[10px] border border-[#E7E4E4] bg-white px-5 py-10 text-center">
          <IoReceiptOutline className="text-[#1E3A8A] text-4xl" aria-hidden="true" />
          <h2 className="mt-4 font-semibold text-[16px] text-[#122354]">
            No transaction records available
          </h2>
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          {payments.map((payment) => (
            <div key={payment.paystack_reference} className="rounded-[10px] border border-[#E7E4E4] bg-white p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="font-semibold text-[14px] text-[#122354]">
                  ₦{(payment.amount_kobo / 100).toLocaleString("en-NG", { minimumFractionDigits: 2 })}
                </p>
                <span className="rounded-full bg-[#F0F3FF] px-2 py-1 text-[10px] font-semibold capitalize text-[#1E3A8A]">
                  {payment.status}
                </span>
              </div>
              <p className="mt-2 text-[10px] text-[#726F6F] break-all">{payment.paystack_reference}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  </>
  );
};

export default Header;
