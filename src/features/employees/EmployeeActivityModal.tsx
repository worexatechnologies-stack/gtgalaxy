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

      <div className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-3">
        <p className="flex items-center gap-1.5 font-semibold text-[#111827]">
          <Shield className="h-3.5 w-3.5 text-[#A84D5F]" />
          Role Permissions Scope
        </p>
        <p className="mt-1 text-[#4B5563]">
          {ROLE_DEFINITIONS[role].permissionsSummary}
        </p>
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-[#E5E7EB] pt-3">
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
        <div className="flex items-center justify-between rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/70 p-3.5">
          <div className="flex items-center gap-2.5">
            <UserCheck className="h-4 w-4 text-[#A84D5F]" />
            <div>
              <p className="font-semibold text-[#111827]">{employee.shift}</p>
              <p className="text-[#4B5563]">{employee.email}</p>
            </div>
          </div>
          <StatusBadge
            label={employee.status === "ACTIVE" ? "Active" : "Inactive"}
            variant={employee.status === "ACTIVE" ? "success" : "neutral"}
          />
        </div>

        <div className="space-y-2">
          <p className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[#4B5563]">
            <History className="h-3.5 w-3.5" /> Logged Actions (
            {employee.activityHistory.length})
          </p>

          {employee.activityHistory.length === 0 ? (
            <p className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-4 text-center text-[#4B5563]">
              No activity logged yet.
            </p>
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {employee.activityHistory.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start gap-2.5 rounded-lg border border-[#E5E7EB] p-3"
                >
                  <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6B7280]" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#111827]">
                        {item.action}
                      </span>
                      <span className="font-mono text-[10px] text-[#6B7280]">
                        {item.timestamp}
                      </span>
                    </div>
                    {item.details && (
                      <p className="mt-0.5 text-[#4B5563]">{item.details}</p>
                    )}
                    <p className="mt-0.5 text-[10px] text-[#6B7280]">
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
