import Link from "next/link";
import { Button } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="flex min-h-[60vh] items-center justify-center p-6">
      <section className="text-center">
        <p className="text-sm font-semibold uppercase tracking-widest text-[#92505B]">404 · Page not found</p>
        <h1 className="mt-3 text-3xl font-semibold text-[#49363A]">We couldn’t find that page</h1>
        <p className="mt-2 text-sm text-[#806C6D]">Check the address or go back to member sign in.</p>
        <Link href="/member-login" className="mt-5 inline-flex"><Button>Member sign in</Button></Link>
      </section>
    </main>
  );
}
