import * as React from "react";
import { cn } from "@/lib/utils";

function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-md bg-hover/80 dark:bg-[#222028]",
        className
      )}
      {...props}
    />
  );
}

// Client Card Skeleton (matches the Index & ClientManagement cards)
export function ClientCardSkeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "bg-white dark:bg-[#17161D] rounded-card border border-hairline dark:border-[#2D2B35] p-5 shadow-level1 space-y-4 animate-pulse select-none",
        className
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-2 flex-1">
          <Skeleton className="h-4.5 w-3/4 rounded-md" />
          <Skeleton className="h-3 w-1/3 rounded" />
        </div>
        <Skeleton className="w-7 h-7 rounded-full shrink-0" />
      </div>
      <div className="flex gap-1 py-1">
        {Array.from({ length: 8 }).map((_, s) => (
          <Skeleton key={s} className="w-2.5 h-2.5 rounded-full" />
        ))}
      </div>
      <div className="space-y-2 pt-1">
        <Skeleton className="h-9 w-full rounded-field" />
        <Skeleton className="h-9 w-full rounded-field" />
      </div>
    </div>
  );
}

export function ClientCardSkeletonGrid({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
      {Array.from({ length: count }).map((_, i) => (
        <ClientCardSkeleton key={i} />
      ))}
    </div>
  );
}

// Page Header Skeleton (used across all management views)
export function PageHeaderSkeleton() {
  return (
    <div className="bg-white dark:bg-[#17161D] rounded-card border border-hairline dark:border-[#2D2B35] p-6 sm:p-8 shadow-level1 mb-8 flex flex-col md:flex-row md:items-center justify-between gap-6 animate-pulse select-none">
      <div className="space-y-2.5 flex-1 max-w-xl">
        <div className="flex items-center gap-2">
          <Skeleton className="w-2 h-2 rounded-full" />
          <Skeleton className="h-3 w-28 rounded" />
        </div>
        <Skeleton className="h-7 w-3/4 rounded-lg" />
        <Skeleton className="h-4 w-full rounded" />
        <div className="flex gap-2 pt-1">
          <Skeleton className="h-6 w-24 rounded-full" />
          <Skeleton className="h-6 w-20 rounded-full" />
          <Skeleton className="h-6 w-20 rounded-full" />
        </div>
      </div>
      <div className="flex items-center gap-2.5 shrink-0">
        <Skeleton className="h-10 w-24 rounded-full" />
        <Skeleton className="h-10 w-28 rounded-full" />
      </div>
    </div>
  );
}

// Table Skeleton (for logs, activities, and users)
export function TableSkeleton({ rows = 5, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <div className="w-full bg-white dark:bg-[#17161D] rounded-card border border-hairline dark:border-[#2D2B35] overflow-hidden animate-pulse select-none">
      <div className="p-4 border-b border-hairline dark:border-[#2D2B35] flex items-center justify-between gap-4">
        <Skeleton className="h-4 w-32 rounded" />
        <Skeleton className="h-8 w-24 rounded-full" />
      </div>
      <div className="divide-y divide-hairline dark:divide-[#2D2B35]">
        <div className="p-4 flex items-center justify-between gap-4 bg-hover/50 dark:bg-[#1A1922]">
          {Array.from({ length: cols }).map((_, c) => (
            <Skeleton key={c} className="h-3.5 flex-1 max-w-[120px] rounded" />
          ))}
        </div>
        {Array.from({ length: rows }).map((_, r) => (
          <div key={r} className="p-4 flex items-center justify-between gap-4">
            {Array.from({ length: cols }).map((_, c) => (
              <Skeleton
                key={c}
                className={cn("h-4 flex-1 rounded", c === 0 ? "max-w-[160px]" : "max-w-[100px]")}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

// List Items Skeleton (for POD items, meetings, and activity lists)
export function ListSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div className="space-y-2.5 animate-pulse select-none">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="p-3.5 rounded-field border border-hairline dark:border-[#2D2B35] bg-white dark:bg-[#17161D] flex items-center justify-between gap-4"
        >
          <div className="space-y-1.5 flex-1">
            <Skeleton className="h-4 w-1/3 rounded" />
            <Skeleton className="h-3 w-1/4 rounded" />
          </div>
          <Skeleton className="w-8 h-8 rounded-full shrink-0" />
        </div>
      ))}
    </div>
  );
}

// Full Dashboard Page Skeleton (replaces full-screen spinner on /dashboard/:clientId)
export function DashboardPageSkeleton() {
  return (
    <div className="min-h-screen app-bg flex flex-col animate-pulse select-none">
      {/* Top Client Header Bar Skeleton */}
      <div className="sticky top-0 z-30 bg-white/95 dark:bg-[#17161D]/95 backdrop-blur-md border-b border-hairline dark:border-[#2D2B35] py-3">
        <div className="w-full px-4 sm:px-8 flex items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <Skeleton className="w-9 h-9 rounded-full" />
            <Skeleton className="h-9 w-48 rounded-full" />
            <Skeleton className="h-6 w-32 rounded-full hidden md:block" />
          </div>
          <div className="flex items-center gap-3">
            <Skeleton className="h-9 w-28 rounded-full hidden sm:block" />
            <Skeleton className="h-9 w-9 rounded-full" />
          </div>
        </div>
      </div>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Banner */}
        <div className="bg-white dark:bg-[#17161D] rounded-card border border-hairline dark:border-[#2D2B35] p-6 shadow-level1 flex items-center justify-between">
          <div className="space-y-2 flex-1">
            <Skeleton className="h-3 w-32 rounded" />
            <Skeleton className="h-7 w-64 rounded-md" />
            <Skeleton className="h-4 w-40 rounded-full" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-9 w-28 rounded-full" />
            <Skeleton className="h-9 w-24 rounded-full" />
          </div>
        </div>

        {/* Tab Pills */}
        <div className="flex gap-2 border-b border-hairline dark:border-[#2D2B35] pb-4">
          <Skeleton className="h-10 w-32 rounded-full" />
          <Skeleton className="h-10 w-28 rounded-full" />
          <Skeleton className="h-10 w-28 rounded-full" />
        </div>

        {/* Month Selector Bar */}
        <div className="flex justify-between items-center">
          <Skeleton className="h-10 w-44 rounded-full" />
          <Skeleton className="h-9 w-28 rounded-full" />
        </div>

        {/* 8 Metric KPI Cards Skeleton */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="bg-white dark:bg-[#17161D] rounded-card border border-hairline dark:border-[#2D2B35] p-5 shadow-level1 space-y-3"
            >
              <div className="flex justify-between items-center">
                <Skeleton className="h-3 w-20 rounded" />
                <Skeleton className="w-7 h-7 rounded-full" />
              </div>
              <Skeleton className="h-8 w-28 rounded-md" />
              <Skeleton className="h-2 w-full rounded" />
            </div>
          ))}
        </div>

        {/* Platform Breakdown 2-Col Cards Skeleton */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-[#17161D] rounded-card border border-hairline dark:border-[#2D2B35] p-6 shadow-level1 space-y-4">
            <div className="flex justify-between items-center">
              <Skeleton className="h-5 w-32 rounded" />
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
            <Skeleton className="h-3 w-full rounded" />
            <div className="grid grid-cols-3 gap-4 pt-2">
              <Skeleton className="h-12 rounded" />
              <Skeleton className="h-12 rounded" />
              <Skeleton className="h-12 rounded" />
            </div>
          </div>
          <div className="bg-white dark:bg-[#17161D] rounded-card border border-hairline dark:border-[#2D2B35] p-6 shadow-level1 space-y-4">
            <div className="flex justify-between items-center">
              <Skeleton className="h-5 w-32 rounded" />
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
            <Skeleton className="h-3 w-full rounded" />
            <div className="grid grid-cols-3 gap-4 pt-2">
              <Skeleton className="h-12 rounded" />
              <Skeleton className="h-12 rounded" />
              <Skeleton className="h-12 rounded" />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

export { Skeleton };
