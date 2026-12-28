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
          className="flex h-9 max-w-[230px] items-center gap-2 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-2 text-left transition-colors hover:bg-[#FDF2F4] cursor-pointer"
        >
          <div className="flex h-6.5 w-6.5 shrink-0 items-center justify-center rounded-md bg-[#C9687A] text-[11px] font-semibold text-white">
            {user.avatarInitials}
          </div>
          <div className="hidden min-w-0 items-center gap-1.5 sm:flex">
            <span className="truncate text-xs font-semibold text-[#111827] max-w-[105px]">
              {user.name}
            </span>
            <span className="hidden shrink-0 whitespace-nowrap rounded border border-[#F6D8DD] bg-[#FDF2F4] px-1.5 py-0.5 text-[10px] font-semibold text-[#A84D5F] lg:inline-flex">
              {roleConfig.label}
            </span>
          </div>
          <ChevronDown className="hidden h-3.5 w-3.5 shrink-0 text-[#6B7280] sm:block" />
        </button>

        {open && (
          <div className="absolute right-0 top-full z-40 mt-2 w-72 overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-[0_14px_34px_-10px_rgba(15,23,42,0.18)]">
            <div className="border-b border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-[#111827] truncate">
                  {user.name}
                </p>
                <StatusBadge
                  label={roleConfig.label}
                  variant={roleConfig.badgeVariant}
                  dot={false}
                />
              </div>
              <p className="mt-0.5 text-xs text-[#4B5563] truncate">
                {user.email} ·{" "}
                <span className="font-mono text-[#111827]">
                  {user.employeeId}
                </span>
              </p>
              <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[#4B5563]">
                <UserCheck className="h-3.5 w-3.5 text-[#A84D5F] shrink-0" />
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
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[#111827] transition-colors hover:bg-[#FDF2F4] hover:text-[#A84D5F] cursor-pointer"
              >
                <User className="h-4 w-4 text-[#C9687A]" />
                <span>Profile & Role Permissions</span>
              </button>

              <Link
                href="/"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[#111827] transition-colors hover:bg-[#FDF2F4] hover:text-[#A84D5F]"
              >
                <Home className="h-4 w-4 text-[#C9687A]" />
                <span>Club Home Page</span>
              </Link>

              {canViewEmployees && (
                <Link
                  href="/employees"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[#111827] transition-colors hover:bg-[#FDF2F4] hover:text-[#A84D5F]"
                >
                  <Shield className="h-4 w-4 text-[#C9687A]" />
                  <span>Staff Permissions</span>
                </Link>
              )}

              {canViewSettings && (
                <Link
                  href="/settings"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[#111827] transition-colors hover:bg-[#FDF2F4] hover:text-[#A84D5F]"
                >
                  <Settings className="h-4 w-4 text-[#C9687A]" />
                  <span>Club Settings</span>
                </Link>
              )}
            </div>

            <div className="border-t border-[#E5E7EB] p-1.5 text-xs">
              <button
                type="button"
                onClick={handleLogout}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[#A94452] transition-colors hover:bg-[#FEF2F2] cursor-pointer"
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
