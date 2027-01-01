"use client";

import * as React from "react";
import Link from "next/link";
import {
  CheckCircle2,
  RefreshCw,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  LoadingState,
  StatusBadge,
  ViewProfilePhotoButton,
} from "@/components/ui";
import type { MemberKycApplication } from "@/types";
import { useAuthStore } from "@/store";
import { cn } from "@/utils";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";

type ApplicationFilter = "PENDING_REVIEW" | "APPROVED" | "ALL";

const FILTERS: { value: ApplicationFilter; label: string }[] = [
  { value: "PENDING_REVIEW", label: "Pending Review" },
  { value: "APPROVED", label: "Approved" },
  { value: "ALL", label: "All Applications" },
];

export function MemberKycApprovals() {
  const user = useAuthStore((state) => state.user);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const [applications, setApplications] = React.useState<
    MemberKycApplication[]
  >([]);
  const [isLoadingApplications, setIsLoadingApplications] = React.useState(true);
  const [filter, setFilter] =
    React.useState<ApplicationFilter>("PENDING_REVIEW");
  const [search, setSearch] = React.useState("");

  const fetchApplications = React.useCallback(async () => {
    const response = await fetch("/api/admin/kyc", { cache: "no-store" });
    const result = await response.json() as { applications?: MemberKycApplication[]; error?: string };
    if (!response.ok) throw new Error(result.error || "Could not load KYC applications.");
    return result.applications ?? [];
  }, []);
  const loadApplications = React.useCallback(async () => {
    setApplications(await fetchApplications());
  }, [fetchApplications]);
  useRealtimeRefresh(["member.kyc.updated", "profile.photo.updated"], loadApplications);

  const canView = user?.role === "RECEPTIONIST" || user?.role === "SUPER_ADMIN";
  const canReview = user?.role === "RECEPTIONIST" || user?.role === "SUPER_ADMIN";

  React.useEffect(() => {
    if (!hasHydrated || !canView) return;
    let active = true;
    void Promise.resolve().then(loadApplications)
      .catch((error: unknown) => {
        console.error("Could not load member KYC applications.", error);
        if (active) toast.error("KYC applications could not be loaded.");
      })
      .finally(() => {
        if (active) setIsLoadingApplications(false);
      });
    return () => {
      active = false;
    };
  }, [loadApplications, hasHydrated, canView]);

  const refreshApplications = async () => {
    try {
      setIsLoadingApplications(true);
      await loadApplications();
      toast.success("KYC applications refreshed.");
    } catch (error) {
      console.error("Could not refresh member KYC applications.", error);
      toast.error("KYC applications could not be loaded.");
    } finally {
      setIsLoadingApplications(false);
    }
  };

  const pendingCount = applications.filter(
    (application) => application.status === "PENDING_REVIEW"
  ).length;
  const approvedCount = applications.filter(
    (application) => application.status === "APPROVED"
  ).length;

  const filteredApplications = React.useMemo(() => {
    const query = search.trim().toLowerCase();
    return applications.filter((application) => {
      const matchesStatus =
        filter === "ALL" || application.status === filter;
      const matchesSearch =
        !query ||
        [
          application.fullName,
          application.email,
          application.mobileNumber,
          application.panNumber,
        ].some((value) => value.toLowerCase().includes(query));
      return matchesStatus && matchesSearch;
    });
  }, [applications, filter, search]);

  if (!hasHydrated || isLoadingApplications) {
    return (
      <LoadingState
        title="Loading KYC Applications"
        description="Loading member verification submissions..."
      />
    );
  }

  if (!canView) return null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <CardTitle>Member KYC Verification Queue</CardTitle>
              <CardDescription className="mt-1">
                Review the submitted name, contact details, and PAN before
                approving member dashboard access.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge
                label={`${pendingCount} Awaiting Approval`}
                variant={pendingCount ? "gold" : "success"}
              />
              <Button
                variant="outline"
                size="sm"
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                onClick={() => void refreshApplications()}
                disabled={isLoadingApplications}
              >
                Refresh
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div
              className="flex flex-wrap gap-2"
              role="group"
              aria-label="KYC status filter"
            >
              {FILTERS.map((item) => {
                const isActive = filter === item.value;
                const count =
                  item.value === "PENDING_REVIEW"
                    ? pendingCount
                    : item.value === "APPROVED"
                      ? approvedCount
                      : applications.length;

                return (
                  <button
                    key={item.value}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setFilter(item.value)}
                    className={cn(
                      "inline-flex min-h-10 touch-manipulation items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors",
                      isActive
                        ? "border-[#A84D5F] bg-[#A84D5F] text-white"
                        : "border-[#F6D8DD] bg-white text-[#4B5563] hover:bg-[#FEF2F2]"
                    )}
                  >
                    {item.label}
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                        isActive
                          ? "bg-[#C9687A] text-[#111827]"
                          : "bg-[#FDF2F4] text-[#4B5563]"
                      )}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              leftIcon={<Search className="h-4 w-4" />}
              placeholder="Search name, mobile, email, or PAN"
              aria-label="Search KYC applications"
              containerClassName="w-full sm:max-w-sm"
            />
          </div>

          {filteredApplications.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#F0B8C2] bg-[#FEF2F2] px-4 py-10 text-center">
              <p className="text-sm font-semibold text-[#111827]">
                {applications.length === 0
                  ? "No KYC submissions yet"
                  : "No applications match this view"}
              </p>
              <p className="mt-1 text-xs text-[#4B5563]">
                {applications.length === 0
                  ? "Members must submit the KYC form after OTP verification. Sign-ins alone do not create an application."
                  : "Try another status filter or search term."}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredApplications.map((application) => (
                <ApplicationCard
                  key={application.id}
                  application={application}
                  canReview={canReview}
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>

    </div>
  );
}

function ApplicationCard({ application, canReview }: { application: MemberKycApplication; canReview: boolean }) {
  const isApproved = application.status === "APPROVED";
  const isRejected = application.status === "REJECTED";

  return (
    <article className="rounded-xl border border-[#F6D8DD] bg-white p-4 sm:p-5">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <ViewProfilePhotoButton
            src={application.profilePhotoUrl}
            name={application.fullName}
            size="md"
            rounded="xl"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-[#111827]">
                {application.fullName}
              </h3>
              <StatusBadge
                label={
                  isApproved
                    ? "Approved"
                    : isRejected
                      ? "Rejected"
                      : "Pending Review"
                }
                variant={
                  isApproved ? "success" : isRejected ? "danger" : "gold"
                }
              />
            </div>
            <p className="mt-1 break-all text-xs text-[#4B5563]">
              {application.email}
            </p>
            <p className="mt-1 font-mono text-xs text-[#4B5563]">
              +91 {application.mobileNumber}
            </p>
          </div>
        </div>

        <div className="grid gap-3 rounded-lg bg-[#F8FAFC] p-3 sm:grid-cols-2 xl:min-w-[360px]">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wide text-[#4B5563]">
              PAN number
            </p>
            <p className="mt-1 break-all font-mono text-xs font-semibold tracking-wider text-[#111827] sm:text-sm">
              {application.panNumber || "Not provided"}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wide text-[#4B5563]">
              Submitted
            </p>
            <p className="mt-1 text-xs font-medium text-[#111827]">
              {formatDate(application.submittedAt)}
            </p>
          </div>
        </div>

        {application.documents && Object.keys(application.documents).length > 0 && <div className="rounded-lg border border-[#FDF2F4] bg-white p-3 xl:min-w-56">
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-[#4B5563]">Uploaded files</p>
          <div className="flex flex-wrap gap-2">
            {Object.entries(application.documents).map(([type, document]) => document && <Link key={type} href={`/kyc/${application.id}`} className="inline-flex min-h-8 items-center rounded-lg border border-[#F6D8DD] bg-[#FEF2F2] px-2.5 text-xs font-medium text-[#111827] hover:border-[#F0B8C2] hover:bg-[#F8FAFC]" title={`Review ${document.fileName}`}>
              {type === "drivingLicense" ? "Driving licence" : type === "aadhaar" ? "Aadhaar" : type === "pan" ? "PAN" : type === "photo" ? "Photo" : "Passport"}
            </Link>)}
          </div>
        </div>}

        <div className="flex shrink-0 flex-col items-stretch gap-2 xl:items-end">
          {(isApproved || isRejected) ? (
            <div className="text-right">
              <p className="text-xs font-medium text-[#A84D5F]">
                {isApproved ? "Approved" : "Declined"}
                {application.reviewedByName ? ` by ${application.reviewedByName}` : " by Reception"}
              </p>
              {application.reviewedAt && (
                <p className="mt-1 text-[11px] text-[#4B5563]">
                  {formatDate(application.reviewedAt)}
                </p>
              )}
            </div>
          ) : null}
          {canReview ? (
            <Link href={`/kyc/${application.id}`}><Button size="sm" className="min-h-10 touch-manipulation" leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}>{application.status === "PENDING_REVIEW" ? "Review documents" : isRejected ? "Review again" : "Change decision"}</Button></Link>
          ) : (
            <Link href={`/kyc/${application.id}`}><Button variant="outline" size="sm" className="min-h-10 touch-manipulation">View details</Button></Link>
          )}
        </div>
      </div>
    </article>
  );
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      });
}
