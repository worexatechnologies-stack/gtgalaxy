"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { AuthGuard } from "@/features/auth";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isStandalonePage = [
    "/",
    "/login",
    "/member-login",
    "/member-kyc",
    "/member-dashboard",
    "/menu",
    "/reset-password",
  ].includes(pathname);

  return (
    <AuthGuard>
      {isStandalonePage ? (
        <main className="min-h-screen w-full bg-background text-foreground">
          {children}
        </main>
      ) : (
        <div className="flex min-h-screen w-full bg-background text-foreground">
          <Sidebar />

          <div className="flex min-w-0 flex-1 flex-col">
            <Topbar />

            <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
              <div className="mx-auto w-full max-w-[1440px]">{children}</div>
            </main>
          </div>
        </div>
      )}
    </AuthGuard>
  );
}
