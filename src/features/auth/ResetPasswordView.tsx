"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { Button, ClubLogo, Input } from "@/components/ui";

export function ResetPasswordView() {
  const router = useRouter();
  const [password, setPassword] = React.useState("");
  const [confirmation, setConfirmation] = React.useState("");
  const [error, setError] = React.useState("");
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (password.length < 8) {
      setError("Use a password with at least 8 characters.");
      return;
    }
    if (password !== confirmation) {
      setError("The passwords do not match.");
      return;
    }

    setError("");
    setIsSubmitting(true);
    try {
      const token = new URLSearchParams(window.location.search).get("token") ?? "";
      const response = await fetch("/api/auth/password-reset/confirm", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, password }) });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Password update failed.");

      toast.success("Password updated. Sign in with your new password.");
      router.replace("/login?tab=staff");
    } catch (submitError) {
      console.error("Password update failed.", submitError);
      setError(submitError instanceof Error ? submitError.message : "The reset link may have expired. Request a new one and try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FFF8F0] px-4 py-8">
      <section className="w-full max-w-md rounded-2xl border border-[#E8D5CF] bg-[#FFFCF8] p-6 shadow-[0_14px_34px_-10px_rgba(146,80,91,0.14)] sm:p-8">
        <Link href="/login?tab=staff" className="mb-6 inline-flex">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}
          >
            Staff Sign In
          </Button>
        </Link>
        <div className="mb-6 flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl border border-[#D9A0A8] bg-[#B76E79] text-white">
          <ClubLogo iconClassName="h-5 w-5" />
        </div>
        <h1 className="text-xl font-semibold text-[#49363A]">
          Choose a new password
        </h1>
        <p className="mt-1 text-sm text-[#806C6D]">
          Use at least 8 characters for your staff account.
        </p>

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-[#E8C6BE] bg-[#FDF2F3] px-3 py-2 text-xs text-[#92505B]"
          >
            {error}
          </p>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <Input
            label="New password"
            required
            type="password"
            autoComplete="new-password"
            minLength={8}
            leftIcon={<KeyRound className="h-4 w-4" />}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <Input
            label="Confirm new password"
            required
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
          />
          <Button
            type="submit"
            size="lg"
            className="w-full"
            isLoading={isSubmitting}
          >
            {isSubmitting ? "Updating..." : "Update Password"}
          </Button>
        </form>
      </section>
    </div>
  );
}
