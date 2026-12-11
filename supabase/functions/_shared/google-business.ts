// ============================================================
// Google Business Profile helpers
// ============================================================
// Read-only calls used by list-gbp-locations and campaign-report.
//
// Auth: an OAuth access token with the business.manage scope, minted from the
// refresh token stored by google-ads-oauth (?start=gbp) in
// google_business_settings. The same Google Cloud OAuth client as Google Ads
// is used, so GOOGLE_ADS_CLIENT_ID / GOOGLE_ADS_CLIENT_SECRET apply.
//
// The Cloud project needs these APIs enabled, and Google must have approved
// the project for Business Profile API access (its default quota is 0):
//   My Business Account Management API, My Business Business Information API,
//   Business Profile Performance API, Google My Business API (reviews, v4).
// ============================================================

const ACCOUNTS = "https://mybusinessaccountmanagement.googleapis.com/v1";
const INFO = "https://mybusinessbusinessinformation.googleapis.com/v1";
const PERF = "https://businessprofileperformance.googleapis.com/v1";
const V4 = "https://mybusiness.googleapis.com/v4";

async function get<T>(token: string, url: string): Promise<T> {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    const body = await res.text();
    let message = body.slice(0, 300);
    try {
      message = JSON.parse(body)?.error?.message ?? message;
    } catch {
      /* not JSON */
    }
    throw new Error(`Business Profile API ${res.status}: ${message}`);
  }
  return res.json() as Promise<T>;
}

const idOf = (name: string) => name.split("/").pop() ?? name;

type Address = { addressLines?: string[]; locality?: string; administrativeArea?: string };
const addressText = (a?: Address) =>
  a ? [...(a.addressLines ?? []), a.locality, a.administrativeArea].filter(Boolean).join(", ") || null : null;

export interface GbpLocation {
  accountId: string;
  accountName: string;
  locationId: string;
  title: string;
  address: string | null;
}

/** Every location the connected Google login can manage, across its accounts. */
export async function listLocations(token: string): Promise<GbpLocation[]> {
  const accounts: { name: string; accountName?: string }[] = [];
  let pageToken = "";
  do {
    const r = await get<{ accounts?: { name: string; accountName?: string }[]; nextPageToken?: string }>(
      token,
      `${ACCOUNTS}/accounts?pageSize=20${pageToken ? `&pageToken=${pageToken}` : ""}`,
    );
    accounts.push(...(r.accounts ?? []));
    pageToken = r.nextPageToken ?? "";
  } while (pageToken);

  const out: GbpLocation[] = [];
  for (const acc of accounts) {
    let page = "";
    do {
      const r = await get<{ locations?: { name: string; title?: string; storefrontAddress?: Address }[]; nextPageToken?: string }>(
        token,
        `${INFO}/${acc.name}/locations?readMask=name,title,storefrontAddress&pageSize=100${page ? `&pageToken=${page}` : ""}`,
      );
      for (const l of r.locations ?? []) {
        out.push({
          accountId: idOf(acc.name),
          accountName: acc.accountName ?? idOf(acc.name),
          locationId: idOf(l.name),
          title: l.title ?? idOf(l.name),
          address: addressText(l.storefrontAddress),
        });
      }
      page = r.nextPageToken ?? "";
    } while (page);
  }
  // A location shared with two accounts would otherwise be listed twice
  return [...new Map(out.map((l) => [l.locationId, l])).values()];
}

const METRICS = {
  BUSINESS_IMPRESSIONS_MOBILE_SEARCH: "searchMobile",
  BUSINESS_IMPRESSIONS_DESKTOP_SEARCH: "searchDesktop",
  BUSINESS_IMPRESSIONS_MOBILE_MAPS: "mapsMobile",
  BUSINESS_IMPRESSIONS_DESKTOP_MAPS: "mapsDesktop",
  CALL_CLICKS: "calls",
  WEBSITE_CLICKS: "website",
  BUSINESS_DIRECTION_REQUESTS: "directions",
  BUSINESS_CONVERSATIONS: "conversations",
  BUSINESS_BOOKINGS: "bookings",
} as const;
type MetricKey = (typeof METRICS)[keyof typeof METRICS];
export type GbpDay = { date: string } & Record<MetricKey, number>;

const STARS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

const pad = (n: number) => String(n).padStart(2, "0");
const isoOf = (d: { year: number; month: number; day: number }) => `${d.year}-${pad(d.month)}-${pad(d.day)}`;
const parts = (iso: string) => {
  const [year, month, day] = iso.split("-").map(Number);
  return { year, month, day };
};
const addDays = (iso: string, n: number) => {
  const { year, month, day } = parts(iso);
  const d = new Date(Date.UTC(year, month - 1, day + n));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};

/**
 * Business Profile numbers for one location and period: daily views and
 * actions, the same days of the previous month for comparison, the month's
 * search terms (published only once a month is complete) and reviews.
 */
export async function fetchGbpReport(token: string, accountId: string, locationId: string, startDate: string, endDate: string) {
  const loc = await get<{ title?: string; storefrontAddress?: Address; metadata?: { mapsUri?: string } }>(
    token,
    `${INFO}/locations/${locationId}?readMask=title,storefrontAddress,metadata`,
  );

  // Previous period: the same day numbers of the month before, cut at its end
  const s = parts(startDate);
  const prevStart = `${s.month === 1 ? s.year - 1 : s.year}-${pad(s.month === 1 ? 12 : s.month - 1)}-01`;
  const prevMonthEnd = addDays(startDate.slice(0, 8) + "01", -1);
  const span = parts(endDate).day - s.day;
  const prevEndWanted = addDays(prevStart, span);
  const prevEnd = prevEndWanted < prevMonthEnd ? prevEndWanted : prevMonthEnd;

  const q = new URLSearchParams();
  for (const m of Object.keys(METRICS)) q.append("dailyMetrics", m);
  const a = parts(prevStart);
  const b = parts(endDate);
  q.set("dailyRange.startDate.year", String(a.year));
  q.set("dailyRange.startDate.month", String(a.month));
  q.set("dailyRange.startDate.day", String(a.day));
  q.set("dailyRange.endDate.year", String(b.year));
  q.set("dailyRange.endDate.month", String(b.month));
  q.set("dailyRange.endDate.day", String(b.day));
  const perf = await get<{
    multiDailyMetricTimeSeries?: {
      dailyMetricTimeSeries?: { dailyMetric: keyof typeof METRICS; timeSeries?: { datedValues?: { date: { year: number; month: number; day: number }; value?: string }[] } }[];
    }[];
  }>(token, `${PERF}/locations/${locationId}:fetchMultiDailyMetricsTimeSeries?${q}`);

  const byDate = new Map<string, GbpDay>();
  const blank = (date: string): GbpDay => ({ date, searchMobile: 0, searchDesktop: 0, mapsMobile: 0, mapsDesktop: 0, calls: 0, website: 0, directions: 0, conversations: 0, bookings: 0 });
  for (const group of perf.multiDailyMetricTimeSeries ?? []) {
    for (const series of group.dailyMetricTimeSeries ?? []) {
      const key = METRICS[series.dailyMetric];
      if (!key) continue;
      for (const v of series.timeSeries?.datedValues ?? []) {
        const date = isoOf(v.date);
        const row = byDate.get(date) ?? blank(date);
        row[key] += Number(v.value ?? 0); // Google omits the value on zero days
        byDate.set(date, row);
      }
    }
  }
  const rows = [...byDate.values()].sort((x, y) => x.date.localeCompare(y.date));
  const daily = rows.filter((r) => r.date >= startDate && r.date <= endDate);
  const prevRows = rows.filter((r) => r.date >= prevStart && r.date <= prevEnd);
  const total = (rs: GbpDay[]) =>
    rs.reduce((t, r) => {
      for (const k of Object.values(METRICS)) t[k] += r[k];
      return t;
    }, blank("") as Record<MetricKey, number>);
  const { date: _d, ...previousTotals } = total(prevRows) as GbpDay;

  // Search terms are monthly and appear only after the month closes
  const today = new Date().toISOString().slice(0, 10);
  const monthEnd = addDays(`${b.month === 12 ? b.year + 1 : b.year}-${pad(b.month === 12 ? 1 : b.month + 1)}-01`, -1);
  let keywords: { keyword: string; impressions: number | null; threshold: number | null }[] | null = null;
  if (startDate.slice(0, 7) === endDate.slice(0, 7) && endDate === monthEnd && today > monthEnd) {
    try {
      const k = await get<{ searchKeywordsCounts?: { searchKeyword: string; insightsValue?: { value?: string; threshold?: string } }[] }>(
        token,
        `${PERF}/locations/${locationId}/searchkeywords/impressions/monthly?monthlyRange.startMonth.year=${b.year}&monthlyRange.startMonth.month=${b.month}&monthlyRange.endMonth.year=${b.year}&monthlyRange.endMonth.month=${b.month}&pageSize=100`,
      );
      keywords = (k.searchKeywordsCounts ?? []).map((c) => ({
        keyword: c.searchKeyword,
        impressions: c.insightsValue?.value != null ? Number(c.insightsValue.value) : null,
        threshold: c.insightsValue?.threshold != null ? Number(c.insightsValue.threshold) : null,
      }));
    } catch {
      keywords = null;
    }
  }

  // Reviews: newest first, until we pass the start of the period
  let reviews:
    | { averageRating: number | null; totalCount: number; inPeriod: { rating: number; date: string; comment: string | null; replied: boolean }[] }
    | { error: string };
  try {
    const inPeriod: { rating: number; date: string; comment: string | null; replied: boolean }[] = [];
    let averageRating: number | null = null;
    let totalCount = 0;
    let page = "";
    for (let i = 0; i < 5; i++) {
      const r = await get<{
        reviews?: { starRating?: string; comment?: string; createTime?: string; reviewReply?: unknown }[];
        averageRating?: number;
        totalReviewCount?: number;
        nextPageToken?: string;
      }>(token, `${V4}/accounts/${accountId}/locations/${locationId}/reviews?pageSize=50&orderBy=updateTime%20desc${page ? `&pageToken=${page}` : ""}`);
      if (i === 0) {
        averageRating = r.averageRating ?? null;
        totalCount = r.totalReviewCount ?? 0;
      }
      let older = false;
      for (const rv of r.reviews ?? []) {
        const date = (rv.createTime ?? "").slice(0, 10);
        if (date < startDate) {
          older = true;
          continue;
        }
        if (date > endDate) continue;
        inPeriod.push({ rating: STARS[rv.starRating ?? ""] ?? 0, date, comment: rv.comment ?? null, replied: !!rv.reviewReply });
      }
      page = r.nextPageToken ?? "";
      if (older || !page) break;
    }
    inPeriod.sort((x, y) => y.date.localeCompare(x.date));
    reviews = { averageRating, totalCount, inPeriod };
  } catch (e) {
    reviews = { error: (e as Error).message };
  }

  return {
    locationId,
    title: loc.title ?? locationId,
    address: addressText(loc.storefrontAddress),
    mapsUri: loc.metadata?.mapsUri ?? null,
    daily,
    previous: prevRows.length ? { startDate: prevStart, endDate: prevEnd, ...previousTotals } : null,
    keywords,
    reviews,
  };
}
