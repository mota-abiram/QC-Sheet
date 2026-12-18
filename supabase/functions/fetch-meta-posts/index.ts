// ============================================================
// fetch-meta-posts Edge Function
// ============================================================
// Returns how many posts were published in a month on a client's Facebook Page and
// Instagram account (the posts Meta Business Suite lists). It feeds the "Social Media
// Posts" row on the dashboard's Marketing tab. Nothing is stored: the browser calls it
// when the tab opens, for clients that have a Page or Instagram account linked.
//
// Request body: { "clientId": "<uuid>", "month": 12, "year": 2026 }
// Response:     { "success": true, "facebook": 8, "instagram": 11, "count": 19 }
//
// Auth: the signed-in user's JWT. The client is read with that JWT, so row-level security
// decides whether they may see it; only then is the service role used for the token lookup.
// ============================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { configuredTokens, countClientPosts, findViewerAccount } from "../_shared/meta-ads.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

function monthRange(month: number, year: number) {
  return {
    since: new Date(Date.UTC(year, month - 1, 1)).toISOString().slice(0, 10),
    until: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10),
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ success: false, error: "Authentication required" }, 401);

    const { clientId, month, year } = await req.json().catch(() => ({}));
    if (!clientId || !Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2020 || year > 2100) {
      return json({ success: false, error: "clientId, month (1-12) and year are required" }, 400);
    }

    const url = Deno.env.get("SUPABASE_URL")!;
    const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } } });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json({ success: false, error: "Invalid session" }, 401);
    // Read through RLS: a user who can't see this client gets nothing.
    const { data: client } = await userClient
      .from("clients").select("facebook_page_id, instagram_account_id, instagram_username, meta_token_index").eq("id", clientId).maybeSingle();
    if (!client) return json({ success: false, error: "Client not found" }, 404);
    if (!client.facebook_page_id && !client.instagram_account_id && !client.instagram_username) {
      return json({ success: false, error: "No Facebook Page or Instagram account linked for this client" }, 400);
    }

    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: settings } = await admin.from("meta_ads_settings").select("access_token").eq("id", 1).maybeSingle();
    const tokens = configuredTokens().length > 0 ? configuredTokens() : (settings?.access_token ? [settings.access_token] : []);
    if (tokens.length === 0) return json({ success: false, error: "Meta is not connected" }, 400);

    const accessToken = tokens[client.meta_token_index ?? 0] ?? tokens[0];
    const { since, until } = monthRange(month, year);
    const r = await countClientPosts(accessToken, client, since, until, () => findViewerAccount(accessToken));
    return json({ success: true, facebook: r.facebook, instagram: r.instagram, count: r.total, range: { since, until } });
  } catch (e) {
    return json({ success: false, error: (e as Error).message }, 500);
  }
});
