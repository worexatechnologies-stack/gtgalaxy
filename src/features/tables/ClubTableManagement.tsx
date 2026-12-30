"use client";

import * as React from "react";
import Image from "next/image";
import { Power, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, LoadingState, StatusBadge } from "@/components/ui";
import { useAuthStore } from "@/store";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";

type ClubTable = { id: string; number: string; name: string; game: string; stakes: string; seats: number; image: string; active: boolean };

export function ClubTableManagement() {
  const user = useAuthStore((state) => state.user);
  const hydrated = useAuthStore((state) => state.hasHydrated);
  const canView = user?.role === "SUPER_ADMIN" || user?.role === "RECEPTIONIST";
  const canEdit = user?.role === "RECEPTIONIST";
  const [tables, setTables] = React.useState<ClubTable[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [working, setWorking] = React.useState("");
  const [loadError, setLoadError] = React.useState(false);

  const load = React.useCallback(async () => {
    const response = await fetch("/api/club-tables", { cache: "no-store" });
    const result = await response.json() as { tables?: ClubTable[]; error?: string };
    if (!response.ok) throw new Error(result.error || "Could not load club tables.");
    setTables(result.tables ?? []);
    setLoadError(false);
  }, []);
  useRealtimeRefresh("club.tables.updated", load);

  React.useEffect(() => {
    if (!hydrated || !canView) return;
    let active = true;
    void Promise.resolve().then(load).catch((error: unknown) => { console.error("Could not load table management.", error); if (active) { setLoadError(true); toast.error("Table management could not be loaded."); } }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [canView, hydrated, load]);

  const toggle = async (table: ClubTable) => {
    if (!canEdit) return;
    setWorking(table.id);
    try {
      const response = await fetch(`/api/club-tables/${table.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ active: !table.active }) });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not update table.");
      await load();
      toast.success(`${table.name} is now ${table.active ? "inactive" : "active"}.`);
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not update table."); }
    finally { setWorking(""); }
  };

  if (!hydrated || !canView) return null;
  if (loading) return <LoadingState title="Loading table management" description="Reading table availability from PostgreSQL..." />;
  const activeCount = tables.filter((table) => table.active).length;

  return <Card className="border-[#E5E7EB] bg-white">
    <CardHeader><div className="flex flex-wrap items-center justify-between gap-3"><div><CardTitle>Active &amp; inactive tables</CardTitle><CardDescription className="mt-1">Publish or pause club tables for member booking.</CardDescription></div><div className="flex items-center gap-2"><StatusBadge label={`${activeCount} active · ${tables.length - activeCount} inactive`} variant={activeCount ? "success" : "gold"} /><Button variant="outline" size="sm" disabled={working !== ""} leftIcon={<RefreshCw className="h-3.5 w-3.5" />} onClick={() => { setLoading(true); void load().catch(() => { setLoadError(true); toast.error("Tables could not be refreshed."); }).finally(() => setLoading(false)); }}>Refresh</Button></div></div></CardHeader>
    <CardContent>{loadError ? <div role="alert" className="rounded-xl border border-[#F6D8DD] bg-[#FEF2F2] p-4 text-sm text-[#A84D5F]">Table management could not be loaded. Use Refresh to try again.</div> : <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{tables.map((table) => <article key={table.id} className="overflow-hidden rounded-2xl border border-[#FDF2F4] bg-[#F8FAFC]"><div className="relative aspect-[2/1]"><Image src={table.image} alt={`${table.name} poker table`} fill sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 33vw" className="object-cover" /><span className="absolute left-3 top-3 rounded-full bg-white/90 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#A84D5F]">Table {table.number}</span></div><div className="space-y-3 p-4"><div className="flex items-start justify-between gap-2"><div><h3 className="font-semibold text-[#111827]">{table.name}</h3><p className="mt-1 text-xs text-[#4B5563]">{table.game} · {table.stakes}</p></div><StatusBadge label={table.active ? "Active" : "Inactive"} variant={table.active ? "success" : "neutral"} /></div>{canEdit && <Button className="w-full" variant={table.active ? "outline" : "gold"} size="sm" disabled={Boolean(working)} isLoading={working === table.id} leftIcon={<Power className="h-3.5 w-3.5" />} onClick={() => void toggle(table)}>{table.active ? "Set inactive" : "Make active"}</Button>}</div></article>)}</div>}</CardContent>
  </Card>;
}
