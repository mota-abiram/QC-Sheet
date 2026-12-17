/** The current month in India (where the team works) and the ones before it, newest first. */
export function recentMonths(count: number, now = new Date()): Array<{ month: number; year: number }> {
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  let year = ist.getUTCFullYear();
  let month = ist.getUTCMonth() + 1;
  const out: Array<{ month: number; year: number }> = [];
  for (let i = 0; i < count; i++) {
    out.push({ month, year });
    month--;
    if (month === 0) { month = 12; year--; }
  }
  return out;
}

/** First and last day (YYYY-MM-DD) of a month. */
export function monthRange(month: number, year: number): { since: string; until: string } {
  return {
    since: new Date(Date.UTC(year, month - 1, 1)).toISOString().slice(0, 10),
    until: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10),
  };
}
