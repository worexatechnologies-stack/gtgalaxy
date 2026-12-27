"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, Clock3, FileSearch, RefreshCw, Search, ShieldX } from "lucide-react";
import { toast } from "sonner";
import { Button, Input, PageHeader, StatusBadge, SummaryCard, ViewProfilePhotoButton } from "@/components/ui";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { useAuthStore } from "@/store";
import type { KycDocumentField, MemberKycApplication } from "@/types";
import { cn } from "@/utils";

type Filter = "ALL" | "PENDING_REVIEW" | "APPROVED" | "REJECTED";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "ALL", label: "All applications" },
  { value: "PENDING_REVIEW", label: "Needs review" },
  { value: "APPROVED", label: "Approved" },
  { value: "REJECTED", label: "Declined" },
];
const DOCUMENT_LABELS: Record<KycDocumentField, string> = {
  photo: "Member photo", pan: "PAN card", aadhaar: "Aadhaar card",
  drivingLicense: "Driving licence", passport: "Passport",
};

export function KycQueueView() {
  const user = useAuthStore((state) => state.user);
  const [applications, setApplications] = React.useState<MemberKycApplication[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [filter, setFilter] = React.useState<Filter>("ALL");
  const [search, setSearch] = React.useState("");

  const load = React.useCallback(async () => {
    const response = await fetch("/api/admin/kyc", { cache: "no-store" });
    const result = await response.json() as { applications?: MemberKycApplication[]; error?: string };
    if (!response.ok) throw new Error(result.error || "Could not load member submissions.");
    setApplications(result.applications ?? []);
  }, []);

  const canViewKyc =
    user?.role === "SUPER_ADMIN" || user?.role === "RECEPTIONIST";

  React.useEffect(() => {
    if (!canViewKyc) return;
    let active = true;
    void Promise.resolve().then(load).catch((error: unknown) => {
      console.error("Could not load member KYC submissions.", error);
      if (active) toast.error(error instanceof Error ? error.message : "KYC submissions could not be loaded.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [canViewKyc, load]);
  useRealtimeRefresh(["member.kyc.updated", "profile.photo.updated"], load);

  const pending = applications.filter((item) => item.status === "PENDING_REVIEW").length;
  const approved = applications.filter((item) => item.status === "APPROVED").length;
  const rejected = applications.filter((item) => item.status === "REJECTED").length;
  const filtered = React.useMemo(() => {
    const query = search.trim().toLowerCase();
    return applications.filter((item) => (filter === "ALL" || item.status === filter) && (!query || [item.fullName, item.email, item.mobileNumber, item.panNumber].some((value) => value.toLowerCase().includes(query))));
  }, [applications, filter, search]);

  const refresh = async () => {
    setRefreshing(true);
    try { await load(); toast.success("Verification queue updated."); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Could not refresh the queue."); }
    finally { setRefreshing(false); }
  };

  if (!canViewKyc) return <div className="rounded-2xl border border-[#e8d5cf] bg-[#fffcf8] p-8 text-center text-sm text-[#806c6d]">Super Admin or Receptionist access is required to inspect member KYC status.</div>;

  return <div className="space-y-6">
    <PageHeader title="KYC Verification" description="Review member identity details and documents before granting club access." breadcrumbs={[{ label: "Front Desk & Floor" }, { label: "KYC Verification" }]} badge={<StatusBadge label={`${pending} awaiting review`} variant={pending ? "gold" : "success"} />} actions={<Button variant="outline" size="sm" disabled={refreshing} isLoading={refreshing} leftIcon={<RefreshCw className="h-3.5 w-3.5" />} onClick={() => void refresh()}>Refresh</Button>} />

    <section aria-label="Verification summary" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <SummaryCard title="Needs review" value={pending} subtitle={pending > 0 ? "Action required now" : "All caught up"} icon={<Clock3 className="h-4 w-4" />} accent="gold" loading={loading} className={pending > 0 ? "border-[#B76E79] bg-[#FFF8F0]" : ""} />
      <SummaryCard title="Approved" value={approved} subtitle="Access granted" icon={<CheckCircle2 className="h-4 w-4" />} loading={loading} />
      <SummaryCard title="Declined" value={rejected} subtitle="Resubmission needed" icon={<ShieldX className="h-4 w-4" />} loading={loading} className="col-span-2 sm:col-span-1" />
    </section>

    <section className="overflow-hidden rounded-2xl border border-[#e8d5cf] bg-[#fffcf8] shadow-sm">
      <div className="border-b border-[#e8d5cf] p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div><h2 className="font-semibold text-[#49363a]">Member applications</h2><p className="mt-1 text-sm text-[#806c6d]">Open a submission to inspect documents and record a decision.</p></div>
          <Input value={search} onChange={(event) => setSearch(event.target.value)} leftIcon={<Search className="h-4 w-4" />} placeholder="Search name, mobile, email, or PAN" aria-label="Search KYC applications" containerClassName="w-full lg:max-w-sm" />
        </div>
        <div className="mt-4 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Filter applications">
          {FILTERS.map((item) => <button key={item.value} type="button" role="tab" aria-selected={filter === item.value} onClick={() => setFilter(item.value)} className={cn("inline-flex min-h-10 shrink-0 items-center rounded-xl border px-3.5 text-sm font-medium transition", filter === item.value ? "border-[#92505b] bg-[#92505b] text-white" : "border-[#e8d5cf] bg-white text-[#806c6d] hover:bg-[#f5ebdd]")}>{item.label}<span className={cn("ml-2 rounded-full px-2 py-0.5 text-xs tabular-nums", filter === item.value ? "bg-white/15 text-white" : "bg-[#f5ebdd] text-[#49363a]")}>{item.value === "ALL" ? applications.length : item.value === "PENDING_REVIEW" ? pending : item.value === "APPROVED" ? approved : rejected}</span></button>)}
        </div>
      </div>
      <div className="divide-y divide-[#e8d5cf]">
        {loading ? <QueueSkeleton /> : filtered.length ? filtered.map((application) => <ApplicationRow key={application.id} application={application} canReview={user?.role === "SUPER_ADMIN"} />) : <div className="px-5 py-14 text-center"><div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f5ebdd] text-[#92505b]"><FileSearch className="h-5 w-5" /></div><p className="mt-3 text-sm font-semibold text-[#49363a]">{applications.length ? "No applications match this filter" : "No member applications yet"}</p><p className="mt-1 text-sm text-[#806c6d]">{applications.length ? "Try another status or search term." : "New member submissions will appear here automatically."}</p></div>}
      </div>
    </section>
  </div>;
}

function ApplicationRow({ application, canReview }: { application: MemberKycApplication; canReview: boolean }) {
  const docs = Object.entries(application.documents ?? {}) as [KycDocumentField, NonNullable<MemberKycApplication["documents"]>[KycDocumentField]][];
  const status = application.status === "APPROVED" ? { label: "Approved", variant: "success" as const } : application.status === "REJECTED" ? { label: "Declined", variant: "danger" as const } : { label: "Needs review", variant: "gold" as const };
  return <article className="flex flex-col gap-4 p-4 sm:p-5 xl:flex-row xl:items-center xl:justify-between">
    <div className="flex min-w-0 items-start gap-3"><ViewProfilePhotoButton src={application.profilePhotoUrl} name={application.fullName} size="lg" rounded="xl" /><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold text-[#49363a]">{application.fullName}</h3><StatusBadge label={status.label} variant={status.variant} /></div><p className="mt-1 break-all text-sm text-[#806c6d]">{application.email}</p><p className="mt-1 text-sm text-[#806c6d]">+91 {application.mobileNumber}</p></div></div>
    <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#f5ebdd]/55 p-3 text-sm xl:min-w-[290px]"><div><p className="text-[11px] font-semibold uppercase tracking-wide text-[#806c6d]">PAN</p><p className="mt-1 break-all font-mono font-medium text-[#49363a]">{application.panNumber || "Not provided"}</p></div><div><p className="text-[11px] font-semibold uppercase tracking-wide text-[#806c6d]">Submitted</p><p className="mt-1 text-[#49363a]">{formatDate(application.submittedAt)}</p></div></div>
    <div className="min-w-0 flex-1 xl:max-w-sm"><p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#806c6d]">Documents ({docs.length})</p>{docs.length ? <div className="flex flex-wrap gap-2">{docs.map(([field]) => <span key={field} className="rounded-lg border border-[#e8d5cf] bg-[#fff8f0] px-2.5 py-1.5 text-xs font-medium text-[#49363a]">{DOCUMENT_LABELS[field]}</span>)}</div> : <span className="text-sm text-[#806c6d]">No files attached</span>}</div>
    {canReview ? <Link href={`/kyc/${application.id}`} className="shrink-0"><Button className="w-full sm:w-auto" variant="primary" size="sm">Open review</Button></Link> : <StatusBadge label="View Only" variant="neutral" className="shrink-0" />}
  </article>;
}

function QueueSkeleton() {
  return <div className="divide-y divide-[#e8d5cf]" aria-label="Loading KYC applications">{Array.from({ length: 4 }).map((_, index) => <div key={index} className="flex animate-pulse flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-center"><div className="flex items-center gap-3"><div className="h-11 w-11 rounded-xl bg-[#f5ebdd]" /><div className="space-y-2"><div className="h-4 w-36 rounded bg-[#f5ebdd]" /><div className="h-3 w-48 rounded bg-[#f5ebdd]" /></div></div><div className="h-14 rounded-xl bg-[#f5ebdd]/80 lg:w-72" /><div className="h-10 rounded-lg bg-[#f5ebdd]/80 lg:flex-1" /><div className="h-10 rounded-lg bg-[#f5ebdd] lg:w-32" /></div>)}</div>;
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
