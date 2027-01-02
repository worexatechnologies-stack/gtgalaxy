"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, Clock3, FileSearch, RefreshCw, Search, ShieldX } from "lucide-react";
import { toast } from "sonner";
import { Button, Input, PageHeader, StatusBadge, SummaryCard, ViewProfilePhotoButton } from "@/components/ui";
import { useMarkSidebarViewed } from "@/hooks/useMarkSidebarViewed";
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
  const canReview = user?.role === "RECEPTIONIST" || user?.role === "SUPER_ADMIN";
  const [applications, setApplications] = React.useState<MemberKycApplication[]>([]);
  const [loading, setLoading] = React.useState(true);
  useMarkSidebarViewed("kyc", !loading);
  useMarkSidebarViewed("superadmin", !loading);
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

  if (!canViewKyc) return <div className="rounded-2xl border border-[#E5E7EB] bg-white p-8 text-center text-sm text-[#4B5563]">Super Admin or Receptionist access is required to inspect member KYC status.</div>;

  return <div className="space-y-6">
    <PageHeader title="KYC Verification" description="Reception reviews and approves member identity submissions." breadcrumbs={[{ label: "Front Desk & Floor" }, { label: "KYC Verification" }]} badge={<StatusBadge label={`${pending} awaiting review`} variant={pending ? "gold" : "success"} />} actions={<Button variant="outline" size="sm" disabled={refreshing} isLoading={refreshing} leftIcon={<RefreshCw className="h-3.5 w-3.5" />} onClick={() => void refresh()}>Refresh</Button>} />

    <section aria-label="Verification summary" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <SummaryCard title="Needs review" value={pending} subtitle={pending > 0 ? "Action required now" : "All caught up"} icon={<Clock3 className="h-4 w-4" />} accent="gold" loading={loading} className={pending > 0 ? "border-[#C9687A] bg-[#F8FAFC]" : ""} />
      <SummaryCard title="Approved" value={approved} subtitle="Access granted" icon={<CheckCircle2 className="h-4 w-4" />} loading={loading} />
      <SummaryCard title="Declined" value={rejected} subtitle="Resubmission needed" icon={<ShieldX className="h-4 w-4" />} loading={loading} className="col-span-2 sm:col-span-1" />
    </section>

    <section className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-sm">
      <div className="border-b border-[#E5E7EB] p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div><h2 className="font-semibold text-[#111827]">Member applications</h2><p className="mt-1 text-sm text-[#4B5563]">{canReview ? "Open a submission to inspect documents and approve or decline." : "View submitted documents, approval status, and updates made by Reception."}</p></div>
          <Input value={search} onChange={(event) => setSearch(event.target.value)} leftIcon={<Search className="h-4 w-4" />} placeholder="Search name, mobile, email, or PAN" aria-label="Search KYC applications" containerClassName="w-full lg:max-w-sm" />
        </div>
        <div className="mt-4 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Filter applications">
          {FILTERS.map((item) => <button key={item.value} type="button" role="tab" aria-selected={filter === item.value} onClick={() => setFilter(item.value)} className={cn("inline-flex min-h-10 shrink-0 items-center rounded-xl border px-3.5 text-sm font-medium transition", filter === item.value ? "border-[#A84D5F] bg-[#A84D5F] text-white" : "border-[#E5E7EB] bg-white text-[#4B5563] hover:bg-[#FDF2F4]")}>{item.label}<span className={cn("ml-2 rounded-full px-2 py-0.5 text-xs tabular-nums", filter === item.value ? "bg-white/15 text-white" : "bg-[#FDF2F4] text-[#111827]")}>{item.value === "ALL" ? applications.length : item.value === "PENDING_REVIEW" ? pending : item.value === "APPROVED" ? approved : rejected}</span></button>)}
        </div>
      </div>
      <div className="divide-y divide-[#E5E7EB]">
        {loading ? <QueueSkeleton /> : filtered.length ? filtered.map((application) => <ApplicationRow key={application.id} application={application} canReview={canReview} />) : <div className="px-5 py-14 text-center"><div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FDF2F4] text-[#A84D5F]"><FileSearch className="h-5 w-5" /></div><p className="mt-3 text-sm font-semibold text-[#111827]">{applications.length ? "No applications match this filter" : "No member applications yet"}</p><p className="mt-1 text-sm text-[#4B5563]">{applications.length ? "Try another status or search term." : "New member submissions will appear here automatically."}</p></div>}
      </div>
    </section>
  </div>;
}

function ApplicationRow({ application, canReview }: { application: MemberKycApplication; canReview: boolean }) {
  const docs = Object.entries(application.documents ?? {}) as [KycDocumentField, NonNullable<MemberKycApplication["documents"]>[KycDocumentField]][];
  const status = application.status === "APPROVED" ? { label: "Approved", variant: "success" as const } : application.status === "REJECTED" ? { label: "Declined", variant: "danger" as const } : { label: "Needs review", variant: "gold" as const };
  return <article className="flex flex-col gap-4 p-4 sm:p-5 xl:flex-row xl:items-center xl:justify-between">
    <div className="flex min-w-0 items-start gap-3"><ViewProfilePhotoButton src={application.profilePhotoUrl} name={application.fullName} size="lg" rounded="xl" /><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold text-[#111827]">{application.fullName}</h3><StatusBadge label={status.label} variant={status.variant} /></div><p className="mt-1 break-all text-sm text-[#4B5563]">{application.email}</p><p className="mt-1 text-sm text-[#4B5563]">+91 {application.mobileNumber}</p>{application.reviewedAt && <p className="mt-1 text-xs font-medium text-[#A84D5F]">{application.status === "APPROVED" ? "Approved" : "Declined"}{application.reviewedByName ? ` by ${application.reviewedByName}` : ""} · {formatDate(application.reviewedAt)}</p>}</div></div>
    <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#FDF2F4]/55 p-3 text-sm xl:min-w-[290px]"><div><p className="text-[11px] font-semibold uppercase tracking-wide text-[#4B5563]">PAN</p><p className="mt-1 break-all font-mono font-medium text-[#111827]">{application.panNumber || "Not provided"}</p></div><div><p className="text-[11px] font-semibold uppercase tracking-wide text-[#4B5563]">Submitted</p><p className="mt-1 text-[#111827]">{formatDate(application.submittedAt)}</p></div></div>
    <div className="min-w-0 flex-1 xl:max-w-sm"><p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#4B5563]">Documents ({docs.length})</p>{docs.length ? <div className="flex flex-wrap gap-2">{docs.map(([field]) => <span key={field} className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-medium text-[#111827]">{DOCUMENT_LABELS[field]}</span>)}</div> : <span className="text-sm text-[#4B5563]">No files attached</span>}</div>
    {canReview ? <Link href={`/kyc/${application.id}`} className="shrink-0"><Button className="w-full sm:w-auto" variant="primary" size="sm">Open review</Button></Link> : <Link href={`/kyc/${application.id}`} className="shrink-0"><Button className="w-full sm:w-auto" variant="outline" size="sm">View details</Button></Link>}
  </article>;
}

function QueueSkeleton() {
  return <div className="divide-y divide-[#E5E7EB]" aria-label="Loading KYC applications">{Array.from({ length: 4 }).map((_, index) => <div key={index} className="flex animate-pulse flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-center"><div className="flex items-center gap-3"><div className="h-11 w-11 rounded-xl bg-[#FDF2F4]" /><div className="space-y-2"><div className="h-4 w-36 rounded bg-[#FDF2F4]" /><div className="h-3 w-48 rounded bg-[#FDF2F4]" /></div></div><div className="h-14 rounded-xl bg-[#FDF2F4]/80 lg:w-72" /><div className="h-10 rounded-lg bg-[#FDF2F4]/80 lg:flex-1" /><div className="h-10 rounded-lg bg-[#FDF2F4] lg:w-32" /></div>)}</div>;
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
