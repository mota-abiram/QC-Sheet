import { authorizeSyncRequest } from "../_shared/sync-auth.ts";
// ============================================================
// check-ad-currencies Edge Function (diagnostic, not used by the app UI)
// ============================================================
// Reports the billing currency of every connected Google Ads and Meta ad
// account, so we can confirm dashboard spend (always shown as ₹) actually
// matches each account's real currency. Read-only, safe to keep or delete.
// ============================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { getAccessToken as getGoogleToken } from "../_shared/google-ads.ts";
import { configuredTokens as metaTokens } from "../_shared/meta-ads.ts";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const auth = await authorizeSyncRequest(req);
  if (!auth.ok) {
    return new Response(JSON.stringify({ success: false, error: auth.error }), {
      status: auth.status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const { data: clients } = await supabase
    .from("clients")
    .select("display_name, google_ads_customer_id, google_ads_login_customer_id, meta_ad_account_id, meta_token_index");

  const results: Array<Record<string, unknown>> = [];

  // Google Ads: one shared refresh token, per-account login-customer-id.
  const { data: settings } = await supabase.from("google_ads_settings").select("refresh_token").eq("id", 1).maybeSingle();
  const refreshToken = settings?.refresh_token || Deno.env.get("GOOGLE_ADS_REFRESH_TOKEN");

  for (const c of clients ?? []) {
    if (c.google_ads_customer_id && refreshToken) {
      try {
        const accessToken = await getGoogleToken(refreshToken);
        const managerId = (c.google_ads_login_customer_id || Deno.env.get("GOOGLE_ADS_LOGIN_CUSTOMER_ID"))?.replace(/\D/g, "");
        const developerToken = Deno.env.get("GOOGLE_ADS_DEVELOPER_TOKEN");
        const res = await fetch(
          `https://googleads.googleapis.com/v26/customers/${c.google_ads_customer_id}/googleAds:searchStream`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${accessToken}`,
              "developer-token": developerToken!,
              "login-customer-id": managerId!,
            },
            body: JSON.stringify({ query: "SELECT customer.currency_code FROM customer LIMIT 1" }),
          },
        );
        const body = await res.json();
        const currency = body?.[0]?.results?.[0]?.customer?.currencyCode ?? `error: ${JSON.stringify(body).slice(0, 200)}`;
        results.push({ client: c.display_name, platform: "google_ads", currency });
      } catch (e) {
        results.push({ client: c.display_name, platform: "google_ads", error: (e as Error).message });
      }
    }

    if (c.meta_ad_account_id) {
      try {
        const tokens = metaTokens();
        const token = tokens[c.meta_token_index ?? 0] ?? tokens[0] ?? Deno.env.get("META_ACCESS_TOKEN");
        const res = await fetch(
          `https://graph.facebook.com/v21.0/act_${c.meta_ad_account_id}?fields=currency&access_token=${encodeURIComponent(token!)}`,
        );
        const body = await res.json();
        results.push({ client: c.display_name, platform: "meta", currency: body.currency ?? `error: ${JSON.stringify(body).slice(0, 200)}` });
      } catch (e) {
        results.push({ client: c.display_name, platform: "meta", error: (e as Error).message });
      }
    }
  }

  return json({ results });
});
