// ============================================================
// Shared Google Ads API helpers.
//
// Auth model: one OAuth2 "app" (client_id/secret + developer token, stored as
// function secrets) plus an MCC-level refresh token stored in
// google_ads_settings.refresh_token. We exchange it for a short-lived access
// token, then run GAQL reports against each child customer.
//
// Supports MULTIPLE manager (MCC) accounts under the same Google login —
// GOOGLE_ADS_LOGIN_CUSTOMER_ID may be a comma-separated list of MCC ids. Each
// discovered child account is tagged with the MCC it came from; that tag is
// stored on clients.google_ads_login_customer_id so syncs use the right
// login-customer-id header.
//
// Required function secrets (supabase secrets set ...):
//   GOOGLE_ADS_CLIENT_ID
//   GOOGLE_ADS_CLIENT_SECRET
//   GOOGLE_ADS_DEVELOPER_TOKEN
//   GOOGLE_ADS_LOGIN_CUSTOMER_ID   (one MCC id, or comma-separated for several)
// ============================================================

const GOOGLE_ADS_API_VERSION = Deno.env.get("GOOGLE_ADS_API_VERSION") || "v26"; // v21 sunset 2026-08-05; v26 is supported until ~Nov 2027

export interface DailyAdsMetric {
  date: string; // YYYY-MM-DD
  spend: number; // account currency, already divided from micros
  leads: number; // conversions
}

/** Exchange a per-client refresh token for a short-lived access token. */
/**
 * The OAuth client for a product. Business Profile can have its own
 * (GOOGLE_BUSINESS_CLIENT_ID / _SECRET) so that setting it up leaves the Google
 * Ads login alone; without one it shares the Ads client. A refresh token only
 * works with the client that issued it.
 */
export function oauthClient(business = false) {
  const own = business &&
    !!Deno.env.get("GOOGLE_BUSINESS_CLIENT_ID") && !!Deno.env.get("GOOGLE_BUSINESS_CLIENT_SECRET");
  const prefix = own ? "GOOGLE_BUSINESS" : "GOOGLE_ADS";
  return {
    clientId: Deno.env.get(`${prefix}_CLIENT_ID`),
    clientSecret: Deno.env.get(`${prefix}_CLIENT_SECRET`),
  };
}

export async function getAccessToken(refreshToken: string, business = false): Promise<string> {
  const { clientId, clientSecret } = oauthClient(business);
  if (!clientId || !clientSecret) {
    throw new Error("GOOGLE_ADS_CLIENT_ID / GOOGLE_ADS_CLIENT_SECRET not configured");
  }

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`OAuth token exchange failed (${res.status}): ${body}`);
  }
  const json = await res.json();
  return json.access_token as string;
}

/** All configured MCC ids, in order (digits only, no dashes). */
export function configuredManagerIds(): string[] {
  const raw = Deno.env.get("GOOGLE_ADS_LOGIN_CUSTOMER_ID") ?? "";
  return raw
    .split(",")
    .map((s) => s.replace(/\D/g, ""))
    .filter(Boolean);
}

/** Build the auth/dev-token/MCC headers every Google Ads request needs. */
function adsHeaders(accessToken: string, loginCustomerId: string): Record<string, string> {
  const developerToken = Deno.env.get("GOOGLE_ADS_DEVELOPER_TOKEN");
  if (!developerToken) throw new Error("GOOGLE_ADS_DEVELOPER_TOKEN not configured");

  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${accessToken}`,
    "developer-token": developerToken,
    "login-customer-id": loginCustomerId,
  };
}

export interface ChildAccount {
  customerId: string;
  name: string;
  /** Which configured MCC this account belongs to — store this on the client. */
  loginCustomerId: string;
}

/**
 * List the non-manager child accounts under every configured MCC. Used to
 * populate the per-client customer-ID picker; each result is tagged with the
 * MCC it came from so the right login-customer-id can be reused at sync time.
 */
export async function listChildAccounts(accessToken: string): Promise<ChildAccount[]> {
  const managerIds = configuredManagerIds();
  if (managerIds.length === 0) throw new Error("GOOGLE_ADS_LOGIN_CUSTOMER_ID not configured");

  const query = `
    SELECT customer_client.id, customer_client.descriptive_name,
           customer_client.manager, customer_client.status
    FROM customer_client
    WHERE customer_client.status = 'ENABLED'
  `.trim();

  const accounts: ChildAccount[] = [];
  const seen = new Set<string>();

  for (const managerId of managerIds) {
    const res = await fetch(
      `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers/${managerId}/googleAds:searchStream`,
      { method: "POST", headers: adsHeaders(accessToken, managerId), body: JSON.stringify({ query }) },
    );
    if (!res.ok) {
      // Don't let one bad/inaccessible MCC block the others.
      console.error(`Google Ads account list failed for MCC ${managerId} (${res.status}): ${await res.text()}`);
      continue;
    }

    const chunks = await res.json();
    for (const chunk of chunks as Array<{ results?: unknown[] }>) {
      for (const row of chunk.results ?? []) {
        const cc = (row as { customerClient?: { id?: string; descriptiveName?: string; manager?: boolean } })
          .customerClient;
        if (!cc?.id || cc.manager || seen.has(cc.id)) continue; // skip managers + dupes across MCCs
        seen.add(cc.id);
        accounts.push({ customerId: cc.id, name: cc.descriptiveName || cc.id, loginCustomerId: managerId });
      }
    }
  }

  return accounts.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Pull daily spend + conversions for one customer over an inclusive date range.
 * Uses searchStream so a multi-day window comes back in one request.
 *
 * loginCustomerId must be the MCC that manages this customer (stored per
 * client as google_ads_login_customer_id). Falls back to the first configured
 * MCC for clients set up before multi-MCC support existed.
 */
export async function fetchDailyMetrics(
  accessToken: string,
  customerId: string,
  startDate: string,
  endDate: string,
  loginCustomerId?: string,
): Promise<DailyAdsMetric[]> {
  const cleanCustomerId = customerId.replace(/\D/g, "");
  const managerId = loginCustomerId?.replace(/\D/g, "") || configuredManagerIds()[0];
  if (!managerId) throw new Error("No Google Ads MCC configured");

  const query = `
    SELECT segments.date, metrics.cost_micros, metrics.conversions
    FROM customer
    WHERE segments.date BETWEEN '${startDate}' AND '${endDate}'
  `.trim();

  const res = await fetch(
    `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers/${cleanCustomerId}/googleAds:searchStream`,
    { method: "POST", headers: adsHeaders(accessToken, managerId), body: JSON.stringify({ query }) },
  );

  if (!res.ok) {
    const body = await res.text();
    const cleanMsg = body.includes("<!DOCTYPE") || body.includes("<html")
      ? `Google Ads API returned HTTP ${res.status}: ${res.statusText || "Endpoint Error"}`
      : body;
    throw new Error(`Google Ads query failed (${res.status}): ${cleanMsg}`);
  }

  // searchStream returns a JSON array of { results: [...] } chunks.
  const chunks = await res.json();
  const byDate = new Map<string, DailyAdsMetric>();

  for (const chunk of chunks as Array<{ results?: unknown[] }>) {
    for (const row of chunk.results ?? []) {
      const r = row as {
        segments?: { date?: string };
        metrics?: { costMicros?: string | number; conversions?: number };
      };
      const date = r.segments?.date;
      if (!date) continue;
      const spend = Number(r.metrics?.costMicros ?? 0) / 1_000_000;
      const leads = Number(r.metrics?.conversions ?? 0);

      const existing = byDate.get(date);
      if (existing) {
        existing.spend += spend;
        existing.leads += leads;
      } else {
        byDate.set(date, { date, spend, leads });
      }
    }
  }

  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export interface GoogleCampaignRow {
  name: string;
  type: string; // advertising_channel_type, e.g. SEARCH, DEMAND_GEN
  status: string; // primary status, e.g. ELIGIBLE / LIMITED
  statusReasons: string[];
  dailyBudget: number;
  cost: number;
  impressions: number;
  clicks: number;
  conversions: number;
  invalidClicks: number;
}

/** Account name + per-campaign totals over an inclusive date range. */
export async function fetchCampaignReport(
  accessToken: string,
  customerId: string,
  startDate: string,
  endDate: string,
  loginCustomerId?: string,
): Promise<{ accountName: string; currency: string; campaigns: GoogleCampaignRow[] }> {
  const cleanCustomerId = customerId.replace(/\D/g, "");
  const managerId = loginCustomerId?.replace(/\D/g, "") || configuredManagerIds()[0];
  if (!managerId) throw new Error("No Google Ads MCC configured");

  const run = async (query: string) => {
    const res = await fetch(
      `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers/${cleanCustomerId}/googleAds:searchStream`,
      { method: "POST", headers: adsHeaders(accessToken, managerId), body: JSON.stringify({ query }) },
    );
    if (!res.ok) throw new Error(`Google Ads query failed (${res.status}): ${(await res.text()).slice(0, 500)}`);
    const chunks = (await res.json()) as Array<{ results?: Record<string, any>[] }>;
    return chunks.flatMap((c) => c.results ?? []);
  };

  const [acct] = await run("SELECT customer.descriptive_name, customer.currency_code FROM customer LIMIT 1");
  const rows = await run(`
    SELECT campaign.name, campaign.advertising_channel_type, campaign.primary_status,
           campaign.primary_status_reasons, campaign_budget.amount_micros,
           metrics.cost_micros, metrics.impressions, metrics.clicks,
           metrics.conversions, metrics.invalid_clicks
    FROM campaign
    WHERE segments.date BETWEEN '${startDate}' AND '${endDate}'
      AND metrics.impressions > 0
  `.trim());

  const campaigns = rows.map((r) => ({
    name: String(r.campaign?.name ?? ""),
    type: String(r.campaign?.advertisingChannelType ?? ""),
    status: String(r.campaign?.primaryStatus ?? ""),
    statusReasons: (r.campaign?.primaryStatusReasons ?? []).map(String),
    dailyBudget: Number(r.campaignBudget?.amountMicros ?? 0) / 1_000_000,
    cost: Number(r.metrics?.costMicros ?? 0) / 1_000_000,
    impressions: Number(r.metrics?.impressions ?? 0),
    clicks: Number(r.metrics?.clicks ?? 0),
    conversions: Number(r.metrics?.conversions ?? 0),
    invalidClicks: Number(r.metrics?.invalidClicks ?? 0),
  }));
  campaigns.sort((a, b) => b.cost - a.cost);

  return {
    accountName: String(acct?.customer?.descriptiveName ?? ""),
    currency: String(acct?.customer?.currencyCode ?? ""),
    campaigns,
  };
}
