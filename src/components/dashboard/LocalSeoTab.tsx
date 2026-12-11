import { useCallback, useEffect, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { format } from "date-fns";
import { Download, ExternalLink, MapPin, RefreshCw, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { LinkGbpListing } from "@/components/dashboard/LinkGbpListing";
import { chartTooltipStyle } from "@/components/dashboard/chart-tooltip";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { change, gbpPeriod, gbpTotals, GBP_DELAY_DAYS, type GbpDay } from "@/utils/localSeo";

export interface GbpReport {
  title: string;
  address: string | null;
  mapsUri: string | null;
  daily: GbpDay[];
  previous: ({ startDate: string; endDate: string } & Omit<GbpDay, "date">) | null;
  keywords: { keyword: string; impressions: number | null; threshold: number | null }[] | null;
  reviews:
    | { averageRating: number | null; totalCount: number; inPeriod: { rating: number; date: string; comment: string | null; replied: boolean }[] }
    | { error: string };
}

type State =
  | { state: "loading" }
  | { state: "not_linked" }
  | { state: "not_connected" }
  | { state: "not_published" }
  | { state: "error"; error: string }
  | { state: "ok"; report: GbpReport };

interface LocalSeoTabProps {
  clientId: string;
  clientName: string;
  locationLinked: boolean;
  /** May this user choose the client's listing? */
  canLink: boolean;
  onLinked: () => void;
  month: number;
  year: number;
}

const SEARCH = "#b7790b";
const MAPS = "#0e8a6a";

const fmtNumber = (n: number) => new Intl.NumberFormat("en-IN").format(Math.round(n || 0));
// "YYYY-MM-DD" built by hand: new Date(string) would read it as UTC.
const toDate = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y, m - 1, day);
};

export const LocalSeoTab = ({ clientId, clientName, locationLinked, canLink, onLinked, month, year }: LocalSeoTabProps) => {
  const [data, setData] = useState<State>({ state: "loading" });
  const request = useRef(0);

  const load = useCallback(async () => {
    const id = ++request.current;
    const period = gbpPeriod(month, year);
    if (!locationLinked) return setData({ state: "not_linked" });
    if (!period) return setData({ state: "not_published" });
    setData({ state: "loading" });
    const { data: res, error } = await supabase.functions.invoke("gbp-report", { body: { clientId, ...period } });
    if (id !== request.current) return; // the month or client changed meanwhile
    if (error || !res?.state) setData({ state: "error", error: error?.message || res?.error || "No response" });
    else setData(res as State);
  }, [clientId, locationLinked, month, year]);

  useEffect(() => {
    load();
  }, [load]);

  if (data.state === "loading") {
    return (
      <section className="glass flex justify-center rounded-3xl py-16">
        <LoadingSpinner text="Loading Business Profile data..." size="lg" />
      </section>
    );
  }

  if (data.state === "not_linked") {
    return (
      <Notice
        title="No Business Profile location chosen"
        action={canLink && <LinkGbpListing key={clientId} clientId={clientId} onLinked={onLinked} />}
      >
        {canLink
          ? `Choose the listing that belongs to ${clientName}.`
          : "Ask an admin or POD manager to link this client's listing."}
      </Notice>
    );
  }
  if (data.state === "not_connected") {
    return (
      <Notice title="Google Business Profile is not connected">
        An admin needs to open Clients and click &quot;Connect Business Profile&quot; once, with the Google account that
        manages the listings.
      </Notice>
    );
  }
  if (data.state === "not_published") {
    return (
      <Notice title="Nothing published for this month yet">
        Google publishes Business Profile numbers about {GBP_DELAY_DAYS} days late. Pick an earlier month.
      </Notice>
    );
  }
  if (data.state === "error") {
    return (
      <Notice title="Google Business Profile data could not be loaded" onRetry={load}>
        {data.error}
        {/quota|429|has not been used|disabled|403/i.test(data.error) &&
          " — check that the Business Profile APIs are enabled for the Google Cloud project and that Google has approved it for Business Profile access."}
      </Notice>
    );
  }

  return <LocalSeoReport report={data.report} clientName={clientName} onRefresh={load} />;
};

export const LocalSeoReport = ({ report, clientName, onRefresh }: { report: GbpReport; clientName: string; onRefresh: () => void }) => {
  const now = gbpTotals(report.daily);
  const before = report.previous ? gbpTotals([report.previous]) : null;
  const first = report.daily[0]?.date;
  const last = report.daily[report.daily.length - 1]?.date;
  const period = first && last ? `${format(toDate(first), "dd MMM")} – ${format(toDate(last), "dd MMM yyyy")}` : "No days published";
  const compared = report.previous
    ? `${format(toDate(report.previous.startDate), "dd MMM")} – ${format(toDate(report.previous.endDate), "dd MMM")}`
    : null;
  const chart = report.daily.map((d) => ({ date: d.date, search: d.searchMobile + d.searchDesktop, maps: d.mapsMobile + d.mapsDesktop }));
  const reviews = "error" in report.reviews ? null : report.reviews;

  const exportCsv = () => {
    const head = ["Date", "Search views", "Maps views", "Calls", "Website clicks", "Direction requests"];
    const lines = report.daily.map((d) =>
      [d.date, d.searchMobile + d.searchDesktop, d.mapsMobile + d.mapsDesktop, d.calls, d.website, d.directions].join(","),
    );
    const url = URL.createObjectURL(new Blob([[head.join(","), ...lines].join("\n")], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `local_seo_${clientName}_${first ?? ""}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <section className="glass rounded-3xl p-5 sm:p-6" aria-label="Local SEO summary">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold">Local SEO · {report.title}</h2>
            <p className="text-sm text-muted-foreground">
              {period}
              {report.address ? ` · ${report.address}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {report.mapsUri && (
              <Button variant="outline" size="sm" className="gap-1.5" asChild>
                <a href={report.mapsUri} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="h-4 w-4" />
                  View on Maps
                </a>
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={!report.daily.length} className="gap-1.5">
              <Download className="h-4 w-4" />
              CSV
            </Button>
            <Button variant="outline" size="sm" onClick={onRefresh} className="gap-1.5">
              <RefreshCw className="h-4 w-4" />
              Sync data
            </Button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Kpi label="Profile views" value={now.views} delta={change(now.views, before?.views)} hint={`${fmtNumber(now.search)} search · ${fmtNumber(now.maps)} maps`} />
          <Kpi label="Calls" value={now.calls} delta={change(now.calls, before?.calls)} />
          <Kpi label="Website clicks" value={now.website} delta={change(now.website, before?.website)} />
          <Kpi label="Direction requests" value={now.directions} delta={change(now.directions, before?.directions)} />
          <div className="rounded-2xl border bg-card/70 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Rating</p>
            <p className="mt-1 flex items-center gap-1.5 font-display text-2xl font-bold tabular-nums">
              {reviews?.averageRating ? reviews.averageRating.toFixed(1) : "—"}
              <Star className="h-5 w-5 fill-primary text-primary" aria-hidden="true" />
            </p>
            <p className="text-xs text-muted-foreground">
              {reviews ? `${fmtNumber(reviews.totalCount)} reviews · ${reviews.inPeriod.length} new` : "Reviews unavailable"}
            </p>
          </div>
        </div>
        {compared && <p className="mt-3 text-xs text-muted-foreground">Changes are against {compared}.</p>}
      </section>

      <section className="glass rounded-3xl p-5 sm:p-6" aria-label="Daily profile views">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold">Profile views by day</h3>
            <p className="text-sm text-muted-foreground">How often the listing was seen on Google Search and on Maps</p>
          </div>
          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            <Legend color={SEARCH} label="Search" />
            <Legend color={MAPS} label="Maps" />
          </div>
        </div>
        <div className="h-[280px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chart} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeOpacity={0.6} />
              <XAxis dataKey="date" tickFormatter={(d) => format(toDate(String(d)), "dd MMM")} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={{ stroke: "hsl(var(--border))" }} minTickGap={24} />
              <YAxis tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} allowDecimals={false} width={44} />
              <Tooltip contentStyle={chartTooltipStyle} cursor={{ fill: "hsl(var(--foreground) / 0.04)" }} labelFormatter={(d) => format(toDate(String(d)), "EEE, dd MMM yyyy")} />
              <Bar dataKey="search" name="Search" stackId="views" fill={SEARCH} stroke="hsl(var(--card))" strokeWidth={1} isAnimationActive={false} />
              <Bar dataKey="maps" name="Maps" stackId="views" fill={MAPS} stroke="hsl(var(--card))" strokeWidth={1} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="glass rounded-3xl p-5 sm:p-6" aria-label="Reviews">
          <h3 className="text-lg font-semibold">Reviews in this period</h3>
          {!reviews ? (
            <p className="mt-2 text-sm text-muted-foreground">{"error" in report.reviews ? report.reviews.error : ""}</p>
          ) : !reviews.inPeriod.length ? (
            <p className="mt-2 text-sm text-muted-foreground">No new reviews.</p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                {reviews.inPeriod.filter((r) => !r.replied).length} still without a reply
              </p>
              <ul className="mt-3 max-h-[420px] space-y-3 overflow-auto">
                {reviews.inPeriod.map((r, i) => (
                  <li key={`${r.date}-${i}`} className="rounded-2xl border bg-card/60 p-3 text-sm">
                    <div className="flex items-center justify-between gap-3">
                      <span className="inline-flex" aria-label={`${r.rating} out of 5 stars`}>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Star key={n} aria-hidden="true" className={cn("h-3.5 w-3.5", n <= r.rating ? "fill-primary text-primary" : "text-muted-foreground/40")} />
                        ))}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {format(toDate(r.date), "dd MMM")} · {r.replied ? "Replied" : "No reply"}
                      </span>
                    </div>
                    {r.comment && <p className="mt-2 whitespace-pre-line">{r.comment}</p>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section className="glass rounded-3xl p-5 sm:p-6" aria-label="Search terms">
          <h3 className="text-lg font-semibold">Search terms</h3>
          {report.keywords?.length ? (
            <div className="mt-3 max-h-[440px] overflow-auto rounded-2xl border bg-card/60">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-card">
                  <tr className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    <th scope="col" className="px-3 py-2.5 text-left">Searched for</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Views</th>
                  </tr>
                </thead>
                <tbody>
                  {report.keywords.map((k) => (
                    <tr key={k.keyword} className="border-t border-border/60">
                      <td className="px-3 py-2">{k.keyword}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {k.impressions !== null ? fmtNumber(k.impressions) : `under ${fmtNumber(k.threshold ?? 0)}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">Google publishes search terms once a month is complete. Pick a finished month.</p>
          )}
        </section>
      </div>
    </div>
  );
};

function Notice({ title, children, action, onRetry }: { title: string; children: React.ReactNode; action?: React.ReactNode; onRetry?: () => void }) {
  return (
    <section className="glass flex flex-col items-center gap-3 rounded-3xl px-6 py-16 text-center">
      <span className="rounded-2xl bg-primary/10 p-3">
        <MapPin className="h-7 w-7 text-primary" />
      </span>
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="max-w-md text-sm text-muted-foreground">{children}</p>
      {action}
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry} className="gap-1.5">
          <RefreshCw className="h-4 w-4" />
          Try again
        </Button>
      )}
    </section>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: color }} />
      {label}
    </span>
  );
}

function Kpi({ label, value, delta, hint }: { label: string; value: number; delta: number | null; hint?: string }) {
  return (
    <div className="rounded-2xl border bg-card/70 p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-2xl font-bold tabular-nums">{fmtNumber(value)}</p>
      {delta !== null && (
        <p className={cn("text-xs font-semibold", delta >= 0 ? "text-success" : "text-destructive")}>
          {delta >= 0 ? "▲" : "▼"} {Math.abs(delta).toFixed(0)}%
        </p>
      )}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
