"use client";

import * as React from "react";
import { Check, Clock3, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  LoadingState,
  StatusBadge,
  ViewProfilePhotoButton,
} from "@/components/ui";
import { useAuthStore } from "@/store";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";

type RequestRow = {
  id: string;
  user_id: string;
  table_id: string;
  table_label: string;
  status: "PENDING_REVIEW" | "APPROVED" | "REJECTED";
  requested_at: string;
  full_name: string;
  phone: string;
  email: string;
  profile_photo_url?: string | null;
};

export function TableRequestApprovals() {
  const user = useAuthStore((state) => state.user);
  const hydrated = useAuthStore((state) => state.hasHydrated);
  const canView = user?.role === "RECEPTIONIST" || user?.role === "SUPER_ADMIN";
  const canReview = user?.role === "SUPER_ADMIN";
  const [requests, setRequests] = React.useState<RequestRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [working, setWorking] = React.useState("");

  const load = React.useCallback(async () => {
    const response = await fetch("/api/table-requests", { cache: "no-store" });
    const result = (await response.json()) as {
      requests?: RequestRow[];
      error?: string;
    };
    if (!response.ok) {
      throw new Error(result.error || "Could not load table requests.");
    }
    setRequests(result.requests ?? []);
  }, []);

  useRealtimeRefresh(["table.requests.updated", "club.tables.updated"], load);

  React.useEffect(() => {
    if (!hydrated || !canView) return;
    let active = true;
    void Promise.resolve()
      .then(load)
      .catch((error: unknown) => {
        console.error("Could not load table requests.", error);
        if (active) toast.error("Table requests could not be loaded.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    const timer = window.setInterval(() => {
      void load().catch((error: unknown) =>
        console.error("Could not refresh table requests.", error)
      );
    }, 10_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [canView, hydrated, load]);

  const decide = async (request: RequestRow, status: "APPROVED" | "REJECTED") => {
    if (!canReview) return;
    setWorking(request.id);
    try {
      const response = await fetch(`/api/table-requests/${request.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error || "Could not update this request.");
      }
      await load();
      toast.success(
        status === "APPROVED"
          ? "Table request approved."
          : "Table request declined."
      );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not update this table request."
      );
    } finally {
      setWorking("");
    }
  };

  if (!hydrated || !canView) return null;
  if (loading) {
    return (
      <LoadingState
        title="Loading table requests"
        description="Checking member requests in PostgreSQL..."
      />
    );
  }

  const ordered = [...requests].sort((a, b) => {
    if (a.status === "PENDING_REVIEW" && b.status !== "PENDING_REVIEW") return -1;
    if (a.status !== "PENDING_REVIEW" && b.status === "PENDING_REVIEW") return 1;
    return new Date(b.requested_at).getTime() - new Date(a.requested_at).getTime();
  });

  const pendingCount = ordered.filter(
    (request) => request.status === "PENDING_REVIEW"
  ).length;

  return (
    <Card className="border-[#E5E7EB] bg-white shadow-xs">
      <CardHeader className="border-[#E5E7EB]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <span>Live Table Booking Requests</span>
              {pendingCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#F0B8C2] bg-[#FDF2F4] px-2.5 py-0.5 text-xs font-semibold text-[#A84D5F]">
                  <Clock3 className="h-3 w-3" />
                  {pendingCount} waiting
                </span>
              )}
            </CardTitle>
            <CardDescription className="mt-1">
              {canReview
                ? "Review player table requests and approve or decline seats."
                : "View player table requests and their current status."}
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge
              label={`${pendingCount} pending`}
              variant={pendingCount ? "warning" : "success"}
            />
            <Button
              variant="outline"
              size="sm"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => {
                setLoading(true);
                void load()
                  .catch(() => toast.error("Refresh failed."))
                  .finally(() => setLoading(false));
              }}
            >
              Refresh
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {ordered.length ? (
          ordered.map((request) => (
            <article
              key={request.id}
              className={`flex flex-col gap-4 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
                request.status === "PENDING_REVIEW"
                  ? "border-[#F0B8C2] bg-[#FDF2F4]/60"
                  : "border-[#E5E7EB] bg-white"
              }`}
            >
              <div className="flex items-center gap-3">
                <ViewProfilePhotoButton
                  src={request.profile_photo_url}
                  name={request.full_name}
                  size="lg"
                  rounded="xl"
                />
                <div className="min-w-0">
                  <p className="font-semibold text-[#111827]">
                    {request.table_label}
                  </p>
                  <p className="mt-1 text-sm text-[#111827]">
                    <span className="font-medium">{request.full_name}</span> ·{" "}
                    {request.phone || request.email || "No contact details"}
                  </p>
                  <p className="mt-1 text-xs text-[#4B5563]">
                    Requested {new Date(request.requested_at).toLocaleString()}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge
                  label={
                    request.status === "PENDING_REVIEW"
                      ? "Pending"
                      : request.status === "APPROVED"
                        ? "Approved"
                        : "Declined"
                  }
                  variant={
                    request.status === "APPROVED"
                      ? "success"
                      : request.status === "REJECTED"
                        ? "danger"
                        : "warning"
                  }
                />
                {canReview && request.status === "PENDING_REVIEW" && (
                  <>
                    <Button
                      size="sm"
                      variant="gold"
                      disabled={Boolean(working)}
                      isLoading={working === request.id}
                      leftIcon={<Check className="h-3.5 w-3.5" />}
                      onClick={() => void decide(request, "APPROVED")}
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={Boolean(working)}
                      leftIcon={<X className="h-3.5 w-3.5 text-[#C9687A]" />}
                      onClick={() => void decide(request, "REJECTED")}
                    >
                      Decline
                    </Button>
                  </>
                )}
              </div>
            </article>
          ))
        ) : (
          <p className="rounded-xl border border-dashed border-[#F6D8DD] p-8 text-center text-sm text-[#4B5563]">
            No table requests have arrived yet.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
