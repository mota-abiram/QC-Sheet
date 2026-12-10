import { useState, useEffect, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";

// Ported from the standalone GA4 dashboard's metricsAPI. Reads daily_metrics
// scoped to a trackr client (RLS limits rows to clients the user can access).
// daily_metrics isn't in the generated Database types yet, so we use a loosely
// typed client for these queries.
const db = supabase as any;

export interface Ga4DailyRow {
  date: string;
  sessions: number;
  users: number;
  new_users: number;
  pageviews: number;
  avg_session_duration: number;
  bounce_rate: number;
  organic_sessions: number;
}

export interface Ga4Summary {
  /** Days with data in the range. */
  days: number;
  totalSessions: number;
  totalOrganicSessions: number;
  organicPercentage: number;
  totalNewUsers: number;
  totalPageviews: number;
  /**
   * Distinct users over the whole range, from GA4. Daily user counts can't be
   * added up (someone visiting on three days would count three times), so
   * until GA4 answers this is the sum of daily users and usersAreDistinct is false.
   */
  totalUsers: number;
  usersAreDistinct: boolean;
  /** Seconds per session, weighted by each day's sessions (or GA4's own figure). */
  avgSessionDuration: number;
  /** Percent, weighted by each day's sessions (or GA4's own figure). */
  avgBounceRate: number;
}

export type Ga4RangePreset =
  | "last7Days"
  | "last30Days"
  | "last90Days"
  | "thisMonth"
  | "lastMonth";

// Local calendar date: toISOString() would give the UTC date, a day early
// before 05:30 in India.
const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * Date range for a preset. Ranges end yesterday: the daily sync stores
 * complete days only, and GA4's own "Last N days" reports end yesterday too,
 * so the totals line up with what GA4 shows for the same preset.
 */
export function getRange(preset: Ga4RangePreset): { from: string; to: string } {
  const today = new Date();
  const daysAgo = (n: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - n);
  const yesterday = daysAgo(1);
  switch (preset) {
    case "last7Days":
      return { from: iso(daysAgo(7)), to: iso(yesterday) };
    case "last90Days":
      return { from: iso(daysAgo(90)), to: iso(yesterday) };
    case "thisMonth": {
      const first = new Date(today.getFullYear(), today.getMonth(), 1);
      // On the 1st there are no complete days yet; show the 1st itself
      return { from: iso(first), to: iso(yesterday < first ? first : yesterday) };
    }
    case "lastMonth":
      return {
        from: iso(new Date(today.getFullYear(), today.getMonth() - 1, 1)),
        to: iso(new Date(today.getFullYear(), today.getMonth(), 0)),
      };
    case "last30Days":
    default:
      return { from: iso(daysAgo(30)), to: iso(yesterday) };
  }
}

/** Totals from the daily rows: sums, with averages weighted by sessions. */
function summarize(rows: Ga4DailyRow[]): Ga4Summary {
  const sum = (key: keyof Ga4DailyRow) => rows.reduce((acc, r) => acc + Number(r[key] || 0), 0);
  const weighted = (key: keyof Ga4DailyRow) =>
    rows.reduce((acc, r) => acc + Number(r[key] || 0) * Number(r.sessions || 0), 0);
  const totalSessions = sum("sessions");
  const totalOrganicSessions = sum("organic_sessions");
  return {
    days: rows.length,
    totalSessions,
    totalOrganicSessions,
    organicPercentage: totalSessions ? (totalOrganicSessions / totalSessions) * 100 : 0,
    totalNewUsers: sum("new_users"),
    totalPageviews: sum("pageviews"),
    totalUsers: sum("users"),
    usersAreDistinct: false,
    avgSessionDuration: totalSessions ? weighted("avg_session_duration") / totalSessions : 0,
    avgBounceRate: totalSessions ? weighted("bounce_rate") / totalSessions : 0,
  };
}

interface RangeTotals {
  users: number;
  avgSessionDuration: number;
  bounceRate: number;
}

/** GA4's own totals for the range (distinct users, exact averages); null if unavailable. */
async function fetchRangeTotals(clientId: string, from: string, to: string): Promise<RangeTotals | null> {
  try {
    const { data, error } = await supabase.functions.invoke("ga4-range-summary", { body: { clientId, from, to } });
    if (error || !data?.totals) return null;
    return data.totals as RangeTotals;
  } catch {
    return null;
  }
}

const CSV_COLUMNS: (keyof Ga4DailyRow)[] = [
  "date",
  "sessions",
  "users",
  "new_users",
  "pageviews",
  "avg_session_duration",
  "bounce_rate",
  "organic_sessions",
];

export function rowsToCsv(rows: Ga4DailyRow[]): Blob {
  const lines = [CSV_COLUMNS.join(",")];
  for (const r of rows) lines.push(CSV_COLUMNS.map((c) => r[c]).join(","));
  return new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
}

export const useGa4Metrics = (clientId?: string, preset: Ga4RangePreset = "last30Days") => {
  const [rows, setRows] = useState<Ga4DailyRow[]>([]);
  const [summary, setSummary] = useState<Ga4Summary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Guards against an in-flight fetch for a previous client/preset resolving
  // after a newer one has started, overwriting current data with stale data.
  const requestIdRef = useRef(0);

  const fetchMetrics = useCallback(async () => {
    if (!clientId) {
      setRows([]);
      setSummary(null);
      return;
    }
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    const { from, to } = getRange(preset);
    const { data, error: err } = await db
      .from("daily_metrics")
      .select(
        "date, sessions, users, new_users, pageviews, avg_session_duration, bounce_rate, organic_sessions",
      )
      .eq("client_id", clientId)
      .gte("date", from)
      .lte("date", to)
      .order("date", { ascending: true });

    if (requestId !== requestIdRef.current) return;

    if (err) {
      setError(err.message);
      setRows([]);
      setSummary(null);
    } else {
      const list = (data ?? []) as Ga4DailyRow[];
      setRows(list);
      const base = summarize(list);
      setSummary(base);
      setLoading(false);
      // Distinct users and GA4's exact averages need a live GA4 call; show the
      // daily-row figures meanwhile, and keep them if GA4 can't be reached
      // (e.g. a client whose figures are entered by hand).
      if (list.length) {
        const totals = await fetchRangeTotals(clientId, from, to);
        if (totals && requestId === requestIdRef.current) {
          setSummary({
            ...base,
            totalUsers: totals.users,
            usersAreDistinct: true,
            avgSessionDuration: totals.avgSessionDuration,
            avgBounceRate: totals.bounceRate,
          });
        }
      }
      return;
    }
    setLoading(false);
  }, [clientId, preset]);

  useEffect(() => {
    fetchMetrics();
  }, [fetchMetrics]);

  return { rows, summary, loading, error, refetch: fetchMetrics };
};
