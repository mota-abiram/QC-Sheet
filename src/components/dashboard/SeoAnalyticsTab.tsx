import { useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { format } from "date-fns";
import { Download, RefreshCw, BarChart3, Plus, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  useGa4Metrics,
  getRange,
  rowsToCsv,
  type Ga4RangePreset,
  type Ga4DailyRow,
} from "@/hooks/useGa4Metrics";
import { SeoDataEntryDialog } from "@/components/dashboard/SeoDataEntryDialog";

interface SeoAnalyticsTabProps {
  clientId: string;
  clientName: string;
  gaPropertyId?: string;
  canManage: boolean;
}

const RANGE_OPTIONS: { value: Ga4RangePreset; label: string }[] = [
  { value: "last7Days", label: "7 days" },
  { value: "last30Days", label: "30 days" },
  { value: "last90Days", label: "90 days" },
  { value: "thisMonth", label: "This month" },
  { value: "lastMonth", label: "Last month" },
];

const TOTAL = "#b7790b"; // all sessions
const ORGANIC = "#0e8a6a"; // organic search sessions

const fmtNumber = (n: number) => new Intl.NumberFormat("en-IN").format(Math.round(n || 0));
const fmtPct = (n: number) => `${(n || 0).toFixed(1)}%`;
const fmtDuration = (s: number) => {
  if (!s) return "0s";
  const m = Math.floor(s / 60);
  const rem = Math.floor(s % 60);
  return m ? `${m}m ${rem}s` : `${rem}s`;
};
// "YYYY-MM-DD" built by hand: new Date(string) would read it as UTC.
const toDate = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y, m - 1, day);
};
const fmtDate = (d: string) => format(toDate(d), "dd MMM yyyy");

export const SeoAnalyticsTab = ({
  clientId,
  clientName,
  gaPropertyId,
  canManage,
}: SeoAnalyticsTabProps) => {
  const [preset, setPreset] = useState<Ga4RangePreset>("last30Days");
  const [backfilling, setBackfilling] = useState(false);
  const [entryOpen, setEntryOpen] = useState(false);
  const [editRow, setEditRow] = useState<Ga4DailyRow | null>(null);
  const { rows, summary, loading, error, refetch } = useGa4Metrics(clientId, preset);

  const openAdd = () => {
    setEditRow(null);
    setEntryOpen(true);
  };
  const openEdit = (row: Ga4DailyRow) => {
    setEditRow(row);
    setEntryOpen(true);
  };

  // No GA4 property configured for this client.
  if (!gaPropertyId) {
    return (
      <section className="glass flex flex-col items-center gap-3 rounded-3xl px-6 py-16 text-center">
        <span className="rounded-2xl bg-primary/10 p-3">
          <BarChart3 className="h-7 w-7 text-primary" />
        </span>
        <h2 className="text-lg font-semibold">No GA4 property connected</h2>
        <p className="max-w-md text-sm text-muted-foreground">
          Add the numeric GA4 Property ID in this client&apos;s settings (Edit Client) to start syncing Google
          Analytics 4 data here.
        </p>
      </section>
    );
  }

  const handleExport = () => {
    const blob = rowsToCsv(rows);
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `analytics_${clientName}_${preset}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  };

  const handleBackfill = async () => {
    setBackfilling(true);
    try {
      const { data, error: fnError } = await supabase.functions.invoke("ga4-backfill", {
        body: { clientId, days: 30 },
      });
      if (fnError) {
        let message = fnError.message;
        try {
          const body = await (fnError as any).context?.json?.();
          if (body?.error) message = body.hint ? `${body.error} — ${body.hint}` : body.error;
        } catch {
          /* fall back to fnError.message */
        }
        // The function isn't deployed yet — guide the user to manual entry.
        if (/failed to send a request to the edge function/i.test(message)) {
          message =
            "GA4 auto-sync isn't set up yet (the ga4-backfill function isn't deployed). Use \"Add Data\" to enter metrics manually, or deploy the edge functions — see GA4_SEO_MERGE.md.";
        }
        throw new Error(message);
      }
      const synced = data?.backfill?.recordsSynced ?? 0;
      if (data?.backfill?.error) {
        toast.error(`Backfill issue: ${data.backfill.error}`);
      } else {
        toast.success(`Synced ${synced} day(s) of GA4 data`);
      }
      await refetch();
    } catch (e: any) {
      toast.error(e.message || "Backfill failed");
    } finally {
      setBackfilling(false);
    }
  };

  const range = getRange(preset);
  const rangeLabel = `${fmtDate(range.from)} – ${fmtDate(range.to)}`;
  const totalPageviews = summary?.totalPageviews ?? 0;
  const totalNewUsers = summary?.totalNewUsers ?? 0;
  const avgDuration = summary?.avgSessionDuration ?? 0;
  const perDay = (n: number) => (rows.length ? n / rows.length : 0);
  // Until GA4 returns the distinct count, users are the sum of daily users
  const usersNote = summary && !summary.usersAreDistinct ? " · sum of daily users" : "";

  return (
    <div className="space-y-6">
      {/* Header + controls */}
      <section className="glass rounded-3xl p-5 sm:p-6" aria-label="SEO and GA4 analytics">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold">SEO / GA4 analytics</h2>
            <p className="text-sm text-muted-foreground">
              {rangeLabel} · GA4 property {gaPropertyId}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap rounded-full bg-foreground/5 p-1" role="group" aria-label="Date range">
              {RANGE_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => setPreset(o.value)}
                  aria-pressed={preset === o.value}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-semibold transition-colors",
                    preset === o.value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {o.label}
                </button>
              ))}
            </div>
            <Button variant="outline" size="sm" onClick={handleExport} disabled={rows.length === 0} className="gap-1.5">
              <Download className="h-4 w-4" />
              CSV
            </Button>
            {canManage && (
              <>
                <Button variant="outline" size="sm" onClick={handleBackfill} disabled={backfilling} className="gap-1.5">
                  <RefreshCw className={cn("h-4 w-4", backfilling && "animate-spin")} />
                  {backfilling ? "Syncing…" : "Backfill 30 days"}
                </Button>
                <Button size="sm" onClick={openAdd} className="gap-1.5">
                  <Plus className="h-4 w-4" />
                  Add data
                </Button>
              </>
            )}
          </div>
        </div>

        {error && (
          <p className="mt-4 rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
            {error}
          </p>
        )}

        {loading ? (
          <div className="flex justify-center py-16">
            <LoadingSpinner text="Loading analytics..." size="lg" />
          </div>
        ) : (
          summary && (
            <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
              <Kpi
                label="Sessions"
                value={fmtNumber(summary.totalSessions)}
                hint={`${fmtNumber(perDay(summary.totalSessions))} / day`}
                spark={rows.map((r) => r.sessions)}
                color={TOTAL}
              />
              <Kpi
                label="Organic sessions"
                value={fmtNumber(summary.totalOrganicSessions)}
                hint={`${fmtPct(summary.organicPercentage)} of sessions`}
                spark={rows.map((r) => r.organic_sessions)}
                color={ORGANIC}
                share={summary.organicPercentage}
              />
              <Kpi
                label="Users"
                value={fmtNumber(summary.totalUsers)}
                hint={`${fmtNumber(totalNewUsers)} new${usersNote}`}
                spark={rows.map((r) => r.users)}
                color={TOTAL}
              />
              <Kpi
                label="Pageviews"
                value={fmtNumber(totalPageviews)}
                hint={summary.totalSessions ? `${(totalPageviews / summary.totalSessions).toFixed(1)} pages / session` : undefined}
                spark={rows.map((r) => r.pageviews)}
                color={TOTAL}
              />
              <Kpi label="Engagement" value={fmtDuration(avgDuration)} hint={`Avg. session · ${fmtPct(summary.avgBounceRate)} bounce`} />
            </div>
          )
        )}
      </section>

      {!loading &&
        (rows.length === 0 ? (
          <section className="glass flex flex-col items-center gap-3 rounded-3xl px-6 py-16 text-center">
            <span className="rounded-2xl bg-foreground/5 p-3">
              <BarChart3 className="h-7 w-7 text-muted-foreground" />
            </span>
            <h3 className="text-lg font-semibold">No data for this range</h3>
            <p className="max-w-md text-sm text-muted-foreground">
              GA4 syncs daily at 05:00 UTC.{canManage && " Use Backfill to pull the last 30 days now, or Add data to enter it by hand."}
            </p>
          </section>
        ) : (
          <>
            {/* Trend */}
            <section className="glass rounded-3xl p-5 sm:p-6" aria-label="Sessions trend">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold">Sessions trend</h3>
                  <p className="text-sm text-muted-foreground">Daily sessions, with the organic search share inside them</p>
                </div>
                <div className="flex items-center gap-4 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: TOTAL }} />
                    All sessions
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: ORGANIC }} />
                    Organic
                  </span>
                </div>
              </div>
              <div className="h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                    <defs>
                      <linearGradient id="seoTotal" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={TOTAL} stopOpacity={0.22} />
                        <stop offset="100%" stopColor={TOTAL} stopOpacity={0.02} />
                      </linearGradient>
                      <linearGradient id="seoOrganic" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={ORGANIC} stopOpacity={0.3} />
                        <stop offset="100%" stopColor={ORGANIC} stopOpacity={0.04} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeOpacity={0.6} />
                    <XAxis
                      dataKey="date"
                      tickFormatter={(d) => format(toDate(String(d)), "dd MMM")}
                      tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                      tickLine={false}
                      axisLine={{ stroke: "hsl(var(--border))" }}
                      minTickGap={24}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                      tickLine={false}
                      axisLine={false}
                      allowDecimals={false}
                      width={44}
                      tickFormatter={(v: number) => fmtNumber(v)}
                    />
                    <Tooltip
                      cursor={{ stroke: "hsl(var(--muted-foreground))", strokeDasharray: "3 3" }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const r = payload[0].payload as Ga4DailyRow;
                        const share = r.sessions ? (r.organic_sessions / r.sessions) * 100 : 0;
                        return (
                          <div className="min-w-[170px] rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
                            <p className="mb-1 font-semibold">{format(toDate(r.date), "EEE, dd MMM yyyy")}</p>
                            <p className="flex justify-between gap-3">
                              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: TOTAL }} />
                                Sessions
                              </span>
                              <span className="font-medium tabular-nums">{fmtNumber(r.sessions)}</span>
                            </p>
                            <p className="flex justify-between gap-3">
                              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: ORGANIC }} />
                                Organic
                              </span>
                              <span className="font-medium tabular-nums">
                                {fmtNumber(r.organic_sessions)} <span className="text-muted-foreground">({share.toFixed(0)}%)</span>
                              </span>
                            </p>
                          </div>
                        );
                      }}
                    />
                    <Area type="monotone" dataKey="sessions" stroke={TOTAL} strokeWidth={2} fill="url(#seoTotal)" isAnimationActive={false} activeDot={{ r: 4, stroke: "hsl(var(--card))", strokeWidth: 2 }} />
                    <Area type="monotone" dataKey="organic_sessions" stroke={ORGANIC} strokeWidth={2} fill="url(#seoOrganic)" isAnimationActive={false} activeDot={{ r: 4, stroke: "hsl(var(--card))", strokeWidth: 2 }} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* Daily breakdown */}
            <section className="glass rounded-3xl p-5 sm:p-6" aria-label="Daily breakdown">
              <div className="mb-4">
                <h3 className="text-lg font-semibold">Daily breakdown</h3>
                <p className="text-sm text-muted-foreground">
                  {rows.length} day{rows.length === 1 ? "" : "s"} · newest first
                </p>
              </div>
              <div className="max-h-[520px] overflow-auto rounded-2xl border bg-card/60">
                <table className="w-full min-w-[820px] text-sm">
                  <thead className="sticky top-0 z-10 bg-card shadow-[0_1px_0_hsl(var(--border))]">
                    <tr>
                      {["Date", "Sessions", "Organic", "Users", "New users", "Pageviews", "Avg. duration", "Bounce rate"].map((h, i) => (
                        <th
                          key={h}
                          scope="col"
                          className={cn(
                            "px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap",
                            i === 0 ? "text-left" : "text-right",
                          )}
                        >
                          {h}
                        </th>
                      ))}
                      {canManage && (
                        <th scope="col" className="w-10">
                          <span className="sr-only">Edit</span>
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {[...rows].reverse().map((r) => {
                      const d = toDate(r.date);
                      const share = r.sessions ? (r.organic_sessions / r.sessions) * 100 : 0;
                      return (
                        <tr key={r.date} className="group border-t border-border/60 transition-colors hover:bg-foreground/[0.025]">
                          <th scope="row" className="px-3 py-2.5 text-left font-normal whitespace-nowrap">
                            <span className="font-medium tabular-nums">{format(d, "dd MMM")}</span>
                            <span className="ml-2 text-xs text-muted-foreground">{format(d, "EEE")}</span>
                          </th>
                          <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{fmtNumber(r.sessions)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {fmtNumber(r.organic_sessions)}
                            <span className="ml-1.5 text-xs text-muted-foreground">{share.toFixed(0)}%</span>
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtNumber(r.users)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtNumber(r.new_users)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtNumber(r.pageviews)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtDuration(r.avg_session_duration)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtPct(r.bounce_rate)}</td>
                          {canManage && (
                            <td className="px-2 py-1.5 text-right">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 opacity-50 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                                onClick={() => openEdit(r)}
                                aria-label={`Edit ${fmtDate(r.date)}`}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                  {summary && (
                    <tfoot className="sticky bottom-0 bg-card shadow-[0_-1px_0_hsl(var(--border))]">
                      <tr className="font-semibold">
                        <th scope="row" className="px-3 py-3 text-left">Total</th>
                        <td className="px-3 py-3 text-right tabular-nums">{fmtNumber(summary.totalSessions)}</td>
                        <td className="px-3 py-3 text-right tabular-nums">
                          {fmtNumber(summary.totalOrganicSessions)}
                          <span className="ml-1.5 text-xs font-normal text-muted-foreground">{summary.organicPercentage.toFixed(0)}%</span>
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">{fmtNumber(summary.totalUsers)}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{fmtNumber(totalNewUsers)}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{fmtNumber(totalPageviews)}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{fmtDuration(avgDuration)}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{fmtPct(summary.avgBounceRate)}</td>
                        {canManage && <td />}
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </section>
          </>
        ))}

      {canManage && (
        <SeoDataEntryDialog
          open={entryOpen}
          onOpenChange={setEntryOpen}
          clientId={clientId}
          initial={editRow}
          onSaved={refetch}
        />
      )}
    </div>
  );
};

/** KPI tile with an optional sparkline (one series, so no legend). */
function Kpi({
  label,
  value,
  hint,
  spark,
  color,
  share,
}: {
  label: string;
  value: string;
  hint?: string;
  spark?: number[];
  color?: string;
  share?: number;
}) {
  const pts = (spark ?? []).map((v) => v || 0);
  const max = Math.max(1, ...pts);
  const path =
    pts.length > 1
      ? pts.map((v, i) => `${i === 0 ? "M" : "L"}${((i / (pts.length - 1)) * 100).toFixed(2)},${(22 - (v / max) * 20).toFixed(2)}`).join(" ")
      : "";
  return (
    <div className="rounded-2xl border bg-card/70 p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-2xl font-bold tabular-nums">{value}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {share !== undefined ? (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-foreground/10" aria-hidden="true">
          <div className="h-full rounded-full" style={{ width: `${Math.min(100, share)}%`, backgroundColor: color }} />
        </div>
      ) : (
        path && (
          <svg viewBox="0 0 100 24" preserveAspectRatio="none" className="mt-2 h-6 w-full" aria-hidden="true">
            <path d={path} fill="none" stroke={color} strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          </svg>
        )
      )}
    </div>
  );
}
