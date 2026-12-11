// ============================================================
// campaign-report Edge Function
// ============================================================
// Campaign-level Google Ads + Meta Ads data, and Google Business Profile
// numbers, for one client and date range; used by the monthly reports. Read-only: nothing is
// written back.
//
// Request body: { "clientId": "<uuid>", "startDate": "2026-11-01", "endDate": "2026-11-30" }
//
// Auth: the logged-in user's session JWT. The client row is read with that
// JWT, so row-level security decides whether this user may see the client;
// only then are the service-role tokens used to call the ad platforms.
//
// Response: { google: { accountId, accountName, currency, campaigns } | { error },
//             meta:   { accountId, accountName, businessName, currency, campaigns } | { error },
//             gbp:    { locationId, title, address, mapsUri, daily, previous, keywords, reviews } | { error } }
// Each side is null when the client has no account connected for it.
// ============================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { fetchCampaignReport as fetchGoogleCampaigns, getAccessToken } from "../_shared/google-ads.ts";
import { configuredTokens, fetchCampaignReport as fetchMetaCampaigns } from "../_shared/meta-ads.ts";
import { fetchGbpReport } from "../_shared/google-business.ts";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "Authentication required" }, 401);

  const body = await req.json().catch(() => ({}));
  const { clientId, startDate, endDate } = body as { clientId?: string; startDate?: string; endDate?: string };
  if (!clientId || !startDate || !endDate || !ISO_DATE.test(startDate) || !ISO_DATE.test(endDate)) {
    return json({ error: "clientId, startDate and endDate (YYYY-MM-DD) are required" }, 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const userClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: "Invalid session" }, 401);

  // Read through RLS: a user who can't see this client gets nothing.
  const { data: client } = await userClient
    .from("clients")
    .select("id, google_ads_customer_id, google_ads_login_customer_id, meta_ad_account_id, meta_token_index, gbp_account_id, gbp_location_id")
    .eq("id", clientId)
    .maybeSingle();
  if (!client) return json({ error: "Client not found" }, 404);

  const admin = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const google = client.google_ads_customer_id
    ? await (async () => {
        try {
          const { data: settings } = await admin.from("google_ads_settings").select("refresh_token").eq("id", 1).maybeSingle();
          const refreshToken = settings?.refresh_token || Deno.env.get("GOOGLE_ADS_REFRESH_TOKEN");
          if (!refreshToken) return { error: "Google Ads is not connected" };
          const accessToken = await getAccessToken(refreshToken);
          const report = await fetchGoogleCampaigns(
            accessToken,
            client.google_ads_customer_id,
            startDate,
            endDate,
            client.google_ads_login_customer_id ?? undefined,
          );
          return { accountId: client.google_ads_customer_id, ...report };
        } catch (e) {
          return { error: (e as Error).message };
        }
      })()
    : null;

  const meta = client.meta_ad_account_id
    ? await (async () => {
        try {
          const { data: settings } = await admin.from("meta_ads_settings").select("access_token").eq("id", 1).maybeSingle();
          const tokens = configuredTokens().length > 0 ? configuredTokens() : settings?.access_token ? [settings.access_token] : [];
          if (tokens.length === 0) return { error: "Meta Ads is not connected" };
          const token = tokens[client.meta_token_index ?? 0] ?? tokens[0];
          const report = await fetchMetaCampaigns(token, client.meta_ad_account_id, startDate, endDate);
          return { accountId: client.meta_ad_account_id, ...report };
        } catch (e) {
          return { error: (e as Error).message };
        }
      })()
    : null;

  const gbp = client.gbp_location_id && client.gbp_account_id
    ? await (async () => {
        try {
          const { data: settings } = await admin.from("google_business_settings").select("refresh_token").eq("id", 1).maybeSingle();
          const refreshToken = settings?.refresh_token || Deno.env.get("GOOGLE_BUSINESS_REFRESH_TOKEN");
          if (!refreshToken) return { error: "Google Business Profile is not connected" };
          const accessToken = await getAccessToken(refreshToken, true);
          return await fetchGbpReport(accessToken, client.gbp_account_id, client.gbp_location_id, startDate, endDate);
        } catch (e) {
          return { error: (e as Error).message };
        }
      })()
    : null;

  return json({ google, meta, gbp });
});
