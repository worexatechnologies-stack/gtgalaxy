"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  Home,
  LogOut,
  Settings,
  Shield,
  User,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/ui";
import { ProfileModal } from "@/features/auth";
import { canAccessRoute, getRoleConfig } from "@/lib/roles";
import { useAuthStore } from "@/store";

export function UserMenu() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);

  const [open, setOpen] = React.useState(false);
  const [profileOpen, setProfileOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  if (!user) return null;

  const roleConfig = getRoleConfig(user.role);
  const canViewEmployees = canAccessRoute(user.role, "/employees");
  const canViewSettings = canAccessRoute(user.role, "/settings");

  const handleLogout = async () => {
    setOpen(false);
    const result = await logout();
    if (!result.success) {
      toast.error(result.error ?? "Sign out failed.");
      return;
    }
    toast.success("Signed out of terminal session.");
    router.replace("/login?tab=staff");
  };

  return (
    <>
      <div ref={containerRef} className="relative shrink-0">
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-label="User profile menu"
          className="flex h-9 max-w-[230px] items-center gap-2 rounded-lg border border-[#E8D5CF] bg-[#FFF8F0] px-2 text-left transition-colors hover:bg-[#F5EBDD] cursor-pointer"
        >
          <div className="flex h-6.5 w-6.5 shrink-0 items-center justify-center rounded-md bg-[#B76E79] text-[11px] font-semibold text-white">
            {user.avatarInitials}
          </div>
          <div className="hidden min-w-0 items-center gap-1.5 sm:flex">
            <span className="truncate text-xs font-semibold text-[#49363A] max-w-[105px]">
              {user.name}
            </span>
            <span className="hidden shrink-0 whitespace-nowrap rounded border border-[#E8C6BE] bg-[#F5EBDD] px-1.5 py-0.5 text-[10px] font-semibold text-[#92505B] lg:inline-flex">
              {roleConfig.label}
            </span>
          </div>
          <ChevronDown className="hidden h-3.5 w-3.5 shrink-0 text-[#A18B8C] sm:block" />
        </button>

        {open && (
          <div className="absolute right-0 top-full z-40 mt-2 w-72 overflow-hidden rounded-xl border border-[#E8D5CF] bg-[#FFFCF8] shadow-[0_14px_34px_-10px_rgba(146,80,91,0.18)]">
            <div className="border-b border-[#E8D5CF] bg-[#FFF8F0] px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-[#49363A] truncate">
                  {user.name}
                </p>
                <StatusBadge
                  label={roleConfig.label}
                  variant={roleConfig.badgeVariant}
                  dot={false}
                />
              </div>
              <p className="mt-0.5 text-xs text-[#806C6D] truncate">
                {user.email} ·{" "}
                <span className="font-mono text-[#49363A]">
                  {user.employeeId}
                </span>
              </p>
              <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[#806C6D]">
                <UserCheck className="h-3.5 w-3.5 text-[#92505B] shrink-0" />
                <span className="truncate">{user.shift}</span>
              </p>
            </div>

            <div className="p-1.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setProfileOpen(true);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[#49363A] transition-colors hover:bg-[#F5EBDD] hover:text-[#92505B] cursor-pointer"
              >
                <User className="h-4 w-4 text-[#B76E79]" />
                <span>Profile & Role Permissions</span>
              </button>

              <Link
                href="/"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[#49363A] transition-colors hover:bg-[#F5EBDD] hover:text-[#92505B]"
              >
                <Home className="h-4 w-4 text-[#B76E79]" />
                <span>Club Home Page</span>
              </Link>

              {canViewEmployees && (
                <Link
                  href="/employees"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[#49363A] transition-colors hover:bg-[#F5EBDD] hover:text-[#92505B]"
                >
                  <Shield className="h-4 w-4 text-[#B76E79]" />
                  <span>Staff Permissions</span>
                </Link>
              )}

              {canViewSettings && (
                <Link
                  href="/settings"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[#49363A] transition-colors hover:bg-[#F5EBDD] hover:text-[#92505B]"
                >
                  <Settings className="h-4 w-4 text-[#B76E79]" />
                  <span>Club Settings</span>
                </Link>
              )}
            </div>

            <div className="border-t border-[#E8D5CF] p-1.5 text-xs">
              <button
                type="button"
                onClick={handleLogout}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[#A94452] transition-colors hover:bg-[#FDF2F3] cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign Out & Switch Role</span>
              </button>
            </div>
          </div>
        )}
      </div>

      <ProfileModal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        user={user}
        onLogout={handleLogout}
      />
    </>
  );
}
