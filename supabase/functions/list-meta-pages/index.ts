// ============================================================
// list-meta-pages Edge Function
// ============================================================
// Returns the Facebook Pages (and each Page's connected Instagram account) that every configured
// system-user token can access, for the client form's Page / Instagram pickers. Tokens are never
// sent to the browser. Requires a real logged-in user session (see _shared/sync-auth.ts).
//
// Response: { success: true, pages: [{ pageId, name, tokenIndex, instagram: { id, username } | null }],
//             failures: [{ tokenIndex, message }] }
// With body { "diagnose": true } it instead returns { success: true, diagnostics: [...] }: for each
// token its type, permissions, owner, and how many Pages it can reach (counts only, never the token).
// ============================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { configuredTokens, diagnoseToken, listAllPages } from "../_shared/meta-ads.ts";
import { authorizeSyncRequest } from "../_shared/sync-auth.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const auth = await authorizeSyncRequest(req);
  if (!auth.ok) return json({ success: false, error: auth.error, pages: [] }, auth.status);

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: settings } = await supabase.from("meta_ads_settings").select("access_token").eq("id", 1).maybeSingle();
  const tokens = configuredTokens().length > 0 ? configuredTokens() : (settings?.access_token ? [settings.access_token] : []);
  if (tokens.length === 0) return json({ success: false, error: "Meta is not connected.", pages: [] }, 400);

  const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
  if (body?.diagnose) {
    const diagnostics = [];
    for (let i = 0; i < tokens.length; i++) diagnostics.push(await diagnoseToken(tokens[i], i));
    return json({ success: true, diagnostics });
  }

  try {
    const { pages, failures } = await listAllPages(tokens);
    for (const f of failures) console.error(`list-meta-pages: token #${f.tokenIndex} failed: ${f.message}`);
    console.log(`list-meta-pages: ${pages.length} Pages across ${tokens.length} token(s), ${failures.length} failure(s)`);
    return json({ success: true, pages, failures, tokenCount: tokens.length });
  } catch (e) {
    return json({ success: false, error: (e as Error).message, pages: [] }, 500);
  }
});
