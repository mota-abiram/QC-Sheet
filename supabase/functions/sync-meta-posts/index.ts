// ============================================================
// sync-meta-posts Edge Function
// ============================================================
// Saves, per client, how many posts were published in a month on the client's Facebook Page and
// Instagram account (the posts Meta Business Suite lists) into meta_post_counts. A daily cron calls
// it; the Marketing tab reads the live count from fetch-meta-posts and falls back to this table
// when Meta can't be reached.
//
// Request body (all optional):
//   { "clientId": "<uuid>" }  only this client (default: every active client with a Page/Instagram linked)
//   { "months": 2 }           how many months to refresh, counting back from the current one (default 2, max 24).
//                             The previous month is included so late changes to it are picked up.
//
// Auth: SYNC_SECRET (cron) or a signed-in user's JWT, via _shared/sync-auth.ts. Each client's outcome
// is also written to sync_logs (platform = 'meta_posts').
// ============================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { configuredTokens, countClientPosts, findViewerAccount } from "../_shared/meta-ads.ts";
import { authorizeSyncRequest } from "../_shared/sync-auth.ts";
import { monthRange, recentMonths } from "../_shared/months.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

interface Client {
  id: string;
  name: string;
  facebook_page_id: string | null;
  instagram_account_id: string | null;
  instagram_username: string | null;
  meta_token_index: number | null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const auth = await authorizeSyncRequest(req);
  if (!auth.ok) return json({ error: auth.error }, auth.status);

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const opts: { clientId?: string; months?: number } = req.method === "POST" ? await req.json().catch(() => ({})) : {};
  const monthCount = Number.isFinite(opts.months) ? Math.min(24, Math.max(1, Math.floor(opts.months!))) : 2;

  const { data: settings } = await supabase.from("meta_ads_settings").select("access_token").eq("id", 1).maybeSingle();
  const tokens = configuredTokens().length > 0 ? configuredTokens() : (settings?.access_token ? [settings.access_token] : []);
  if (tokens.length === 0) return json({ error: "Meta is not connected. Set a system-user access token first." }, 400);

  let query = supabase
    .from("clients")
    .select("id, name, facebook_page_id, instagram_account_id, instagram_username, meta_token_index")
    .or("facebook_page_id.not.is.null,instagram_account_id.not.is.null,instagram_username.not.is.null");
  // Scheduled runs skip inactive clients; an explicit clientId is still honoured.
  query = opts.clientId ? query.eq("id", opts.clientId) : query.eq("is_active", true);
  const { data: clients, error: clientsErr } = await query;
  if (clientsErr) return json({ error: clientsErr.message }, 500);
  if (!clients || clients.length === 0) return json({ success: true, message: "No clients with a Facebook Page or Instagram account", results: [] });

  const months = recentMonths(monthCount);
  const results: Array<Record<string, unknown>> = [];
  // Looked up once per token per run
  const viewers = new Map<string, Promise<string>>();
  const viewerFor = (token: string) => {
    if (!viewers.has(token)) viewers.set(token, findViewerAccount(token));
    return viewers.get(token)!;
  };

  for (const client of clients as Client[]) {
    const startedAt = Date.now();
    const accessToken = tokens[client.meta_token_index ?? 0] ?? tokens[0];
    let saved = 0;
    const errors: string[] = [];

    for (const { month, year } of months) {
      try {
        const { since, until } = monthRange(month, year);
        const r = await countClientPosts(accessToken, client, since, until, () => viewerFor(accessToken));
        const { error } = await supabase.from("meta_post_counts").upsert({
          client_id: client.id,
          year,
          month,
          facebook_count: r.facebook,
          instagram_count: r.instagram,
          total_count: r.total,
          synced_at: new Date().toISOString(),
        }, { onConflict: "client_id,year,month" });
        if (error) errors.push(`${year}-${month}: ${error.message}`);
        else saved++;
      } catch (e) {
        errors.push(`${year}-${month}: ${(e as Error).message}`);
      }
    }

    await supabase.from("sync_logs").insert({
      client_id: client.id,
      sync_date: months[0] ? monthRange(months[0].month, months[0].year).until : null,
      platform: "meta_posts",
      status: errors.length === 0 ? "success" : "failed",
      records_synced: saved,
      error_message: errors.length ? errors.join("; ").slice(0, 1000) : null,
      execution_time_ms: Date.now() - startedAt,
    });
    results.push({ clientId: client.id, name: client.name, success: errors.length === 0, monthsSaved: saved, errors });
  }

  const successCount = results.filter((r) => r.success).length;
  return json({
    success: results.every((r) => r.success),
    totalClients: clients.length,
    successCount,
    failureCount: clients.length - successCount,
    results,
  });
});
