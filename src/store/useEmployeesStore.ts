"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { EmployeeRecord, EmployeeStatus, UserRole } from "@/types";
import { INITIAL_EMPLOYEES } from "@/mock-data";

export interface AddEmployeeInput {
  name: string;
  email: string;
  mobile: string;
  role: UserRole;
  shift: string;
  performedBy: string;
}

export interface UpdateEmployeeInput {
  name: string;
  email: string;
  mobile: string;
  role: UserRole;
  shift: string;
  performedBy: string;
}

interface EmployeesState {
  employees: EmployeeRecord[];
  hasHydrated: boolean;
  setHasHydrated: (hydrated: boolean) => void;
  addEmployee: (input: AddEmployeeInput) => EmployeeRecord;
  updateEmployee: (
    employeeId: string,
    input: UpdateEmployeeInput
  ) => EmployeeRecord | null;
  assignEmployeeRole: (
    employeeId: string,
    role: UserRole,
    performedBy: string
  ) => void;
  toggleEmployeeStatus: (
    employeeId: string,
    nextStatus: EmployeeStatus,
    performedBy: string
  ) => void;
  resetDemoEmployees: () => void;
}

function nowDisplay(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

function nextEmployeeId(list: EmployeeRecord[]): string {
  const maxNum = list.reduce((max, e) => {
    const match = /EMP-(\d+)/.exec(e.employeeId);
    const num = match ? Number.parseInt(match[1], 10) : 500;
    return Number.isFinite(num) && num > max ? num : max;
  }, 500);
  return `EMP-${maxNum + 1}`;
}

export const useEmployeesStore = create<EmployeesState>()(
  persist(
    (set, get) => ({
      employees: INITIAL_EMPLOYEES,
      hasHydrated: false,
      setHasHydrated: (hydrated) => set({ hasHydrated: hydrated }),

      addEmployee: (input) => {
        const employeeId = nextEmployeeId(get().employees);
        const timestamp = nowDisplay();
        const record: EmployeeRecord = {
          id: `emp-${Date.now()}`,
          employeeId,
          name: input.name.trim(),
          email: input.email.trim(),
          mobile: input.mobile.trim(),
          role: input.role,
          shift: input.shift.trim(),
          status: "ACTIVE",
          joinedDate: timestamp.slice(0, 10),
          activityHistory: [
            {
              id: `ea-${Date.now()}`,
              action: "Employee Created",
              timestamp,
              performedBy: input.performedBy,
              details: `Assigned role ${input.role} on ${input.shift.trim()}.`,
            },
          ],
        };

        set((state) => ({ employees: [record, ...state.employees] }));
        return record;
      },

      updateEmployee: (employeeId, input) => {
        let updated: EmployeeRecord | null = null;
        const timestamp = nowDisplay();

        set((state) => ({
          employees: state.employees.map((e) => {
            if (e.employeeId !== employeeId && e.id !== employeeId) return e;
            const roleChanged = e.role !== input.role;
            updated = {
              ...e,
              name: input.name.trim(),
              email: input.email.trim(),
              mobile: input.mobile.trim(),
              role: input.role,
              shift: input.shift.trim(),
              activityHistory: [
                {
                  id: `ea-${Date.now()}`,
                  action: roleChanged
                    ? `Profile & Role Updated (${input.role})`
                    : "Employee Profile Updated",
                  timestamp,
                  performedBy: input.performedBy,
                },
                ...e.activityHistory,
              ],
            };
            return updated;
          }),
        }));

        return updated;
      },

      assignEmployeeRole: (employeeId, role, performedBy) => {
        const timestamp = nowDisplay();
        set((state) => ({
          employees: state.employees.map((e) =>
            e.employeeId === employeeId || e.id === employeeId
              ? {
                  ...e,
                  role,
                  activityHistory: [
                    {
                      id: `ea-${Date.now()}`,
                      action: `Role Assigned: ${role}`,
                      timestamp,
                      performedBy,
                    },
                    ...e.activityHistory,
                  ],
                }
              : e
          ),
        }));
      },

      toggleEmployeeStatus: (employeeId, nextStatus, performedBy) => {
        const timestamp = nowDisplay();
        set((state) => ({
          employees: state.employees.map((e) =>
            e.employeeId === employeeId || e.id === employeeId
              ? {
                  ...e,
                  status: nextStatus,
                  activityHistory: [
                    {
                      id: `ea-${Date.now()}`,
                      action:
                        nextStatus === "ACTIVE"
                          ? "Employee Activated"
                          : "Employee Deactivated",
                      timestamp,
                      performedBy,
                    },
                    ...e.activityHistory,
                  ],
                }
              : e
          ),
        }));
      },

      resetDemoEmployees: () => set({ employees: INITIAL_EMPLOYEES }),
    }),
    {
      name: "poker-club-employees-storage",
      version: 2,
      migrate: () => ({ employees: [] }),
      partialize: (state) => ({
        employees: state.employees,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);
