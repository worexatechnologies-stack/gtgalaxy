"use client";

import * as React from "react";
import Link from "next/link";
import { Clock, LogOut, Mail, ShieldCheck } from "lucide-react";
import { Button, Modal, StatusBadge } from "@/components/ui";
import { NAV_ITEMS } from "@/lib/navigation";
import { canAccessRoute, getRoleConfig } from "@/lib/roles";
import type { AuthUser } from "@/types";

export interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  user: AuthUser;
  onLogout: () => void;
}

export function ProfileModal({
  open,
  onClose,
  user,
  onLogout,
}: ProfileModalProps) {
  const roleConfig = getRoleConfig(user.role);
  const permittedItems = NAV_ITEMS.filter((item) =>
    canAccessRoute(user.role, item.href)
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Staff Profile & Permissions"
      description="Current authenticated club session."
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button
            variant="danger"
            leftIcon={<LogOut className="h-4 w-4" />}
            onClick={() => {
              onClose();
              onLogout();
            }}
          >
            Sign Out
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-4 rounded-xl border border-[#E8D5CF] bg-[#FFF8F0] p-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#B76E79] text-sm font-semibold text-white">
              {user.avatarInitials}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-[#49363A]">
                  {user.name}
                </p>
                <StatusBadge
                  label={roleConfig.label}
                  variant={roleConfig.badgeVariant}
                />
              </div>
              <p className="mt-0.5 font-mono text-xs text-[#806C6D]">
                {user.employeeId}
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
          <div className="rounded-lg border border-[#E8D5CF] bg-[#FFF8F0] p-3">
            <p className="flex items-center gap-1.5 text-[#806C6D]">
              <Mail className="h-3.5 w-3.5 text-[#B76E79]" />
              Club Email
            </p>
            <p className="mt-1 font-medium text-[#49363A] truncate">
              {user.email}
            </p>
          </div>

          <div className="rounded-lg border border-[#E8D5CF] bg-[#FFF8F0] p-3">
            <p className="flex items-center gap-1.5 text-[#806C6D]">
              <Clock className="h-3.5 w-3.5 text-[#B76E79]" />
              Assigned Shift
            </p>
            <p className="mt-1 font-medium text-[#49363A]">{user.shift}</p>
          </div>
        </div>

        <div className="space-y-2">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#806C6D]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#B76E79]" />
            Authorized Modules ({permittedItems.length})
          </p>
          <div className="flex flex-wrap gap-2">
            {permittedItems.map((item) => (
              <Link
                key={item.id}
                href={item.href}
                onClick={onClose}
                className="rounded-lg border border-[#E8C6BE] bg-[#FFF8F0] px-2.5 py-1.5 text-xs font-medium text-[#49363A] transition-colors hover:border-[#B76E79] hover:bg-[#F5EBDD] hover:text-[#92505B]"
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}
