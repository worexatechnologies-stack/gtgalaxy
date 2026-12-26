import * as React from "react";
import { LoadingState } from "@/components/ui";
import { TableDetailsView } from "@/features/tables";

async function TableDetailsContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <TableDetailsView tableId={decodeURIComponent(id)} />;
}

export default function TableDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <React.Suspense
      fallback={
        <LoadingState
          title="Loading Table Seat Layout"
          description="Preparing visual poker table workspace..."
        />
      }
    >
      <TableDetailsContent params={params} />
    </React.Suspense>
  );
}
