// ============================================================
// daily-sync Edge Function (GA4 → daily_metrics)
// ============================================================
// Ported from the standalone GA4 dashboard. Adapted for trackr:
//   * clients.id is a UUID (string), not an integer.
//   * "active" clients = those with a ga_property_id set.
//
// Runs with the service_role key, so its writes bypass RLS. Invoked on a
// schedule by pg_cron (see migration *_ga4_schedule_sync.sql), or manually for
// backfills.
//
// Request body (all optional):
//   { "clientId": "<uuid>",            // limit to one client (else all with a property)
//     "startDate": "2026-05-23",       // backfill window start (else 3 days ago)
//     "endDate":   "2026-06-21" }      // backfill window end   (else yesterday)
//
// By default it re-fetches the last 3 days, not just yesterday: GA4 keeps
// processing a day's data for up to ~48 hours, so a day synced only once the
// next morning can stay undercounted. Rows are upserted, so the re-fetch
// replaces the earlier figures for those days.
//
// Auth: requires header  Authorization: Bearer <SYNC_SECRET>
// ============================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  fetchMetricsRange,
  getAccessToken,
  loadServiceAccount,
  type DailyMetric,
} from "../_shared/ga4.ts";

interface Client {
  id: string;
  name: string;
  ga_property_id: string;
}

function isoDaysAgo(n: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

/** Days re-fetched on each scheduled run (yesterday and the two before it). */
const REFRESH_DAYS = 3;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  // --- authorize the invocation ---
  const syncSecret = Deno.env.get("SYNC_SECRET");
  if (!syncSecret) return json({ error: "SYNC_SECRET not configured" }, 500);
  if (req.headers.get("Authorization") !== `Bearer ${syncSecret}`) {
    return json({ error: "Unauthorized" }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabase = createClient(supabaseUrl, serviceRoleKey);

  // --- parse options ---
  let opts: { clientId?: string; startDate?: string; endDate?: string } = {};
  if (req.method === "POST") {
    opts = await req.json().catch(() => ({}));
  }
  const startDate = opts.startDate ?? isoDaysAgo(REFRESH_DAYS);
  const endDate = opts.endDate ?? isoDaysAgo(1);

  // --- which clients? (only those with a GA4 property) ---
  let clientQuery = supabase
    .from("clients")
    .select("id, name, ga_property_id")
    .not("ga_property_id", "is", null);
  if (opts.clientId) clientQuery = clientQuery.eq("id", opts.clientId);

  const { data: clients, error: clientsErr } = await clientQuery;
  if (clientsErr) return json({ error: clientsErr.message }, 500);
  if (!clients || clients.length === 0) {
    return json({ success: true, message: "No clients with a GA4 property to sync", results: [] });
  }

  // --- GA4 token (once, reused across clients) ---
  let token: string;
  try {
    token = await getAccessToken(loadServiceAccount());
  } catch (e) {
    return json({ error: `GA4 auth failed: ${(e as Error).message}` }, 500);
  }

  const results: Array<Record<string, unknown>> = [];

  for (const client of clients as Client[]) {
    const startedAt = Date.now();
    try {
      const metrics: DailyMetric[] = await fetchMetricsRange(
        token,
        client.ga_property_id,
        startDate,
        endDate,
      );

      if (metrics.length > 0) {
        const rows = metrics.map((m) => ({
          client_id: client.id,
          date: m.date,
          sessions: m.sessions,
          users: m.users,
          new_users: m.newUsers,
          pageviews: m.pageviews,
          avg_session_duration: m.avgSessionDuration,
          bounce_rate: m.bounceRate,
          organic_sessions: m.organicSessions,
          synced_at: new Date().toISOString(),
        }));

        const { error: upsertErr } = await supabase
          .from("daily_metrics")
          .upsert(rows, { onConflict: "client_id,date" });
        if (upsertErr) throw new Error(upsertErr.message);
      }

      const execMs = Date.now() - startedAt;
      await supabase.from("sync_logs").insert({
        client_id: client.id,
        sync_date: endDate,
        platform: "ga4",
        status: "success",
        records_synced: metrics.length,
        execution_time_ms: execMs,
      });

      results.push({
        clientId: client.id,
        name: client.name,
        success: true,
        recordsSynced: metrics.length,
        execMs,
      });
    } catch (e) {
      const execMs = Date.now() - startedAt;
      const message = (e as Error).message;
      await supabase.from("sync_logs").insert({
        client_id: client.id,
        sync_date: endDate,
        platform: "ga4",
        status: "failed",
        records_synced: 0,
        error_message: message,
        execution_time_ms: execMs,
      });
      results.push({ clientId: client.id, name: client.name, success: false, error: message });
    }
  }

  const successCount = results.filter((r) => r.success).length;
  return json({
    success: results.every((r) => r.success),
    range: { startDate, endDate },
    totalClients: clients.length,
    successCount,
    failureCount: clients.length - successCount,
    results,
  });
});
