// ============================================================
// Shared Meta (Facebook) Marketing API helpers.
//
// Auth model: one Business-Manager system-user access token (long-lived),
// stored in meta_ads_settings.access_token or the META_ACCESS_TOKEN secret.
// The token is used directly — no per-request exchange.
// ============================================================

const META_API_VERSION = "v21.0";
const GRAPH = `https://graph.facebook.com/${META_API_VERSION}`;

// Meta reports conversions under many action_types. These are the ones that
// represent a "lead". We sum the pixel/on-site lead actions and, if none are
// present, fall back to the generic "lead" action so most setups report right.
const LEAD_ACTION_TYPES = [
  "offsite_conversion.fb_pixel_lead",
  "onsite_conversion.lead_grouped",
];

export interface DailyAdsMetric {
  date: string; // YYYY-MM-DD
  spend: number;
  leads: number;
}

export interface MetaAccount {
  adAccountId: string; // digits only
  name: string;
}

/** List the ad accounts the token can access (for the client-form picker). */
export async function listAdAccounts(accessToken: string): Promise<MetaAccount[]> {
  const accounts: MetaAccount[] = [];
  let url =
    `${GRAPH}/me/adaccounts?fields=account_id,name&limit=200` +
    `&access_token=${encodeURIComponent(accessToken)}`;

  // Follow paging.next until exhausted.
  for (let guard = 0; guard < 25 && url; guard++) {
    const res = await fetch(url);
    const json = await res.json();
    if (!res.ok) {
      throw new Error(`Meta account list failed (${res.status}): ${JSON.stringify(json.error ?? json)}`);
    }
    for (const a of json.data ?? []) {
      if (a.account_id) accounts.push({ adAccountId: String(a.account_id), name: a.name || a.account_id });
    }
    url = json.paging?.next ?? "";
  }

  return accounts.sort((a, b) => a.name.localeCompare(b.name));
}

/** Sum the lead-type actions on one insights row. */
function extractLeads(actions: Array<{ action_type?: string; value?: string }> | undefined): number {
  if (!actions?.length) return 0;
  let leads = 0;
  for (const a of actions) {
    if (a.action_type && LEAD_ACTION_TYPES.includes(a.action_type)) {
      leads += Number(a.value ?? 0);
    }
  }
  // Fall back to the generic "lead" action if no specific lead events fired.
  if (leads === 0) {
    const generic = actions.find((a) => a.action_type === "lead");
    if (generic) leads = Number(generic.value ?? 0);
  }
  return leads;
}

/** Pull per-day spend + leads for one ad account over an inclusive date range. */
export async function fetchDailyMetrics(
  accessToken: string,
  adAccountId: string,
  since: string,
  until: string,
): Promise<DailyAdsMetric[]> {
  const cleanId = adAccountId.replace(/\D/g, "");
  const timeRange = encodeURIComponent(JSON.stringify({ since, until }));

  let url =
    `${GRAPH}/act_${cleanId}/insights` +
    `?fields=spend,actions&level=account&time_increment=1&time_range=${timeRange}&limit=500` +
    `&access_token=${encodeURIComponent(accessToken)}`;

  const byDate = new Map<string, DailyAdsMetric>();

  for (let guard = 0; guard < 25 && url; guard++) {
    const res = await fetch(url);
    const json = await res.json();
    if (!res.ok) {
      throw new Error(`Meta insights failed (${res.status}): ${JSON.stringify(json.error ?? json)}`);
    }
    for (const row of json.data ?? []) {
      const date = row.date_start as string | undefined;
      if (!date) continue;
      byDate.set(date, {
        date,
        spend: Number(row.spend ?? 0),
        leads: extractLeads(row.actions),
      });
    }
    url = json.paging?.next ?? "";
  }

  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}
