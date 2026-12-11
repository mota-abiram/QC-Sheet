// ============================================================
// gbp-report Edge Function
// ============================================================
// Google Business Profile numbers for one client and date range, for the
// dashboard's Local SEO tab. Read from Google on every call; nothing is stored.
//
// Request body: { "clientId": "<uuid>", "startDate": "2026-11-01", "endDate": "2026-11-30" }
//
// Auth: the logged-in user's session JWT. The client row is read with that JWT,
// so row-level security decides whether this user may see the client; only then
// is the stored Business Profile token used.
//
// Response (HTTP 200 for every expected state):
//   { state: "not_linked" }      no location chosen for this client
//   { state: "not_connected" }   no Business Profile login connected yet
//   { state: "error", error }    Google refused the request
//   { state: "ok", report }      see fetchGbpReport
// ============================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { getAccessToken } from "../_shared/google-ads.ts";
import { fetchGbpReport } from "../_shared/google-business.ts";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "Authentication required" }, 401);

  const body = await req.json().catch(() => ({}));
  const { clientId, startDate, endDate } = body as { clientId?: string; startDate?: string; endDate?: string };
  if (!clientId || !startDate || !endDate || !ISO_DATE.test(startDate) || !ISO_DATE.test(endDate) || startDate > endDate) {
    return json({ error: "clientId, startDate and endDate (YYYY-MM-DD) are required" }, 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const userClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: "Invalid session" }, 401);

  const { data: client } = await userClient
    .from("clients")
    .select("id, gbp_account_id, gbp_location_id")
    .eq("id", clientId)
    .maybeSingle();
  if (!client) return json({ error: "Client not found" }, 404);
  if (!client.gbp_account_id || !client.gbp_location_id) return json({ state: "not_linked" });

  const admin = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: settings } = await admin.from("google_business_settings").select("refresh_token").eq("id", 1).maybeSingle();
  const refreshToken = settings?.refresh_token || Deno.env.get("GOOGLE_BUSINESS_REFRESH_TOKEN");
  if (!refreshToken) return json({ state: "not_connected" });

  try {
    const token = await getAccessToken(refreshToken, true);
    const report = await fetchGbpReport(token, client.gbp_account_id, client.gbp_location_id, startDate, endDate);
    return json({ state: "ok", report });
  } catch (e) {
    return json({ state: "error", error: (e as Error).message });
  }
});
