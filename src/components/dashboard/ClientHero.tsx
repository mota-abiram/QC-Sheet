import { Client, DailyPerformance } from "@/types/dashboard";
import { formatCurrency, getDaysTillYesterday } from "@/utils/calculations";
import { useFundsRunway, PlatformFunds } from "@/hooks/useFundsRunway";
import { cn } from "@/lib/utils";

interface ClientHeroProps {
  client: Client;
  dailyPerformance: DailyPerformance[];
  dailyBudget: number;
  amountSpent: number;
  selectedMonth: number;
  selectedYear: number;
}

const CHART_PX = 160; // tallest bar
const RING_R = 58;
const RING_C = 2 * Math.PI * RING_R;
const FULL_TANK_DAYS = 30; // capsule reads full at a month of runway

/** Leads per calendar day of the selected month, day 1 → last day to show. */
export const leadsByDay = (rows: DailyPerformance[], month: number, year: number, minDays: number) => {
  const byDay = new Map<number, number>();
  for (const r of rows) {
    // "YYYY-MM-DD" parsed by hand: new Date() would shift it by the timezone.
    const [y, m, d] = r.date.split("-").map(Number);
    if (y !== year || m !== month) continue;
    byDay.set(d, (byDay.get(d) ?? 0) + (r.googleLeads || 0) + (r.metaLeads || 0));
  }
  const lastDay = Math.max(minDays, ...byDay.keys(), 0);
  return Array.from({ length: lastDay }, (_, i) => ({ day: i + 1, leads: byDay.get(i + 1) ?? 0 }));
};

const RunwayCapsule = ({ label, funds }: { label: string; funds: PlatformFunds | null | undefined }) => {
  const days = funds?.daysRemaining ?? null;
  const fill = days === null ? 0 : Math.min(100, Math.round((days / FULL_TANK_DAYS) * 100));
  const tone = days === null ? "none" : funds?.isLow ? "low" : "ok";

  return (
    <div
      className="flex min-w-0 flex-1 basis-[130px] items-center gap-3 rounded-2xl border bg-card/70 p-3"
      role="group"
      aria-label={`${label} ad funds: ${days === null ? "no data" : `${days} days left`}`}
    >
      <div className="relative h-24 w-9 shrink-0 overflow-hidden rounded-full border border-foreground/15 bg-gradient-to-r from-white/80 via-foreground/10 to-white/80 shadow-[inset_0_-6px_12px_hsl(40_60%_25%/0.12),0_10px_18px_-8px_hsl(40_60%_25%/0.3)]">
        <div
          className={cn(
            "absolute inset-x-0 bottom-0 transition-[height] duration-700",
            tone === "low" && "bg-gradient-to-r from-destructive via-[hsl(0_100%_85%)] to-destructive shadow-[0_0_18px_hsl(var(--destructive))]",
            tone === "ok" && "bg-gradient-to-r from-primary via-[hsl(45_100%_85%)] to-primary shadow-[0_0_18px_hsl(var(--primary))]",
          )}
          style={{ height: `${fill}%` }}
        />
        <div aria-hidden="true" className="absolute inset-y-1.5 left-1.5 w-1 rounded bg-white/60" />
      </div>
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-semibold">{label}</span>
        <span className="font-display text-2xl font-bold leading-tight">
          {days === null ? "—" : `${days} day${days === 1 ? "" : "s"}`}
        </span>
        <span
          className={cn(
            "text-xs font-semibold",
            tone === "low" && "text-destructive",
            tone === "ok" && "text-success",
            tone === "none" && "text-muted-foreground",
          )}
        >
          {tone === "low" ? "Top up soon" : tone === "ok" ? "Healthy" : "Not linked"}
        </span>
      </div>
    </div>
  );
};

export const ClientHero = ({
  client,
  dailyPerformance,
  dailyBudget,
  amountSpent,
  selectedMonth,
  selectedYear,
}: ClientHeroProps) => {
  const runway = useFundsRunway(client.googleAdsCustomerId, client.metaAdAccountId, client.name, client.displayName);

  const daysTillYesterday = getDaysTillYesterday(selectedMonth, selectedYear);
  const days = leadsByDay(dailyPerformance, selectedMonth, selectedYear, daysTillYesterday);
  const totalLeads = days.reduce((s, d) => s + d.leads, 0);
  const maxLeads = Math.max(1, ...days.map((d) => d.leads));
  const dense = days.length > 16; // thinner bars, values in tooltip only
  const monthName = new Date(selectedYear, selectedMonth - 1, 1).toLocaleDateString("en-US", { month: "long" });

  // Same Budget MTD Target as the metric card in MetricsOverview.
  const budgetMTDTarget = dailyBudget * daysTillYesterday;
  const pace = budgetMTDTarget > 0 ? (amountSpent / budgetMTDTarget) * 100 : null;
  const diff = budgetMTDTarget - amountSpent;
  const paceLabel = pace === null ? "No budget target yet" : diff > 0 ? `Underspent by ${formatCurrency(diff)}` : diff < 0 ? `Overspent by ${formatCurrency(-diff)}` : "On track";
  const paceTone = pace === null || diff === 0 ? "text-muted-foreground" : diff > 0 ? "text-destructive" : "text-warning";
  const ringDash = pace === null ? 0 : (Math.min(pace, 100) / 100) * RING_C;

  return (
    <div className="flex flex-wrap gap-5">
      {/* 3D daily leads */}
      <section className="glass relative min-w-0 flex-[2_1_560px] overflow-hidden rounded-3xl p-5 sm:p-7">
        <div className="floor-grid" aria-hidden="true" />
        <div className="relative flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-foreground/80">Daily leads · {monthName}</h2>
          <span className="font-display text-sm text-muted-foreground">
            {totalLeads.toLocaleString()} leads in {days.length} day{days.length === 1 ? "" : "s"}
          </span>
        </div>

        {days.length === 0 ? (
          <p className="relative py-16 text-center text-sm text-muted-foreground">No days elapsed in this month yet.</p>
        ) : (
          <div
            className="relative mt-4 overflow-x-auto overflow-y-hidden"
            role="img"
            aria-label={`3D bar chart of daily leads for ${monthName}: ${totalLeads} leads over ${days.length} days, peak ${maxLeads} in a day`}
          >
            <div
              className={cn("flex h-[240px] items-end px-2 pb-1", dense ? "gap-2" : "gap-4 sm:gap-5")}
              style={{ minWidth: days.length * (dense ? 26 : 44) }}
            >
              {days.map((d) => {
                const h = Math.max(2, Math.round((d.leads / maxLeads) * CHART_PX));
                return (
                  <div
                    key={d.day}
                    className="iso-col flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2"
                    title={`${d.day} ${monthName}: ${d.leads} lead${d.leads === 1 ? "" : "s"}`}
                  >
                    <div
                      className="iso-bar"
                      style={{
                        height: h,
                        // leave room for the skewed side face so the bar never overflows its column
                        width: `calc(100% - ${dense ? 8 : 14}px)`,
                        maxWidth: dense ? 22 : 34,
                        marginRight: dense ? 8 : 14,
                        ["--d" as string]: dense ? "8px" : "14px",
                      }}
                    >
                      {!dense && (
                        <span className="absolute inset-x-0 bottom-full mb-[18px] text-center font-display text-xs font-semibold">
                          {d.leads}
                        </span>
                      )}
                      <span className="iso-front" />
                      <span className="iso-side" />
                      <span className="iso-top" />
                    </div>
                    <span className="text-[11px] text-muted-foreground">{d.day}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-5">
        {/* Budget pace ring */}
        <section className="glass flex flex-wrap items-center gap-5 rounded-3xl p-6">
          <svg
            width="150"
            height="160"
            viewBox="0 0 150 160"
            role="img"
            aria-label={pace === null ? "Budget pace unavailable" : `Budget pace ${Math.round(pace)} percent of month-to-date target`}
            className="shrink-0"
          >
            <ellipse cx="75" cy="150" rx="52" ry="7" className="fill-[hsl(40_60%_25%/0.18)]" />
            <circle cx="75" cy="81" r={RING_R} fill="none" strokeWidth="16" className="stroke-[hsl(43_75%_52%)]" />
            <circle cx="75" cy="75" r={RING_R} fill="none" strokeWidth="16" className="stroke-foreground/10" />
            <circle
              cx="75"
              cy="75"
              r={RING_R}
              fill="none"
              strokeWidth="16"
              strokeLinecap="round"
              strokeDasharray={`${ringDash} ${RING_C}`}
              transform="rotate(-90 75 75)"
              className="stroke-primary transition-[stroke-dasharray] duration-700"
            />
            <circle cx="75" cy="75" r="40" fill="none" strokeWidth="1" strokeDasharray="2 6" className="stroke-primary/40" />
            <text x="75" y="80" textAnchor="middle" className="fill-foreground font-display text-[28px] font-bold">
              {pace === null ? "—" : `${Math.round(pace)}%`}
            </text>
            <text x="75" y="98" textAnchor="middle" className="fill-muted-foreground text-[10px]">
              of MTD budget
            </text>
          </svg>
          <div className="flex min-w-[140px] flex-1 flex-col gap-1">
            <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Budget pace</span>
            <span className="font-display text-2xl font-bold tabular-nums">{formatCurrency(amountSpent)}</span>
            <span className={cn("text-sm font-semibold", paceTone)}>{paceLabel}</span>
            <span className="text-xs text-muted-foreground">
              MTD target {formatCurrency(budgetMTDTarget)} · {daysTillYesterday} day{daysTillYesterday === 1 ? "" : "s"}
            </span>
          </div>
        </section>

        {/* Funds runway capsules */}
        <section className="glass flex flex-1 flex-col gap-4 rounded-3xl p-6">
          <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Ad funds runway</span>
          <div className="flex flex-wrap gap-4">
            <RunwayCapsule label="Google" funds={runway?.google} />
            <RunwayCapsule label="Meta" funds={runway?.meta} />
          </div>
        </section>
      </div>
    </div>
  );
};
