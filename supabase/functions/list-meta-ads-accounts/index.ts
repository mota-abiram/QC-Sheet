// ============================================================
// list-meta-ads-accounts Edge Function
// ============================================================
// Returns the ad accounts the system-user token can access, for the client
// form's account picker. The token itself is never sent to the browser.
//
// Response: { success: true, accounts: [{ adAccountId, name }, ...] }
// ============================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { listAdAccounts } from "../_shared/meta-ads.ts";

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

  const { data: settings } = await supabase
    .from("meta_ads_settings")
    .select("access_token")
    .eq("id", 1)
    .maybeSingle();

  const accessToken = settings?.access_token || Deno.env.get("META_ACCESS_TOKEN");
  if (!accessToken) {
    return json({ success: false, error: "Meta Ads is not connected.", accounts: [] }, 400);
  }

  try {
    const accounts = await listAdAccounts(accessToken);
    return json({ success: true, accounts });
  } catch (e) {
    return json({ success: false, error: (e as Error).message, accounts: [] }, 500);
  }
});
