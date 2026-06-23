import { useState } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { format } from "date-fns";
import { Download, RefreshCw, BarChart3, Plus, Pencil } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import {
  useGa4Metrics,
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
  { value: "last7Days", label: "Last 7 Days" },
  { value: "last30Days", label: "Last 30 Days" },
  { value: "last90Days", label: "Last 90 Days" },
  { value: "thisMonth", label: "This Month" },
  { value: "lastMonth", label: "Last Month" },
];

const fmtNumber = (n: number) => new Intl.NumberFormat("en-US").format(Math.round(n || 0));
const fmtPct = (n: number) => `${(n || 0).toFixed(1)}%`;
const fmtDuration = (s: number) => {
  if (!s) return "0s";
  const m = Math.floor(s / 60);
  const rem = Math.floor(s % 60);
  return m ? `${m}m ${rem}s` : `${rem}s`;
};
const fmtDate = (d: string) => format(new Date(d), "MMM dd, yyyy");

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
      <Card>
        <CardContent className="flex flex-col items-center justify-center text-center py-16 gap-3">
          <BarChart3 className="h-10 w-10 text-muted-foreground" />
          <h3 className="text-lg font-semibold">No GA4 property connected</h3>
          <p className="text-muted-foreground max-w-md">
            Add a numeric GA4 Property ID in this client's settings (Edit Client) to start
            syncing Google Analytics 4 data here.
          </p>
        </CardContent>
      </Card>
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

  return (
    <div className="space-y-6">
      {/* Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold">SEO / GA4 Analytics</h2>
          <p className="text-sm text-muted-foreground">Property ID: {gaPropertyId}</p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={preset} onValueChange={(v) => setPreset(v as Ga4RangePreset)}>
            <SelectTrigger className="w-[160px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RANGE_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="outline" onClick={handleExport} disabled={rows.length === 0}>
            <Download className="h-4 w-4 mr-2" />
            CSV
          </Button>
          {canManage && (
            <>
              <Button variant="outline" onClick={handleBackfill} disabled={backfilling}>
                <RefreshCw className={`h-4 w-4 mr-2 ${backfilling ? "animate-spin" : ""}`} />
                {backfilling ? "Syncing..." : "Backfill"}
              </Button>
              <Button onClick={openAdd}>
                <Plus className="h-4 w-4 mr-2" />
                Add Data
              </Button>
            </>
          )}
        </div>
      </div>

      {error && (
        <Card>
          <CardContent className="py-4 text-sm text-destructive">{error}</CardContent>
        </Card>
      )}

      {loading ? (
        <div className="py-16 flex justify-center">
          <LoadingSpinner text="Loading analytics..." size="lg" />
        </div>
      ) : (
        <>
          {/* KPI cards */}
          {summary && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard title="Total Sessions" value={fmtNumber(summary.totalSessions)} />
              <KpiCard title="Total Users" value={fmtNumber(summary.totalUsers)} />
              <KpiCard
                title="Organic Sessions"
                value={fmtNumber(summary.totalOrganicSessions)}
                subtitle={`${fmtPct(summary.organicPercentage)} of total`}
              />
              <KpiCard title="Avg. Bounce Rate" value={fmtPct(summary.avgBounceRate)} />
            </div>
          )}

          {/* Trend chart */}
          {rows.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>Sessions Trend</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="h-[360px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={rows} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                      <XAxis
                        dataKey="date"
                        tickFormatter={(d) => format(new Date(d), "MMM dd")}
                        className="text-xs"
                      />
                      <YAxis className="text-xs" allowDecimals={false} />
                      <Tooltip labelFormatter={(d) => fmtDate(String(d))} />
                      <Legend />
                      <Line
                        type="monotone"
                        dataKey="sessions"
                        name="Total Sessions"
                        stroke="hsl(var(--primary))"
                        strokeWidth={2}
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="organic_sessions"
                        name="Organic Sessions"
                        stroke="#10b981"
                        strokeWidth={2}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="flex flex-col items-center justify-center text-center py-16 gap-3">
                <BarChart3 className="h-10 w-10 text-muted-foreground" />
                <h3 className="text-lg font-semibold">No data for this range</h3>
                <p className="text-muted-foreground max-w-md">
                  The daily sync runs at 05:00 UTC. {canManage && "Use Backfill to pull the last 30 days now."}
                </p>
              </CardContent>
            </Card>
          )}

          {/* Daily breakdown */}
          {rows.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Daily Breakdown</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead className="text-right">Sessions</TableHead>
                        <TableHead className="text-right">Users</TableHead>
                        <TableHead className="text-right">New Users</TableHead>
                        <TableHead className="text-right">Pageviews</TableHead>
                        <TableHead className="text-right">Avg. Duration</TableHead>
                        <TableHead className="text-right">Bounce Rate</TableHead>
                        <TableHead className="text-right">Organic</TableHead>
                        {canManage && <TableHead className="w-10" />}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {[...rows].reverse().map((r) => (
                        <TableRow key={r.date}>
                          <TableCell>{fmtDate(r.date)}</TableCell>
                          <TableCell className="text-right">{fmtNumber(r.sessions)}</TableCell>
                          <TableCell className="text-right">{fmtNumber(r.users)}</TableCell>
                          <TableCell className="text-right">{fmtNumber(r.new_users)}</TableCell>
                          <TableCell className="text-right">{fmtNumber(r.pageviews)}</TableCell>
                          <TableCell className="text-right">
                            {fmtDuration(r.avg_session_duration)}
                          </TableCell>
                          <TableCell className="text-right">{fmtPct(r.bounce_rate)}</TableCell>
                          <TableCell className="text-right">{fmtNumber(r.organic_sessions)}</TableCell>
                          {canManage && (
                            <TableCell className="text-right">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7"
                                onClick={() => openEdit(r)}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            </TableCell>
                          )}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          )}
        </>
      )}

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

function KpiCard({
  title,
  value,
  subtitle,
}: {
  title: string;
  value: string;
  subtitle?: string;
}) {
  return (
    <Card>
      <CardContent className="pt-6">
        <p className="text-sm text-muted-foreground">{title}</p>
        <p className="text-3xl font-bold mt-1">{value}</p>
        {subtitle && <p className="text-xs text-muted-foreground mt-1">{subtitle}</p>}
      </CardContent>
    </Card>
  );
}
