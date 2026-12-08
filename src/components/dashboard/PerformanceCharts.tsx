import { useState } from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import {
  ComposedChart,
  Line,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { DailyPerformance } from "@/types/dashboard";
import { formatCurrency } from "@/utils/calculations";
import { cn } from "@/lib/utils";
import { PLATFORM_DOT, PLATFORM_HEX, compactINR } from "./platform-colors";

interface PerformanceChartsProps {
  dailyPerformance: DailyPerformance[];
  googleBudget: number;
  metaBudget: number;
  daysInMonth: number;
  selectedMonth: number;
  selectedYear: number;
}

type View = "spend" | "leads";

interface Point {
  day: number;
  label: string;
  projected: boolean;
  googleSpend?: number;
  metaSpend?: number;
  googleLeads?: number;
  metaLeads?: number;
  projGoogleSpend?: number;
  projMetaSpend?: number;
  projGoogleLeads?: number;
  projMetaLeads?: number;
}

const AXIS_TICK = { fontSize: 11, fill: "hsl(var(--muted-foreground))" };

const ChartTooltip = ({
  active,
  payload,
  view,
}: {
  active?: boolean;
  payload?: { payload: Point }[];
  view: View;
}) => {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  const g = view === "spend" ? (p.googleSpend ?? p.projGoogleSpend) : (p.googleLeads ?? p.projGoogleLeads);
  const m = view === "spend" ? (p.metaSpend ?? p.projMetaSpend) : (p.metaLeads ?? p.projMetaLeads);
  if (g === undefined && m === undefined) return null;
  const fmt = (v: number) => (view === "spend" ? formatCurrency(v) : v.toLocaleString("en-IN"));
  return (
    <div className="min-w-[170px] rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <span className="font-semibold">{p.label}</span>
        {p.projected && <span className="rounded bg-foreground/5 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">Projected</span>}
      </div>
      {[
        { key: "google" as const, name: "Google", v: g },
        { key: "meta" as const, name: "Meta", v: m },
      ].map((r) => (
        <div key={r.key} className="flex items-center justify-between gap-4 py-0.5">
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <span aria-hidden="true" className={cn("h-2 w-2 rounded-full", PLATFORM_DOT[r.key])} />
            {r.name}
          </span>
          <span className="font-medium tabular-nums">{r.v === undefined ? "—" : fmt(r.v)}</span>
        </div>
      ))}
      <div className="mt-1 flex justify-between border-t pt-1 font-semibold">
        <span>Total</span>
        <span className="tabular-nums">{fmt((g ?? 0) + (m ?? 0))}</span>
      </div>
    </div>
  );
};

const Summary = ({ label, value, hint }: { label: string; value: string; hint?: string }) => (
  <div>
    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
    <p className="mt-0.5 text-lg font-semibold tabular-nums">{value}</p>
    {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
  </div>
);

export const PerformanceCharts = ({
  dailyPerformance,
  googleBudget,
  metaBudget,
  daysInMonth,
  selectedMonth,
  selectedYear,
}: PerformanceChartsProps) => {
  const [view, setView] = useState<View>("spend");

  const today = new Date();
  const isCurrentMonth = today.getMonth() + 1 === selectedMonth && today.getFullYear() === selectedYear;
  const currentDay = isCurrentMonth ? today.getDate() : daysInMonth;

  const daysWithData = dailyPerformance.length;
  const sum = (k: "googleSpend" | "metaSpend" | "googleLeads" | "metaLeads") =>
    dailyPerformance.reduce((t, d) => t + (d[k] || 0), 0);
  const totals = { googleSpend: sum("googleSpend"), metaSpend: sum("metaSpend"), googleLeads: sum("googleLeads"), metaLeads: sum("metaLeads") };
  const avg = (v: number) => (daysWithData > 0 ? v / daysWithData : 0);

  const byDate = new Map(dailyPerformance.map((d) => [d.date, d]));
  const monthShort = new Date(selectedYear, selectedMonth - 1, 1).toLocaleDateString("en-IN", { month: "short" });

  // The projection starts from the last day that has data (usually yesterday).
  let lastDataDay = 0;
  for (let day = 1; day <= currentDay; day++) {
    if (byDate.has(`${selectedYear}-${String(selectedMonth).padStart(2, "0")}-${String(day).padStart(2, "0")}`)) lastDataDay = day;
  }

  const hasFuture = isCurrentMonth && lastDataDay > 0 && lastDataDay < daysInMonth;
  const data: Point[] = [];
  for (let day = 1; day <= daysInMonth; day++) {
    const date = `${selectedYear}-${String(selectedMonth).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const label = `${String(day).padStart(2, "0")} ${monthShort}`;
    const d = byDate.get(date);
    if (day <= lastDataDay || (day <= currentDay && !hasFuture)) {
      data.push({
        day,
        label,
        projected: false,
        googleSpend: d?.googleSpend,
        metaSpend: d?.metaSpend,
        googleLeads: d?.googleLeads,
        metaLeads: d?.metaLeads,
        // Join the projected line to the last actual point.
        projGoogleSpend: day === lastDataDay && hasFuture && d ? d.googleSpend : undefined,
        projMetaSpend: day === lastDataDay && hasFuture && d ? d.metaSpend : undefined,
      });
    } else if (!hasFuture) {
      data.push({ day, label, projected: false });
    } else {
      data.push({
        day,
        label,
        projected: true,
        projGoogleSpend: avg(totals.googleSpend),
        projMetaSpend: avg(totals.metaSpend),
        projGoogleLeads: Math.round(avg(totals.googleLeads)),
        projMetaLeads: Math.round(avg(totals.metaLeads)),
      });
    }
  }

  const hasProjection = hasFuture;
  const totalSpend = totals.googleSpend + totals.metaSpend;
  const totalLeads = totals.googleLeads + totals.metaLeads;
  const remainingDays = daysInMonth - lastDataDay;
  const projectedSpend = totalSpend + avg(totalSpend) * remainingDays;
  const projectedLeads = totalLeads + Math.round(avg(totalLeads)) * remainingDays;
  const peak = dailyPerformance.reduce<DailyPerformance | null>((best, d) => {
    const v = view === "spend" ? d.googleSpend + d.metaSpend : d.googleLeads + d.metaLeads;
    const b = best ? (view === "spend" ? best.googleSpend + best.metaSpend : best.googleLeads + best.metaLeads) : -1;
    return v > b ? d : best;
  }, null);
  const peakValue = peak ? (view === "spend" ? peak.googleSpend + peak.metaSpend : peak.googleLeads + peak.metaLeads) : 0;
  const peakLabel = peak ? new Date(`${peak.date}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short" }) : undefined;

  const spend = view === "spend";
  const fmt = (v: number) => (spend ? formatCurrency(v) : Math.round(v).toLocaleString("en-IN"));
  const tickEvery = daysInMonth > 20 ? 5 : 2;

  return (
    <section className="glass rounded-3xl p-5 sm:p-6" aria-label="Daily trends">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Daily trends</h2>
          <p className="text-sm text-muted-foreground">
            Day-by-day {spend ? "spend (excl. GST)" : "leads"} by platform
            {hasProjection && " · rest of month projected from the daily average"}
          </p>
        </div>
        {/* Legend: identity is in the dot + name, projection in the line style */}
        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
          {(["google", "meta"] as const).map((k) => (
            <span key={k} className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className={cn("h-2 w-2 rounded-full", PLATFORM_DOT[k])} />
              {k === "google" ? "Google" : "Meta"}
            </span>
          ))}
          {hasProjection && (
            <span className="inline-flex items-center gap-1.5">
              {spend ? (
                <svg width="18" height="4" aria-hidden="true"><line x1="0" y1="2" x2="18" y2="2" stroke="currentColor" strokeWidth="2" strokeDasharray="4 3" /></svg>
              ) : (
                <span aria-hidden="true" className="h-2 w-3 rounded-sm bg-foreground/20" />
              )}
              Projected
            </span>
          )}
        </div>
      </div>

      <TabsPrimitive.Root value={view} onValueChange={(v) => setView(v as View)}>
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

      <div className="mb-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Summary label={spend ? "Spend MTD" : "Leads MTD"} value={fmt(spend ? totalSpend : totalLeads)} />
        <Summary
          label="Daily average"
          value={spend ? formatCurrency(avg(totalSpend)) : avg(totalLeads).toFixed(1)}
          hint={`${daysWithData} day${daysWithData === 1 ? "" : "s"} of data`}
        />
        <Summary label="Best day" value={peak ? fmt(peakValue) : "—"} hint={peakLabel} />
        <Summary
          label="Month-end projection"
          value={daysWithData > 0 ? fmt(spend ? projectedSpend : projectedLeads) : "—"}
          hint={spend && googleBudget + metaBudget > 0 ? `of ${formatCurrency(googleBudget + metaBudget)} budget` : undefined}
        />
      </div>

      <div className="h-[300px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="20%">
            <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeOpacity={0.6} />
            <XAxis
              dataKey="day"
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={{ stroke: "hsl(var(--border))" }}
              ticks={data.filter((p) => p.day === 1 || p.day % tickEvery === 0).map((p) => p.day)}
              tickFormatter={(d: number) => `${d} ${monthShort}`}
            />
            <YAxis
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              width={52}
              allowDecimals={false}
              tickFormatter={(v: number) => (spend ? compactINR(v) : String(v))}
            />
            <Tooltip
              content={<ChartTooltip view={view} />}
              cursor={spend ? { stroke: "hsl(var(--muted-foreground))", strokeWidth: 1, strokeDasharray: "3 3" } : { fill: "hsl(var(--foreground) / 0.04)" }}
            />
            {spend ? (
              <>
                <Line type="monotone" dataKey="googleSpend" stroke={PLATFORM_HEX.google} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "hsl(var(--card))" }} connectNulls={false} isAnimationActive={false} />
                <Line type="monotone" dataKey="metaSpend" stroke={PLATFORM_HEX.meta} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "hsl(var(--card))" }} connectNulls={false} isAnimationActive={false} />
                <Line type="monotone" dataKey="projGoogleSpend" stroke={PLATFORM_HEX.google} strokeOpacity={0.6} strokeWidth={2} strokeDasharray="4 3" dot={false} activeDot={false} connectNulls isAnimationActive={false} />
                <Line type="monotone" dataKey="projMetaSpend" stroke={PLATFORM_HEX.meta} strokeOpacity={0.6} strokeWidth={2} strokeDasharray="4 3" dot={false} activeDot={false} connectNulls isAnimationActive={false} />
              </>
            ) : (
              <>
                {/* Stacked per day; a surface-coloured stroke gives the 2px gap between segments */}
                <Bar dataKey="googleLeads" stackId="leads" fill={PLATFORM_HEX.google} stroke="hsl(var(--card))" strokeWidth={1} isAnimationActive={false} />
                <Bar dataKey="metaLeads" stackId="leads" fill={PLATFORM_HEX.meta} stroke="hsl(var(--card))" strokeWidth={1} radius={[3, 3, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="projGoogleLeads" stackId="leads" fill={PLATFORM_HEX.google} fillOpacity={0.25} stroke="hsl(var(--card))" strokeWidth={1} isAnimationActive={false} />
                <Bar dataKey="projMetaLeads" stackId="leads" fill={PLATFORM_HEX.meta} fillOpacity={0.25} stroke="hsl(var(--card))" strokeWidth={1} radius={[3, 3, 0, 0]} isAnimationActive={false} />
              </>
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Exact daily figures are in the table below.</p>
    </section>
  );
};
