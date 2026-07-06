// ============================================================
// Shared Google Ads API helpers.
//
// Auth model: one OAuth2 "app" (client_id/secret + developer token, stored as
// function secrets) plus a single MCC-level refresh token stored in
// google_ads_settings.refresh_token. We exchange it for a short-lived access
// token, then run GAQL reports against each child customer.
//
// Required function secrets (supabase secrets set ...):
//   GOOGLE_ADS_CLIENT_ID
//   GOOGLE_ADS_CLIENT_SECRET
//   GOOGLE_ADS_DEVELOPER_TOKEN
//   GOOGLE_ADS_LOGIN_CUSTOMER_ID   (MCC/manager account, digits only)
// ============================================================

const GOOGLE_ADS_API_VERSION = "v21";

export interface DailyAdsMetric {
  date: string; // YYYY-MM-DD
  spend: number; // account currency, already divided from micros
  leads: number; // conversions
}

/** Exchange a per-client refresh token for a short-lived access token. */
export async function getAccessToken(refreshToken: string): Promise<string> {
  const clientId = Deno.env.get("GOOGLE_ADS_CLIENT_ID");
  const clientSecret = Deno.env.get("GOOGLE_ADS_CLIENT_SECRET");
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

/** Build the auth/dev-token/MCC headers every Google Ads request needs. */
function adsHeaders(accessToken: string): Record<string, string> {
  const developerToken = Deno.env.get("GOOGLE_ADS_DEVELOPER_TOKEN");
  if (!developerToken) throw new Error("GOOGLE_ADS_DEVELOPER_TOKEN not configured");
  const loginCustomerId = Deno.env.get("GOOGLE_ADS_LOGIN_CUSTOMER_ID")?.replace(/\D/g, "");

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${accessToken}`,
    "developer-token": developerToken,
  };
  if (loginCustomerId) headers["login-customer-id"] = loginCustomerId;
  return headers;
}

export interface ChildAccount {
  customerId: string;
  name: string;
}

/**
 * List the non-manager child accounts under the MCC. Used to populate the
 * per-client customer-ID picker. Runs against the MCC (login-customer-id).
 */
export async function listChildAccounts(accessToken: string): Promise<ChildAccount[]> {
  const managerId = Deno.env.get("GOOGLE_ADS_LOGIN_CUSTOMER_ID")?.replace(/\D/g, "");
  if (!managerId) throw new Error("GOOGLE_ADS_LOGIN_CUSTOMER_ID not configured");

  const query = `
    SELECT customer_client.id, customer_client.descriptive_name,
           customer_client.manager, customer_client.status
    FROM customer_client
    WHERE customer_client.status = 'ENABLED'
  `.trim();

  const res = await fetch(
    `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers/${managerId}/googleAds:searchStream`,
    { method: "POST", headers: adsHeaders(accessToken), body: JSON.stringify({ query }) },
  );
  if (!res.ok) throw new Error(`Google Ads account list failed (${res.status}): ${await res.text()}`);

  const chunks = await res.json();
  const accounts: ChildAccount[] = [];
  for (const chunk of chunks as Array<{ results?: unknown[] }>) {
    for (const row of chunk.results ?? []) {
      const cc = (row as { customerClient?: { id?: string; descriptiveName?: string; manager?: boolean } })
        .customerClient;
      if (!cc?.id || cc.manager) continue; // skip the manager account itself
      accounts.push({ customerId: cc.id, name: cc.descriptiveName || cc.id });
    }
  }
  return accounts.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Pull daily spend + conversions for one customer over an inclusive date range.
 * Uses searchStream so a multi-day window comes back in one request.
 */
export async function fetchDailyMetrics(
  accessToken: string,
  customerId: string,
  startDate: string,
  endDate: string,
): Promise<DailyAdsMetric[]> {
  const cleanCustomerId = customerId.replace(/\D/g, "");

  const query = `
    SELECT segments.date, metrics.cost_micros, metrics.conversions
    FROM customer
    WHERE segments.date BETWEEN '${startDate}' AND '${endDate}'
  `.trim();

  const res = await fetch(
    `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers/${cleanCustomerId}/googleAds:searchStream`,
    { method: "POST", headers: adsHeaders(accessToken), body: JSON.stringify({ query }) },
  );

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Google Ads query failed (${res.status}): ${body}`);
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
