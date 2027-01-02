"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Home, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const router = useRouter();
  React.useEffect(() => {
    console.error("A page could not be displayed.", error);
  }, [error]);

  return (
    <main className="flex min-h-[60vh] items-center justify-center p-6">
      <section
        role="alert"
        className="w-full max-w-md rounded-2xl border border-[#F6D8DD] bg-white p-6 text-center shadow-[0_8px_28px_-10px_rgba(15,23,42,0.14)]"
      >
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-red-200 bg-red-50 text-red-700">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <p className="mt-4 text-xs font-bold uppercase tracking-widest text-[#A84D5F]">
          Something went wrong
        </p>
        <h1 className="mt-1.5 text-xl font-bold text-[#111827]">
          This page couldn’t finish loading
        </h1>
        <p className="mt-2 text-sm text-[#4B5563]">
          Try again to reload this screen. If the issue keeps happening, return home or refresh the tab.
        </p>
        {error.digest && (
          <p className="mt-2 font-mono text-[11px] text-[#6B7280]">
            Ref: {error.digest}
          </p>
        )}
        <div className="mt-5 flex flex-wrap justify-center gap-2.5">
          <Button
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={reset}
          >
            Try again
          </Button>
          <Button
            variant="outline"
            leftIcon={<Home className="h-4 w-4" />}
            onClick={() => router.push("/")}
          >
            Go home
          </Button>
        </div>
      </section>
    </main>
  );
}
