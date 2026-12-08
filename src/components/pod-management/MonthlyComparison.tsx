import { useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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

type MetricKey = "leads" | "spend" | "siteVisits" | "cpl" | "costPerSiteVisit" | "cpm" | "quality" | "seo" | "engagement";

type WeekValues = { week: number } & Record<MetricKey, number | null>;

const CURRENT = "#b7790b"; // dark gold: the brand primary at readable contrast
const COMPARE = "#64748b"; // slate: the reference month

const inr = (v: number) => `₹${Math.round(v).toLocaleString("en-IN")}`;
const count = (v: number) => Math.round(v).toLocaleString("en-IN");

type Group = "Volume" | "Cost" | "Quality & content";
const METRICS: {
  key: MetricKey;
  label: string;
  group: Group;
  better: "up" | "down" | null;
  kind: "bar" | "line";
  fmt: (v: number) => string;
}[] = [
  { key: "leads", label: "Leads", group: "Volume", better: "up", kind: "bar", fmt: count },
  { key: "spend", label: "Spend", group: "Volume", better: null, kind: "bar", fmt: inr },
  { key: "siteVisits", label: "Site visits", group: "Volume", better: "up", kind: "bar", fmt: count },
  { key: "cpl", label: "Cost per lead", group: "Cost", better: "down", kind: "line", fmt: inr },
  { key: "costPerSiteVisit", label: "Cost per site visit", group: "Cost", better: "down", kind: "line", fmt: inr },
  { key: "cpm", label: "CPM", group: "Cost", better: "down", kind: "line", fmt: inr },
  { key: "quality", label: "Lead quality", group: "Quality & content", better: "up", kind: "line", fmt: (v) => `${v.toFixed(1)}%` },
  { key: "seo", label: "SEO overview", group: "Quality & content", better: "up", kind: "line", fmt: (v) => v.toFixed(1) },
  { key: "engagement", label: "Engagement rate", group: "Quality & content", better: "up", kind: "line", fmt: (v) => `${v.toFixed(2)}%` },
];
const GROUPS: Group[] = ["Volume", "Cost", "Quality & content"];

const monthLabel = (m: MonthRef, style: "long" | "short" = "short") =>
  new Date(m.year, m.month - 1, 1).toLocaleDateString("en-IN", { month: style, year: "numeric" });

const fromMeeting = (week: number, m: WeeklyMeeting | undefined, spend: number | null, leads: number | null): WeekValues => {
  const sv = m?.siteVisitsActual ?? null;
  return {
    week,
    leads,
    spend,
    siteVisits: sv,
    // CPL from real spend ÷ leads when we have it; the entered figure otherwise.
    cpl: spend !== null && leads ? spend / leads : (m?.cplActual ?? null),
    costPerSiteVisit: spend && sv ? spend / sv : (m?.costPerSiteVisitActual ?? null),
    cpm: m?.cpm ?? null,
    quality: m?.qualityPercentActual ?? null,
    seo: m?.seoOverview ?? null,
    engagement: m?.engagementRate ?? null,
  };
};

/**
 * Month figure for one metric: counts add up; CPL and cost per site visit are
 * spend ÷ result; lead quality is weighted by leads; the rest are the mean of
 * the weeks entered.
 */
const monthValue = (rows: WeekValues[], key: MetricKey): number | null => {
  const sum = (k: MetricKey, only?: (r: WeekValues) => boolean) =>
    rows.filter((r) => (only ? only(r) : true)).reduce((t, r) => t + (r[k] ?? 0), 0);
  if (key === "cpl") {
    const spend = sum("spend");
    const leads = sum("leads");
    if (spend > 0 && leads > 0) return spend / leads;
  }
  if (key === "costPerSiteVisit") {
    const withSv = (r: WeekValues) => (r.siteVisits ?? 0) > 0 && (r.spend ?? 0) > 0;
    const spend = sum("spend", withSv);
    const sv = sum("siteVisits", withSv);
    if (spend > 0 && sv > 0) return spend / sv;
  }
  if (key === "quality") {
    const withQ = rows.filter((r) => r.quality !== null && (r.leads ?? 0) > 0);
    const leads = withQ.reduce((t, r) => t + (r.leads ?? 0), 0);
    if (leads > 0) return (withQ.reduce((t, r) => t + (r.quality! * (r.leads ?? 0)) / 100, 0) / leads) * 100;
  }
  const vals = rows.map((r) => r[key]).filter((v): v is number => v !== null && v !== undefined && v !== 0);
  if (vals.length === 0) return null;
  const total = vals.reduce((a, b) => a + b, 0);
  return key === "leads" || key === "spend" || key === "siteVisits" ? total : total / vals.length;
};

const changeOf = (cur: number | null, prev: number | null) =>
  cur === null || prev === null || prev === 0 ? null : ((cur - prev) / Math.abs(prev)) * 100;

const Delta = ({ cur, prev, better, compact = false }: { cur: number | null; prev: number | null; better: "up" | "down" | null; compact?: boolean }) => {
  const pct = changeOf(cur, prev);
  if (pct === null) return null;
  const flat = Math.abs(pct) < 0.5;
  const good = flat || better === null ? null : (pct > 0) === (better === "up");
  const tone = good === null ? "bg-foreground/5 text-muted-foreground" : good ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive";
  return (
    <span
      className={cn("inline-flex items-center gap-0.5 whitespace-nowrap rounded-full font-semibold tabular-nums", compact ? "px-1.5 text-[10px]" : "px-2 py-0.5 text-[11px]", tone)}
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
  const [chartMetric, setChartMetric] = useState<MetricKey>("leads");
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

  const today = new Date();
  const curRows = weeks.map((w) => {
    const c = calculatedMetrics[w.weekNumber];
    const started = w.startDate <= today;
    return fromMeeting(
      w.weekNumber,
      meetings.find((m) => m.weekNumber === w.weekNumber),
      started && c ? ((c.totalSpend as number) ?? 0) : null,
      started && c ? ((c.totalLeads as number) ?? 0) : null,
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
  const elapsed = Math.max(1, weeks.filter((w) => w.startDate <= today).length);
  const partial = elapsed < weeks.length;
  const prevComparable = partial ? prevRows.slice(0, elapsed) : prevRows;
  const curLabel = monthLabel(current);
  const prevLabel = activeCompare ? monthLabel(activeCompare) : "";
  const curScope = partial ? "to date" : "full month";

  // Quick picks: the month before, and the same month a year earlier
  const prevMonth: MonthRef = selectedMonth === 1 ? { month: 12, year: selectedYear - 1 } : { month: selectedMonth - 1, year: selectedYear };
  const lastYear: MonthRef = { month: selectedMonth, year: selectedYear - 1 };
  const available = (m: MonthRef) => monthOptions.some((o) => o.month === m.month && o.year === m.year);
  const quickPicks = [
    { label: `Previous month · ${monthLabel(prevMonth)}`, m: prevMonth },
    { label: `Last year · ${monthLabel(lastYear)}`, m: lastYear },
  ].filter((q) => available(q.m));

  const metric = METRICS.find((m) => m.key === chartMetric)!;
  const chartData = Array.from({ length: weekCount }, (_, i) => ({
    name: `W${i + 1}`,
    current: curRows[i]?.[chartMetric] ?? null,
    compare: prevRows[i]?.[chartMetric] ?? null,
  }));
  const labelCls = "text-[11px] font-semibold uppercase tracking-wider text-muted-foreground";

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

  // One metric, both months: a pair of bars scaled to the larger value
  const metricCard = (m: (typeof METRICS)[number]) => {
    const cur = monthValue(curRows, m.key);
    const prev = activeCompare ? monthValue(prevComparable, m.key) : null;
    const max = Math.max(cur ?? 0, prev ?? 0) || 1;
    const active = chartMetric === m.key;
    const bar = (v: number | null, color: string, label: string, main: boolean) => (
      <div className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-2.5">
        <span className="truncate text-[11px] text-muted-foreground">{label}</span>
        <div className="h-1.5 overflow-hidden rounded-full bg-foreground/10" aria-hidden="true">
          <div className="h-full rounded-full" style={{ width: `${v ? Math.max(2, (v / max) * 100) : 0}%`, background: color }} />
        </div>
        <span className={cn("min-w-[4.5rem] text-right tabular-nums", main ? "font-display text-base font-bold" : "text-xs text-muted-foreground")}>
          {v === null ? "—" : m.fmt(v)}
        </span>
      </div>
    );
    return (
      <button
        key={m.key}
        type="button"
        onClick={() => setChartMetric(m.key)}
        aria-pressed={active}
        className={cn(
          "w-full rounded-xl px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          active ? "bg-primary/10 ring-1 ring-primary/40" : "hover:bg-foreground/[0.04]",
        )}
      >
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <p className={cn("text-xs", active ? "font-semibold text-foreground" : "text-muted-foreground")}>{m.label}</p>
          <Delta cur={cur} prev={prev} better={m.better} />
        </div>
        {activeCompare ? (
          <div className="space-y-1">
            {bar(cur, CURRENT, curLabel, true)}
            {bar(prev, COMPARE, prevLabel, false)}
          </div>
        ) : (
          <p className="font-display text-xl font-bold tabular-nums">{cur === null ? "—" : m.fmt(cur)}</p>
        )}
      </button>
    );
  };

  return (
    <div className="space-y-5">
      {/* 1. Pick the months */}
      <section className="glass rounded-3xl p-5 sm:p-6" aria-label="Months to compare">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold">Compare months</h3>
            <p className="text-sm text-muted-foreground">
              {monthLabel(current, "long")}
              {activeCompare ? ` against ${monthLabel(activeCompare, "long")}` : " against another month"}
              {partial && activeCompare ? ` · like for like over weeks 1–${elapsed}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: CURRENT }} aria-hidden="true" />
              {curLabel}
            </span>
            {activeCompare && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: COMPARE }} aria-hidden="true" />
                {prevLabel}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className={cn(labelCls, "mr-1")}>Compare with</span>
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
                <button type="button" onClick={() => onSelect(cm)} aria-pressed={active} className="py-1.5 pl-3 pr-1.5">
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
          {quickPicks.map((q) => (
            <button
              key={q.label}
              type="button"
              onClick={() => onAdd(q.m)}
              className="inline-flex items-center gap-1 rounded-full border border-dashed px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-primary hover:text-foreground"
            >
              <Plus className="h-3 w-3" />
              {q.label}
            </button>
          ))}
          <Select
            value=""
            onValueChange={(v) => {
              const [month, year] = v.split("-").map(Number);
              // Radix can fire a spurious empty change while this list re-filters.
              if (!month || !year) return;
              onAdd({ month, year });
            }}
          >
            <SelectTrigger className="h-8 w-[150px] rounded-full text-xs">
              <SelectValue placeholder="Other month…" />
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

        {/* 2. Every metric, both months */}
        <div className="mt-5 grid gap-3 md:grid-cols-3">
          {GROUPS.map((g) => (
            <div key={g} className="rounded-2xl border bg-card/70 p-2">
              <p className={cn(labelCls, "px-3 pb-1 pt-1.5")}>{g}</p>
              <div className="space-y-1">{METRICS.filter((m) => m.group === g).map(metricCard)}</div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          {partial && activeCompare ? `${curLabel} is to date and ${prevLabel} covers the same weeks (1–${elapsed}). ` : ""}Counts are totals; cost per lead and per site visit are spend ÷ result; lead quality is weighted by leads; the rest are the
          average of the weeks entered. Green means better, red worse. Click a metric to chart it.
        </p>
      </section>

      {/* 3. The chosen metric week by week, or every number as a table */}
      <section className="glass rounded-3xl p-5 sm:p-6" aria-label={`${metric.label} week by week`}>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold">{view === "graph" ? `${metric.label} week by week` : "Week by week"}</h3>
            <p className="text-sm text-muted-foreground">
              {view === "graph" ? "Week 1 against week 1, and so on" : "Every metric for each week; the pill is the change against the compared month"}
            </p>
          </div>
          <div className="inline-flex rounded-full bg-foreground/5 p-1" role="group" aria-label="View">
            {segBtn("graph", "Chart")}
            {segBtn("data", "Table")}
          </div>
        </div>

        {view === "graph" ? (
          chartData.every((d) => d.current === null && d.compare === null) ? (
            <p className="flex h-[260px] items-center justify-center rounded-2xl border border-dashed text-sm text-muted-foreground">
              No {metric.label.toLowerCase()} entered for these months yet
            </p>
          ) : (
            <div className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} barGap={4}>
                  <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeOpacity={0.6} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                    tickLine={false}
                    axisLine={{ stroke: "hsl(var(--border))" }}
                    padding={metric.kind === "line" ? { left: 28, right: 28 } : undefined}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                    tickLine={false}
                    axisLine={false}
                    width={64}
                    tickFormatter={(v: number) => metric.fmt(v)}
                  />
                  <Tooltip
                    cursor={metric.kind === "bar" ? { fill: "hsl(var(--foreground))", fillOpacity: 0.04 } : { stroke: "hsl(var(--muted-foreground))", strokeDasharray: "3 3" }}
                    content={({ active, payload, label }) => {
                      if (!active || !payload?.length) return null;
                      const p = payload[0].payload as (typeof chartData)[number];
                      return (
                        <div className="min-w-[180px] rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
                          <p className="mb-1 font-semibold">
                            Week {String(label).slice(1)} · {metric.label}
                          </p>
                          <p className="flex items-center justify-between gap-3">
                            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                              <span className="h-2 w-2 rounded-full" style={{ background: CURRENT }} />
                              {curLabel}
                            </span>
                            <span className="font-medium tabular-nums">{p.current === null ? "—" : metric.fmt(p.current)}</span>
                          </p>
                          {activeCompare && (
                            <p className="flex items-center justify-between gap-3">
                              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                                <span className="h-2 w-2 rounded-full" style={{ background: COMPARE }} />
                                {prevLabel}
                              </span>
                              <span className="font-medium tabular-nums">{p.compare === null ? "—" : metric.fmt(p.compare)}</span>
                            </p>
                          )}
                          {activeCompare && changeOf(p.current, p.compare) !== null && (
                            <p className="mt-1 flex justify-between gap-3 border-t pt-1">
                              <span className="text-muted-foreground">Change</span>
                              <Delta cur={p.current} prev={p.compare} better={metric.better} compact />
                            </p>
                          )}
                        </div>
                      );
                    }}
                  />
                  {metric.kind === "bar" ? (
                    <>
                      <Bar dataKey="current" name={curLabel} fill={CURRENT} radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} />
                      {activeCompare && <Bar dataKey="compare" name={prevLabel} fill={COMPARE} radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} />}
                    </>
                  ) : (
                    <>
                      <Line type="monotone" dataKey="current" stroke={CURRENT} strokeWidth={2} dot={{ r: 4, fill: CURRENT, stroke: "hsl(var(--card))", strokeWidth: 2 }} activeDot={{ r: 5 }} connectNulls={false} isAnimationActive={false} />
                      {activeCompare && (
                        <Line type="monotone" dataKey="compare" stroke={COMPARE} strokeWidth={2} strokeDasharray="4 3" dot={{ r: 4, fill: COMPARE, stroke: "hsl(var(--card))", strokeWidth: 2 }} activeDot={{ r: 5 }} connectNulls={false} isAnimationActive={false} />
                      )}
                    </>
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )
        ) : (
          <div className="overflow-x-auto rounded-2xl border bg-card/70">
            <table className="w-full min-w-[920px] text-sm">
              <thead>
                <tr className="border-b">
                  <th scope="col" rowSpan={2} className="px-3 py-2.5 text-left align-bottom text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Week
                  </th>
                  {GROUPS.map((g) => (
                    <th
                      key={g}
                      scope="colgroup"
                      colSpan={METRICS.filter((m) => m.group === g).length}
                      className="border-l px-3 pt-2.5 text-center text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/80"
                    >
                      {g}
                    </th>
                  ))}
                </tr>
                <tr className="border-b">
                  {METRICS.map((m, i) => (
                    <th
                      key={m.key}
                      scope="col"
                      className={cn(
                        "whitespace-nowrap px-3 pb-2.5 pt-1 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground",
                        (i === 0 || METRICS[i - 1].group !== m.group) && "border-l",
                      )}
                    >
                      {m.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: weekCount }, (_, i) => (
                  <tr key={i} className="border-b border-border/60 last:border-0 hover:bg-foreground/[0.025]">
                    <th scope="row" className="whitespace-nowrap px-3 py-2.5 text-left font-medium">Week {i + 1}</th>
                    {METRICS.map((m, j) => {
                      const a = curRows[i]?.[m.key] ?? null;
                      const b = prevRows[i]?.[m.key] ?? null;
                      return (
                        <td
                          key={m.key}
                          className={cn("whitespace-nowrap px-3 py-2.5 text-right tabular-nums", (j === 0 || METRICS[j - 1].group !== m.group) && "border-l")}
                        >
                          <div className="font-medium">{a === null ? "—" : m.fmt(a)}</div>
                          {activeCompare && (
                            <div className="mt-0.5 flex items-center justify-end gap-1 text-[11px] text-muted-foreground">
                              {b === null ? "—" : m.fmt(b)}
                              <Delta cur={a} prev={b} better={m.better} compact />
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t bg-foreground/[0.03] font-semibold">
                  <th scope="row" className="whitespace-nowrap px-3 py-2.5 text-left">
                    {curLabel} · {curScope}
                  </th>
                  {METRICS.map((m, j) => {
                    const v = monthValue(curRows, m.key);
                    return (
                      <td key={m.key} className={cn("px-3 py-2.5 text-right tabular-nums", (j === 0 || METRICS[j - 1].group !== m.group) && "border-l")}>
                        {v === null ? "—" : m.fmt(v)}
                      </td>
                    );
                  })}
                </tr>
                {activeCompare && (
                  <tr className="border-t text-muted-foreground">
                    <th scope="row" className="whitespace-nowrap px-3 py-2.5 text-left font-medium">
                      {prevLabel} · full month
                    </th>
                    {METRICS.map((m, j) => {
                      const v = monthValue(prevRows, m.key);
                      return (
                        <td key={m.key} className={cn("px-3 py-2.5 text-right tabular-nums", (j === 0 || METRICS[j - 1].group !== m.group) && "border-l")}>
                          {v === null ? "—" : m.fmt(v)}
                        </td>
                      );
                    })}
                  </tr>
                )}
              </tfoot>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
