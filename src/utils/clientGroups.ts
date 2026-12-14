import type { ClientScope, DailyPerformance } from "@/types/dashboard";

// Clients that are projects of one business and get a combined dashboard.
// A project belongs to a group when its display name is "<group name> - <project>".

export interface ClientGroup {
  slug: string;
  name: string;
}

export const CLIENT_GROUPS: ClientGroup[] = [{ slug: "om-sree", name: "Om Sree" }];

// "Om Sree - Galaxy", "OM sree- Madhuban" and "Om Sree -Brilliance" all count
const key = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

export const projectName = (group: ClientGroup, displayName: string): string | null => {
  const [head, ...rest] = displayName.split("-");
  const project = rest.join("-").trim();
  return key(head) === key(group.name) && project ? project : null;
};

export const groupOf = (displayName: string): ClientGroup | undefined =>
  CLIENT_GROUPS.find((g) => projectName(g, displayName) !== null);

const ratio = (a: number, b: number) => (b > 0 ? a / b : 0);
const total = <T,>(rows: T[], pick: (r: T) => number | null | undefined) => rows.reduce((t, r) => t + (pick(r) || 0), 0);
// Stays empty when no row has a value, so "not entered" doesn't turn into 0
const totalIfAny = <T,>(rows: T[], pick: (r: T) => number | null | undefined) =>
  rows.some((r) => pick(r) !== null && pick(r) !== undefined) ? total(rows, pick) : undefined;

/** The projects' daily rows as one row per date. */
export function combineDays(projects: DailyPerformance[][]): DailyPerformance[] {
  const byDate = new Map<string, DailyPerformance[]>();
  for (const row of projects.flat()) byDate.set(row.date, [...(byDate.get(row.date) ?? []), row]);
  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, rows]) => {
      const googleSpend = total(rows, (r) => r.googleSpend);
      const googleLeads = total(rows, (r) => r.googleLeads);
      const metaSpend = total(rows, (r) => r.metaSpend);
      const metaLeads = total(rows, (r) => r.metaLeads);
      return {
        date,
        googleSpend,
        googleLeads,
        googleCPL: ratio(googleSpend, googleLeads),
        metaSpend,
        metaLeads,
        metaCPL: ratio(metaSpend, metaLeads),
        averageCPL: ratio(googleSpend + metaSpend, googleLeads + metaLeads),
        positiveLeads: totalIfAny(rows, (r) => r.positiveLeads) ?? null,
        googlePositiveLeads: totalIfAny(rows, (r) => r.googlePositiveLeads) ?? null,
        metaPositiveLeads: totalIfAny(rows, (r) => r.metaPositiveLeads) ?? null,
      };
    });
}

/** The projects' monthly budgets and targets as one. Null when none has a budget. */
export function combineScopes(scopes: (ClientScope | null)[]): ClientScope | null {
  const set = scopes.filter((s): s is ClientScope => !!s);
  if (!set.length) return null;
  const totalScope = total(set, (s) => s.totalScope);
  const googleBudget = total(set, (s) => s.googleBudget);
  const metaBudget = total(set, (s) => s.metaBudget);
  const googleLeads = total(set, (s) => s.googleLeads);
  const metaLeads = total(set, (s) => s.metaLeads);
  const siteVisitTarget = total(set, (s) => s.siteVisitTarget);
  const positive = (pick: (s: ClientScope) => number | undefined) => {
    const values = set.map(pick).filter((v): v is number => v !== undefined && v !== null);
    return values.length ? values.reduce((a, b) => a + b, 0) / values.length : undefined;
  };
  return {
    totalScope,
    dailyBudget: total(set, (s) => s.dailyBudget),
    googleBudget,
    googleBudgetPercentage: Math.round(ratio(googleBudget, totalScope) * 100),
    googleLeads,
    googleCPL: ratio(googleBudget, googleLeads),
    metaBudget,
    metaBudgetPercentage: Math.round(ratio(metaBudget, totalScope) * 100),
    metaLeads,
    metaCPL: ratio(metaBudget, metaLeads),
    averageCPL: ratio(totalScope, googleLeads + metaLeads),
    target: total(set, (s) => s.target),
    clientChurning: total(set, (s) => s.clientChurning),
    valueAdd: total(set, (s) => s.valueAdd),
    clientRating: 0,
    contentTargets: {},
    siteVisitTarget,
    costPerSiteVisitTarget: ratio(total(set, (s) => (s.costPerSiteVisitTarget || 0) * (s.siteVisitTarget || 0)), siteVisitTarget),
    manualSiteVisits: totalIfAny(set, (s) => s.manualSiteVisits),
    hotstarSpend: totalIfAny(set, (s) => s.hotstarSpend),
    positivePercentage: positive((s) => s.positivePercentage),
    positivePercentageTarget: positive((s) => s.positivePercentageTarget),
  };
}
