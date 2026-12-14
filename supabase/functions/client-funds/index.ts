// ============================================================
// client-funds Edge Function
// ============================================================
// Proxies one client's ad funds from SpendFlow (the funds tracker) so the
// dashboard can show them. The SpendFlow API key stays here, server-side.
// Access = whoever can already read this client: the lookup runs with the
// caller's own token, so the clients RLS policy decides.
//
// Request body: { "clientId": "<uuid>" }
// Secrets: SPENDFLOW_API_KEY (= SpendFlow's FUNDS_TRACKER_API_KEY)
// ============================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { adAccountsFor } from "../_shared/spendflow-accounts.ts";

const SPENDFLOW_URL = Deno.env.get("SPENDFLOW_URL") || "https://spendflow.digitalmojo.in";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
    const { data: auth } = await supabase.auth.getUser(token);
    if (!auth.user) return json({ error: "Unauthorized" }, 401);

    const { clientId } = await req.json();
    if (!clientId) return json({ error: "clientId is required" }, 400);

    const { data: client } = await supabase
      .from("clients")
      .select("name, display_name, google_ads_customer_id, meta_ad_account_id, spendflow_name")
      .eq("id", clientId)
      .maybeSingle();
    if (!client) return json({ error: "Client not found" }, 404);

    const apiKey = Deno.env.get("SPENDFLOW_API_KEY");
    if (!apiKey) return json({ error: "SPENDFLOW_API_KEY is not set" }, 503);

    const url = new URL("/api/v1/client-funds", SPENDFLOW_URL);
    if (client.google_ads_customer_id) url.searchParams.set("google", client.google_ads_customer_id);
    if (client.meta_ad_account_id) url.searchParams.set("meta", client.meta_ad_account_id);
    // spendflow_name links clients whose SpendFlow name differs from ours,
    // without setting ad account IDs (which would switch their data source).
    for (const name of new Set([client.spendflow_name, client.name, client.display_name].filter(Boolean))) {
      url.searchParams.append("name", name as string);
    }

    const res = await fetch(url, { headers: { "x-api-key": apiKey } });
    if (!res.ok) return json({ error: `SpendFlow returned ${res.status}` }, 502);
    const funds = await res.json();
    if (!funds.matched) return json(funds);

    // The client's ad accounts, for the Add Funds links. Funds still show if this fails.
    let accounts = null;
    try {
      const list = new URL("/api/v1/clients", SPENDFLOW_URL);
      list.searchParams.set("search", funds.name);
      const listRes = await fetch(list, { headers: { "x-api-key": apiKey } });
      if (listRes.ok) accounts = adAccountsFor((await listRes.json()).clients ?? [], funds.name);
      else console.error("SpendFlow client list returned", listRes.status);
    } catch (e) {
      console.error("SpendFlow client list failed:", e);
    }
    return json({ ...funds, accounts });
  } catch (e) {
    console.error("client-funds failed:", e);
    return json({ error: "Failed to load funds" }, 500);
  }
});
