"use client";

import * as React from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { cn } from "@/utils";
import { EmptyState } from "./EmptyState";
import { TableSkeleton } from "./LoadingState";

export interface DataTableColumn<T> {
  key: string;
  header: React.ReactNode;
  align?: "left" | "center" | "right";
  width?: string;
  sortable?: boolean;
  sortValue?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
}

export interface DataTableProps<T> {
  data: T[];
  columns: DataTableColumn<T>[];
  keyExtractor: (row: T) => string;
  isLoading?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  onRowClick?: (row: T) => void;
  rowClassName?: (row: T) => string | undefined;
  sortKey?: string | null;
  sortDirection?: "asc" | "desc" | null;
  onSortChange?: (key: string, direction: "asc" | "desc" | null) => void;
  mobileView?: React.ReactNode;
  toolbar?: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}

type SortDirection = "asc" | "desc" | null;

export function DataTable<T>({
  data,
  columns,
  keyExtractor,
  isLoading = false,
  emptyTitle = "No records found",
  emptyDescription = "There are currently no items matching this view.",
  emptyAction,
  onRowClick,
  rowClassName,
  sortKey: controlledSortKey,
  sortDirection: controlledSortDirection,
  onSortChange,
  mobileView,
  toolbar,
  footer,
  className,
}: DataTableProps<T>) {
  const [internalSortKey, setInternalSortKey] = React.useState<string | null>(null);
  const [internalSortDirection, setInternalSortDirection] =
    React.useState<SortDirection>(null);

  const isControlledSort = typeof onSortChange === "function";
  const sortKey = isControlledSort ? (controlledSortKey ?? null) : internalSortKey;
  const sortDirection = isControlledSort
    ? (controlledSortDirection ?? null)
    : internalSortDirection;

  const handleSort = (column: DataTableColumn<T>) => {
    if (!column.sortable) return;

    let nextKey: string | null = column.key;
    let nextDirection: SortDirection = "asc";

    if (sortKey !== column.key) {
      nextKey = column.key;
      nextDirection = "asc";
    } else if (sortDirection === "asc") {
      nextDirection = "desc";
    } else if (sortDirection === "desc") {
      nextKey = isControlledSort ? column.key : null;
      nextDirection = isControlledSort ? "asc" : null;
    }

    if (isControlledSort) {
      onSortChange!(column.key, nextDirection);
      return;
    }

    setInternalSortKey(nextKey);
    setInternalSortDirection(nextDirection);
  };

  const sortedData = React.useMemo(() => {
    if (isControlledSort || !sortKey || !sortDirection) return data;

    const column = columns.find((c) => c.key === sortKey);
    if (!column) return data;

    return [...data].sort((a, b) => {
      const aVal = column.sortValue
        ? column.sortValue(a)
        : String((a as Record<string, unknown>)[sortKey] ?? "");
      const bVal = column.sortValue
        ? column.sortValue(b)
        : String((b as Record<string, unknown>)[sortKey] ?? "");

      if (typeof aVal === "number" && typeof bVal === "number") {
        return sortDirection === "asc" ? aVal - bVal : bVal - aVal;
      }

      const comparison = String(aVal).localeCompare(String(bVal));
      return sortDirection === "asc" ? comparison : -comparison;
    });
  }, [isControlledSort, data, columns, sortKey, sortDirection]);

  if (isLoading) {
    return <TableSkeleton rows={5} columns={Math.max(columns.length, 4)} />;
  }

  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-[0_6px_24px_-6px_rgba(15,23,42,0.10)]",
        className
      )}
    >
      {toolbar && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] bg-white px-4 py-3 sm:px-5 sm:py-3.5">
          {toolbar}
        </div>
      )}

      {sortedData.length === 0 ? (
        <div className="p-6">
          <EmptyState
            title={emptyTitle}
            description={emptyDescription}
            action={emptyAction}
            className="border-none py-10"
          />
        </div>
      ) : (
        <>
          {mobileView && <div className="md:hidden">{mobileView}</div>}

          <div className={cn("overflow-x-auto", mobileView && "hidden md:block")}>
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#FDF2F4]/70 text-xs font-semibold uppercase tracking-wider text-[#A84D5F]">
                  {columns.map((col) => {
                    const isSorted = sortKey === col.key;
                    return (
                      <th
                        key={col.key}
                        style={col.width ? { width: col.width } : undefined}
                        className={cn(
                          "px-3.5 py-3 whitespace-nowrap first:pl-4 last:pr-4",
                          col.align === "center" && "text-center",
                          col.align === "right" && "text-right"
                        )}
                      >
                        {col.sortable ? (
                          <button
                            type="button"
                            onClick={() => handleSort(col)}
                            className={cn(
                              "inline-flex items-center gap-1 font-semibold uppercase tracking-wider text-[#4B5563] hover:text-[#A84D5F] transition-colors cursor-pointer",
                              isSorted && "text-[#A84D5F]",
                              col.align === "right" && "flex-row-reverse"
                            )}
                          >
                            <span>{col.header}</span>
                            {isSorted && sortDirection === "asc" ? (
                              <ArrowUp className="h-3.5 w-3.5 text-[#C9687A]" />
                            ) : isSorted && sortDirection === "desc" ? (
                              <ArrowDown className="h-3.5 w-3.5 text-[#C9687A]" />
                            ) : (
                              <ArrowUpDown className="h-3 w-3 text-[#6B7280]" />
                            )}
                          </button>
                        ) : (
                          col.header
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>

              <tbody className="divide-y divide-[#E5E7EB]/70">
                {sortedData.map((row) => (
                  <tr
                    key={keyExtractor(row)}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={cn(
                      "transition-colors duration-100 even:bg-[#F8FAFC]/45",
                      onRowClick
                        ? "cursor-pointer hover:bg-[#FDF2F4]/60"
                        : "hover:bg-[#FDF2F4]/45",
                      rowClassName?.(row)
                    )}
                  >
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        className={cn(
                          "px-3.5 py-3 text-[#111827] align-middle first:pl-4 last:pr-4",
                          col.align === "center" && "text-center",
                          col.align === "right" && "text-right"
                        )}
                      >
                        {col.render(row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {footer && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E7EB] bg-white px-4 py-3 text-xs text-[#4B5563] sm:px-5">
          {footer}
        </div>
      )}
    </div>
  );
}
