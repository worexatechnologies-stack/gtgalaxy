import type { Metadata, Viewport } from "next";
import * as React from "react";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "sonner";
import { AppShell } from "@/components/layout";
import { Providers } from "./providers";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#FFFFFF",
};

export const metadata: Metadata = {
  title: {
    default: "GT Galaxy",
    template: "%s | GT Galaxy",
  },
  description:
    "GT Galaxy poker club operations dashboard for player check-in, KYC, tables, food service, and administration.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} antialiased`}
    >
      <body className="min-h-full bg-background text-foreground">
        <React.Suspense
          fallback={
            <div className="flex min-h-screen items-center justify-center bg-background text-xs text-[#4B5563]">
              Loading GT Galaxy...
            </div>
          }
        >
          <Providers><AppShell>{children}</AppShell></Providers>
        </React.Suspense>
        <Toaster
          position="top-right"
          richColors
          closeButton
          toastOptions={{
            className: "font-sans",
          }}
        />
      </body>
    </html>
  );
}
