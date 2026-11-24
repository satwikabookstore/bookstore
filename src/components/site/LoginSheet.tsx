import { useEffect, useState } from "react";
import { Loader2, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { useCustomerAuth } from "@/lib/customer-auth";
import { sendPhoneOtp, toIndianE164, verifyPhoneOtp } from "@/lib/supabase-client";

const RESEND_SECONDS = 30;

export function LoginSheet() {
  const { loginOpen, setLoginOpen, onLoggedIn } = useCustomerAuth();
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [mobile, setMobile] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (!loginOpen) {
      setStep("phone");
      setCode("");
      setCooldown(0);
    }
  }, [loginOpen]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const e164 = toIndianE164(mobile);

  const send = async () => {
    if (!e164) {
      toast.error("Enter a valid 10-digit mobile number");
      return;
    }
    setBusy(true);
    try {
      await sendPhoneOtp(e164);
      setStep("otp");
      setCode("");
      setCooldown(RESEND_SECONDS);
      toast.success(`OTP sent to ${e164}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not send OTP");
    } finally {
      setBusy(false);
    }
  };

  const verify = async (value: string) => {
    if (!e164 || value.length !== 6) return;
    setBusy(true);
    try {
      await verifyPhoneOtp(e164, value);
      toast.success("Logged in");
      onLoggedIn();
    } catch (error) {
      setCode("");
      toast.error(error instanceof Error ? error.message : "Invalid OTP");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={loginOpen} onOpenChange={setLoginOpen}>
      <SheetContent side="bottom" className="mx-auto w-full max-w-md rounded-t-3xl px-6 pb-8 pt-8 sm:bottom-6 sm:rounded-3xl sm:border">
        <ShoppingBag className="mx-auto size-8 text-primary" />
        <SheetTitle className="text-center text-xl font-extrabold">
          {step === "phone" ? "Seamless Shopping Awaits You!" : "Verify your number"}
        </SheetTitle>
        <SheetDescription className="text-center">
          {step === "phone" ? "Log in with your mobile number to continue to checkout." : `Enter the 6-digit OTP sent to ${e164}`}
        </SheetDescription>

        {step === "phone" ? (
          <form
            className="mt-5 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <div className="flex items-center gap-2 rounded-xl border bg-background px-3 focus-within:border-primary">
              <span className="text-sm font-semibold">🇮🇳 +91</span>
              <input
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                maxLength={14}
                value={mobile}
                onChange={(e) => setMobile(e.target.value.replace(/[^\d\s]/g, ""))}
                placeholder="Enter Mobile Number"
                className="h-12 flex-1 bg-transparent text-base outline-none"
              />
            </div>
            <Button type="submit" size="lg" variant="gold" className="h-12 w-full rounded-xl" disabled={busy || !e164}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : "Continue"}
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              By continuing, you agree to our{" "}
              <a className="underline" href="/terms">
                Terms of service
              </a>{" "}
              and{" "}
              <a className="underline" href="/privacy">
                Privacy Policy
              </a>
            </p>
          </form>
        ) : (
          <div className="mt-5 space-y-4">
            <div className="flex justify-center">
              <InputOTP maxLength={6} value={code} onChange={setCode} onComplete={verify} disabled={busy} inputMode="numeric">
                <InputOTPGroup>
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <InputOTPSlot key={i} index={i} className="size-11" />
                  ))}
                </InputOTPGroup>
              </InputOTP>
            </div>
            <Button size="lg" variant="gold" className="h-12 w-full rounded-xl" disabled={busy || code.length !== 6} onClick={() => void verify(code)}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : "Verify & continue"}
            </Button>
            <div className="flex justify-between text-sm">
              <button type="button" className="text-muted-foreground underline" onClick={() => setStep("phone")}>
                Change number
              </button>
              <button
                type="button"
                className="font-semibold text-primary disabled:text-muted-foreground"
                disabled={cooldown > 0 || busy}
                onClick={() => void send()}
              >
                {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend OTP"}
              </button>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
