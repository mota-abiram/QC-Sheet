import { useState } from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { DailyPerformance } from "@/types/dashboard";
import { formatCurrency, getDaysTillYesterday } from "@/utils/calculations";
import { cn } from "@/lib/utils";
import { PLATFORM_DOT, compactINR } from "./platform-colors";

interface PerformanceChartsProps {
  dailyPerformance: DailyPerformance[];
  googleBudget: number;
  metaBudget: number;
  daysInMonth: number;
  selectedMonth: number;
  selectedYear: number;
}

type View = "spend" | "leads";

interface Day {
  day: number;
  google: { spend: number; leads: number };
  meta: { spend: number; leads: number };
}

const CHART_PX = 170; // tallest bar

const Summary = ({ label, value, hint }: { label: string; value: string; hint?: string }) => (
  <div>
    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
    <p className="mt-0.5 font-display text-xl font-bold tabular-nums">{value}</p>
    {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
  </div>
);

/** Same isometric bar as the Daily leads chart, split into Google (bottom) and Meta (top). */
const StackedIsoBar = ({ g, m, height, dense }: { g: number; m: number; height: number; dense: boolean }) => {
  const depth = dense ? 8 : 14;
  const segments = [
    { key: "meta", value: m, cls: "iso-meta" },
    { key: "google", value: g, cls: "iso-google" },
  ].filter((s) => s.value > 0);
  const faces = segments.length ? segments : [{ key: "empty", value: 1, cls: "iso-empty" }];
  return (
    <div
      className="iso-bar iso-stack"
      style={{
        height,
        width: `calc(100% - ${depth}px)`,
        maxWidth: dense ? 22 : 34,
        marginRight: depth,
        ["--d" as string]: `${depth}px`,
      }}
    >
      <span className="iso-front">
        {faces.map((s) => (
          <span key={s.key} className={cn("iso-seg-front", s.cls)} style={{ flex: `${s.value} 1 0`, minHeight: 2 }} />
        ))}
      </span>
      <span className="iso-side">
        {faces.map((s) => (
          <span key={s.key} className={cn("iso-seg-side", s.cls)} style={{ flex: `${s.value} 1 0`, minHeight: 2 }} />
        ))}
      </span>
      <span className={cn("iso-top", faces[0].cls)} />
    </div>
  );
};

export const PerformanceCharts = ({
  dailyPerformance,
  googleBudget,
  metaBudget,
  daysInMonth,
  selectedMonth,
  selectedYear,
}: PerformanceChartsProps) => {
  const [view, setView] = useState<View>("spend");
  const spend = view === "spend";

  // Days 1 → yesterday (or the last day with data), as in the Daily leads chart.
  const byDay = new Map<number, Day>();
  for (const r of dailyPerformance) {
    // "YYYY-MM-DD" split by hand: new Date() would shift it by the timezone.
    const [y, mo, d] = r.date.split("-").map(Number);
    if (y !== selectedYear || mo !== selectedMonth) continue;
    const cur = byDay.get(d) ?? { day: d, google: { spend: 0, leads: 0 }, meta: { spend: 0, leads: 0 } };
    cur.google.spend += r.googleSpend || 0;
    cur.google.leads += r.googleLeads || 0;
    cur.meta.spend += r.metaSpend || 0;
    cur.meta.leads += r.metaLeads || 0;
    byDay.set(d, cur);
  }
  const lastDay = Math.min(daysInMonth, Math.max(getDaysTillYesterday(selectedMonth, selectedYear), ...byDay.keys(), 0));
  const days: Day[] = Array.from(
    { length: lastDay },
    (_, i) => byDay.get(i + 1) ?? { day: i + 1, google: { spend: 0, leads: 0 }, meta: { spend: 0, leads: 0 } },
  );

  const pick = (d: Day, k: "google" | "meta") => (spend ? d[k].spend : d[k].leads);
  const totalOf = (d: Day) => pick(d, "google") + pick(d, "meta");
  const fmt = (v: number) => (spend ? formatCurrency(v) : Math.round(v).toLocaleString("en-IN"));
  const short = (v: number) => (spend ? compactINR(v) : String(Math.round(v)));

  const daysWithData = byDay.size;
  const total = days.reduce((t, d) => t + totalOf(d), 0);
  const googleShare = total > 0 ? Math.round((days.reduce((t, d) => t + pick(d, "google"), 0) / total) * 100) : 0;
  const avg = daysWithData > 0 ? total / daysWithData : 0;
  const max = Math.max(1, ...days.map(totalOf));
  const peak = days.reduce<Day | null>((best, d) => (totalOf(d) > (best ? totalOf(best) : 0) ? d : best), null);
  const monthStart = new Date(selectedYear, selectedMonth - 1, 1);
  const monthShort = monthStart.toLocaleDateString("en-IN", { month: "short" });
  const monthName = monthStart.toLocaleDateString("en-IN", { month: "long" });
  const today = new Date();
  const isCurrentMonth = today.getMonth() + 1 === selectedMonth && today.getFullYear() === selectedYear;
  const projection = isCurrentMonth && daysWithData > 0 ? total + avg * (daysInMonth - lastDay) : total;
  const dense = days.length > 16; // thinner bars, values on hover only

  return (
    <section className="glass relative overflow-hidden rounded-3xl p-5 sm:p-7" aria-label="Daily trends">
      <div className="floor-grid" aria-hidden="true" />

      <div className="relative mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Daily trends · {monthName}</h2>
          <p className="text-sm text-muted-foreground">Day-by-day {spend ? "spend (excl. GST)" : "leads"} by platform</p>
        </div>
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          {(["google", "meta"] as const).map((k) => (
            <span key={k} className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className={cn("h-2.5 w-2.5 rounded-sm", PLATFORM_DOT[k])} />
              {k === "google" ? "Google" : "Meta"}
            </span>
          ))}
        </div>
      </div>

      <TabsPrimitive.Root value={view} onValueChange={(v) => setView(v as View)} className="relative">
        <TabsPrimitive.List aria-label="Trend metric" className="mb-5 flex gap-6 border-b">
          {[
            { value: "spend", label: "Spend" },
            { value: "leads", label: "Leads" },
          ].map((t) => (
            <TabsPrimitive.Trigger
              key={t.value}
              value={t.value}
              className="-mb-px border-b-2 border-transparent pb-2.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=active]:border-primary data-[state=active]:font-semibold data-[state=active]:text-foreground"
            >
              {t.label}
            </TabsPrimitive.Trigger>
          ))}
        </TabsPrimitive.List>
      </TabsPrimitive.Root>

      <div className="relative mb-2 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Summary
          label={spend ? "Spend MTD" : "Leads MTD"}
          value={fmt(total)}
          hint={total > 0 ? `Google ${googleShare}% · Meta ${100 - googleShare}%` : undefined}
        />
        <Summary
          label="Daily average"
          value={spend ? formatCurrency(avg) : avg.toFixed(1)}
          hint={`${daysWithData} day${daysWithData === 1 ? "" : "s"} of data`}
        />
        <Summary label="Best day" value={peak ? fmt(totalOf(peak)) : "—"} hint={peak ? `${peak.day} ${monthShort}` : undefined} />
        <Summary
          label={isCurrentMonth ? "Month-end projection" : "Month total"}
          value={daysWithData > 0 ? fmt(projection) : "—"}
          hint={
            spend && googleBudget + metaBudget > 0
              ? `of ${formatCurrency(googleBudget + metaBudget)} budget`
              : isCurrentMonth
                ? "at the current daily average"
                : undefined
          }
        />
      </div>

      {days.length === 0 ? (
        <p className="relative py-16 text-center text-sm text-muted-foreground">No days elapsed in this month yet.</p>
      ) : (
        <div
          className="relative overflow-x-auto overflow-y-hidden"
          role="img"
          aria-label={`3D stacked bar chart of daily ${spend ? "spend" : "leads"} by platform for ${monthName}: ${fmt(total)} over ${days.length} days`}
        >
          <div
            className={cn("flex h-[290px] items-end px-2 pb-1", dense ? "gap-2" : "gap-4 sm:gap-5")}
            style={{ minWidth: days.length * (dense ? 26 : 44) }}
          >
            {days.map((d, i) => {
              const g = pick(d, "google");
              const m = pick(d, "meta");
              const t = g + m;
              const h = Math.max(2, Math.round((t / max) * CHART_PX));
              const align = i < 2 ? "left-0" : i > days.length - 3 ? "right-0" : "left-1/2 -translate-x-1/2";
              return (
                <div key={d.day} className="iso-col group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2">
                  {/* Hover card: date, both platforms, total */}
                  <div
                    className={cn(
                      "pointer-events-none absolute top-0 z-10 hidden min-w-[150px] rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md group-hover:block",
                      align,
                    )}
                  >
                    <p className="mb-1 font-semibold">
                      {d.day} {monthShort}
                    </p>
                    {(
                      [
                        ["google", "Google", g],
                        ["meta", "Meta", m],
                      ] as const
                    ).map(([k, label, v]) => (
                      <p key={k} className="flex items-center justify-between gap-3">
                        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                          <span aria-hidden="true" className={cn("h-2 w-2 rounded-full", PLATFORM_DOT[k])} />
                          {label}
                        </span>
                        <span className="font-medium tabular-nums">{fmt(v)}</span>
                      </p>
                    ))}
                    <p className="mt-1 flex justify-between border-t pt-1 font-semibold">
                      <span>Total</span>
                      <span className="tabular-nums">{fmt(t)}</span>
                    </p>
                  </div>

                  <div className="relative flex w-full justify-center">
                    {!dense && (
                      <span className="absolute bottom-full mb-[20px] whitespace-nowrap text-center font-display text-xs font-semibold group-hover:invisible">
                        {short(t)}
                      </span>
                    )}
                    <StackedIsoBar g={g} m={m} height={h} dense={dense} />
                  </div>
                  <span className="text-[11px] text-muted-foreground">{d.day}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <p className="relative mt-2 text-xs text-muted-foreground">
        Hover a bar for the Google / Meta split · exact figures are in the table below.
      </p>
    </section>
  );
};
