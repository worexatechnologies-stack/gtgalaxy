import * as React from "react";
import { LoadingState } from "@/components/ui";
import { PlayerProfileView } from "@/features/players";

async function PlayerProfileContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PlayerProfileView playerId={decodeURIComponent(id)} />;
}

export default function PlayerProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <React.Suspense
      fallback={
        <LoadingState
          title="Loading Player Profile"
          description="Preparing member workspace..."
        />
      }
    >
      <PlayerProfileContent params={params} />
    </React.Suspense>
  );
}
