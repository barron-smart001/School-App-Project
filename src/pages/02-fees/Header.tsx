import { useEffect, useState } from "react";
import warn from "../../assets/warning.svg";
import grad from "../../assets/grad.svg";
import { paymentsService } from "../../services/paymentsService";

const Header = () => {
  const [amount, setAmount] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const reference = params.get("reference") ?? params.get("trxref");
    if (!reference) return;

    void paymentsService
      .verifyPayment(reference)
      .then((result) => {
        setMessage(result.status === "success" ? "Payment confirmed successfully." : "Payment was not successful.");
        window.history.replaceState({}, "", window.location.pathname);
      })
      .catch((error: unknown) => {
        setMessage(error instanceof Error ? error.message : "Unable to verify payment.");
      })
      .finally(() => setIsProcessing(false));
  }, []);

  const handlePayment = async () => {
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount < 100) {
      setMessage("Enter an amount of at least ₦100.");
      return;
    }

    setIsProcessing(true);
    setMessage(null);
    try {
      const session = await paymentsService.createCheckoutSession({
        amount: numericAmount,
        callbackUrl: `${window.location.origin}/fees`,
      });
      window.location.assign(session.authorizationUrl);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to start payment.");
      setIsProcessing(false);
    }
  };

  return (
  <>
    <div className="relative h-25 w-full overflow-hidden bg-[#122354]">
      <div className="flex items-center justify-center pt-15">
        <h1 className="text-white text-[20px] font-semibold">My Fees</h1>
      </div>
    </div>
    <div className="px-4 pb-20">
      <div className="flex items-start bg-[#FEF5E7] border border-[#FBD79B] rounded-[5px] p-3 mx-4 mt-4">
        <img
          src={warn}
          alt=""
          className="w-8 h-8 sm:w-10 sm:h-10 shrink-0"
        />
        <div className="flex flex-col ml-2 min-w-0">
          <p className="font-semibold text-[10px] sm:text-xs text-[#956007]">
            Secure Paystack payment
          </p>
          <p className="font-normal text-[10px] sm:text-xs text-[#726F6F] mt-1">
            Enter an amount, then complete checkout on Paystack.
          </p>
        </div>
      </div>

      <div className="mx-4 mt-5 border-l-[5px] border-l-[#F7AE34] rounded-[10px] bg-white shadow-[0_2px_4px_0px_rgba(0,0,0,0.12)] p-4">
        <div className="flex items-center gap-3">
          <img src={grad} alt="" className="w-10 h-10" />
          <div>
            <h2 className="font-medium text-black text-[14px]">
              School fee information
            </h2>
            <p className="font-medium text-[#726F6F] text-[10px]">
              Not available
            </p>
          </div>
        </div>
        <p className="mt-5 text-[12px] text-[#726F6F]">
          Fee amounts, payment status, academic session, and due dates will
          appear when an authorized school billing source is connected.
        </p>
      </div>

      <div className="px-4 mt-6">
        <h2 className="font-semibold text-[18px] text-[#1E3A8A] mb-4">
          Fee Breakdown
        </h2>
        <div className="rounded-[10px] border border-[#E9EBF8] bg-white p-4">
          <p className="text-[12px] text-[#726F6F]">
            No verified fee items are available.
          </p>
        </div>
      </div>

      <div className="px-4 mt-6">
        <h2 className="font-semibold text-[18px] text-[#1E3A8A] mb-4">
          Payment Options
        </h2>
        <div className="rounded-[10px] border border-[#E9EBF8] bg-white p-4">
          <label htmlFor="paymentAmount" className="block text-[12px] font-medium text-[#726F6F]">
            Amount (₦)
          </label>
          <input
            id="paymentAmount"
            type="number"
            inputMode="decimal"
            min="100"
            step="0.01"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="Enter amount"
            className="mt-2 h-12 w-full rounded-[8px] border border-[#D8DCEA] px-3 text-[14px] outline-none focus:border-[#122354]"
          />
          {message && (
            <p className="mt-3 text-[12px] text-[#956007]" role="status">{message}</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => void handlePayment()}
          disabled={isProcessing}
          className="flex items-center justify-center gap-2 w-full h-12.75 rounded-[10px] mt-4 bg-[#F59E0B] disabled:opacity-60 text-white font-semibold text-[14px]"
        >
          {isProcessing ? "Processing…" : "Pay with Paystack"}
        </button>
      </div>
    </div>
  </>
  );
};

export default Header;
