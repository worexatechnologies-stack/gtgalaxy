import { Suspense } from "react";
import { QrMenuPageView } from "@/features/orders/QrMenuPageView";

export const instant = false;

export default function MenuQrPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-white text-sm text-[#4B5563]">
          Loading food &amp; drinks menu…
        </div>
      }
    >
      <QrMenuPageView />
    </Suspense>
  );
}
