"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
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
      <section className="w-full max-w-md rounded-2xl border border-[#F6D8DD] bg-white p-6 text-center shadow-[0_6px_24px_-6px_rgba(15,23,42,0.10)]">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#A94452]">
          Something went wrong
        </p>
        <h1 className="mt-2 text-xl font-semibold text-[#111827]">
          This page couldn’t finish loading
        </h1>
        <p className="mt-2 text-sm text-[#4B5563]">
          Please try again. If the problem continues, return to sign in.
        </p>
        <div className="mt-5 flex justify-center gap-3">
          <Button onClick={reset}>Try again</Button>
          <Button variant="outline" onClick={() => router.push("/member-login")}>
            Member sign in
          </Button>
        </div>
      </section>
    </main>
  );
}
