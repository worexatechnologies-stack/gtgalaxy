import Link from "next/link";
import { Button } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="flex min-h-[60vh] items-center justify-center p-6">
      <section className="text-center">
        <p className="text-sm font-semibold uppercase tracking-widest text-[#A84D5F]">404 · Page not found</p>
        <h1 className="mt-3 text-3xl font-semibold text-[#111827]">We couldn’t find that page</h1>
        <p className="mt-2 text-sm text-[#4B5563]">Check the address or go back to member sign in.</p>
        <Link href="/member-login" className="mt-5 inline-flex"><Button>Member sign in</Button></Link>
      </section>
    </main>
  );
}
