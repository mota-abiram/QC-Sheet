import { useEffect, useState } from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { ChevronDown, X } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { WeeklyMeeting, formatDateLocal, getWeeksInMonth } from "@/hooks/useWeeklyMeetings";
import { cn } from "@/lib/utils";

type MonthRef = { month: number; year: number };

interface MonthlyComparisonProps {
  clientId: string;
  selectedMonth: number;
  selectedYear: number;
  meetings: WeeklyMeeting[];
  /** Spend / leads / CPL per week of the selected month, from daily_performance. */
  calculatedMetrics: Record<number, Record<string, number | null>>;
  compareMonths: MonthRef[];
  activeCompare: MonthRef | null;
  compareMeetings: WeeklyMeeting[] | undefined;
  monthOptions: MonthRef[];
  onAdd: (m: MonthRef) => void;
  onRemove: (m: MonthRef) => void;
  onSelect: (m: MonthRef) => void;
  view: "graph" | "data";
  onViewChange: (v: "graph" | "data") => void;
}

type MetricKey = "spend" | "siteVisits" | "costPerSiteVisit" | "cpl" | "seo" | "engagement" | "cpm";

interface WeekValues {
  week: number;
  spend: number | null;
  leads: number | null;
  siteVisits: number | null;
  costPerSiteVisit: number | null;
  cpl: number | null;
  seo: number | null;
  engagement: number | null;
  cpm: number | null;
}

const CURRENT = "#b7790b"; // dark gold: the brand primary at readable contrast
const COMPARE = "#64748b"; // slate, dashed: the reference month

const inr = (v: number) => `₹${Math.round(v).toLocaleString("en-IN")}`;

const METRICS: {
  key: MetricKey;
  label: string;
  short: string;
  better: "up" | "down" | null;
  agg: "sum" | "avg";
  fmt: (v: number) => string;
}[] = [
  { key: "spend", label: "Total spend", short: "Spend", better: null, agg: "sum", fmt: inr },
  { key: "cpl", label: "CPL", short: "CPL", better: "down", agg: "avg", fmt: inr },
  { key: "siteVisits", label: "Site visits", short: "Site visits", better: "up", agg: "sum", fmt: (v) => Math.round(v).toLocaleString("en-IN") },
  { key: "costPerSiteVisit", label: "Avg cost / site visit", short: "Cost / SV", better: "down", agg: "avg", fmt: inr },
  { key: "seo", label: "Avg SEO overview", short: "SEO", better: "up", agg: "avg", fmt: (v) => v.toFixed(1) },
  { key: "engagement", label: "Avg engagement rate", short: "Eng. rate", better: "up", agg: "avg", fmt: (v) => `${v.toFixed(2)}%` },
  { key: "cpm", label: "Avg CPM", short: "CPM", better: "down", agg: "avg", fmt: inr },
];

const monthLabel = (m: MonthRef, style: "long" | "short" = "short") =>
  new Date(m.year, m.month - 1, 1).toLocaleDateString("en-IN", { month: style, year: "numeric" });

const fromMeeting = (week: number, m: WeeklyMeeting | undefined, spend: number | null, leads: number | null): WeekValues => ({
  week,
  spend,
  leads,
  siteVisits: m?.siteVisitsActual ?? null,
  costPerSiteVisit: m?.costPerSiteVisitActual ?? null,
  // CPL from real spend ÷ leads when we have it; the entered figure otherwise.
  cpl: spend !== null && leads ? spend / leads : (m?.cplActual ?? null),
  seo: m?.seoOverview ?? null,
  engagement: m?.engagementRate ?? null,
  cpm: m?.cpm ?? null,
});

/** Month figure for one metric: sums add up, rates are spend ÷ leads (CPL) or the mean of entered weeks. */
const monthValue = (rows: WeekValues[], key: MetricKey): number | null => {
  if (key === "cpl") {
    const spend = rows.reduce((t, r) => t + (r.spend ?? 0), 0);
    const leads = rows.reduce((t, r) => t + (r.leads ?? 0), 0);
    if (spend > 0 && leads > 0) return spend / leads;
  }
  const vals = rows.map((r) => r[key]).filter((v): v is number => v !== null && v !== undefined && v !== 0);
  if (vals.length === 0) return null;
  const sum = vals.reduce((a, b) => a + b, 0);
  return METRICS.find((m) => m.key === key)!.agg === "sum" ? sum : sum / vals.length;
};

const Delta = ({ cur, prev, better, compact = false }: { cur: number | null; prev: number | null; better: "up" | "down" | null; compact?: boolean }) => {
  if (cur === null || prev === null || prev === 0) return null;
  const pct = ((cur - prev) / Math.abs(prev)) * 100;
  const flat = Math.abs(pct) < 0.5;
  const good = flat || better === null ? null : (pct > 0) === (better === "up");
  const tone = good === null ? "bg-foreground/5 text-muted-foreground" : good ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive";
  return (
    <span
      className={cn("inline-flex items-center gap-0.5 rounded-full font-semibold tabular-nums", compact ? "px-1.5 text-[10px]" : "px-2 py-0.5 text-xs", tone)}
      title={good === null ? undefined : good ? "Better than the compared month" : "Worse than the compared month"}
    >
      {flat ? "=" : pct > 0 ? "▲" : "▼"} {Math.abs(pct).toFixed(1)}%
    </span>
  );
};

export const MonthlyComparison = ({
  clientId,
  selectedMonth,
  selectedYear,
  meetings,
  calculatedMetrics,
  compareMonths,
  activeCompare,
  compareMeetings,
  monthOptions,
  onAdd,
  onRemove,
  onSelect,
  view,
  onViewChange,
}: MonthlyComparisonProps) => {
  const [chartMetric, setChartMetric] = useState<MetricKey>("cpl");
  const [compareSpend, setCompareSpend] = useState<Record<number, { spend: number; leads: number }>>({});

  // Weekly spend + leads for the compared month (the selected month's come from the parent).
  useEffect(() => {
    if (!clientId || !activeCompare) {
      setCompareSpend({});
      return;
    }
    let cancelled = false;
    const weeks = getWeeksInMonth(activeCompare.month, activeCompare.year);
    const from = formatDateLocal(weeks[0].startDate);
    const to = formatDateLocal(weeks[weeks.length - 1].endDate);
    supabase
      .from("daily_performance")
      .select("date, google_spend, meta_spend, google_leads, meta_leads")
      .eq("client_id", clientId)
      .gte("date", from)
      .lte("date", to)
      .then(({ data }) => {
        if (cancelled) return;
        const byWeek: Record<number, { spend: number; leads: number }> = {};
        for (const w of weeks) {
          const a = formatDateLocal(w.startDate);
          const b = formatDateLocal(w.endDate);
          const rows = (data ?? []).filter((d) => d.date >= a && d.date <= b);
          if (rows.length === 0) continue;
          byWeek[w.weekNumber] = {
            spend: rows.reduce((t, d) => t + Number(d.google_spend || 0) + Number(d.meta_spend || 0), 0),
            leads: rows.reduce((t, d) => t + Number(d.google_leads || 0) + Number(d.meta_leads || 0), 0),
          };
        }
        setCompareSpend(byWeek);
      });
    return () => {
      cancelled = true;
    };
  }, [clientId, activeCompare]);

  const current: MonthRef = { month: selectedMonth, year: selectedYear };
  const weeks = getWeeksInMonth(selectedMonth, selectedYear);
  const compareWeeks = activeCompare ? getWeeksInMonth(activeCompare.month, activeCompare.year) : [];
  const weekCount = Math.max(weeks.length, compareWeeks.length);

  const curRows = weeks.map((w) => {
    const c = calculatedMetrics[w.weekNumber];
    const hasSpend = c && (c.totalSpend ?? 0) > 0;
    return fromMeeting(
      w.weekNumber,
      meetings.find((m) => m.weekNumber === w.weekNumber),
      hasSpend ? (c.totalSpend as number) : null,
      hasSpend ? ((c.totalLeads as number) ?? 0) : null,
    );
  });
  const prevRows = compareWeeks.map((w) =>
    fromMeeting(
      w.weekNumber,
      compareMeetings?.find((m) => m.weekNumber === w.weekNumber),
      compareSpend[w.weekNumber]?.spend ?? null,
      compareSpend[w.weekNumber]?.leads ?? null,
    ),
  );

  // Like for like: while the selected month is in progress, compare against the
  // same weeks of the other month, not its full total.
  const today = new Date();
  const elapsed = Math.max(1, weeks.filter((w) => w.startDate <= today).length);
  const partial = elapsed < weeks.length;
  const prevComparable = partial ? prevRows.slice(0, elapsed) : prevRows;
  const prevScope = partial ? ` W1–${elapsed}` : "";

  const metric = METRICS.find((m) => m.key === chartMetric)!;
  const chartData = Array.from({ length: weekCount }, (_, i) => ({
    name: `W${i + 1}`,
    current: curRows[i]?.[chartMetric] ?? null,
    compare: prevRows[i]?.[chartMetric] ?? null,
  }));
  const curLabel = monthLabel(current);
  const prevLabel = activeCompare ? monthLabel(activeCompare) : "";

  const segBtn = (v: "graph" | "data", label: string) => (
    <button
      type="button"
      onClick={() => onViewChange(v)}
      aria-pressed={view === v}
      className={cn(
        "rounded-full px-3 py-1 text-xs font-semibold transition-colors",
        view === v ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
    </button>
  );

  return (
    <section className="glass rounded-3xl p-5 sm:p-6" aria-label="Monthly totals and comparison">
      {/* Header */}
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Monthly totals &amp; comparison</h2>
          <p className="text-sm text-muted-foreground">
            {monthLabel(current, "long")}
            {activeCompare ? ` vs ${monthLabel(activeCompare, "long")}` : " · add a month to compare"}
          </p>
        </div>
        <div className="inline-flex rounded-full bg-foreground/5 p-1" role="group" aria-label="View">
          {segBtn("graph", "Graph")}
          {segBtn("data", "Data")}
        </div>
      </div>

      {/* Compare picker */}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Compare with</span>
        {compareMonths.map((cm) => {
          const active = activeCompare?.month === cm.month && activeCompare?.year === cm.year;
          return (
            <span
              key={`${cm.month}-${cm.year}`}
              className={cn(
                "inline-flex items-center rounded-full border text-xs font-medium transition-colors",
                active ? "border-primary bg-primary/10 text-foreground" : "bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              <button type="button" onClick={() => onSelect(cm)} aria-pressed={active} className="py-1 pl-3 pr-1.5">
                {monthLabel(cm)}
              </button>
              <button
                type="button"
                onClick={() => onRemove(cm)}
                aria-label={`Remove ${monthLabel(cm)}`}
                className="mr-1 rounded-full p-0.5 hover:bg-destructive/10 hover:text-destructive"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          );
        })}
        <Select
          value=""
          onValueChange={(v) => {
            const [month, year] = v.split("-").map(Number);
            // Radix can fire a spurious empty change while this list re-filters.
            if (!month || !year) return;
            onAdd({ month, year });
          }}
        >
          <SelectTrigger className="h-8 w-[170px] rounded-full text-xs">
            <SelectValue placeholder="+ Add month" />
          </SelectTrigger>
          <SelectContent>
            {monthOptions.map((o) => (
              <SelectItem key={`${o.month}-${o.year}`} value={`${o.month}-${o.year}`}>
                {monthLabel(o, "long")}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {compareMonths.length > 1 && <span className="text-xs text-muted-foreground">Click a month to compare against it</span>}
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        {METRICS.map((m) => {
          const cur = monthValue(curRows, m.key);
          const prev = activeCompare ? monthValue(prevComparable, m.key) : null;
          return (
            <Collapsible key={m.key} className="rounded-2xl border bg-card/70 p-4">
              <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{m.label}</p>
                <Delta cur={cur} prev={prev} better={m.better} />
              </div>
              <p className="mt-1.5 font-display text-2xl font-bold tabular-nums">{cur === null ? "—" : m.fmt(cur)}</p>
              <div className="mt-1 flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground tabular-nums">
                  {activeCompare ? `${prevLabel}${prevScope}: ${prev === null ? "—" : m.fmt(prev)}` : " "}
                </p>
                <CollapsibleTrigger className="group inline-flex items-center gap-0.5 text-xs font-medium text-muted-foreground hover:text-foreground">
                  Weekly
                  <ChevronDown className="h-3.5 w-3.5 transition-transform group-data-[state=open]:rotate-180" />
                </CollapsibleTrigger>
              </div>
              <CollapsibleContent>
                <div className="mt-3 space-y-1 border-t pt-2">
                  {Array.from({ length: weekCount }, (_, i) => {
                    const a = curRows[i]?.[m.key] ?? null;
                    const b = prevRows[i]?.[m.key] ?? null;
                    return (
                      <div key={i} className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">Week {i + 1}</span>
                        <span className="flex items-center gap-1.5">
                          <span className="font-medium tabular-nums">{a === null ? "—" : m.fmt(a)}</span>
                          {activeCompare && <Delta cur={a} prev={b} better={m.better} compact />}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </CollapsibleContent>
            </Collapsible>
          );
        })}
      </div>

      {/* Graph / data */}
      <div className="mt-6 border-t pt-5">
        {view === "graph" ? (
          <>
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <TabsPrimitive.Root value={chartMetric} onValueChange={(v) => setChartMetric(v as MetricKey)}>
                <TabsPrimitive.List aria-label="Metric" className="flex flex-wrap gap-x-5 gap-y-1 border-b">
                  {METRICS.map((m) => (
                    <TabsPrimitive.Trigger
                      key={m.key}
                      value={m.key}
                      className="-mb-px border-b-2 border-transparent pb-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=active]:border-primary data-[state=active]:font-semibold data-[state=active]:text-foreground"
                    >
                      {m.short}
                    </TabsPrimitive.Trigger>
                  ))}
                </TabsPrimitive.List>
              </TabsPrimitive.Root>
              <div className="flex items-center gap-4 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <svg width="18" height="4" aria-hidden="true"><line x1="0" y1="2" x2="18" y2="2" stroke={CURRENT} strokeWidth="2" /></svg>
                  {curLabel}
                </span>
                {activeCompare && (
                  <span className="inline-flex items-center gap-1.5">
                    <svg width="18" height="4" aria-hidden="true"><line x1="0" y1="2" x2="18" y2="2" stroke={COMPARE} strokeWidth="2" strokeDasharray="4 3" /></svg>
                    {prevLabel}
                  </span>
                )}
              </div>
            </div>
            <div className="h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeOpacity={0.6} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={{ stroke: "hsl(var(--border))" }} />
                  <YAxis
                    tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                    tickLine={false}
                    axisLine={false}
                    width={60}
                    tickFormatter={(v: number) => metric.fmt(v)}
                  />
                  <Tooltip
                    cursor={{ stroke: "hsl(var(--muted-foreground))", strokeDasharray: "3 3" }}
                    content={({ active, payload, label }) => {
                      if (!active || !payload?.length) return null;
                      const p = payload[0].payload as (typeof chartData)[number];
                      return (
                        <div className="min-w-[160px] rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
                          <p className="mb-1 font-semibold">
                            Week {String(label).slice(1)} · {metric.short}
                          </p>
                          <p className="flex justify-between gap-3">
                            <span className="text-muted-foreground">{curLabel}</span>
                            <span className="font-medium tabular-nums">{p.current === null ? "—" : metric.fmt(p.current)}</span>
                          </p>
                          {activeCompare && (
                            <p className="flex justify-between gap-3">
                              <span className="text-muted-foreground">{prevLabel}</span>
                              <span className="font-medium tabular-nums">{p.compare === null ? "—" : metric.fmt(p.compare)}</span>
                            </p>
                          )}
                        </div>
                      );
                    }}
                  />
                  <Line type="monotone" dataKey="current" stroke={CURRENT} strokeWidth={2} dot={{ r: 4, fill: CURRENT, stroke: "hsl(var(--card))", strokeWidth: 2 }} activeDot={{ r: 5 }} connectNulls isAnimationActive={false} />
                  {activeCompare && (
                    <Line type="monotone" dataKey="compare" stroke={COMPARE} strokeWidth={2} strokeDasharray="4 3" dot={{ r: 4, fill: COMPARE, stroke: "hsl(var(--card))", strokeWidth: 2 }} activeDot={{ r: 5 }} connectNulls isAnimationActive={false} />
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </>
        ) : (
          <div className="overflow-x-auto rounded-2xl border bg-card/60">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b">
                  <th scope="col" className="px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Week</th>
                  {METRICS.map((m) => (
                    <th key={m.key} scope="col" className="px-3 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap">
                      {m.short}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: weekCount }, (_, i) => (
                  <tr key={i} className="border-b border-border/60 last:border-0 hover:bg-foreground/[0.025]">
                    <th scope="row" className="px-3 py-2.5 text-left font-medium">Week {i + 1}</th>
                    {METRICS.map((m) => {
                      const a = curRows[i]?.[m.key] ?? null;
                      const b = prevRows[i]?.[m.key] ?? null;
                      return (
                        <td key={m.key} className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">
                          <div>{a === null ? "—" : m.fmt(a)}</div>
                          {activeCompare && <Delta cur={a} prev={b} better={m.better} compact />}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t bg-foreground/[0.03] font-semibold">
                  <th scope="row" className="px-3 py-2.5 text-left">{curLabel}{partial ? " · to date" : ""}</th>
                  {METRICS.map((m) => {
                    const v = monthValue(curRows, m.key);
                    return <td key={m.key} className="px-3 py-2.5 text-right tabular-nums">{v === null ? "—" : m.fmt(v)}</td>;
                  })}
                </tr>
                {activeCompare && (
                  <tr className="border-t text-muted-foreground">
                    <th scope="row" className="px-3 py-2.5 text-left font-medium">{prevLabel} · full month</th>
                    {METRICS.map((m) => {
                      const v = monthValue(prevRows, m.key);
                      return <td key={m.key} className="px-3 py-2.5 text-right tabular-nums">{v === null ? "—" : m.fmt(v)}</td>;
                    })}
                  </tr>
                )}
              </tfoot>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          Sums for spend and site visits; CPL is spend ÷ leads; other rates are the average of the weeks entered. {partial && activeCompare ? `Month cards compare against the same weeks (W1–${elapsed}) of ${prevLabel}. ` : ""}Green ▲/▼ means better, red means worse.
        </p>
      </div>
    </section>
  );
};
