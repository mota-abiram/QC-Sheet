import React from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { AlertCircle, CheckCircle2, Clock } from "lucide-react";
import { useSyncStatus, SYNC_PLATFORM_LABELS, type SyncStatusConfig } from "@/hooks/useSyncStatus";
import { cn } from "@/lib/utils";

const STALE_THRESHOLD_MS = 48 * 60 * 60 * 1000; // 48h

function formatSyncError(msg: string | null): string {
  if (!msg) return "Last sync attempt failed";

  // If the error contains raw HTML (e.g. from Google 404 / 502 or web server)
  if (msg.includes("<!DOCTYPE") || msg.includes("<html") || msg.includes("<body")) {
    if (msg.includes("404")) {
      return "Google Ads API endpoint not found (API version v21 retired — updated to v26). Please re-sync.";
    }
    if (msg.includes("502") || msg.includes("503") || msg.includes("504")) {
      return "Google Ads service temporarily unavailable. Will retry on next sync.";
    }
    const clean = msg
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return clean.slice(0, 160) || "Sync request returned an unexpected HTML error page.";
  }

  if (msg.length > 200) {
    return msg.slice(0, 180) + "...";
  }

  return msg;
}

function formatRelative(iso: string): string {
  const hours = (Date.now() - new Date(iso).getTime()) / (1000 * 60 * 60);
  if (hours < 1) return "just now";
  if (hours < 24) return `${Math.round(hours)}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

interface SyncStatusBarProps {
  clientId: string | undefined;
  config: SyncStatusConfig;
}

export const SyncStatusBar = ({ clientId, config }: SyncStatusBarProps) => {
  const { entries, loading } = useSyncStatus(clientId, config);

  if (loading || entries.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {entries.map((entry) => {
        const isFailed = entry.status === "failed";
        const isStale = !isFailed && Date.now() - new Date(entry.syncedAt).getTime() > STALE_THRESHOLD_MS;

        const badgeClass = isFailed
          ? "badge-danger"
          : isStale
          ? "badge-warning"
          : "badge-success";
        const Icon = isFailed ? AlertCircle : isStale ? Clock : CheckCircle2;

        return (
          <Tooltip key={entry.platform}>
            <TooltipTrigger asChild>
              <span
                className={cn(
                  badgeClass,
                  "cursor-default text-[11px] font-semibold select-none"
                )}
              >
                <Icon className="h-3 w-3 shrink-0" />
                <span>{SYNC_PLATFORM_LABELS[entry.platform]}</span>
                <span className="opacity-70 font-normal">· {formatRelative(entry.syncedAt)}</span>
              </span>
            </TooltipTrigger>
            <TooltipContent className="rounded-panel border border-hairline dark:border-[#2D2B35] bg-ink dark:bg-[#1A1922] text-white p-3 max-w-xs shadow-level3">
              {isFailed ? (
                <div className="space-y-1">
                  <p className="text-xs font-bold text-rose-400 flex items-center gap-1.5">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    Sync Failed
                  </p>
                  <p className="text-xs text-neutral-300 leading-relaxed break-words">
                    {formatSyncError(entry.errorMessage)}
                  </p>
                  <p className="text-[10px] text-neutral-400 pt-1 border-t border-white/10">
                    Attempted {new Date(entry.syncedAt).toLocaleString()}
                  </p>
                </div>
              ) : (
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-emerald-400">Sync Healthy</p>
                  <p className="text-xs text-neutral-300">
                    {isStale ? "Data may be stale — " : ""}
                    Last synced {new Date(entry.syncedAt).toLocaleString()}
                  </p>
                </div>
              )}
            </TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
};
