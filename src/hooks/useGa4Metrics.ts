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
  totalSessions: number;
  totalUsers: number;
  totalOrganicSessions: number;
  organicPercentage: number;
  avgBounceRate: number;
}

export type Ga4RangePreset =
  | "last7Days"
  | "last30Days"
  | "last90Days"
  | "thisMonth"
  | "lastMonth";

const iso = (d: Date) => d.toISOString().slice(0, 10);

export function getRange(preset: Ga4RangePreset): { from: string; to: string } {
  const today = new Date();
  const start = new Date();
  switch (preset) {
    case "last7Days":
      start.setDate(today.getDate() - 7);
      return { from: iso(start), to: iso(today) };
    case "last90Days":
      start.setDate(today.getDate() - 90);
      return { from: iso(start), to: iso(today) };
    case "thisMonth":
      return {
        from: iso(new Date(today.getFullYear(), today.getMonth(), 1)),
        to: iso(today),
      };
    case "lastMonth":
      return {
        from: iso(new Date(today.getFullYear(), today.getMonth() - 1, 1)),
        to: iso(new Date(today.getFullYear(), today.getMonth(), 0)),
      };
    case "last30Days":
    default:
      start.setDate(today.getDate() - 30);
      return { from: iso(start), to: iso(today) };
  }
}

function summarize(rows: Ga4DailyRow[]): Ga4Summary {
  const sum = (key: keyof Ga4DailyRow) =>
    rows.reduce((acc, r) => acc + Number(r[key] || 0), 0);
  const totalSessions = sum("sessions");
  const totalOrganicSessions = sum("organic_sessions");
  const avgBounceRate = rows.length
    ? rows.reduce((acc, r) => acc + Number(r.bounce_rate || 0), 0) / rows.length
    : 0;
  return {
    totalSessions,
    totalUsers: sum("users"),
    totalOrganicSessions,
    organicPercentage: totalSessions ? (totalOrganicSessions / totalSessions) * 100 : 0,
    avgBounceRate,
  };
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
      setSummary(summarize(list));
    }
    setLoading(false);
  }, [clientId, preset]);

  useEffect(() => {
    fetchMetrics();
  }, [fetchMetrics]);

  return { rows, summary, loading, error, refetch: fetchMetrics };
};
