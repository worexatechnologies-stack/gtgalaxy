"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type StaffPunchKind = "CLOCK_IN" | "BREAK" | "BACK" | "CLOCK_OUT";
export type StaffRosterValue = "Evening 6 PM-2 AM" | "Night 10 PM-6 AM" | "Off" | "Leave";
export type StaffPayStatus = "APPROVED" | "PAID";

export interface StaffPunch {
  id: string;
  employeeId: string;
  kind: StaffPunchKind;
  at: string;
  note?: string;
}

export interface StaffPayRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  period: string;
  amount: number;
  status: StaffPayStatus;
  approvedBy: string;
  approvedAt: string;
  paidBy?: string;
  paidAt?: string;
  payslipId?: string;
}

export interface StaffAdvance {
  id: string;
  employeeId: string;
  employeeName: string;
  amount: number;
  remaining: number;
  createdAt: string;
  givenBy: string;
}

interface StaffWorkflowState {
  pins: Record<string, string>;
  punches: StaffPunch[];
  roster: Record<string, StaffRosterValue>;
  payRecords: StaffPayRecord[];
  advances: StaffAdvance[];
  setPin: (employeeId: string, pin: string) => { ok: boolean; error?: string };
  punch: (employeeId: string, pin: string, kind: StaffPunchKind) => { ok: boolean; error?: string };
  setRoster: (employeeId: string, day: string, value: StaffRosterValue) => void;
  approvePay: (employeeId: string, employeeName: string, amount: number, approvedBy: string) => { ok: boolean; error?: string };
  payApproved: (payId: string, paidBy: string) => { ok: boolean; error?: string };
  giveAdvance: (employeeId: string, employeeName: string, amount: number, givenBy: string) => { ok: boolean; error?: string };
}

const nowLabel = () => new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
const todayKey = () => {
  const date = new Date();
  if (date.getHours() < 6) date.setDate(date.getDate() - 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

export function getStaffWorkdayForTimestamp(timestamp: string) {
  const date = new Date(timestamp);
  if (date.getHours() < 6) date.setDate(date.getDate() - 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export const useStaffWorkflowStore = create<StaffWorkflowState>()(
  persist(
    (set, get) => ({
      pins: {},
      punches: [],
      roster: {},
      payRecords: [],
      advances: [],
      setPin: (employeeId, pin) => {
        if (!/^\d{4}$/.test(pin)) return { ok: false, error: "PIN must be exactly 4 digits." };
        set((state) => ({ pins: { ...state.pins, [employeeId]: pin } }));
        return { ok: true };
      },
      punch: (employeeId, pin, kind) => {
        const previous = get().punches.filter((item) => item.employeeId === employeeId);
        const last = previous[0];
        const allowed: Record<StaffPunchKind, StaffPunchKind[]> = {
          CLOCK_IN: ["CLOCK_OUT"], BREAK: ["CLOCK_IN", "BACK"], BACK: ["BREAK"], CLOCK_OUT: ["CLOCK_IN", "BACK"],
        };
        if (!get().pins[employeeId]) return { ok: false, error: "Set a 4-digit staff PIN before clocking in." };
        if (get().pins[employeeId] !== pin) return { ok: false, error: "That PIN does not match this staff member." };
        if (last && !allowed[kind].includes(last.kind)) return { ok: false, error: "That punch does not match the current shift status." };
        if (!last && kind !== "CLOCK_IN") return { ok: false, error: "Clock in before recording a break or clock out." };
        set((state) => ({ punches: [{ id: `punch-${Date.now()}`, employeeId, kind, at: new Date().toISOString() }, ...state.punches] }));
        return { ok: true };
      },
      setRoster: (employeeId, day, value) => set((state) => ({ roster: { ...state.roster, [`${employeeId}:${day}`]: value } })),
      approvePay: (employeeId, employeeName, amount, approvedBy) => {
        if (!Number.isFinite(amount) || amount <= 0) return { ok: false, error: "Enter a payment amount greater than zero." };
        const period = new Date().toLocaleString("en-IN", { month: "long", year: "numeric" });
        const existing = get().payRecords.find((item) => item.employeeId === employeeId && item.period === period);
        if (existing) return { ok: false, error: "Pay has already been approved for this employee this month." };
        set((state) => ({ payRecords: [{ id: `pay-${Date.now()}`, employeeId, employeeName, period, amount: Math.round(amount), status: "APPROVED", approvedBy, approvedAt: nowLabel() }, ...state.payRecords] }));
        return { ok: true };
      },
      payApproved: (payId, paidBy) => {
        const row = get().payRecords.find((item) => item.id === payId);
        if (!row || row.status !== "APPROVED") return { ok: false, error: "This pay item is no longer awaiting payment." };
        const paidAt = nowLabel();
        set((state) => ({ payRecords: state.payRecords.map((item) => item.id === payId ? { ...item, status: "PAID", paidBy, paidAt, payslipId: `SLIP-${Date.now().toString().slice(-6)}` } : item) }));
        return { ok: true };
      },
      giveAdvance: (employeeId, employeeName, amount, givenBy) => {
        if (!Number.isFinite(amount) || amount <= 0) return { ok: false, error: "Enter an advance amount greater than zero." };
        set((state) => ({ advances: [{ id: `advance-${Date.now()}`, employeeId, employeeName, amount: Math.round(amount), remaining: Math.round(amount), createdAt: nowLabel(), givenBy }, ...state.advances] }));
        return { ok: true };
      },
    }),
    { name: "poker-club-staff-workflow-v1" }
  )
);

export function getStaffWorkdayKey(offset: number) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function getStaffWorkdayToday() {
  return todayKey();
}
