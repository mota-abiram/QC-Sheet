// ============================================================
// ga4-range-summary Edge Function
// ============================================================
// Browser-invoked by the SEO / GA4 tab. Returns GA4's own totals for a date
// range: distinct users (which can't be got by adding up daily rows, since one
// person visiting on several days would be counted on each) and session-
// weighted average duration and bounce rate.
//
// Any signed-in user who can see the client (clients RLS) may call it; the
// GA4 service account key never leaves the server.
//
// Deployed with --no-verify-jwt so it can answer CORS preflight; the JWT is
// still validated via auth.getUser().
//
// Request body: { "clientId": "<uuid>", "from": "YYYY-MM-DD", "to": "YYYY-MM-DD" }
// ============================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { fetchRangeTotals, getAccessToken, loadServiceAccount } from "../_shared/ga4.ts";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "Authentication required" }, 401);

  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user }, error: userErr } = await userClient.auth.getUser();
  if (userErr || !user) return json({ error: "Invalid session" }, 401);

  const body = await req.json().catch(() => ({}));
  const clientId = String(body.clientId ?? "").trim();
  const from = String(body.from ?? "");
  const to = String(body.to ?? "");
  if (!clientId) return json({ error: "clientId is required" }, 400);
  if (!DATE.test(from) || !DATE.test(to) || from > to) return json({ error: "from and to must be YYYY-MM-DD with from <= to" }, 400);

  // Read through the caller's session so RLS decides whether they may see this client
  const { data: client, error: clientErr } = await userClient
    .from("clients")
    .select("id, ga_property_id")
    .eq("id", clientId)
    .maybeSingle();
  if (clientErr) return json({ error: clientErr.message }, 500);
  if (!client) return json({ error: "Client not found" }, 404);

  const propertyId = String(client.ga_property_id ?? "").trim();
  if (!/^\d+$/.test(propertyId)) return json({ error: "This client has no numeric GA4 Property ID set" }, 400);

  try {
    const token = await getAccessToken(loadServiceAccount());
    const totals = await fetchRangeTotals(token, propertyId, from, to);
    return json({ from, to, totals });
  } catch (e) {
    return json({ error: (e as Error).message }, 502);
  }
});
