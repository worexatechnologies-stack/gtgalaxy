"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Layers, ShieldCheck } from "lucide-react";
import {
  Button,
  Card,
  CardContent,
  EmptyState,
  PageHeader,
  StatusBadge,
  SummaryCard,
} from "@/components/ui";
import { NAV_ITEMS, getNavItemByPathname } from "@/lib/navigation";
import {
  canAccessRoute,
  getDefaultRouteForRole,
  getRoleConfig,
} from "@/lib/roles";
import { useAuthStore } from "@/store";
import { NavIcon } from "./NavIcon";

export interface ModulePlaceholderProps {
  routePath: string;
  plannedCapabilities: string[];
}

export function ModulePlaceholder({
  routePath,
  plannedCapabilities,
}: ModulePlaceholderProps) {
  const user = useAuthStore((s) => s.user);
  const navItem = getNavItemByPathname(routePath);

  const roleConfig = user ? getRoleConfig(user.role) : null;
  const roleDefaultRoute = user ? getDefaultRouteForRole(user.role) : "/";
  const isRoleHome = routePath === roleDefaultRoute;

  const permittedSiblingModules = React.useMemo(() => {
    if (!user) return [];
    return NAV_ITEMS.filter(
      (item) => item.href !== routePath && canAccessRoute(user.role, item.href)
    );
  }, [user, routePath]);

  const breadcrumbs = isRoleHome
    ? [{ label: roleConfig?.label ?? "Workspace" }, { label: navItem.label }]
    : [
        { label: roleConfig?.label ?? "Dashboard", href: roleDefaultRoute },
        { label: navItem.section },
        { label: navItem.label },
      ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={
          isRoleHome && roleConfig
            ? `${roleConfig.label} Dashboard · ${navItem.label}`
            : navItem.label
        }
        description={navItem.description}
        breadcrumbs={breadcrumbs}
        badge={
          <StatusBadge
            label={isRoleHome ? `${roleConfig?.label ?? "Role"} Home` : "Shell Ready"}
            variant="gold"
          />
        }
        actions={
          !isRoleHome ? (
            <Link href={roleDefaultRoute}>
              <Button variant="outline" size="sm">
                Back to My Dashboard
              </Button>
            </Link>
          ) : undefined
        }
      />

      {isRoleHome && user && roleConfig && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <SummaryCard
            title="Active Operator"
            value={user.name}
            subtitle={`${user.employeeId} · ${user.shift}`}
            icon={<ShieldCheck className="h-4.5 w-4.5" />}
            accent="navy"
          />
          <SummaryCard
            title="Assigned Role"
            value={roleConfig.label}
            subtitle={roleConfig.permissionsSummary}
            icon={<NavIcon name={navItem.iconName} className="h-4.5 w-4.5" />}
            accent="gold"
          />
          <SummaryCard
            title="Authorized Modules"
            value={permittedSiblingModules.length + 1}
            subtitle="Role-scoped sidebar & route guard active"
            icon={<Layers className="h-4.5 w-4.5" />}
            accent="navy"
          />
        </div>
      )}

      <EmptyState
        icon={
          <NavIcon name={navItem.iconName} className="h-5 w-5 text-[#A84D5F]" />
        }
        title={`${navItem.label} Module Shell Ready`}
        description={
          isRoleHome
            ? "You are signed into your role-specific dashboard. Full operational workflows for this module will be implemented in the next phase."
            : "The navigation route, role protection, page header, and layout shell are configured for this module."
        }
        action={
          !isRoleHome ? (
            <Link href={roleDefaultRoute}>
              <Button
                variant="primary"
                size="sm"
                rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
              >
                Return to Role Dashboard
              </Button>
            </Link>
          ) : permittedSiblingModules.length > 0 ? (
            <Link href={permittedSiblingModules[0].href}>
              <Button
                variant="primary"
                size="sm"
                rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
              >
                Open {permittedSiblingModules[0].label}
              </Button>
            </Link>
          ) : undefined
        }
      />

      {permittedSiblingModules.length > 0 && isRoleHome && (
        <Card>
          <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-[#111827]">
                Quick Access · Authorized Modules
              </p>
              <p className="text-xs text-[#4B5563]">
                Additional modules unlocked for {roleConfig?.label}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {permittedSiblingModules.slice(0, 6).map((item) => (
                <Link key={item.id} href={item.href}>
                  <Button variant="outline" size="sm">
                    {item.label}
                  </Button>
                </Link>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] text-[#A84D5F]">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[#111827]">
                Planned Module Scope
              </p>
              <p className="text-xs text-[#4B5563]">
                Prepared under the{" "}
                <code className="font-mono text-[#A84D5F]">src/features/</code>{" "}
                architecture.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {plannedCapabilities.map((cap) => (
              <StatusBadge key={cap} label={cap} variant="neutral" dot={false} />
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
