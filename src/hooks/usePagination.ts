"use client";

import * as React from "react";

export interface UsePaginationOptions {
  initialPage?: number;
  initialPageSize?: number;
  /** Whenever this key changes (e.g. search/filter/date), page resets to 1. */
  resetKey?: unknown;
}

export interface PaginationResult<T> {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
  pageItems: T[];
  setPage: React.Dispatch<React.SetStateAction<number>>;
  setPageSize: (nextSize: number) => void;
  resetPage: () => void;
}

export function paginateItems<T>(
  items: readonly T[],
  page: number,
  pageSize: number
): {
  safePage: number;
  totalItems: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
  pageItems: T[];
} {
  const safeSize = Math.max(1, Math.floor(pageSize || 10));
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const safePage = Math.max(1, Math.min(Math.floor(page || 1), totalPages));
  const startIndex = (safePage - 1) * safeSize;
  const endIndex = Math.min(startIndex + safeSize, totalItems);
  return {
    safePage,
    totalItems,
    totalPages,
    startIndex,
    endIndex,
    pageItems: items.slice(startIndex, endIndex),
  };
}

export function usePagination<T>(
  items: readonly T[],
  options: UsePaginationOptions = {}
): PaginationResult<T> {
  const { initialPage = 1, initialPageSize = 10, resetKey } = options;
  const [page, setPage] = React.useState(initialPage);
  const [pageSize, setPageSizeState] = React.useState(initialPageSize);
  const prevResetRef = React.useRef(resetKey);

  React.useEffect(() => {
    if (!Object.is(prevResetRef.current, resetKey)) {
      prevResetRef.current = resetKey;
      setPage(1);
    }
  }, [resetKey]);

  const computed = React.useMemo(
    () => paginateItems(items, page, pageSize),
    [items, page, pageSize]
  );

  React.useEffect(() => {
    if (page !== computed.safePage) {
      setPage(computed.safePage);
    }
  }, [page, computed.safePage]);

  const setPageSize = React.useCallback((nextSize: number) => {
    setPageSizeState(Math.max(1, Math.floor(nextSize || 10)));
    setPage(1);
  }, []);

  const resetPage = React.useCallback(() => setPage(1), []);

  return {
    page: computed.safePage,
    pageSize,
    totalItems: computed.totalItems,
    totalPages: computed.totalPages,
    startIndex: computed.startIndex,
    endIndex: computed.endIndex,
    pageItems: computed.pageItems,
    setPage,
    setPageSize,
    resetPage,
  };
}
