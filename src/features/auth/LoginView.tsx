"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
} from "lucide-react";
import { toast } from "sonner";
import { Button, ClubLogo, Input } from "@/components/ui";
import { getDefaultRouteForRole } from "@/lib/roles";
import { useAuthStore, useBrandingStore } from "@/store";
import { ForgotPasswordModal } from "./ForgotPasswordModal";
import { MemberLoginView } from "./MemberLoginView";
import { loginSchema, type LoginFormValues } from "./schemas";

type LoginTab = "member" | "staff";

export function LoginView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const loginWithCredentials = useAuthStore((state) => state.loginWithCredentials);
  const clubName = useBrandingStore((state) => state.clubName);

  const initialTab: LoginTab =
    searchParams.get("tab") === "staff" ||
    searchParams.get("notice") === "session-expired" ||
    searchParams.get("setup") === "auth-secret"
      ? "staff"
      : "member";

  const activeTab = initialTab;
  const [backendReady, setBackendReady] = React.useState(true);
  const [showPassword, setShowPassword] = React.useState(false);
  const [forgotOpen, setForgotOpen] = React.useState(false);
  const [forgotDefaultIdentifier, setForgotDefaultIdentifier] = React.useState("");
  const [authError, setAuthError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    void fetch("/api/health", { cache: "no-store" })
      .then((response) => response.json() as Promise<{ ok?: boolean; authConfigured?: boolean }>)
      .then((result) => {
        if (!active) return;
        setBackendReady(Boolean(result.ok && result.authConfigured));
      })
      .catch(() => {
        if (!active) return;
        setBackendReady(false);
      });
    return () => { active = false; };
  }, []);

  const switchTab = (next: LoginTab) => {
    setAuthError(null);
    router.replace(next === "staff" ? "/login?tab=staff" : "/login", { scroll: false });
  };

  const {
    register,
    handleSubmit,
    getValues,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: "", password: "" },
  });
  const typedPassword = watch("password") ?? "";
  const passwordHasEdgeSpace =
    typedPassword.length > 0 && typedPassword !== typedPassword.trim();

  const handleFormSubmit = async (values: LoginFormValues) => {
    setAuthError(null);
    const result = await loginWithCredentials(values);
    if (!result.success || !result.user) {
      const message = result.error ?? "Authentication failed.";
      setAuthError(message);
      toast.error(message);
      return;
    }
    toast.success(`Welcome back, ${result.user.name}`);
    router.replace(getDefaultRouteForRole(result.user.role));
  };

  return (
    <main className="flex min-h-dvh items-center justify-center bg-white px-4 py-8 sm:px-6">
      <section aria-labelledby="login-title" className="w-full max-w-md rounded-3xl border border-[#E5E7EB] bg-white p-5 shadow-[0_14px_34px_-10px_rgba(15,23,42,0.14)] sm:p-8">
        <header className="mb-4 text-center">
          <Link href="/" aria-label={`${clubName} home`} className="mx-auto mb-4 grid h-14 w-14 place-items-center overflow-hidden rounded-2xl border border-[#F0B8C2] bg-[#C9687A] text-white transition hover:bg-[#A84D5F]">
            <ClubLogo iconClassName="h-6 w-6 fill-current" />
          </Link>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#A84D5F]">{clubName}</p>
          <h1 id="login-title" className="mt-1 text-2xl font-semibold tracking-tight text-[#111827]">
            {activeTab === "member" ? "Member Sign In" : "Staff Sign In"}
          </h1>
        </header>

        {activeTab === "member" ? (
          <MemberLoginView embedded onSwitchToStaff={() => switchTab("staff")} />
        ) : (
          <div>
            <p className="mb-5 text-center text-sm leading-5 text-[#4B5563]">
              Sign in with your staff email or employee ID and password.
            </p>

            {!backendReady && <div role="alert" className="mb-4 flex gap-2.5 rounded-xl border border-[#F0B8C2] bg-[#FDF2F4] p-3 text-xs leading-5 text-[#A84D5F]"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span>The sign-in service is unavailable. Check that the backend and database are running.</span></div>}
            {authError && <div role="alert" className="mb-4 flex items-start gap-2.5 rounded-xl border border-[#F6D8DD] bg-[#FEF2F2] px-3 py-2.5 text-sm leading-5 text-[#A84D5F]"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span>{authError}</span></div>}

            <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-4" noValidate>
              <Input label="Email / Login ID" required type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} leftIcon={<Mail className="h-4 w-4" />} placeholder="e.g. gr@gtgalaxy.com or GR-001" error={errors.identifier?.message} {...register("identifier")} />
              <Input label="Password" required type={showPassword ? "text" : "password"} autoComplete="current-password" leftIcon={<LockKeyhole className="h-4 w-4" />} placeholder="Enter your password" error={errors.password?.message} helperText={passwordHasEdgeSpace ? "Note: Your password starts or ends with a space." : undefined} rightElement={<button type="button" onClick={() => setShowPassword((previous) => !previous)} aria-label={showPassword ? "Hide password" : "Show password"} className="cursor-pointer rounded p-1 text-[#4B5563] transition hover:text-[#A84D5F]">{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>} {...register("password")} />
              <div className="flex justify-end"><button type="button" disabled={!backendReady} onClick={() => { setForgotDefaultIdentifier(getValues("identifier")); setForgotOpen(true); }} className="cursor-pointer text-xs font-semibold text-[#A84D5F] transition hover:underline disabled:cursor-not-allowed disabled:opacity-50">Forgot password?</button></div>
              <Button type="submit" variant="primary" size="lg" isLoading={isSubmitting} disabled={!backendReady} className="min-h-12 w-full rounded-xl text-sm" rightIcon={<ArrowRight className="h-4 w-4" />}>{isSubmitting ? "Signing in…" : "Sign in"}</Button>
            </form>

            <div className="mt-6 border-t border-[#E5E7EB] pt-4 text-center text-xs text-[#4B5563]">
              Member account?{" "}
              <button
                type="button"
                onClick={() => switchTab("member")}
                className="cursor-pointer font-semibold text-[#A84D5F] underline-offset-2 hover:underline"
              >
                Member Sign In →
              </button>
            </div>
          </div>
        )}
      </section>
      <ForgotPasswordModal open={forgotOpen} onClose={() => setForgotOpen(false)} defaultIdentifier={forgotDefaultIdentifier} />
    </main>
  );
}
