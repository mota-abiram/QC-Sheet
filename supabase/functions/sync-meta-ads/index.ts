// ============================================================
// sync-meta-ads Edge Function (Meta Marketing API → daily_performance)
// ============================================================
// Mirrors sync-google-ads. Writes ONLY the meta_* columns and recomputes
// average_cpl from the existing google_* values, so it never clobbers Google
// data that sync-google-ads owns.
//
// Token source: META_ACCESS_TOKEN secret (comma-separated list, one per
// Business Portfolio), else the single meta_ads_settings.access_token. Each
// client stores which token index owns its ad account
// (clients.meta_token_index), set when the account was picked in the UI.
//
// Request body (all optional):
//   { "clientId": "<uuid>", "startDate": "2026-06-01", "endDate": "2026-06-30" }
//   or { "lookbackDays": 3 } to sync the last N days through today (IST).
//
// Auth: scheduled calls send Authorization: Bearer <SYNC_SECRET>; browser
// calls send the logged-in user's session JWT — both verified in
// _shared/sync-auth.ts. Every run's outcome is also written to sync_logs
// (platform='meta_ads') so failures survive past pg_net's response-log
// retention window.
// ============================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { configuredTokens, fetchDailyMetrics } from "../_shared/meta-ads.ts";
import { authorizeSyncRequest } from "../_shared/sync-auth.ts";

interface Client {
  id: string;
  name: string;
  meta_ad_account_id: string;
  meta_token_index: number | null;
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
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const auth = await authorizeSyncRequest(req);
  if (!auth.ok) return json({ error: auth.error }, auth.status);

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const opts: { clientId?: string; startDate?: string; endDate?: string; lookbackDays?: number } =
    req.method === "POST" ? await req.json().catch(() => ({})) : {};

  // lookbackDays (used by the scheduled job): re-sync the last N days through
  // today, so today's figures and late-attributed conversions keep updating.
  // Explicit startDate/endDate still win; with neither, sync yesterday only.
  const lookback = Number.isFinite(opts.lookbackDays) ? Math.min(31, Math.max(0, Math.floor(opts.lookbackDays!))) : null;
  const startDate = opts.startDate ?? (lookback !== null ? istDateISO(-lookback) : yesterdayISO());
  const endDate = opts.endDate ?? (lookback !== null ? istDateISO(0) : yesterdayISO());

  // --- system-user access token(s), one per Business Portfolio ---
  const { data: settings } = await supabase
    .from("meta_ads_settings")
    .select("access_token")
    .eq("id", 1)
    .maybeSingle();
  const tokens = configuredTokens().length > 0
    ? configuredTokens()
    : (settings?.access_token ? [settings.access_token] : []);
  if (tokens.length === 0) {
    return json({ error: "Meta Ads is not connected. Set a system-user access token first." }, 400);
  }

  // --- which clients? (only those with an ad account id) ---
  let clientQuery = supabase
    .from("clients")
    .select("id, name, meta_ad_account_id, meta_token_index")
    .not("meta_ad_account_id", "is", null);
  // Scheduled all-clients runs skip inactive clients; an explicit clientId
  // (e.g. the dashboard's Sync button) is still honoured.
  if (opts.clientId) clientQuery = clientQuery.eq("id", opts.clientId);
  else clientQuery = clientQuery.eq("is_active", true);

  const { data: clients, error: clientsErr } = await clientQuery;
  if (clientsErr) return json({ error: clientsErr.message }, 500);
  if (!clients || clients.length === 0) {
    return json({ success: true, message: "No clients with a Meta ad account", results: [] });
  }

  const results: Array<Record<string, unknown>> = [];

  for (const client of clients as Client[]) {
    const startedAt = Date.now();
    try {
      const tokenIndex = client.meta_token_index ?? 0;
      const accessToken = tokens[tokenIndex] ?? tokens[0];
      const metrics = await fetchDailyMetrics(
        accessToken,
        client.meta_ad_account_id,
        startDate,
        endDate,
      );

      let writeErrors = 0;
      for (const m of metrics) {
        const date = new Date(m.date + "T00:00:00Z");
        const month = date.getUTCMonth() + 1;
        const year = date.getUTCFullYear();
        const metaSpend = m.spend;
        // meta_leads is an integer column — round defensively so a fractional
        // action sum can never fail the write with a type error.
        const metaLeads = Math.round(m.leads);
        const metaCPL = metaLeads > 0 ? metaSpend / metaLeads : 0;

        // A single upsert, touching only the meta_* columns, instead of a
        // separate read-then-insert/update. Google's columns on an existing
        // row are left untouched by upsert (not overwritten with a stale
        // read), and a DB trigger recomputes average_cpl from the row's
        // final values — so this is race-free even if a Google sync writes
        // the same (client_id, date) at the same moment.
        const { error: writeError } = await supabase
          .from("daily_performance")
          .upsert({
            client_id: client.id,
            date: m.date,
            month,
            year,
            meta_spend: metaSpend,
            meta_leads: metaLeads,
            meta_cpl: metaCPL,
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
        platform: "meta_ads",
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
        platform: "meta_ads",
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
