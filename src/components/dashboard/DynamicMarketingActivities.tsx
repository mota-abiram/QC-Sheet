import { Input } from "@/components/ui/input";
import { ClientActivityType } from "@/hooks/useActivityTypes";
import { getDaysTillYesterday } from "@/utils/calculations";
import { cn } from "@/lib/utils";

interface DynamicMarketingActivitiesProps {
  clientActivityTypes: ClientActivityType[];
  entries: Record<string, Record<string, number>>;
  onUpdateMonthly?: (activityTypeId: string, count: number) => void;
  canEdit?: boolean;
  selectedMonth: number;
  selectedYear: number;
  /** Creatives counted from the connected Meta ad account (null while loading). */
  metaCreativesCount?: number | null;
  hasMetaAccount?: boolean;
  /** Posts published this month on the linked Facebook Page / Instagram (null while loading or on error). */
  metaPostsCount?: number | null;
  hasMetaPosts?: boolean;
}

type Tone = "success" | "warning" | "destructive" | "default";

const TONE_PILL: Record<Tone, string> = {
  default: "bg-foreground/5 text-muted-foreground",
  success: "bg-success/10 text-success",
  warning: "bg-warning/15 text-warning",
  destructive: "bg-destructive/10 text-destructive",
};
const TONE_TEXT: Record<Tone, string> = {
  default: "text-foreground",
  success: "text-success",
  warning: "text-warning",
  destructive: "text-destructive",
};
const TONE_BAR: Record<Tone, string> = {
  default: "bg-foreground/30",
  success: "bg-success",
  warning: "bg-warning",
  destructive: "bg-destructive",
};

/** Delivered vs where the month says it should be by now. */
const status = (done: number, target: number, monthShare: number): { tone: Tone; label: string } => {
  if (target <= 0) return { tone: "default", label: "No target" };
  if (done >= target) return { tone: "success", label: "Complete" };
  const expected = target * monthShare;
  if (done >= expected) return { tone: "success", label: "On pace" };
  if (done >= expected * 0.7) return { tone: "warning", label: "Slightly behind" };
  return { tone: "destructive", label: "Behind" };
};

export const DynamicMarketingActivities = ({
  clientActivityTypes,
  entries,
  onUpdateMonthly,
  canEdit = true,
  selectedMonth,
  selectedYear,
  metaCreativesCount = null,
  hasMetaAccount = false,
  metaPostsCount = null,
  hasMetaPosts = false,
}: DynamicMarketingActivitiesProps) => {
  const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
  const daysElapsed = getDaysTillYesterday(selectedMonth, selectedYear);
  const monthShare = daysInMonth > 0 ? Math.min(1, daysElapsed / daysInMonth) : 1;
  const monthName = new Date(selectedYear, selectedMonth - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

  const manualTotal = (activityTypeId: string) =>
    Object.values(entries || {}).reduce((sum, byActivity) => sum + (byActivity?.[activityTypeId] || 0), 0);

  const rows = clientActivityTypes.map((cat) => {
    // "Social Media Creatives" is counted from the connected Meta ad account when there is one.
    // Two rows fill themselves in from Meta when the client is linked: ad creatives from the
    // ad account, and published posts from the Facebook Page / Instagram account.
    const kind = cat.activityType?.name;
    const live =
      kind === "social_media_creatives" && hasMetaAccount ? metaCreativesCount
      : kind === "social_media_posts" && hasMetaPosts ? metaPostsCount
      : undefined;
    const auto = live !== undefined;
    const done = auto ? (live ?? 0) : manualTotal(cat.activityTypeId);
    return { cat, auto, loading: auto && live === null, done, target: cat.targetCount || 0 };
  });

  const totalTarget = rows.reduce((t, r) => t + r.target, 0);
  const totalDone = rows.reduce((t, r) => t + Math.min(r.done, r.target || r.done), 0);
  const overallPct = totalTarget > 0 ? (totalDone / totalTarget) * 100 : 0;
  const counts = rows.reduce(
    (c, r) => {
      const s = status(r.done, r.target, monthShare);
      c[s.tone] = (c[s.tone] ?? 0) + 1;
      return c;
    },
    {} as Partial<Record<Tone, number>>,
  );

  return (
    <section className="glass rounded-3xl p-5 sm:p-6" aria-label="Marketing activities">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Marketing activities</h2>
          <p className="text-sm text-muted-foreground">
            {monthName} · deliverables against monthly targets
            {daysElapsed < daysInMonth && ` · ${daysElapsed} of ${daysInMonth} days elapsed`}
          </p>
        </div>

        {rows.length > 0 && totalTarget > 0 && (
          <div className="w-full sm:w-72">
            <div className="mb-1.5 flex items-baseline justify-between text-xs text-muted-foreground">
              <span>Overall delivered</span>
              <span>
                <span className="font-display text-base font-bold text-foreground tabular-nums">{Math.round(overallPct)}%</span>
                <span className="ml-1 tabular-nums">· {totalDone} of {totalTarget}</span>
              </span>
            </div>
            <div className="relative" aria-hidden="true">
              <div className="h-2 overflow-hidden rounded-full bg-foreground/10">
                <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, overallPct)}%` }} />
              </div>
              {/* Where the month says delivery should be today */}
              {monthShare < 1 && (
                <span className="absolute -top-1 h-4 w-0.5 rounded-full bg-foreground/70" style={{ left: `${monthShare * 100}%` }} />
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
              {(["success", "warning", "destructive"] as const).map((t) =>
                counts[t] ? (
                  <span key={t} className="inline-flex items-center gap-1">
                    <span aria-hidden="true" className={cn("h-1.5 w-1.5 rounded-full", TONE_BAR[t])} />
                    <span className="font-semibold text-foreground tabular-nums">{counts[t]}</span>
                    {t === "success" ? "on pace" : t === "warning" ? "slightly behind" : "behind"}
                  </span>
                ) : null,
              )}
              {monthShare < 1 && (
                <span className="inline-flex items-center gap-1">
                  <span aria-hidden="true" className="h-3 w-0.5 rounded-full bg-foreground/70" />
                  expected by today
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed py-10 text-center">
          <p className="font-medium">No marketing activities assigned yet</p>
          <p className="mt-1 text-sm text-muted-foreground">Assign activities and targets in Client Management.</p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map(({ cat, auto, loading, done, target }) => {
            const pct = target > 0 ? (done / target) * 100 : 0;
            const s = status(done, target, monthShare);
            const name = cat.activityType?.displayName || "Unknown";
            const editable = !auto && canEdit && !!onUpdateMonthly;
            return (
              <li
                key={cat.id}
                className={cn("flex min-w-0 flex-col rounded-2xl border bg-card/80 p-4", s.tone === "destructive" && "border-destructive/30")}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-semibold" title={name}>{name}</h3>
                    {auto && (
                      <span className="mt-1 inline-block rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
                        from Meta
                      </span>
                    )}
                  </div>
                  <span className={cn("inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold", TONE_PILL[s.tone])}>
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
                    {s.label}
                  </span>
                </div>

                <div className="mt-3 flex items-baseline gap-1.5">
                  {loading ? (
                    <span className="text-sm text-muted-foreground">Loading…</span>
                  ) : editable ? (
                    <Input
                      type="number"
                      min="0"
                      inputMode="numeric"
                      value={done}
                      onChange={(e) => onUpdateMonthly!(cat.activityTypeId, parseInt(e.target.value) || 0)}
                      onWheel={(e) => e.currentTarget.blur()}
                      aria-label={`${name} delivered this month`}
                      className="h-10 w-24 font-display text-xl font-bold tabular-nums"
                    />
                  ) : (
                    <span className="font-display text-2xl font-bold tabular-nums">{done}</span>
                  )}
                  <span className="text-sm text-muted-foreground tabular-nums">/ {target > 0 ? target : "—"}</span>
                </div>
                <p className="text-xs text-muted-foreground">Delivered this month{editable ? " · type to update" : ""}</p>

                <div className="mt-3 flex-1 pb-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Progress</span>
                    <span className={cn("font-semibold tabular-nums", s.tone !== "default" && TONE_TEXT[s.tone])}>{Math.round(pct)}%</span>
                  </div>
                  <div className="relative mt-1" aria-hidden="true">
                    <div className="h-1.5 overflow-hidden rounded-full bg-foreground/10">
                      <div className={cn("h-full rounded-full", TONE_BAR[s.tone])} style={{ width: `${Math.min(100, pct)}%` }} />
                    </div>
                    {monthShare < 1 && target > 0 && (
                      <span className="absolute -top-1 h-3.5 w-0.5 rounded-full bg-foreground/60" style={{ left: `${monthShare * 100}%` }} />
                    )}
                  </div>
                </div>

                <dl className="grid grid-cols-3 gap-2 border-t pt-3 text-xs tabular-nums">
                  <div className="min-w-0">
                    <dt className="text-muted-foreground">Target</dt>
                    <dd className="mt-0.5 text-sm font-medium">{target > 0 ? target : "—"}</dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-muted-foreground">Expected by now</dt>
                    <dd className="mt-0.5 text-sm font-medium">{target > 0 ? Math.round(target * monthShare) : "—"}</dd>
                  </div>
                  <div className="min-w-0 text-right">
                    <dt className="text-muted-foreground">To go</dt>
                    <dd className="mt-0.5 text-sm font-semibold">{target > 0 ? (done >= target ? "Done" : target - done) : "—"}</dd>
                  </div>
                </dl>
              </li>
            );
          })}
        </ul>
      )}
      {rows.length > 0 && monthShare < 1 && (
        <p className="mt-3 text-xs text-muted-foreground">
          The tick on each bar and status compare delivery with where the month should be by now ({Math.round(monthShare * 100)}% of the target).
        </p>
      )}
    </section>
  );
};
