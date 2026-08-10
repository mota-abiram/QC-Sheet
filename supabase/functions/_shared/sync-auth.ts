// ============================================================
// Shared auth check for sync/list edge functions that are invoked both by
// pg_cron (server-to-server, no user session) and directly from the browser
// by a logged-in trackr user.
//
// Cron calls send `Authorization: Bearer <SYNC_SECRET>`. Browser calls send
// the caller's real session JWT (supabase-js attaches it automatically) —
// verified against Supabase Auth so a request carrying only the public anon
// key (which ships in the frontend bundle and is not a secret) is rejected.
// ============================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

export async function authorizeSyncRequest(
  req: Request,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return { ok: false, status: 401, error: "Authentication required" };

  const syncSecret = Deno.env.get("SYNC_SECRET");
  if (syncSecret && authHeader === `Bearer ${syncSecret}`) return { ok: true };

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user }, error } = await userClient.auth.getUser();
  if (error || !user) return { ok: false, status: 401, error: "Invalid session" };
  return { ok: true };
}
