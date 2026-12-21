import { authorizeSyncRequest } from "../_shared/sync-auth.ts";
// ============================================================
// fetch-meta-creatives Edge Function
// ============================================================
// Returns how many ad creatives were created in a client's Meta ad account
// during a given month — a live, on-demand replacement for manually entering
// the "Social Media Creatives" count on the dashboard's Marketing tab.
//
// Not synced/stored anywhere: called directly from the browser when the
// Marketing tab is opened, for clients that have a Meta ad account connected.
//
// Request body: { "clientId": "<uuid>", "month": 7, "year": 2026 }
// Response:     { "success": true, "count": 12 }
// ============================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { configuredTokens, countAdCreatives } from "../_shared/meta-ads.ts";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function monthRange(month: number, year: number): { since: string; until: string } {
  const since = new Date(Date.UTC(year, month - 1, 1)).toISOString().slice(0, 10);
  const until = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10); // last day of month
  return { since, until };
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

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { clientId, month, year } = await req.json();
    if (!clientId || !month || !year) {
      return json({ success: false, error: "clientId, month, and year are required" }, 400);
    }

    const { data: client, error: clientError } = await supabase
      .from("clients")
      .select("meta_ad_account_id, meta_token_index")
      .eq("id", clientId)
      .single();

    if (clientError || !client) return json({ success: false, error: "Client not found" }, 404);
    if (!client.meta_ad_account_id) {
      return json({ success: false, error: "No Meta ad account connected for this client" }, 400);
    }

    const { data: settings } = await supabase
      .from("meta_ads_settings")
      .select("access_token")
      .eq("id", 1)
      .maybeSingle();

    const tokens = configuredTokens().length > 0
      ? configuredTokens()
      : (settings?.access_token ? [settings.access_token] : []);
    if (tokens.length === 0) {
      return json({ success: false, error: "Meta Ads is not connected" }, 400);
    }

    const accessToken = tokens[client.meta_token_index ?? 0] ?? tokens[0];
    const { since, until } = monthRange(month, year);
    const count = await countAdCreatives(accessToken, client.meta_ad_account_id, since, until);

    return json({ success: true, count, range: { since, until } });
  } catch (e) {
    return json({ success: false, error: (e as Error).message }, 500);
  }
});
