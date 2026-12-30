"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { LoadingState } from "@/components/ui";
import { canAccessRoute, getDefaultRouteForRole } from "@/lib/roles";
import { useAuthStore } from "@/store";

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const initializeSession = useAuthStore((state) => state.initializeSession);
  const lastBlockedPath = React.useRef<string | null>(null);
  const publicPath =
    pathname === "/" ||
    pathname === "/login" ||
    pathname === "/member-login" ||
    pathname === "/reset-password" ||
    pathname === "/menu";
  const isMenuPath = pathname === "/menu";
  const memberPath = pathname === "/member-kyc" || pathname === "/member-dashboard";

  React.useEffect(() => { void initializeSession(); }, [initializeSession]);
  React.useEffect(() => {
    if (!hasHydrated || pathname === "/" || isMenuPath) return;
    if (!user) {
      if (!publicPath) router.replace(memberPath ? "/member-login" : "/login?tab=staff");
      return;
    }
    if (pathname === "/login" || pathname === "/member-login") {
      router.replace(user.role === "PLAYER" ? (user.memberKycStatus === "APPROVED" ? "/member-dashboard" : "/member-kyc") : getDefaultRouteForRole(user.role));
      return;
    }
    if (user.role === "PLAYER") {
      const target = user.memberKycStatus === "APPROVED" ? "/member-dashboard" : "/member-kyc";
      if (pathname !== target) router.replace(target);
      return;
    }
    if (memberPath) { router.replace(getDefaultRouteForRole(user.role)); return; }
    if (!publicPath && !canAccessRoute(user.role, pathname)) {
      if (lastBlockedPath.current !== pathname) { lastBlockedPath.current = pathname; toast.error(`Access restricted: ${user.roleLabel} cannot open this page.`); }
      router.replace(getDefaultRouteForRole(user.role));
    }
  }, [hasHydrated, isMenuPath, memberPath, pathname, publicPath, router, user]);

  if (pathname === "/" || isMenuPath) return <>{children}</>;
  if (!hasHydrated) return <LoadingState title="Opening GT Galaxy" description="Checking your account session..." className="m-8" />;
  if (publicPath && (!user || pathname === "/reset-password")) return <>{children}</>;
  if (!user) return <LoadingState title="Opening sign in" description="Redirecting to your sign-in page..." className="m-8" />;
  if (user.role === "PLAYER" && ((user.memberKycStatus === "APPROVED" && pathname === "/member-dashboard") || (user.memberKycStatus !== "APPROVED" && pathname === "/member-kyc"))) return <>{children}</>;
  if (user.role !== "PLAYER" && canAccessRoute(user.role, pathname)) return <>{children}</>;
  return <LoadingState title="Checking access" description="Opening your authorized workspace..." className="m-8" />;
}
