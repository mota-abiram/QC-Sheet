// ============================================================
// ga4-backfill Edge Function
// ============================================================
// Browser-invoked by an admin from the client form / SEO tab. For an existing
// trackr client that has a ga_property_id set, it:
//   1. Verifies the caller is an authenticated trackr admin (user_roles).
//   2. Validates the service account can actually read the GA4 property.
//   3. Backfills the last N days (default 30) of metrics into daily_metrics.
//
// Ported from the standalone GA4 dashboard's create-client function, minus the
// row insert (the client already exists in trackr).
//
// Deployed with --no-verify-jwt so it can answer CORS preflight and run its own
// admin check; the JWT is still validated via auth.getUser().
//
// Request body: { "clientId": "<uuid>", "days"?: 30 }
// ============================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import {
  fetchMetricsRange,
  getAccessToken,
  loadServiceAccount,
  validatePropertyAccess,
} from "../_shared/ga4.ts";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function isoDaysAgo(n: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  // --- 1. authenticate the caller and require admin ---
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "Authentication required" }, 401);

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user }, error: userErr } = await userClient.auth.getUser();
  if (userErr || !user) return json({ error: "Invalid session" }, 401);

  const admin = createClient(supabaseUrl, serviceRoleKey);

  // trackr stores roles in user_roles (not profiles.role).
  const { data: roles } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id);
  const isAdmin = (roles ?? []).some((r) => r.role === "admin");
  if (!isAdmin) {
    return json({ error: "Admin access required" }, 403);
  }

  // --- 2. validate input + load the client ---
  const body = await req.json().catch(() => ({}));
  const clientId: string = String(body.clientId ?? "").trim();
  const days: number = Number(body.days) > 0 ? Math.min(Number(body.days), 365) : 30;
  if (!clientId) return json({ error: "clientId is required" }, 400);

  const { data: client, error: clientErr } = await admin
    .from("clients")
    .select("id, name, ga_property_id")
    .eq("id", clientId)
    .maybeSingle();
  if (clientErr) return json({ error: clientErr.message }, 500);
  if (!client) return json({ error: "Client not found" }, 404);

  const gaPropertyId = String(client.ga_property_id ?? "").trim();
  if (!/^\d+$/.test(gaPropertyId)) {
    return json({ error: "This client has no numeric GA4 Property ID set" }, 400);
  }

  // --- 3. validate GA4 access ---
  let token: string;
  try {
    token = await getAccessToken(loadServiceAccount());
  } catch (e) {
    return json({ error: `GA4 auth failed: ${(e as Error).message}` }, 500);
  }

  const access = await validatePropertyAccess(token, gaPropertyId);
  if (!access.ok) {
    const sa = loadServiceAccount();
    return json({
      error: access.error,
      serviceAccountEmail: sa.client_email,
      hint: `Grant ${sa.client_email} "Viewer" access on this GA4 property.`,
    }, 400);
  }

  // --- 4. backfill last N days (through yesterday) ---
  const startDate = isoDaysAgo(days);
  const endDate = isoDaysAgo(1);
  const startedAt = Date.now();
  let recordsSynced = 0;
  let backfillError: string | null = null;

  try {
    const metrics = await fetchMetricsRange(token, gaPropertyId, startDate, endDate);
    if (metrics.length > 0) {
      const rows = metrics.map((m) => ({
        client_id: client.id,
        date: m.date,
        sessions: m.sessions,
        users: m.users,
        new_users: m.newUsers,
        pageviews: m.pageviews,
        avg_session_duration: m.avgSessionDuration,
        bounce_rate: m.bounceRate,
        organic_sessions: m.organicSessions,
        synced_at: new Date().toISOString(),
      }));
      const { error: upsertErr } = await admin
        .from("daily_metrics")
        .upsert(rows, { onConflict: "client_id,date" });
      if (upsertErr) throw new Error(upsertErr.message);
      recordsSynced = rows.length;
    }
    await admin.from("sync_logs").insert({
      client_id: client.id,
      sync_date: endDate,
      platform: "ga4",
      status: "success",
      records_synced: recordsSynced,
      execution_time_ms: Date.now() - startedAt,
    });
  } catch (e) {
    backfillError = (e as Error).message;
    await admin.from("sync_logs").insert({
      client_id: client.id,
      sync_date: endDate,
      platform: "ga4",
      status: "failed",
      records_synced: 0,
      error_message: backfillError,
      execution_time_ms: Date.now() - startedAt,
    });
  }

  return json({
    client: { id: client.id, name: client.name, gaPropertyId },
    backfill: { recordsSynced, startDate, endDate, error: backfillError },
  });
});
