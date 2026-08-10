// ============================================================
// list-google-ads-accounts Edge Function
// ============================================================
// Returns the non-manager child accounts under every configured MCC (supports
// multiple manager accounts under the same Google login) so the client form
// can offer a customer-ID picker instead of free text.
//
// Browser-invoked (CORS). Reads the refresh token from google_ads_settings via
// the service_role key; the token itself is never sent to the browser.
// Requires a real logged-in user session (see _shared/sync-auth.ts) — this
// enumerates every connected ad account's name and ID, so it shouldn't be
// callable by anyone holding just the public anon key.
//
// Response: { success: true, accounts: [{ customerId, name, loginCustomerId }, ...] }
// ============================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { getAccessToken, listChildAccounts } from "../_shared/google-ads.ts";
import { authorizeSyncRequest } from "../_shared/sync-auth.ts";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const auth = await authorizeSyncRequest(req);
  if (!auth.ok) return json({ success: false, error: auth.error, accounts: [] }, auth.status);

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const { data: settings } = await supabase
    .from("google_ads_settings")
    .select("refresh_token")
    .eq("id", 1)
    .maybeSingle();

  const refreshToken = settings?.refresh_token || Deno.env.get("GOOGLE_ADS_REFRESH_TOKEN");
  if (!refreshToken) {
    return json({ success: false, error: "Google Ads is not connected.", accounts: [] }, 400);
  }

  try {
    const token = await getAccessToken(refreshToken);
    const accounts = await listChildAccounts(token);
    return json({ success: true, accounts });
  } catch (e) {
    return json({ success: false, error: (e as Error).message, accounts: [] }, 500);
  }
});
