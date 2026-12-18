// ============================================================
// Shared Meta (Facebook) Marketing API helpers.
//
// Auth model: one Business-Manager system-user access token (long-lived) per
// Business Portfolio, stored as a comma-separated list in the META_ACCESS_TOKEN
// secret (or a single token in meta_ads_settings.access_token). Each discovered
// ad account is tagged with the index of the token that found it; that index
// is stored on clients.meta_token_index so syncs use the right token.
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
  /** Index into the configured token list this account belongs to. */
  tokenIndex: number;
}

/** All configured system-user tokens, in order. */
export function configuredTokens(): string[] {
  const raw = Deno.env.get("META_ACCESS_TOKEN") ?? "";
  return raw.split(",").map((s) => s.trim()).filter(Boolean);
}

/** List the ad accounts one token can access. */
async function listAccountsForToken(accessToken: string): Promise<Array<{ adAccountId: string; name: string }>> {
  const accounts: Array<{ adAccountId: string; name: string }> = [];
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
  return accounts;
}

/**
 * List ad accounts across every configured Business Portfolio token. Each
 * result is tagged with the token index that found it, so the right token can
 * be reused at sync time.
 */
export async function listAllAdAccounts(
  tokens: string[],
): Promise<{ accounts: MetaAccount[]; failures: { tokenIndex: number; message: string }[] }> {
  const accounts: MetaAccount[] = [];
  const failures: { tokenIndex: number; message: string }[] = [];
  const seen = new Set<string>();

  for (let tokenIndex = 0; tokenIndex < tokens.length; tokenIndex++) {
    try {
      const found = await listAccountsForToken(tokens[tokenIndex]);
      for (const a of found) {
        if (seen.has(a.adAccountId)) continue; // same account visible via >1 token
        seen.add(a.adAccountId);
        accounts.push({ ...a, tokenIndex });
      }
    } catch (e) {
      // Don't let one bad/expired token block the rest, but report it: its
      // accounts are missing from the list.
      console.error(`Meta account list failed for token #${tokenIndex}: ${(e as Error).message}`);
      failures.push({ tokenIndex, message: (e as Error).message });
    }
  }

  return { accounts: accounts.sort((a, b) => a.name.localeCompare(b.name)), failures };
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

/**
 * Count distinct ad creatives newly used within [since, until] (inclusive,
 * YYYY-MM-DD) in one ad account — used to report "creatives posted this
 * month" without relying on manual entry.
 *
 * Meta's /adcreatives edge does not reliably return created_time (verified:
 * every row comes back with it simply absent, even when requested), so a
 * creative's own object can't be used to date it. /ads does reliably carry
 * created_time, and each ad links to exactly one creative — so we paginate
 * ads instead, keep only those created in the window, and count the distinct
 * creative ids among them (an ad account can run several ads off the same
 * creative; we want the creative count, not the ad count).
 */
export async function countAdCreatives(
  accessToken: string,
  adAccountId: string,
  since: string,
  until: string,
): Promise<number> {
  const cleanId = adAccountId.replace(/\D/g, "");
  const sinceTime = new Date(since + "T00:00:00Z").getTime();
  const untilTime = new Date(until + "T23:59:59Z").getTime();

  let url =
    `${GRAPH}/act_${cleanId}/ads?fields=created_time,creative{id}&limit=500` +
    `&access_token=${encodeURIComponent(accessToken)}`;

  const creativeIds = new Set<string>();
  for (let guard = 0; guard < 50 && url; guard++) {
    const res = await fetch(url);
    const json = await res.json();
    if (!res.ok) {
      throw new Error(`Meta ads fetch failed (${res.status}): ${JSON.stringify(json.error ?? json)}`);
    }
    for (const row of json.data ?? []) {
      const createdTime = row.created_time ? new Date(row.created_time).getTime() : NaN;
      const creativeId = row.creative?.id;
      if (!creativeId || isNaN(createdTime)) continue;
      if (createdTime >= sinceTime && createdTime <= untilTime) {
        creativeIds.add(creativeId);
      }
    }
    url = json.paging?.next ?? "";
  }

  return creativeIds.size;
}

export interface MetaCampaignRow {
  name: string;
  objective: string;
  status: string;
  dailyBudget: number; // campaign budget, or the sum of its ad sets' budgets
  spend: number;
  impressions: number;
  reach: number;
  frequency: number;
  linkClicks: number;
  leads: number;
}

async function getAll(url: string): Promise<Record<string, any>[]> {
  const rows: Record<string, any>[] = [];
  for (let guard = 0; guard < 25 && url; guard++) {
    const res = await fetch(url);
    const json = await res.json();
    if (!res.ok) throw new Error(`Meta request failed (${res.status}): ${JSON.stringify(json.error ?? json).slice(0, 500)}`);
    rows.push(...(json.data ?? []));
    url = json.paging?.next ?? "";
  }
  return rows;
}

export interface MetaDeliveryTotals {
  impressions: number;
  reach: number; // unique people; never add this up across days or campaigns
  frequency: number;
  spend: number;
}

/** Account + business names, account totals and per-campaign totals over an inclusive date range. */
export async function fetchCampaignReport(
  accessToken: string,
  adAccountId: string,
  since: string,
  until: string,
): Promise<{ accountName: string; businessName: string; currency: string; totals: MetaDeliveryTotals; campaigns: MetaCampaignRow[] }> {
  const cleanId = adAccountId.replace(/\D/g, "");
  const tok = `access_token=${encodeURIComponent(accessToken)}`;

  const acctRes = await fetch(`${GRAPH}/act_${cleanId}?fields=name,currency,business{name}&${tok}`);
  const acct = await acctRes.json();
  if (!acctRes.ok) throw new Error(`Meta account lookup failed (${acctRes.status}): ${JSON.stringify(acct.error ?? acct).slice(0, 500)}`);

  const timeRange = encodeURIComponent(JSON.stringify({ since, until }));
  const insights = await getAll(
    `${GRAPH}/act_${cleanId}/insights?level=campaign&time_range=${timeRange}&limit=500` +
      `&fields=campaign_id,campaign_name,objective,spend,impressions,reach,frequency,inline_link_clicks,actions&${tok}`,
  );
  // Asked at account level so that Meta counts each person once across campaigns.
  const [account] = await getAll(
    `${GRAPH}/act_${cleanId}/insights?level=account&time_range=${timeRange}&fields=impressions,reach,frequency,spend&${tok}`,
  );
  const meta = await getAll(
    `${GRAPH}/act_${cleanId}/campaigns?limit=200&fields=id,effective_status,daily_budget,adsets.limit(200){daily_budget}&${tok}`,
  );
  const byId = new Map(meta.map((c) => [String(c.id), c]));

  const campaigns = insights.map((r) => {
    const c = byId.get(String(r.campaign_id));
    // Budgets are in the account currency's minor unit (paise for INR).
    const campaignBudget = Number(c?.daily_budget ?? 0) / 100;
    const adsetBudget = (c?.adsets?.data ?? []).reduce((t: number, a: any) => t + Number(a.daily_budget ?? 0) / 100, 0);
    return {
      name: String(r.campaign_name ?? ""),
      objective: String(r.objective ?? ""),
      status: String(c?.effective_status ?? ""),
      dailyBudget: campaignBudget > 0 ? campaignBudget : adsetBudget,
      spend: Number(r.spend ?? 0),
      impressions: Number(r.impressions ?? 0),
      reach: Number(r.reach ?? 0),
      frequency: Number(r.frequency ?? 0),
      linkClicks: Number(r.inline_link_clicks ?? 0),
      leads: extractLeads(r.actions),
    };
  });
  campaigns.sort((a, b) => b.spend - a.spend);

  return {
    accountName: String(acct.name ?? ""),
    businessName: String(acct.business?.name ?? ""),
    currency: String(acct.currency ?? ""),
    totals: {
      impressions: Number(account?.impressions ?? 0),
      reach: Number(account?.reach ?? 0),
      frequency: Number(account?.frequency ?? 0),
      spend: Number(account?.spend ?? 0),
    },
    campaigns,
  };
}

// ---- Organic posts (what Meta Business Suite shows) -------------------------

export interface OrganicPostCounts {
  facebook: number | null; // null = not linked / not asked for
  instagram: number | null;
  total: number;
}

type FetchLike = (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<any> }>;

/** Walks a Graph edge page by page, handing each row to `onRow`. */
async function eachRow(first: string, onRow: (row: any) => void, f: FetchLike, what: string): Promise<void> {
  let url = first;
  for (let guard = 0; guard < 50 && url; guard++) {
    const res = await f(url);
    const body = await res.json();
    if (!res.ok) throw new Error(`${what} failed (${res.status}): ${body?.error?.message ?? "unknown error"}`);
    for (const row of body.data ?? []) onRow(row);
    url = body.paging?.next ?? "";
  }
}

/**
 * Posts published in [since, until] (YYYY-MM-DD, inclusive) on a Facebook Page and/or an
 * Instagram professional account: the same posts Meta Business Suite lists. Each is counted
 * once by id and by its own timestamp, so the Graph API's since/until window quirks can't
 * double-count or leak a neighbouring month. Instagram Stories are not included: the API only
 * returns stories for 24 hours, so they can't be counted after the fact.
 *
 * Needs the system user to have the Page (pages_read_engagement) and the Instagram account.
 */
export async function countOrganicPosts(
  accessToken: string,
  ids: { pageId?: string | null; instagramId?: string | null },
  since: string,
  until: string,
  f: FetchLike = fetch as unknown as FetchLike,
): Promise<OrganicPostCounts> {
  const from = new Date(since + "T00:00:00Z").getTime();
  const to = new Date(until + "T23:59:59Z").getTime();
  const inRange = (t: unknown) => {
    const ms = t ? new Date(String(t)).getTime() : NaN;
    return !isNaN(ms) && ms >= from && ms <= to;
  };
  const sinceUnix = Math.floor(from / 1000);
  const untilUnix = Math.floor(to / 1000);
  const tok = (t: string) => `access_token=${encodeURIComponent(t)}`;

  let facebook: number | null = null;
  const pageId = ids.pageId?.replace(/\D/g, "");
  if (pageId) {
    // A Page's posts are read with a Page token, which the system-user token can mint.
    const res = await f(`${GRAPH}/${pageId}?fields=access_token&${tok(accessToken)}`);
    const body = await res.json();
    if (!res.ok) throw new Error(`Facebook Page lookup failed (${res.status}): ${body?.error?.message ?? "unknown error"}`);
    const pageToken = String(body.access_token ?? accessToken);
    const seen = new Set<string>();
    await eachRow(
      `${GRAPH}/${pageId}/published_posts?fields=id,created_time&since=${sinceUnix}&until=${untilUnix}&limit=100&${tok(pageToken)}`,
      (r) => { if (r.id && inRange(r.created_time)) seen.add(String(r.id)); },
      f, "Facebook posts fetch",
    );
    facebook = seen.size;
  }

  let instagram: number | null = null;
  const igId = ids.instagramId?.replace(/\D/g, "");
  if (igId) {
    const seen = new Set<string>();
    await eachRow(
      `${GRAPH}/${igId}/media?fields=id,timestamp&since=${sinceUnix}&until=${untilUnix}&limit=100&${tok(accessToken)}`,
      (r) => { if (r.id && inRange(r.timestamp)) seen.add(String(r.id)); },
      f, "Instagram media fetch",
    );
    instagram = seen.size;
  }

  return { facebook, instagram, total: (facebook ?? 0) + (instagram ?? 0) };
}

// ---- Pages and Instagram accounts a token can reach (for the client form's pickers) --------

export interface MetaPage {
  pageId: string;
  name: string;
  tokenIndex: number;
  /** The Instagram professional account connected to the Page, if any. */
  instagram: { id: string; username: string } | null;
}

/**
 * Facebook Pages one token can see, each with its connected Instagram account. /me/accounts
 * covers Pages assigned to the token's user; the Business Portfolio's own and client Pages are
 * added on top (best effort: that needs business_management, and a failure there is not an error).
 * Page access tokens are never requested, so nothing secret is returned.
 */
async function listPagesForToken(
  accessToken: string,
  f: FetchLike,
): Promise<Array<Omit<MetaPage, "tokenIndex">>> {
  const tok = `access_token=${encodeURIComponent(accessToken)}`;
  const fields = encodeURIComponent("id,name,instagram_business_account{id,username}");
  const pages = new Map<string, Omit<MetaPage, "tokenIndex">>();
  const add = (row: any) => {
    if (!row?.id) return;
    const ig = row.instagram_business_account;
    pages.set(String(row.id), {
      pageId: String(row.id),
      name: row.name || String(row.id),
      instagram: ig?.id ? { id: String(ig.id), username: ig.username || String(ig.id) } : null,
    });
  };

  await eachRow(`${GRAPH}/me/accounts?fields=${fields}&limit=100&${tok}`, add, f, "Facebook Pages list");

  try {
    const businessIds: string[] = [];
    await eachRow(`${GRAPH}/me/businesses?fields=id&limit=50&${tok}`, (r) => { if (r.id) businessIds.push(String(r.id)); }, f, "Business list");
    for (const id of businessIds) {
      for (const edge of ["owned_pages", "client_pages"]) {
        await eachRow(`${GRAPH}/${id}/${edge}?fields=${fields}&limit=100&${tok}`, add, f, `Business ${edge}`);
      }
    }
  } catch (e) {
    console.error(`Business Pages lookup skipped: ${(e as Error).message}`);
  }

  return [...pages.values()];
}

/** Pages (with Instagram) across every configured token, tagged with the token index that found them. */
export async function listAllPages(
  tokens: string[],
  f: FetchLike = fetch as unknown as FetchLike,
): Promise<{ pages: MetaPage[]; failures: { tokenIndex: number; message: string }[] }> {
  const pages: MetaPage[] = [];
  const failures: { tokenIndex: number; message: string }[] = [];
  const seen = new Set<string>();

  for (let tokenIndex = 0; tokenIndex < tokens.length; tokenIndex++) {
    try {
      for (const p of await listPagesForToken(tokens[tokenIndex], f)) {
        if (seen.has(p.pageId)) continue; // same Page visible via more than one token
        seen.add(p.pageId);
        pages.push({ ...p, tokenIndex });
      }
    } catch (e) {
      failures.push({ tokenIndex, message: (e as Error).message });
    }
  }
  return { pages: pages.sort((a, b) => a.name.localeCompare(b.name)), failures };
}

// ---- Token diagnostic: what can this token actually see? -----------------------------------

export interface TokenDiagnostic {
  tokenIndex: number;
  /** Does Meta consider the token valid? null = couldn't be checked. */
  valid: boolean | null;
  /** e.g. SYSTEM_USER, USER, PAGE */
  type: string | null;
  appId: string | null;
  scopes: string[];
  /** Unix seconds; 0 = never expires; null = unknown. */
  expiresAt: number | null;
  identity: { id: string; name: string } | null;
  /** Pages assigned directly to the token's user (/me/accounts). */
  assignedPages: number | null;
  businesses: Array<{ id: string; name: string; ownedPages: number | null; clientPages: number | null; errors: string[] }>;
  /** Meta's own error message for each lookup that failed. The token is never included. */
  errors: string[];
}

/** Reads the token's own details and what it can reach. Counts only; no Page names or secrets. */
export async function diagnoseToken(
  accessToken: string,
  tokenIndex: number,
  f: FetchLike = fetch as unknown as FetchLike,
): Promise<TokenDiagnostic> {
  const tok = `access_token=${encodeURIComponent(accessToken)}`;
  const redact = (m: string) => m.split(accessToken).join("[token]");
  const out: TokenDiagnostic = {
    tokenIndex, valid: null, type: null, appId: null, scopes: [], expiresAt: null,
    identity: null, assignedPages: null, businesses: [], errors: [],
  };
  const fail = (what: string, e: unknown) => out.errors.push(redact(`${what}: ${(e as Error).message}`));

  const get = async (path: string, what: string) => {
    const res = await f(`${GRAPH}/${path}${path.includes("?") ? "&" : "?"}${tok}`);
    const body = await res.json();
    if (!res.ok) throw new Error(body?.error?.message ?? `HTTP ${res.status}`);
    return body;
  };
  const count = async (path: string, what: string) => {
    let n = 0;
    await eachRow(`${GRAPH}/${path}${path.includes("?") ? "&" : "?"}fields=id&limit=100&${tok}`, () => { n++; }, f, what);
    return n;
  };

  try {
    const d = (await get(`debug_token?input_token=${encodeURIComponent(accessToken)}`, "debug_token")).data ?? {};
    out.valid = d.is_valid ?? null;
    out.type = d.type ?? null;
    out.appId = d.app_id ? String(d.app_id) : null;
    out.scopes = Array.isArray(d.scopes) ? d.scopes.map(String) : [];
    out.expiresAt = typeof d.expires_at === "number" ? d.expires_at : null;
  } catch (e) { fail("Token check", e); }

  try {
    const me = await get("me?fields=id,name", "me");
    out.identity = { id: String(me.id), name: me.name ?? String(me.id) };
  } catch (e) { fail("Token owner", e); }

  try { out.assignedPages = await count("me/accounts", "Assigned Pages"); } catch (e) { fail("Assigned Pages", e); }

  try {
    const businesses: Array<{ id: string; name: string }> = [];
    await eachRow(`${GRAPH}/me/businesses?fields=id,name&limit=50&${tok}`, (r) => { if (r.id) businesses.push({ id: String(r.id), name: r.name ?? String(r.id) }); }, f, "Business list");
    for (const b of businesses) {
      const entry = { ...b, ownedPages: null as number | null, clientPages: null as number | null, errors: [] as string[] };
      try { entry.ownedPages = await count(`${b.id}/owned_pages`, "Owned Pages"); } catch (e) { entry.errors.push(redact((e as Error).message)); }
      try { entry.clientPages = await count(`${b.id}/client_pages`, "Client Pages"); } catch (e) { entry.errors.push(redact((e as Error).message)); }
      out.businesses.push(entry);
    }
  } catch (e) { fail("Businesses", e); }

  return out;
}

// ---- Posts by public username (Business Discovery) ----------------------------------------

/** "@Name", a profile URL or a bare name -> "name"; null if it isn't a valid Instagram username. */
export function cleanInstagramUsername(raw: string | null | undefined): string | null {
  const name = String(raw ?? "")
    .trim()
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, "")
    .replace(/^@/, "")
    .split(/[/?#]/)[0]
    .toLowerCase();
  return /^[a-z0-9._]{1,30}$/.test(name) ? name : null;
}

/**
 * Posts published in [since, until] by another public Business/Creator account, looked up by
 * username from one of our own Instagram accounts (`viewerId`). Media come newest first, so
 * paging stops at the first post older than the range.
 */
export async function countPostsByUsername(
  accessToken: string,
  viewerId: string,
  username: string,
  since: string,
  until: string,
  f: FetchLike = fetch as unknown as FetchLike,
): Promise<number> {
  const name = cleanInstagramUsername(username);
  if (!name) throw new Error(`"${username}" is not a valid Instagram username`);
  const from = new Date(since + "T00:00:00Z").getTime();
  const to = new Date(until + "T23:59:59Z").getTime();
  const seen = new Set<string>();
  let after = "";

  for (let guard = 0; guard < 100; guard++) {
    const media = `media${after ? `.after(${after})` : ""}.limit(50){id,timestamp}`;
    const fields = encodeURIComponent(`business_discovery.username(${name}){${media}}`);
    const res = await f(`${GRAPH}/${viewerId}?fields=${fields}&access_token=${encodeURIComponent(accessToken)}`);
    const body = await res.json();
    if (!res.ok) throw new Error(`Instagram lookup of @${name} failed (${res.status}): ${body?.error?.message ?? "unknown error"}`);

    const page = body.business_discovery?.media;
    let reachedOlder = false;
    for (const m of page?.data ?? []) {
      const ms = m.timestamp ? new Date(String(m.timestamp)).getTime() : NaN;
      // Without dates a month can't be counted; say so instead of reporting 0.
      if (isNaN(ms)) throw new Error(`Meta returned no post dates for @${name}`);
      if (ms < from) reachedOlder = true;
      else if (ms <= to) seen.add(String(m.id));
    }
    after = page?.paging?.cursors?.after ?? "";
    if (reachedOlder || !after || !(page?.data?.length)) return seen.size;
  }
  throw new Error(`Too many posts to count for @${name}`);
}

export interface PostLinks {
  facebook_page_id: string | null;
  instagram_account_id: string | null;
  instagram_username: string | null;
}

/** One of our own Instagram accounts to look usernames up from: the first one the token can reach. */
export async function findViewerAccount(accessToken: string, f: FetchLike = fetch as unknown as FetchLike): Promise<string> {
  const { pages, failures } = await listAllPages([accessToken], f);
  const id = pages.find((p) => p.instagram)?.instagram?.id;
  if (id) return id;
  throw new Error(
    failures[0]?.message ??
      "Looking up a username needs one of our own Facebook Pages with a connected Instagram account assigned to the Meta system user",
  );
}

/** A client's posts: linked accounts where we have them, otherwise the public username for Instagram. */
export async function countClientPosts(
  accessToken: string,
  links: PostLinks,
  since: string,
  until: string,
  viewer: () => Promise<string>,
  f: FetchLike = fetch as unknown as FetchLike,
): Promise<OrganicPostCounts> {
  const counts = await countOrganicPosts(
    accessToken,
    { pageId: links.facebook_page_id, instagramId: links.instagram_account_id },
    since,
    until,
    f,
  );
  if (links.instagram_account_id || !links.instagram_username) return counts;
  const instagram = await countPostsByUsername(accessToken, await viewer(), links.instagram_username, since, until, f);
  return { facebook: counts.facebook, instagram, total: (counts.facebook ?? 0) + instagram };
}
