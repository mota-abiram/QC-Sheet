// ============================================================
// list-gbp-locations Edge Function
// ============================================================
// Returns every Google Business Profile location the connected Google login
// manages, so the client form can offer a picker instead of free text.
//
// Browser-invoked (CORS), logged-in users only (see _shared/sync-auth.ts).
// Reads the refresh token from google_business_settings with the
// service_role key; the token itself is never sent to the browser.
//
// Response: { success: true, locations: [{ accountId, accountName, locationId, title, address }] }
// ============================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { getAccessToken } from "../_shared/google-ads.ts";
import { listLocations } from "../_shared/google-business.ts";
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
  if (!auth.ok) return json({ success: false, error: auth.error, locations: [] }, auth.status);

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: settings } = await supabase.from("google_business_settings").select("refresh_token").eq("id", 1).maybeSingle();
  const refreshToken = settings?.refresh_token || Deno.env.get("GOOGLE_BUSINESS_REFRESH_TOKEN");
  if (!refreshToken) {
    return json({ success: false, error: "Google Business Profile is not connected.", locations: [] }, 400);
  }

  try {
    const token = await getAccessToken(refreshToken, true);
    return json({ success: true, locations: await listLocations(token) });
  } catch (e) {
    return json({ success: false, error: (e as Error).message, locations: [] }, 500);
  }
});
