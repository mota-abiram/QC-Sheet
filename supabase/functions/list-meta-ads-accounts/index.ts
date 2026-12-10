// ============================================================
// list-meta-ads-accounts Edge Function
// ============================================================
// Returns the ad accounts every configured system-user token can access
// (supports multiple Business Portfolios), for the client form's account
// picker. Tokens themselves are never sent to the browser. Requires a real
// logged-in user session (see _shared/sync-auth.ts) — this enumerates every
// connected ad account's name and ID.
//
// Response: { success: true, accounts: [{ adAccountId, name, tokenIndex }, ...],
//             failures: [{ tokenIndex, message }] }  — tokens whose accounts are missing
// ============================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { configuredTokens, listAllAdAccounts } from "../_shared/meta-ads.ts";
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
    .from("meta_ads_settings")
    .select("access_token")
    .eq("id", 1)
    .maybeSingle();

  // Prefer the secret list (supports multiple Business Portfolios); fall back
  // to the single settings-table token for backward compatibility.
  const tokens = configuredTokens().length > 0
    ? configuredTokens()
    : (settings?.access_token ? [settings.access_token] : []);

  if (tokens.length === 0) {
    return json({ success: false, error: "Meta Ads is not connected.", accounts: [] }, 400);
  }

  try {
    const { accounts, failures } = await listAllAdAccounts(tokens);
    return json({ success: true, accounts, failures, tokenCount: tokens.length });
  } catch (e) {
    return json({ success: false, error: (e as Error).message, accounts: [] }, 500);
  }
});
