"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, KeyRound, Phone } from "lucide-react";
import { Button, ClubLogo, Input } from "@/components/ui";
import { memberMobileSchema } from "./schemas";
import { sanitizeMenuRedirectPath } from "@/features/orders/menuQr";
import { useAuthStore, useBrandingStore } from "@/store";

export function MemberLoginView({
  embedded = false,
  onSwitchToStaff,
}: {
  embedded?: boolean;
  onSwitchToStaff?: () => void;
} = {}) {
  const router = useRouter();
  const requestMobileOtp = useAuthStore((state) => state.requestMobileOtp);
  const verifyMobileOtp = useAuthStore((state) => state.verifyMobileOtp);
  const clubName = useBrandingStore((state) => state.clubName);
  const [mobileNumber, setMobileNumber] = React.useState("");
  const [otp, setOtp] = React.useState("");
  const [otpSent, setOtpSent] = React.useState(false);
  const [demoOtp, setDemoOtp] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");

  const sendOtp = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    const parsed = memberMobileSchema.safeParse(mobileNumber);
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? "Enter a valid Indian mobile number."
      );
      return;
    }
    setBusy(true);
    try {
      const result = await requestMobileOtp(parsed.data);
      if (!result.success) {
        setError(result.error ?? "Could not send the OTP. Please try again.");
        return;
      }
      setMobileNumber(parsed.data);
      setDemoOtp(result.demoOtp ?? null);
      setOtpSent(true);
    } finally {
      setBusy(false);
    }
  };

  const verifyOtp = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (!/^\d{6}$/.test(otp)) {
      setError("Enter the 6-digit OTP.");
      return;
    }
    setBusy(true);
    try {
      const result = await verifyMobileOtp({ mobileNumber, otp });
      if (!result.success || !result.user) {
        setError(result.error ?? "OTP verification failed. Please try again.");
        return;
      }
      const nextParam =
        typeof window !== "undefined"
          ? sanitizeMenuRedirectPath(
              new URLSearchParams(window.location.search).get("next")
            )
          : null;
      router.replace(
        result.user.memberKycStatus === "APPROVED"
          ? nextParam ?? "/member-dashboard"
          : "/member-kyc"
      );
    } finally {
      setBusy(false);
    }
  };

  const formContent = (
    <>
        {error && (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-[#F6D8DD] bg-[#FEF2F2] px-4 py-3 text-sm text-[#A84D5F]"
          >
            {error}
          </div>
        )}
        {demoOtp && otpSent && (
          <p className="mt-4 rounded-xl border border-[#F6D8DD] bg-[#FDF2F4] px-4 py-3 text-center text-sm text-[#A84D5F]">
            Demo OTP: <strong className="tracking-[0.16em]">{demoOtp}</strong>
          </p>
        )}

        {!otpSent ? (
          <form onSubmit={sendOtp} className="mt-6 space-y-4" noValidate>
            <Input
              label="Mobile number"
              required
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              leftIcon={<Phone className="h-4 w-4" />}
              placeholder="+91 98765 43210"
              value={mobileNumber}
              onChange={(event) => setMobileNumber(event.target.value)}
            />
            <Button
              type="submit"
              variant="primary"
              size="lg"
              isLoading={busy}
              className="h-11 w-full rounded-xl text-sm"
              rightIcon={<ArrowRight className="h-4 w-4" />}
            >
              {busy ? "Sending code…" : "Send OTP"}
            </Button>
          </form>
        ) : (
          <form onSubmit={verifyOtp} className="mt-6 space-y-4" noValidate>
            <Input
              label="6-digit OTP"
              required
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              leftIcon={<KeyRound className="h-4 w-4" />}
              placeholder="Enter OTP"
              value={otp}
              onChange={(event) =>
                setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))
              }
            />
            <Button
              type="submit"
              variant="primary"
              size="lg"
              isLoading={busy}
              className="h-11 w-full rounded-xl text-sm"
              rightIcon={<ArrowRight className="h-4 w-4" />}
            >
              {busy ? "Verifying…" : "Verify & Continue"}
            </Button>
            <button
              type="button"
              onClick={() => {
                setOtpSent(false);
                setOtp("");
                setDemoOtp(null);
                setError("");
              }}
              className="mx-auto flex items-center gap-1.5 text-xs font-medium text-[#4B5563] transition hover:text-[#A84D5F] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Change mobile number
            </button>
          </form>
        )}

        <div className="mt-6 border-t border-[#E5E7EB] pt-4 text-center text-xs text-[#4B5563]">
          Staff account?{" "}
          {onSwitchToStaff ? (
            <button
              type="button"
              onClick={onSwitchToStaff}
              className="cursor-pointer font-semibold text-[#A84D5F] underline-offset-2 hover:underline"
            >
              Staff Sign In →
            </button>
          ) : (
            <Link
              href="/login?tab=staff"
              className="font-semibold text-[#A84D5F] underline-offset-2 hover:underline"
            >
              Staff Sign In →
            </Link>
          )}
        </div>
    </>
  );

  if (embedded) {
    return (
      <div>
        <p className="text-center text-sm leading-5 text-[#4B5563]">
          {otpSent
            ? `Enter the 6-digit code sent to ${mobileNumber}.`
            : "Sign in with your mobile number to book tables and order food."}
        </p>
        {formContent}
      </div>
    );
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-white px-4 py-8">
      <section
        aria-labelledby="member-login-title"
        className="w-full max-w-[430px] rounded-3xl border border-[#E5E7EB] bg-white p-6 shadow-[0_14px_34px_-10px_rgba(15,23,42,0.14)] sm:p-8"
      >
        <Link
          href="/"
          className="mx-auto mb-5 grid h-14 w-14 place-items-center overflow-hidden rounded-2xl border border-[#F0B8C2] bg-[#C9687A] text-white transition hover:bg-[#A84D5F]"
        >
          <ClubLogo
            iconClassName="h-6 w-6 fill-current"
            fallback={otpSent ? <KeyRound className="h-6 w-6" /> : undefined}
          />
        </Link>
        <div className="text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#A84D5F]">
            {clubName}
          </p>
          <h1
            id="member-login-title"
            className="mt-1 text-2xl font-semibold tracking-tight text-[#111827]"
          >
            Member Sign In
          </h1>
          <p className="mt-1.5 text-sm text-[#4B5563]">
            {otpSent
              ? `Enter the 6-digit code sent to ${mobileNumber}.`
              : "Sign in with your mobile number to book tables and order food."}
          </p>
        </div>

        {formContent}
      </section>
    </main>
  );
}
