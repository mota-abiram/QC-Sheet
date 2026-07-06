// ============================================================
// sync-meta-ads Edge Function (Meta Marketing API → daily_performance)
// ============================================================
// Mirrors sync-google-ads. Writes ONLY the meta_* columns and recomputes
// average_cpl from the existing google_* values, so it never clobbers Google
// data that sync-google-ads owns.
//
// Token source: meta_ads_settings.access_token, else META_ACCESS_TOKEN secret.
//
// Request body (all optional):
//   { "clientId": "<uuid>", "startDate": "2026-06-01", "endDate": "2026-06-30" }
// ============================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { fetchDailyMetrics } from "../_shared/meta-ads.ts";

interface Client {
  id: string;
  name: string;
  meta_ad_account_id: string;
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

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const opts: { clientId?: string; startDate?: string; endDate?: string } =
    req.method === "POST" ? await req.json().catch(() => ({})) : {};
  const startDate = opts.startDate ?? yesterdayISO();
  const endDate = opts.endDate ?? yesterdayISO();

  // --- system-user access token (one token for every ad account) ---
  const { data: settings } = await supabase
    .from("meta_ads_settings")
    .select("access_token")
    .eq("id", 1)
    .maybeSingle();
  const accessToken = settings?.access_token || Deno.env.get("META_ACCESS_TOKEN");
  if (!accessToken) {
    return json({ error: "Meta Ads is not connected. Set a system-user access token first." }, 400);
  }

  // --- which clients? (only those with an ad account id) ---
  let clientQuery = supabase
    .from("clients")
    .select("id, name, meta_ad_account_id")
    .not("meta_ad_account_id", "is", null);
  if (opts.clientId) clientQuery = clientQuery.eq("id", opts.clientId);

  const { data: clients, error: clientsErr } = await clientQuery;
  if (clientsErr) return json({ error: clientsErr.message }, 500);
  if (!clients || clients.length === 0) {
    return json({ success: true, message: "No clients with a Meta ad account", results: [] });
  }

  const results: Array<Record<string, unknown>> = [];

  for (const client of clients as Client[]) {
    const startedAt = Date.now();
    try {
      const metrics = await fetchDailyMetrics(
        accessToken,
        client.meta_ad_account_id,
        startDate,
        endDate,
      );

      for (const m of metrics) {
        const date = new Date(m.date + "T00:00:00Z");
        const month = date.getUTCMonth() + 1;
        const year = date.getUTCFullYear();
        const metaSpend = m.spend;
        const metaLeads = m.leads;
        const metaCPL = metaLeads > 0 ? metaSpend / metaLeads : 0;

        // Preserve any existing Google data on this day and recompute average_cpl.
        const { data: existing } = await supabase
          .from("daily_performance")
          .select("id, google_spend, google_leads")
          .eq("client_id", client.id)
          .eq("date", m.date)
          .maybeSingle();

        const googleSpend = existing?.google_spend ?? 0;
        const googleLeads = existing?.google_leads ?? 0;
        const totalLeads = googleLeads + metaLeads;
        const totalSpend = googleSpend + metaSpend;
        const averageCPL = totalLeads > 0 ? totalSpend / totalLeads : 0;

        if (existing) {
          await supabase
            .from("daily_performance")
            .update({
              meta_spend: metaSpend,
              meta_leads: metaLeads,
              meta_cpl: metaCPL,
              average_cpl: averageCPL,
            })
            .eq("id", existing.id);
        } else {
          await supabase.from("daily_performance").insert({
            client_id: client.id,
            date: m.date,
            month,
            year,
            meta_spend: metaSpend,
            meta_leads: metaLeads,
            meta_cpl: metaCPL,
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
