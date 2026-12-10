// Key takeaways and suggested next steps generated from a month's numbers.
// Shared by the PDF and Excel reports so both say the same thing.
import type { GoogleCampaign, MetaCampaign } from "./clientReport";
import { wilson } from "./wilson";

export interface InsightInput {
  meta: { spend: number; leads: number };
  google: { spend: number; leads: number };
  positive: { meta: number | null; google: number | null };
  siteVisits: number;
  siteVisitTarget: number;
  googleCampaigns: GoogleCampaign[] | null;
  metaCampaigns: MetaCampaign[] | null;
  daysInPeriod: number;
  /** Set for the month in progress when leads are behind the month's pace. */
  leadsPace?: { target: number; daysLeft: number } | null;
  /** Currency formatter, e.g. v => "₹1,045". */
  inr: (v: number) => string;
}

export function generateInsights(p: InsightInput): { takeaways: string[]; nextSteps: string[] } {
  const num = (v: number) => Math.round(v).toLocaleString("en-IN");
  const pct1 = (v: number) => `${(v * 100).toFixed(1)}%`;
  const { inr } = p;
  const spend = p.meta.spend + p.google.spend;
  const leads = p.meta.leads + p.google.leads;
  const pm = p.positive.meta;
  const pg = p.positive.google;
  const pAll = pm === null && pg === null ? null : (pm ?? 0) + (pg ?? 0);
  const take: string[] = [];
  const steps: string[] = [];

  const mCpl = p.meta.leads ? p.meta.spend / p.meta.leads : null;
  const gCpl = p.google.leads ? p.google.spend / p.google.leads : null;
  if (leads)
    take.push(
      `${num(leads)} leads at ${inr(spend / leads)} each${mCpl !== null && gCpl !== null ? `; Meta at ${inr(mCpl)} per lead against Google at ${inr(gCpl)}` : ""}.`,
    );
  if (pAll !== null && leads) {
    const ciM = pm !== null ? wilson(pm, p.meta.leads) : null;
    const ciG = pg !== null ? wilson(pg, p.google.leads) : null;
    const overlap = ciM && ciG ? ciM[0] <= ciG[1] && ciG[0] <= ciM[1] : true;
    take.push(
      `${num(pAll)} positive leads, a ${pct1(pAll / leads)} positive rate${pm !== null && pg !== null && p.meta.leads && p.google.leads ? ` (Meta ${pct1(pm / p.meta.leads)}, Google ${pct1(pg / p.google.leads)}${overlap ? "; the ranges overlap, so neither channel is clearly better on quality" : "; the gap is larger than chance alone would explain"})` : ""}.`,
    );
  }
  if (p.siteVisits)
    take.push(
      `${num(p.siteVisits)} site visits at ${inr(spend / p.siteVisits)} each${pAll ? `; ${pct1(p.siteVisits / pAll)} of positive leads visited` : ""}${p.siteVisitTarget ? ` (target ${num(p.siteVisitTarget)})` : ""}.`,
    );

  const gc = p.googleCampaigns;
  if (gc?.length) {
    const cost = gc.reduce((t, c) => t + c.cost, 0);
    const conv = gc.reduce((t, c) => t + c.conversions, 0);
    const acctCpa = conv > 0 ? cost / conv : null;
    if (acctCpa) {
      const ranked = gc.filter((c) => c.conversions >= 1).map((c) => ({ c, rel: c.cost / c.conversions / acctCpa - 1 }));
      const best = [...ranked].sort((a, b) => a.rel - b.rel)[0];
      const worst = [...ranked].sort((a, b) => b.rel - a.rel)[0];
      if (best && best.rel < -0.15) {
        take.push(`${best.c.name} is the most efficient Google campaign: ${inr(best.c.cost / best.c.conversions)} per conversion, ${Math.round(-best.rel * 100)}% below the account.`);
        if (best.c.statusReasons.some((r) => /BUDGET/i.test(r)))
          steps.push(`Raise the budget on ${best.c.name}: it is limited by budget and converts ${Math.round(-best.rel * 100)}% cheaper than the account.`);
      }
      if (worst && worst.rel > 0.2) steps.push(`Review ${worst.c.name}: its cost per conversion is ${Math.round(worst.rel * 100)}% above the account average.`);
    }
    const invalid = gc.filter((c) => c.clicks > 100 && c.invalidClicks / c.clicks > 0.1).sort((a, b) => b.invalidClicks / b.clicks - a.invalidClicks / a.clicks);
    if (invalid.length) {
      take.push(`Invalid clicks are high on ${invalid.length} Google campaign${invalid.length === 1 ? "" : "s"} (up to ${pct1(invalid[0].invalidClicks / invalid[0].clicks)} on ${invalid[0].name}).`);
      steps.push(`Add placement and audience exclusions on ${invalid[0].name} to cut invalid clicks (${pct1(invalid[0].invalidClicks / invalid[0].clicks)} of clicks).`);
    }
  }
  const mc = p.metaCampaigns;
  if (mc?.length) {
    const budget = mc.reduce((t, c) => t + c.dailyBudget, 0);
    const mSpend = mc.reduce((t, c) => t + c.spend, 0);
    if (budget > 0) {
      const used = mSpend / Math.max(1, p.daysInPeriod) / budget;
      if (used < 0.7) steps.push(`Meta is spending ${pct1(used)} of its ad-set daily budgets; widen audiences or lift bid limits so the budget is used.`);
    }
  }
  if (p.leadsPace && leads < p.leadsPace.target && p.leadsPace.daysLeft > 0)
    steps.push(`Leads are behind pace: about ${num(Math.ceil((p.leadsPace.target - leads) / p.leadsPace.daysLeft))} a day are needed for the rest of the month to reach ${num(p.leadsPace.target)}.`);
  if (pAll && p.siteVisits / pAll < 0.25) steps.push("Follow up positive leads faster and offer fixed visit slots; under a quarter of them are turning into site visits.");
  if (!steps.length) steps.push("Keep the current allocation and review again at the next weekly meeting.");
  return { takeaways: take, nextSteps: steps };
}
