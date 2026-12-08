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
}

type Tone = "success" | "warning" | "destructive" | "default";

const TONE_PILL: Record<Tone, string> = {
  default: "bg-foreground/5 text-muted-foreground",
  success: "bg-success/10 text-success",
  warning: "bg-warning/15 text-warning",
  destructive: "bg-destructive/10 text-destructive",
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
}: DynamicMarketingActivitiesProps) => {
  const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
  const daysElapsed = getDaysTillYesterday(selectedMonth, selectedYear);
  const monthShare = daysInMonth > 0 ? Math.min(1, daysElapsed / daysInMonth) : 1;
  const monthName = new Date(selectedYear, selectedMonth - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

  const manualTotal = (activityTypeId: string) =>
    Object.values(entries).reduce((sum, byActivity) => sum + (byActivity[activityTypeId] || 0), 0);

  const rows = clientActivityTypes.map((cat) => {
    // "Social Media Creatives" is counted from the connected Meta ad account when there is one.
    const auto = cat.activityType?.name === "social_media_creatives" && hasMetaAccount;
    const done = auto ? (metaCreativesCount ?? 0) : manualTotal(cat.activityTypeId);
    return { cat, auto, loading: auto && metaCreativesCount === null, done, target: cat.targetCount || 0 };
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

  const th = "px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap";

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
        <div className="overflow-x-auto rounded-2xl border bg-card/60">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b">
                <th scope="col" className={cn(th, "text-left")}>Activity</th>
                <th scope="col" className={cn(th, "text-right")}>Target</th>
                <th scope="col" className={cn(th, "text-center")}>Delivered</th>
                <th scope="col" className={cn(th, "text-left")}>Progress</th>
                <th scope="col" className={cn(th, "text-right")}>To go</th>
                <th scope="col" className={cn(th, "text-right")}>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ cat, auto, loading, done, target }) => {
                const pct = target > 0 ? (done / target) * 100 : 0;
                const s = status(done, target, monthShare);
                const name = cat.activityType?.displayName || "Unknown";
                return (
                  <tr key={cat.id} className="border-b border-border/60 last:border-0 transition-colors hover:bg-foreground/[0.025]">
                    <th scope="row" className="px-3 py-3 text-left font-medium">
                      {name}
                      {auto && (
                        <span className="ml-2 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
                          from Meta
                        </span>
                      )}
                    </th>
                    <td className="px-3 py-3 text-right tabular-nums text-muted-foreground">{target}</td>
                    <td className="px-3 py-2 text-center">
                      {loading ? (
                        <span className="text-xs text-muted-foreground">Loading…</span>
                      ) : auto || !canEdit || !onUpdateMonthly ? (
                        <span className="font-semibold tabular-nums">{done}</span>
                      ) : (
                        <Input
                          type="number"
                          min="0"
                          inputMode="numeric"
                          value={done}
                          onChange={(e) => onUpdateMonthly(cat.activityTypeId, parseInt(e.target.value) || 0)}
                          onWheel={(e) => e.currentTarget.blur()}
                          aria-label={`${name} delivered this month`}
                          className="mx-auto h-8 w-20 text-center font-semibold tabular-nums"
                        />
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2">
                        <div className="relative h-1.5 w-32 overflow-hidden rounded-full bg-foreground/10" aria-hidden="true">
                          <div className={cn("h-full rounded-full", TONE_BAR[s.tone])} style={{ width: `${Math.min(100, pct)}%` }} />
                        </div>
                        <span className="w-10 text-xs tabular-nums text-muted-foreground">{Math.round(pct)}%</span>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-muted-foreground">
                      {target > 0 ? (done >= target ? "—" : target - done) : "—"}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold", TONE_PILL[s.tone])}>
                        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
                        {s.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > 0 && monthShare < 1 && (
        <p className="mt-2 text-xs text-muted-foreground">
          Status compares delivery with where the month should be by now ({Math.round(monthShare * 100)}% of the target).
        </p>
      )}
    </section>
  );
};
