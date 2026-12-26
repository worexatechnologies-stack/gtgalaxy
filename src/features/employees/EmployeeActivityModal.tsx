"use client";

import * as React from "react";
import { Clock, History, Shield, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { Button, Modal, Select, StatusBadge } from "@/components/ui";
import { ROLE_DEFINITIONS, ROLE_ORDER } from "@/lib/roles";
import { useAuthStore, useEmployeesStore } from "@/store";
import type { EmployeeRecord, UserRole } from "@/types";

function AssignRoleBody({
  employee,
  onClose,
}: {
  employee: EmployeeRecord;
  onClose: () => void;
}) {
  const user = useAuthStore((s) => s.user);
  const assignEmployeeRole = useEmployeesStore((s) => s.assignEmployeeRole);
  const [role, setRole] = React.useState<UserRole>(employee.role);

  const handleSave = () => {
    assignEmployeeRole(
      employee.employeeId,
      role,
      user?.name ?? "Super Admin"
    );
    toast.success(
      `Assigned ${ROLE_DEFINITIONS[role].label} role to ${employee.name}.`
    );
    onClose();
  };

  return (
    <div className="space-y-4 text-xs">
      <Select
        label="Select New Role"
        value={role}
        onChange={(e) => setRole(e.target.value as UserRole)}
        options={ROLE_ORDER.map((r) => ({
          value: r,
          label: ROLE_DEFINITIONS[r].label,
        }))}
      />

      <div className="rounded-lg border border-[#E8D5CF] bg-[#FFF8F0] p-3">
        <p className="flex items-center gap-1.5 font-semibold text-[#49363A]">
          <Shield className="h-3.5 w-3.5 text-[#92505B]" />
          Role Permissions Scope
        </p>
        <p className="mt-1 text-[#806C6D]">
          {ROLE_DEFINITIONS[role].permissionsSummary}
        </p>
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-[#E8D5CF] pt-3">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" onClick={handleSave}>
          Assign Role
        </Button>
      </div>
    </div>
  );
}

export function AssignRoleModal({
  open,
  onClose,
  employee,
}: {
  open: boolean;
  onClose: () => void;
  employee: EmployeeRecord | null;
}) {
  return (
    <Modal
      open={open && Boolean(employee)}
      onClose={onClose}
      title={employee ? `Assign Role · ${employee.name}` : "Assign Role"}
      description={
        employee
          ? `${employee.employeeId} · Current role: ${ROLE_DEFINITIONS[employee.role].label}`
          : undefined
      }
      size="sm"
    >
      {open && employee && (
        <AssignRoleBody
          key={`${employee.employeeId}-${employee.role}`}
          employee={employee}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}

export function EmployeeActivityModal({
  employee,
  onClose,
}: {
  employee: EmployeeRecord | null;
  onClose: () => void;
}) {
  if (!employee) return null;
  const roleMeta = ROLE_DEFINITIONS[employee.role];

  return (
    <Modal
      open={Boolean(employee)}
      onClose={onClose}
      title={`Activity History · ${employee.name}`}
      description={`${employee.employeeId} · ${roleMeta.label} · Joined ${employee.joinedDate}`}
      size="md"
      footer={
        <Button variant="primary" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="space-y-4 text-xs">
        <div className="flex items-center justify-between rounded-xl border border-[#E8D5CF] bg-[#FFF8F0]/70 p-3.5">
          <div className="flex items-center gap-2.5">
            <UserCheck className="h-4 w-4 text-[#92505B]" />
            <div>
              <p className="font-semibold text-[#49363A]">{employee.shift}</p>
              <p className="text-[#806C6D]">{employee.email}</p>
            </div>
          </div>
          <StatusBadge
            label={employee.status === "ACTIVE" ? "Active" : "Inactive"}
            variant={employee.status === "ACTIVE" ? "success" : "neutral"}
          />
        </div>

        <div className="space-y-2">
          <p className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[#806C6D]">
            <History className="h-3.5 w-3.5" /> Logged Actions (
            {employee.activityHistory.length})
          </p>

          {employee.activityHistory.length === 0 ? (
            <p className="rounded-lg border border-[#E8D5CF] bg-[#FFF8F0] p-4 text-center text-[#806C6D]">
              No activity logged yet.
            </p>
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {employee.activityHistory.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start gap-2.5 rounded-lg border border-[#E8D5CF] p-3"
                >
                  <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#A18B8C]" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#49363A]">
                        {item.action}
                      </span>
                      <span className="font-mono text-[10px] text-[#A18B8C]">
                        {item.timestamp}
                      </span>
                    </div>
                    {item.details && (
                      <p className="mt-0.5 text-[#806C6D]">{item.details}</p>
                    )}
                    <p className="mt-0.5 text-[10px] text-[#A18B8C]">
                      By {item.performedBy}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
