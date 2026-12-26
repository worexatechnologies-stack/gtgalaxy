import * as React from "react";
import { LoadingState } from "@/components/ui";
import { KycReviewView } from "@/features/kyc";

async function KycReviewContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <KycReviewView playerId={decodeURIComponent(id)} />;
}

export default function KycReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <React.Suspense
      fallback={
        <LoadingState
          title="Loading KYC Review"
          description="Preparing compliance verification workspace..."
        />
      }
    >
      <KycReviewContent params={params} />
    </React.Suspense>
  );
}
