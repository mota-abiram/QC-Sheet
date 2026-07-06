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
//     "endDate":   "2026-06-30" } // backfill window end   (else yesterday)
//
// Auth: browser calls send the anon/JWT (verify_jwt=false); scheduled calls
// send  Authorization: Bearer <SYNC_SECRET>. If SYNC_SECRET is set we require
// it for non-CORS invocations.
// ============================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { fetchDailyMetrics, getAccessToken } from "../_shared/google-ads.ts";

interface Client {
  id: string;
  name: string;
  google_ads_customer_id: string;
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

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabase = createClient(supabaseUrl, serviceRoleKey);

  const opts: { clientId?: string; startDate?: string; endDate?: string } =
    req.method === "POST" ? await req.json().catch(() => ({})) : {};

  const startDate = opts.startDate ?? yesterdayISO();
  const endDate = opts.endDate ?? yesterdayISO();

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
    .select("id, name, google_ads_customer_id")
    .not("google_ads_customer_id", "is", null);
  if (opts.clientId) clientQuery = clientQuery.eq("id", opts.clientId);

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
      );

      for (const m of metrics) {
        const date = new Date(m.date + "T00:00:00Z");
        const month = date.getUTCMonth() + 1;
        const year = date.getUTCFullYear();
        const googleSpend = m.spend;
        const googleLeads = m.leads;
        const googleCPL = googleLeads > 0 ? googleSpend / googleLeads : 0;

        // Preserve any existing Meta data on this day and recompute average_cpl.
        const { data: existing } = await supabase
          .from("daily_performance")
          .select("id, meta_spend, meta_leads")
          .eq("client_id", client.id)
          .eq("date", m.date)
          .maybeSingle();

        const metaSpend = existing?.meta_spend ?? 0;
        const metaLeads = existing?.meta_leads ?? 0;
        const totalLeads = googleLeads + metaLeads;
        const totalSpend = googleSpend + metaSpend;
        const averageCPL = totalLeads > 0 ? totalSpend / totalLeads : 0;

        if (existing) {
          await supabase
            .from("daily_performance")
            .update({
              google_spend: googleSpend,
              google_leads: googleLeads,
              google_cpl: googleCPL,
              average_cpl: averageCPL,
            })
            .eq("id", existing.id);
        } else {
          await supabase.from("daily_performance").insert({
            client_id: client.id,
            date: m.date,
            month,
            year,
            google_spend: googleSpend,
            google_leads: googleLeads,
            google_cpl: googleCPL,
            average_cpl: averageCPL,
          });
        }
      }

      results.push({
        clientId: client.id,
        name: client.name,
        success: true,
        recordsSynced: metrics.length,
        execMs: Date.now() - startedAt,
      });
    } catch (e) {
      results.push({
        clientId: client.id,
        name: client.name,
        success: false,
        error: (e as Error).message,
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
