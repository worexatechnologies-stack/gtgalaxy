"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Home } from "lucide-react";
import { getNavItemByPathname } from "@/lib/navigation";
import { getDefaultRouteForRole } from "@/lib/roles";
import { useAuthStore } from "@/store";

export function Breadcrumbs() {
  const pathname = usePathname();
  const user = useAuthStore((s) => s.user);
  const current = getNavItemByPathname(pathname);
  const homeHref = user ? getDefaultRouteForRole(user.role) : "/";

  const subSegment = React.useMemo(() => {
    if (current.href === "/" || pathname === current.href) return null;
    const remainder = pathname.slice(current.href.length).replace(/^\/+/, "");
    return remainder ? decodeURIComponent(remainder) : null;
  }, [current.href, pathname]);

  return (
    <nav
      aria-label="Breadcrumb"
      className="hidden md:flex items-center gap-1.5 text-xs text-[#806C6D] min-w-0"
    >
      <Link
        href={homeHref}
        className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[#806C6D] hover:bg-[#F5EBDD] hover:text-[#92505B] transition-colors"
      >
        <Home className="h-3.5 w-3.5" />
        <span className="font-medium">Club</span>
      </Link>

      <ChevronRight className="h-3.5 w-3.5 text-[#D9A0A8] shrink-0" />

      <span className="text-[#A18B8C] truncate hidden 2xl:inline">
        {current.section}
      </span>

      <ChevronRight className="h-3.5 w-3.5 text-[#D9A0A8] shrink-0 hidden 2xl:inline" />

      {subSegment ? (
        <>
          <Link
            href={current.href}
            className="text-[#806C6D] hover:text-[#92505B] transition-colors truncate"
          >
            {current.label}
          </Link>
          <ChevronRight className="h-3.5 w-3.5 text-[#D9A0A8] shrink-0" />
          <span className="font-semibold text-[#49363A] font-mono truncate">
            {subSegment}
          </span>
        </>
      ) : (
        <span className="font-semibold text-[#49363A] truncate">
          {current.label}
        </span>
      )}
    </nav>
  );
}
