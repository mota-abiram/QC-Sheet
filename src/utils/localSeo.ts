// Dates and totals for the Local SEO tab.

/** Google publishes Business Profile numbers a few days late. */
export const GBP_DELAY_DAYS = 3;

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * The days of a month Google can have published. Ending the current month early
 * keeps the comparison with last month like for like. Null when nothing of the
 * month is published yet. `month` is 1-based.
 */
export function gbpPeriod(month: number, year: number, today: Date = new Date()): { startDate: string; endDate: string } | null {
  const first = new Date(year, month - 1, 1);
  const last = new Date(year, month, 0);
  const published = new Date(today.getFullYear(), today.getMonth(), today.getDate() - GBP_DELAY_DAYS);
  if (published < first) return null;
  return { startDate: iso(first), endDate: iso(published < last ? published : last) };
}

export interface GbpDay {
  date: string;
  searchMobile: number;
  searchDesktop: number;
  mapsMobile: number;
  mapsDesktop: number;
  calls: number;
  website: number;
  directions: number;
  conversations: number;
  bookings: number;
}

export function gbpTotals(days: Omit<GbpDay, "date">[]) {
  const t = { search: 0, maps: 0, views: 0, calls: 0, website: 0, directions: 0, actions: 0 };
  for (const d of days) {
    t.search += d.searchMobile + d.searchDesktop;
    t.maps += d.mapsMobile + d.mapsDesktop;
    t.calls += d.calls;
    t.website += d.website;
    t.directions += d.directions;
  }
  t.views = t.search + t.maps;
  t.actions = t.calls + t.website + t.directions;
  return t;
}

/** Percentage change, or null when there is nothing to compare with. */
export const change = (now: number, before: number | null | undefined): number | null =>
  before ? ((now - before) / before) * 100 : null;
