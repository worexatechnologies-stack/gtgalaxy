"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { QUICK_SEARCH_ITEMS } from "@/mock-data";
import { canAccessRoute } from "@/lib/roles";
import { useDebounce, useKeyboardShortcut } from "@/hooks";
import { useAuthStore, useLayoutStore } from "@/store";
import { cn } from "@/utils";

export function GlobalSearch() {
  const router = useRouter();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const containerRef = React.useRef<HTMLDivElement>(null);

  const user = useAuthStore((s) => s.user);
  const query = useLayoutStore((s) => s.globalSearchQuery);
  const setQuery = useLayoutStore((s) => s.setGlobalSearchQuery);
  const [open, setOpen] = React.useState(false);

  const debouncedQuery = useDebounce(query.trim().toLowerCase(), 120);

  useKeyboardShortcut(
    "k",
    (e) => {
      e.preventDefault();
      inputRef.current?.focus();
      setOpen(true);
    },
    { metaOrCtrl: true }
  );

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

  const authorizedItems = React.useMemo(() => {
    if (!user) return [];
    return QUICK_SEARCH_ITEMS.filter((item) =>
      canAccessRoute(user.role, item.href)
    );
  }, [user]);

  const results = React.useMemo(() => {
    if (!debouncedQuery) {
      return authorizedItems.slice(0, 6);
    }
    return authorizedItems
      .filter(
        (item) =>
          item.title.toLowerCase().includes(debouncedQuery) ||
          item.subtitle.toLowerCase().includes(debouncedQuery) ||
          item.category.toLowerCase().includes(debouncedQuery)
      )
      .slice(0, 8);
  }, [authorizedItems, debouncedQuery]);

  const handleSelect = (href: string) => {
    setOpen(false);
    setQuery("");
    router.push(href);
  };

  return (
    <div ref={containerRef} className="relative w-36 sm:w-52 lg:w-64">
      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#6B7280]" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder="Search modules..."
          aria-label="Global search"
          className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] pl-8 pr-12 text-xs text-[#111827] placeholder:text-[#6B7280] transition-colors focus:border-[#C9687A] focus:bg-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#C9687A]/20"
        />

        {query ? (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="Clear search"
            className="absolute right-2.5 rounded p-0.5 text-[#6B7280] hover:text-[#111827] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : (
          <kbd className="pointer-events-none absolute right-2.5 hidden sm:inline-flex items-center rounded border border-[#E5E7EB] bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#6B7280]">
            Ctrl K
          </kbd>
        )}
      </div>

      {open && (
        <div className="absolute left-0 right-0 top-full z-40 mt-1.5 overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-[0_14px_34px_-10px_rgba(15,23,42,0.18)]">
          <div className="border-b border-[#E5E7EB] bg-[#FDF2F4]/60 px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#A84D5F]">
            {debouncedQuery ? "Search Results" : "Authorized Quick Jump"}
          </div>

          {results.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-[#4B5563]">
              No matching authorized items found.
            </div>
          ) : (
            <ul className="max-h-72 divide-y divide-[#E5E7EB]/60 overflow-y-auto">
              {results.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => handleSelect(item.href)}
                    className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-[#FDF2F4]/50 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-[#111827]">
                        {item.title}
                      </p>
                      <p className="truncate text-[11px] text-[#4B5563]">
                        {item.subtitle}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-medium border",
                        item.category === "Table"
                          ? "border-[#F0B8C2] bg-[#FDF2F4] text-[#A84D5F]"
                          : item.category === "Player"
                            ? "border-[#F0B8C2] bg-[#FDF2F4] text-[#A84D5F]"
                            : "border-[#E5E7EB] bg-[#F8FAFC] text-[#4B5563]"
                      )}
                    >
                      {item.category}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
