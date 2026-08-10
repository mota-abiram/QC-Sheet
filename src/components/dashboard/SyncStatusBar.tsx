import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { AlertCircle, CheckCircle2, Clock } from "lucide-react";
import { useSyncStatus, SYNC_PLATFORM_LABELS, type SyncStatusConfig } from "@/hooks/useSyncStatus";

const STALE_THRESHOLD_MS = 48 * 60 * 60 * 1000; // 48h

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

// One badge per connected data source (Google Ads / Meta / GA4 / Sheets),
// showing when it last synced and whether that attempt failed — so a
// silently-broken integration (wrong ad account, revoked GA4 access, a dead
// sheet) is visible on the dashboard instead of only discoverable by
// querying sync_logs directly.
export const SyncStatusBar = ({ clientId, config }: SyncStatusBarProps) => {
  const { entries, loading } = useSyncStatus(clientId, config);

  if (loading || entries.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {entries.map((entry) => {
        const isFailed = entry.status === "failed";
        const isStale = !isFailed && Date.now() - new Date(entry.syncedAt).getTime() > STALE_THRESHOLD_MS;

        const toneClasses = isFailed
          ? "bg-destructive/10 text-destructive"
          : isStale
            ? "bg-amber-500/10 text-amber-700 dark:text-amber-400"
            : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
        const Icon = isFailed ? AlertCircle : isStale ? Clock : CheckCircle2;

        return (
          <Tooltip key={entry.platform}>
            <TooltipTrigger asChild>
              <Badge
                variant="outline"
                className={`gap-1 border-transparent font-normal cursor-default ${toneClasses}`}
              >
                <Icon className="h-3 w-3" />
                {SYNC_PLATFORM_LABELS[entry.platform]}
                <span className="opacity-70">· {formatRelative(entry.syncedAt)}</span>
              </Badge>
            </TooltipTrigger>
            <TooltipContent>
              {isFailed ? (
                <p className="max-w-xs text-xs">{entry.errorMessage || "Last sync attempt failed"}</p>
              ) : (
                <p className="text-xs">
                  {isStale ? "Data may be stale — " : ""}
                  Last synced {new Date(entry.syncedAt).toLocaleString()}
                </p>
              )}
            </TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
};
