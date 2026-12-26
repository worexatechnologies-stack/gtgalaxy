export default function Loading() {
  return (
    <main role="status" aria-busy="true" className="mx-auto w-full max-w-[1440px] animate-pulse space-y-5 p-4 sm:p-6 lg:p-8">
      <span className="sr-only">Loading GT Galaxy workspace</span>
      <div aria-hidden="true" className="space-y-2"><div className="h-7 w-56 rounded-lg bg-[#E8D5CF]/65" /><div className="h-4 w-80 max-w-full rounded bg-[#E8D5CF]/65" /></div>
      <div aria-hidden="true" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><div className="h-28 rounded-2xl border border-[#E8D5CF] bg-[#FFFCF8]" /><div className="h-28 rounded-2xl border border-[#E8D5CF] bg-[#FFFCF8]" /><div className="h-28 rounded-2xl border border-[#E8D5CF] bg-[#FFFCF8]" /><div className="hidden h-28 rounded-2xl border border-[#E8D5CF] bg-[#FFFCF8] xl:block" /></div>
      <div aria-hidden="true" className="h-[360px] rounded-2xl border border-[#E8D5CF] bg-[#FFFCF8]" />
    </main>
  );
}
