"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, DoorOpen, Search, ShieldCheck, UserRoundCheck, UserRoundX } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, CardContent, Input, PageHeader, StatusBadge, ViewProfilePhotoButton } from "@/components/ui";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { useAuthStore, useClubOperationsStore, usePlayersStore } from "@/store";
import type { Player } from "@/types";

function normalizePhone(value: string) {
  return value.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
}

export function FrontDeskKioskView() {
  const [phone, setPhone] = React.useState("");
  const [searched, setSearched] = React.useState(false);
  const [game, setGame] = React.useState("No-Limit Hold'em");
  const players = usePlayersStore((state) => state.players);
  const playersHydrated = usePlayersStore((state) => state.hasHydrated);
  const syncServerPlayers = usePlayersStore((state) => state.syncServerPlayers);
  const opsHydrated = useClubOperationsStore((state) => state.hasHydrated);
  const entries = useClubOperationsStore((state) => state.entries);
  const registerClubEntry = useClubOperationsStore((state) => state.registerClubEntry);
  const checkOutPlayer = useClubOperationsStore((state) => state.checkOutPlayer);
  const isPlayerSeatedAnywhere = useClubOperationsStore((state) => state.isPlayerSeatedAnywhere);
  const recordClubCheckIn = usePlayersStore((state) => state.recordClubCheckIn);
  const recordClubCheckOut = usePlayersStore((state) => state.recordClubCheckOut);
  const user = useAuthStore((state) => state.user);
  const staffName = user?.name ?? "Front Desk";

  const loadServerPlayers = React.useCallback(async () => {
    try {
      const response = await fetch("/api/reception/players", { cache: "no-store" });
      if (!response.ok) return;
      const result = (await response.json()) as { players?: Player[] };
      if (Array.isArray(result.players)) syncServerPlayers(result.players);
    } catch {
      // Keep locally cached players on transient network error
    }
  }, [syncServerPlayers]);

  React.useEffect(() => {
    if (!user) return;
    void loadServerPlayers();
  }, [loadServerPlayers, user]);

  useRealtimeRefresh(
    ["member.kyc.updated", "profile.photo.updated", "seat.updated", "booking.updated"],
    loadServerPlayers
  );
  const player = React.useMemo<Player | undefined>(() => {
    if (!searched || normalizePhone(phone).length < 10) return undefined;
    const normalized = normalizePhone(phone);
    return players.find((item) => normalizePhone(item.mobileNumber) === normalized);
  }, [phone, players, searched]);
  const activeEntry = player ? entries.find((entry) => entry.playerId === player.playerId && entry.loungeStatus !== "CHECKED_OUT") : undefined;
  const seated = player ? isPlayerSeatedAnywhere(player.playerId) : { seated: false as const };

  const checkIn = () => {
    if (!player) return;
    const result = registerClubEntry({ player, entryType: "Member", preferredGame: game, checkedInBy: staffName });
    if (!result.success || !result.entry) {
      toast.error(result.error ?? "Could not check in this member.");
      return;
    }
    recordClubCheckIn({ playerId: player.playerId, visitId: result.entry.id, checkInAt: result.entry.entryDateDisplay, entryType: "Member", deskStaff: staffName });
    toast.success(`${player.fullName} is checked in and added to the lounge queue.`);
    setSearched(false);
    setPhone("");
  };

  const checkOut = () => {
    if (!player || !activeEntry) return;
    if (seated.seated) {
      toast.error(`Please ask the floor team to close the seat at ${seated.tableName} first.`);
      return;
    }
    const result = checkOutPlayer(activeEntry.id);
    if (!result) {
      toast.error("This member could not be checked out. Ask the Receptionist to review their seat.");
      return;
    }
    recordClubCheckOut({ playerId: player.playerId, restoreStatus: player.playerStatus, checkOutAt: result.checkedOutAt ?? "" });
    toast.success(`${player.fullName} has been checked out.`);
    setSearched(false);
    setPhone("");
  };

  return <div className="mx-auto max-w-4xl space-y-6">
    <PageHeader title="Front Desk" description="Check members in and out by mobile number. KYC, duplicate entry, and active seat checks are enforced." breadcrumbs={[{ label: "Front Desk & Floor" }, { label: "Front Desk" }]} />
    <Card className="overflow-hidden border-[#E8C6BE]">
      <div className="bg-gradient-to-r from-[#f5ebdd] via-[#fff8f0] to-[#e8c6be]/40 px-6 py-7 sm:px-8">
        <div className="flex items-center gap-3"><div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#92505B] text-white"><DoorOpen className="h-6 w-6" /></div><div><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#92505B]">Reception</p><h1 className="mt-1 text-2xl font-semibold text-[#49363A]">Member check-in</h1></div></div>
        <p className="mt-4 max-w-xl text-sm leading-6 text-[#92505B]/75">Look up a registered member with their mobile number. The desk never handles chips or settlement payments.</p>
      </div>
      <CardContent className="space-y-5 p-5 sm:p-8">
        <form className="flex flex-col gap-3 sm:flex-row" onSubmit={(event) => { event.preventDefault(); setSearched(true); }}>
          <Input value={phone} onChange={(event) => setPhone(event.target.value)} type="tel" inputMode="tel" autoComplete="tel" placeholder="Mobile number" aria-label="Member mobile number" leftIcon={<Search className="h-4 w-4" />} containerClassName="flex-1" />
          <Button type="submit" disabled={normalizePhone(phone).length < 10 || !playersHydrated || !opsHydrated}>Find member<ArrowRight className="ml-2 h-4 w-4" /></Button>
        </form>
        {searched && !player && <div className="rounded-xl border border-[#E8C6BE] bg-[#fff8f0] p-4"><p className="font-medium text-[#49363A]">No member found for that number.</p><p className="mt-1 text-sm text-[#92505B]/75">Create the member profile and complete identity review before check-in.</p><Link className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-[#92505B] underline underline-offset-4" href="/players">Open member directory<ArrowRight className="h-4 w-4" /></Link></div>}
        {player && <div className="rounded-2xl border border-[#E8C6BE] bg-[#fffcf8] p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4"><div className="flex items-center gap-3.5"><ViewProfilePhotoButton src={player.profilePhotoUrl} name={player.fullName} size="xl" rounded="xl" /><div><p className="text-xs font-semibold uppercase tracking-wide text-[#92505B]">Member</p><h2 className="mt-0.5 text-xl font-semibold text-[#49363A]">{player.fullName}</h2><p className="mt-0.5 text-sm text-[#92505B]/75">{player.mobileNumber} · {player.playerId}</p></div></div><StatusBadge label={player.kycStatus.replaceAll("_", " ")} variant={player.kycStatus === "VERIFIED" ? "success" : "warning"} /></div>
          <div className="mt-5 flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-[#F5EBDD] px-3 py-1.5 text-[#92505B]">{player.loyaltyTier} member</span><span className="rounded-full bg-[#F5EBDD] px-3 py-1.5 text-[#92505B]">{player.playerStatus.replaceAll("_", " ")}</span>{activeEntry && <span className="rounded-full bg-[#F5EBDD] px-3 py-1.5 text-[#92505B]">Checked in at {activeEntry.entryDateDisplay}</span>}</div>
          {player.kycStatus !== "VERIFIED" && <div className="mt-5 rounded-xl border border-[#E8C6BE] bg-white p-4"><div className="flex gap-3"><ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#92505B]" /><div><p className="font-medium text-[#49363A]">Identity verification is required</p><p className="mt-1 text-sm text-[#92505B]/75">Review this member’s documents before allowing a club check-in.</p><Link href={`/players/${player.playerId}`} className="mt-2 inline-block text-sm font-semibold text-[#92505B] underline underline-offset-4">Review member profile</Link></div></div></div>}
          {player.playerStatus === "SUSPENDED" && <p className="mt-5 rounded-xl border border-[#E8C6BE] bg-[#FDF2F3] p-4 text-sm font-medium text-[#92505B]">Please see the Receptionist before continuing.</p>}
          {!activeEntry && <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end"><label className="flex-1 text-xs font-semibold text-[#92505B]">Preferred game<select value={game} onChange={(event) => setGame(event.target.value)} className="mt-1 w-full rounded-lg border border-[#E8C6BE] bg-white px-3 py-2.5 text-sm text-[#49363A] focus:border-[#B76E79] focus:outline-none"><option>No-Limit Hold&apos;em</option><option>Pot-Limit Omaha</option><option>Teen Patti</option><option>Rummy</option><option>Carrom</option><option>Chess</option></select></label><Button disabled={player.kycStatus !== "VERIFIED" || player.playerStatus === "SUSPENDED" || player.playerStatus === "INACTIVE"} onClick={checkIn}><UserRoundCheck className="mr-2 h-4 w-4" />Check in member</Button></div>}
          {activeEntry && <div className="mt-5 flex flex-col gap-3 rounded-xl bg-[#FDF2F3] p-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-medium text-[#49363A]">Member is currently in the club</p><p className="mt-1 text-sm text-[#92505B]/75">{seated.seated ? `Seat close required at ${seated.tableName}.` : "Check out records departure only. Cash out at the cage."}</p></div><Button variant="outline" onClick={checkOut} disabled={seated.seated}><UserRoundX className="mr-2 h-4 w-4" />Check out</Button></div>}
        </div>}
        <p className="text-xs text-[#92505B]/65">{playersHydrated && opsHydrated ? "Front desk changes sync with Club Entry, Lounge, member history, and notifications in this demo browser." : "Loading front desk records…"}</p>
      </CardContent>
    </Card>
  </div>;
}
