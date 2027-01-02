"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Download, ExternalLink, FileText, Image as ImageIcon, Mail, MapPin, Phone, ShieldCheck, ShieldX } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, ConfirmDialog, EmptyState, PageHeader, StatusBadge, ViewProfilePhotoButton } from "@/components/ui";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { useAuthStore } from "@/store";
import type { KycDocumentField, MemberKycApplication } from "@/types";

const LABELS: Record<KycDocumentField, string> = { photo: "Member photo", pan: "PAN card", aadhaar: "Aadhaar card", drivingLicense: "Driving licence", passport: "Passport" };

export function KycReviewView({ playerId }: { playerId: string }) {
  const user = useAuthStore((state) => state.user);
  const [application, setApplication] = React.useState<MemberKycApplication | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [decision, setDecision] = React.useState<"APPROVED" | "REJECTED" | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [selectedDocument, setSelectedDocument] = React.useState<KycDocumentField | null>(null);

  const load = React.useCallback(async () => {
    const response = await fetch("/api/admin/kyc", { cache: "no-store" });
    const result = await response.json() as { applications?: MemberKycApplication[]; error?: string };
    if (!response.ok) throw new Error(result.error || "Could not load this member application.");
    const found = (result.applications ?? []).find((item) => item.id === playerId);
    setApplication(found ?? null);
    const available = Object.keys(found?.documents ?? {}) as KycDocumentField[];
    setSelectedDocument((current) => current && available.includes(current) ? current : available[0] ?? null);
  }, [playerId]);

  const canView = user?.role === "RECEPTIONIST" || user?.role === "SUPER_ADMIN";
  const canReview = user?.role === "RECEPTIONIST" || user?.role === "SUPER_ADMIN";

  React.useEffect(() => {
    if (!canView) return;
    let active = true;
    void Promise.resolve().then(load).catch((error: unknown) => { console.error("Could not open KYC application.", error); if (active) toast.error(error instanceof Error ? error.message : "Could not load the application."); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [canView, load]);
  useRealtimeRefresh(["member.kyc.updated", "profile.photo.updated"], load);

  const submitDecision = async () => {
    if (!decision || !application || !canReview || !user) return;
    setSaving(true);
    try {
      const response = await fetch(`/api/admin/kyc/${application.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: decision }) });
      const result = await response.json() as { error?: string; message?: string; reviewedByName?: string };
      if (!response.ok) throw new Error(result.message || result.error || "Could not save this review.");
      setApplication({ ...application, status: decision, reviewedAt: new Date().toISOString(), reviewedBy: user.id, reviewedByName: result.reviewedByName || user.name });
      setDecision(null);
      toast.success(decision === "APPROVED" ? "Member approved. Dashboard access is now active." : "Member application declined.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save this review.");
      await load().catch(() => undefined);
      setDecision(null);
    } finally { setSaving(false); }
  };

  if (!canView) return <EmptyState title="Reception or Super Admin access required" description="Identity documents can only be reviewed by Reception and viewed by Super Admin." />;
  if (loading) return <ReviewSkeleton />;
  if (!application) return <div className="space-y-5"><PageHeader title="Application not found" breadcrumbs={[{ label: "KYC Verification", href: "/kyc" }]} /><EmptyState title="This application could not be found" description="It may have been removed or the review list is out of date." action={<Link href="/kyc"><Button>Back to KYC queue</Button></Link>} /></div>;

  const documents = Object.entries(application.documents ?? {}) as [KycDocumentField, NonNullable<MemberKycApplication["documents"]>[KycDocumentField]][];
  const selected = selectedDocument ? application.documents?.[selectedDocument] : undefined;
  const status = application.status === "APPROVED" ? { label: "Approved", variant: "success" as const } : application.status === "REJECTED" ? { label: "Declined", variant: "danger" as const } : { label: "Needs review", variant: "gold" as const };
  const inlineUrl = selected?.url ? `${selected.url}?inline=1` : "";

  return <div className="space-y-6">
    <PageHeader title={canReview ? "Member document review" : "Member KYC details"} description={canReview ? "Inspect the submitted identity file before approving or declining club access." : "Submitted documents and verification status recorded by Reception."} breadcrumbs={[{ label: "Front Desk & Floor" }, { label: "KYC Verification", href: "/kyc" }, { label: application.fullName }]} badge={<StatusBadge label={status.label} variant={status.variant} />} actions={<Link href="/kyc"><Button variant="outline" size="sm" leftIcon={<ArrowLeft className="h-4 w-4" />}>Back to queue</Button></Link>} />
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(320px,.8fr)]">
      <Card className="overflow-hidden">
        <CardHeader><div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between"><div><CardTitle>Identity documents</CardTitle><CardDescription className="mt-1">Private files are streamed directly from the club database for this review.</CardDescription></div>{selected && <div className="flex flex-wrap gap-2"><a href={inlineUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-3 text-sm font-medium text-[#111827] hover:bg-[#FDF2F4]"><ExternalLink className="h-4 w-4" />Open in tab</a><a href={selected.url} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-3 text-sm font-medium text-[#111827] hover:bg-[#FDF2F4]"><Download className="h-4 w-4" />Download file</a></div>}</div></CardHeader>
        <CardContent className="space-y-4">
          {documents.length ? <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Identity document files">{documents.map(([field, document]) => <button key={field} type="button" role="tab" aria-selected={selectedDocument === field} onClick={() => setSelectedDocument(field)} className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl border px-3.5 text-sm font-medium ${selectedDocument === field ? "border-[#A84D5F] bg-[#A84D5F] text-white" : "border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#FDF2F4]"}`}><FileText className="h-4 w-4" />{LABELS[field]}<span className="text-xs opacity-70">{formatSize(document?.size ?? 0)}</span></button>)}</div> : <div className="rounded-xl border border-dashed border-[#E5E7EB] bg-[#F8FAFC] p-8 text-center text-sm text-[#4B5563]">No document files were attached to this application.</div>}
          {selected && <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-[#FDF2F4]/45">
            {selected.mimeType.startsWith("image/") ? <div className="flex min-h-[360px] items-center justify-center p-3 sm:min-h-[540px] sm:p-6"><img src={inlineUrl} alt={`${application.fullName} ${LABELS[selectedDocument!]}`} className="max-h-[68vh] min-h-[240px] w-full rounded-xl bg-white object-contain" /></div> : selected.mimeType === "application/pdf" ? <iframe title={`${LABELS[selectedDocument!]} PDF`} src={inlineUrl} className="h-[68vh] min-h-[420px] w-full bg-white" /> : <div className="flex min-h-80 flex-col items-center justify-center gap-3 p-8 text-center"><ImageIcon className="h-9 w-9 text-[#A84D5F]" /><p className="text-sm font-medium text-[#111827]">Preview unavailable for this file type.</p><a href={selected.url} className="text-sm font-semibold text-[#A84D5F] underline">Download and inspect file</a></div>}
          </div>}
          {selected && <p className="break-all text-xs text-[#4B5563]">{selected.fileName} · {selected.mimeType}</p>}
        </CardContent>
      </Card>

      <div className="space-y-5">
        <Card><CardHeader><CardTitle>Member details</CardTitle><CardDescription>Check that the application is complete and the identity file belongs to this member.</CardDescription></CardHeader><CardContent className="space-y-4 text-sm">
          <div className="flex items-center gap-3"><ViewProfilePhotoButton src={application.profilePhotoUrl} name={application.fullName} size="xl" rounded="xl" /><div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-wide text-[#4B5563]">Full name</p><p className="mt-0.5 truncate font-semibold text-[#111827]">{application.fullName}</p></div></div>
          <div className="flex items-center gap-2 text-[#111827]"><Phone className="h-4 w-4 text-[#A84D5F]" />+91 {application.mobileNumber}</div>
          <div className="flex items-center gap-2 break-all text-[#111827]"><Mail className="h-4 w-4 shrink-0 text-[#A84D5F]" />{application.email}</div>
          <div className="flex items-start gap-2 text-[#111827]"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#A84D5F]" /><span>{application.address || "Address not provided"}</span></div>
          <div className="border-t border-[#E5E7EB] pt-4"><p className="text-xs font-semibold uppercase tracking-wide text-[#4B5563]">PAN number</p><p className="mt-1 font-mono font-semibold tracking-wider text-[#111827]">{application.panNumber || "Not provided"}</p></div>
          <div><p className="text-xs font-semibold uppercase tracking-wide text-[#4B5563]">Submitted</p><p className="mt-1 text-[#111827]">{formatDate(application.submittedAt)}</p></div>
        </CardContent></Card>
        <Card><CardHeader><CardTitle>{canReview ? "Review decision" : "Verification status"}</CardTitle><CardDescription>{canReview ? "Approve or decline this member's access decision. Approval unlocks their dashboard and table bookings." : "Submitted documents and verification status."}</CardDescription></CardHeader><CardContent className="space-y-3">
          <div className="space-y-1 rounded-xl bg-[#FDF2F4] p-3 text-sm text-[#111827]"><div className="flex items-center gap-2 font-medium"><ShieldCheck className="h-4 w-4 shrink-0 text-[#A84D5F]" />Current status: {status.label}</div>{application.reviewedAt ? <p className="pl-6 text-xs text-[#4B5563]">Updated{application.reviewedByName ? ` by ${application.reviewedByName}` : ""} · {formatDate(application.reviewedAt)}</p> : <p className="pl-6 text-xs text-[#4B5563]">Awaiting Reception review</p>}</div>
          {canReview && <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1"><Button className="w-full" disabled={saving || application.status === "APPROVED"} leftIcon={<CheckCircle2 className="h-4 w-4" />} onClick={() => setDecision("APPROVED")}>Approve member</Button><Button className="w-full" disabled={saving || application.status === "REJECTED"} variant="outline" leftIcon={<ShieldX className="h-4 w-4" />} onClick={() => setDecision("REJECTED")}>Decline application</Button></div>}
        </CardContent></Card>
      </div>
    </div>
    {canReview && <ConfirmDialog open={Boolean(decision)} onClose={() => { if (!saving) setDecision(null); }} onConfirm={() => void submitDecision()} isLoading={saving} tone={decision === "REJECTED" ? "warning" : "navy"} title={decision === "APPROVED" ? "Approve this member?" : "Decline this application?"} description={decision === "APPROVED" ? `This will grant ${application.fullName} access to the member dashboard.` : `This will decline ${application.fullName}'s current KYC submission.`} confirmLabel={decision === "APPROVED" ? "Approve & unlock" : "Decline application"} />}
  </div>;
}

function ReviewSkeleton() {
  return <div className="animate-pulse space-y-5"><div className="h-24 rounded-2xl bg-[#FDF2F4]" /><div className="grid gap-5 xl:grid-cols-[1.45fr_.8fr]"><div className="h-[560px] rounded-2xl bg-[#FDF2F4]" /><div className="space-y-5"><div className="h-72 rounded-2xl bg-[#FDF2F4]" /><div className="h-36 rounded-2xl bg-[#FDF2F4]" /></div></div></div>;
}
function formatDate(value: string) { const date = new Date(value); return Number.isNaN(date.getTime()) ? value : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }); }
function formatSize(size: number) { return size < 1024 * 1024 ? `${Math.max(1, Math.round(size / 1024))} KB` : `${(size / (1024 * 1024)).toFixed(1)} MB`; }
