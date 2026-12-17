// ============================================================
// sync-google-ads Edge Function (Google Ads API → daily_performance)
// ============================================================
// Replaces the old sync-sheet-data ingestion for paid Google spend/leads.
// Writes ONLY the google_* columns of daily_performance and recomputes
// average_cpl from the existing meta_* values, so it never clobbers Meta
// data that another sync owns.
//
// Runs with the service_role key (writes bypass RLS). Invoked:
//   * on a schedule by pg_cron / daily-sync fan-out, or
//   * manually from the dashboard for one client (browser-invoked, CORS).
//
// Request body (all optional):
//   { "clientId": "<uuid>",       // limit to one client (else all connected)
//     "startDate": "2026-06-01",  // backfill window start (else yesterday)
//     "endDate":   "2026-06-30",  // backfill window end   (else yesterday)
//     "lookbackDays": 3 }         // or: the last N days through today (IST)
//
// Auth: scheduled calls send Authorization: Bearer <SYNC_SECRET>; browser
// calls send the logged-in user's session JWT — both verified in
// _shared/sync-auth.ts. Every run's outcome is also written to sync_logs
// (platform='google_ads') so failures survive past pg_net's response-log
// retention window.
// ============================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { fetchDailyMetrics, getAccessToken } from "../_shared/google-ads.ts";
import { authorizeSyncRequest } from "../_shared/sync-auth.ts";

interface Client {
  id: string;
  name: string;
  google_ads_customer_id: string;
  google_ads_login_customer_id: string | null;
}

// Calendar date in India (the ad accounts report in IST), `offsetDays` from today.
function istDateISO(offsetDays = 0): string {
  const d = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function yesterdayISO(): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const auth = await authorizeSyncRequest(req);
  if (!auth.ok) return json({ error: auth.error }, auth.status);

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabase = createClient(supabaseUrl, serviceRoleKey);

  const opts: { clientId?: string; startDate?: string; endDate?: string; lookbackDays?: number } =
    req.method === "POST" ? await req.json().catch(() => ({})) : {};

  // lookbackDays (used by the scheduled job): re-sync the last N days through
  // today, so today's figures and late-attributed conversions keep updating.
  // Explicit startDate/endDate still win; with neither, sync yesterday only.
  const lookback = Number.isFinite(opts.lookbackDays) ? Math.min(31, Math.max(0, Math.floor(opts.lookbackDays!))) : null;
  const startDate = opts.startDate ?? (lookback !== null ? istDateISO(-lookback) : yesterdayISO());
  const endDate = opts.endDate ?? (lookback !== null ? istDateISO(0) : yesterdayISO());

  // --- MCC refresh token (one token for every child account) ---
  const { data: settings } = await supabase
    .from("google_ads_settings")
    .select("refresh_token")
    .eq("id", 1)
    .maybeSingle();
  // Prefer the OAuth-stored token; fall back to a token set directly as a secret.
  const refreshToken = settings?.refresh_token || Deno.env.get("GOOGLE_ADS_REFRESH_TOKEN");
  if (!refreshToken) {
    return json({ error: "Google Ads is not connected. Authorize the MCC first." }, 400);
  }

  let accessToken: string;
  try {
    accessToken = await getAccessToken(refreshToken);
  } catch (e) {
    return json({ error: `Google Ads auth failed: ${(e as Error).message}` }, 500);
  }

  // --- which clients? (only those with a customer ID set) ---
  let clientQuery = supabase
    .from("clients")
    .select("id, name, google_ads_customer_id, google_ads_login_customer_id")
    .not("google_ads_customer_id", "is", null);
  // Scheduled all-clients runs skip inactive clients; an explicit clientId
  // (e.g. the dashboard's Sync button) is still honoured.
  if (opts.clientId) clientQuery = clientQuery.eq("id", opts.clientId);
  else clientQuery = clientQuery.eq("is_active", true);

  const { data: clients, error: clientsErr } = await clientQuery;
  if (clientsErr) return json({ error: clientsErr.message }, 500);
  if (!clients || clients.length === 0) {
    return json({ success: true, message: "No clients with a Google Ads customer ID", results: [] });
  }

  const results: Array<Record<string, unknown>> = [];

  for (const client of clients as Client[]) {
    const startedAt = Date.now();
    try {
      const metrics = await fetchDailyMetrics(
        accessToken,
        client.google_ads_customer_id,
        startDate,
        endDate,
        client.google_ads_login_customer_id ?? undefined,
      );

      let writeErrors = 0;
      for (const m of metrics) {
        const date = new Date(m.date + "T00:00:00Z");
        const month = date.getUTCMonth() + 1;
        const year = date.getUTCFullYear();
        const googleSpend = m.spend;
        // Google reports fractional conversions (data-driven attribution) but
        // google_leads is an integer column — unrounded values make the write
        // fail with a type error, silently zeroing whole days.
        const googleLeads = Math.round(m.leads);
        const googleCPL = googleLeads > 0 ? googleSpend / googleLeads : 0;

        // A single upsert, touching only the google_* columns, instead of a
        // separate read-then-insert/update. Meta's columns on an existing row
        // are left untouched by upsert (not overwritten with a stale read),
        // and a DB trigger recomputes average_cpl from the row's final values
        // — so this is race-free even if a Meta sync writes the same
        // (client_id, date) at the same moment.
        const { error: writeError } = await supabase
          .from("daily_performance")
          .upsert({
            client_id: client.id,
            date: m.date,
            month,
            year,
            google_spend: googleSpend,
            google_leads: googleLeads,
            google_cpl: googleCPL,
          }, { onConflict: "client_id,date" });
        if (writeError) {
          console.error(`Write failed for ${client.name} ${m.date}:`, writeError.message);
          writeErrors++;
        }
      }

      const execMs = Date.now() - startedAt;
      await supabase.from("sync_logs").insert({
        client_id: client.id,
        sync_date: endDate,
        platform: "google_ads",
        status: writeErrors === 0 ? "success" : "failed",
        records_synced: metrics.length - writeErrors,
        error_message: writeErrors > 0 ? `${writeErrors} row(s) failed to write` : null,
        execution_time_ms: execMs,
      });

      results.push({
        clientId: client.id,
        name: client.name,
        success: writeErrors === 0,
        recordsSynced: metrics.length - writeErrors,
        writeErrors,
        execMs,
      });
    } catch (e) {
      const message = (e as Error).message;
      await supabase.from("sync_logs").insert({
        client_id: client.id,
        sync_date: endDate,
        platform: "google_ads",
        status: "failed",
        records_synced: 0,
        error_message: message,
        execution_time_ms: Date.now() - startedAt,
      });
      results.push({
        clientId: client.id,
        name: client.name,
        success: false,
        error: message,
      });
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
