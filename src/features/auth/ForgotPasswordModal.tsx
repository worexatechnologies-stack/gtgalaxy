"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, KeyRound, Mail } from "lucide-react";
import { toast } from "sonner";
import { Button, Input, Modal } from "@/components/ui";
import {
  forgotPasswordSchema,
  type ForgotPasswordValues,
} from "./schemas";

export interface ForgotPasswordModalProps {
  open: boolean;
  onClose: () => void;
  defaultIdentifier?: string;
}

export function ForgotPasswordModal({
  open,
  onClose,
  defaultIdentifier = "",
}: ForgotPasswordModalProps) {
  const [submitted, setSubmitted] = React.useState(false);
  const [developmentResetUrl, setDevelopmentResetUrl] = React.useState("");

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { identifier: defaultIdentifier },
  });

  React.useEffect(() => {
    if (open) reset({ identifier: defaultIdentifier });
  }, [open, defaultIdentifier, reset]);

  const handleClose = () => {
    setSubmitted(false);
    reset({ identifier: defaultIdentifier });
    onClose();
  };

  const onSubmit = async (values: ForgotPasswordValues) => {
    try {
      const response = await fetch("/api/auth/password-reset/request", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: values.identifier.trim() }) });
      const data = await response.json() as { error?: string; resetUrl?: string };
      if (!response.ok) throw new Error(data.error || "Could not create reset link.");
      setDevelopmentResetUrl(data.resetUrl ?? "");
      setSubmitted(true);
      toast.success("If the account exists, a reset link has been sent.");
    } catch (error) {
      console.error("Password reset request failed.", error);
      toast.error("Could not send a reset link. Please try again later.");
    }
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Reset Staff Password"
      description="We will email a secure password reset link if the account exists."
      size="sm"
      footer={
        submitted ? (
          <Button variant="primary" onClick={handleClose}>
            Back to Sign In
          </Button>
        ) : (
          <>
            <Button
              variant="outline"
              onClick={handleClose}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="forgot-password-form"
              variant="primary"
              isLoading={isSubmitting}
            >
              Send Reset Link
            </Button>
          </>
        )
      }
    >
      {submitted ? (
        <div className="space-y-3 py-2 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-[#F0B8C2] bg-[#FDF2F4] text-[#C9687A]">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <p className="text-sm leading-relaxed text-[#4B5563]">
            If a staff account uses that email, password reset instructions are on the way.
          </p>
          {developmentResetUrl && <a className="break-all text-xs font-semibold text-[#A84D5F] underline" href={developmentResetUrl}>Open development reset link</a>}
        </div>
      ) : (
        <form
          id="forgot-password-form"
          onSubmit={handleSubmit(onSubmit)}
          className="space-y-4"
        >
          <div className="flex items-start gap-3 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-3 text-xs text-[#4B5563]">
            <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-[#C9687A]" />
            <p>Use the club email assigned to your staff account.</p>
          </div>
          <Input
            label="Club email or login ID"
            required
            type="text"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            leftIcon={<Mail className="h-4 w-4" />}
            placeholder="e.g. gr@gtgalaxy.com"
            error={errors.identifier?.message}
            {...register("identifier")}
          />
        </form>
      )}
    </Modal>
  );
}
