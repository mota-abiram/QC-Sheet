// ============================================================
// Reporting agent: the deterministic half.
//
// Works out pacing and flags problems from a client's daily rows. Every number
// the agent later talks about comes from here, never from the language model,
// so the commentary can't invent figures. Pure TypeScript (no Deno APIs) so it
// can be unit-tested with node:
//   node --test supabase/functions/_shared/report-agent.test.ts
// ============================================================

export interface DayRow {
  date: string; // YYYY-MM-DD
  googleSpend: number;
  googleLeads: number;
  metaSpend: number;
  metaLeads: number;
}

export interface ScopeInput {
  dailyBudget: number;
  /** Lead target for the whole month. */
  leadTarget: number;
  /** Target cost per lead; 0 when none is set. */
  targetCpl: number;
  googleConnected: boolean;
  metaConnected: boolean;
  /** Monthly budget per platform. When both are 0 or missing the split is unknown. */
  googleBudget?: number;
  metaBudget?: number;
}

export type Severity = "critical" | "warning" | "info";

export interface Finding {
  code: string;
  severity: Severity;
  title: string;
  detail: string;
}

export interface Window {
  spend: number;
  leads: number;
  cpl: number | null;
  days: number;
}

export interface Analysis {
  month: number;
  year: number;
  daysInMonth: number;
  daysElapsed: number;
  spend: number;
  leads: number;
  cpl: number | null;
  budgetToDate: number;
  leadsToDate: number;
  spendVsPlanPct: number | null;
  leadsVsPlanPct: number | null;
  projectedSpend: number | null;
  projectedLeads: number | null;
  google: Window;
  meta: Window;
  last7: Window;
  prev7: Window;
  findings: Finding[];
}

const sum = (xs: number[]) => xs.reduce((t, x) => t + x, 0);
const ratio = (a: number, b: number) => (b > 0 ? a / b : null);
const pct = (v: number) => `${Math.round(v * 100)}%`;
const inr = (v: number) => `₹${Math.round(v).toLocaleString("en-IN")}`;

const isoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const addDays = (d: Date, n: number) => {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  return r;
};

function windowOf(rows: DayRow[], pick: (r: DayRow) => { spend: number; leads: number }, days: number): Window {
  const spend = sum(rows.map((r) => pick(r).spend));
  const leads = sum(rows.map((r) => pick(r).leads));
  return { spend, leads, cpl: ratio(spend, leads), days };
}

/** Days of the month that count as complete: up to yesterday for the live month. */
export function daysElapsed(month: number, year: number, today: Date): number {
  const daysInMonth = new Date(year, month, 0).getDate();
  if (new Date(year, month - 1, 1) > today) return 0;
  if (year === today.getFullYear() && month === today.getMonth() + 1) return Math.max(0, today.getDate() - 1);
  return daysInMonth;
}

export function analyze(input: { rows: DayRow[]; scope: ScopeInput; month: number; year: number; today: Date }): Analysis {
  const { scope, month, year, today } = input;
  const daysInMonth = new Date(year, month, 0).getDate();
  const elapsed = daysElapsed(month, year, today);
  const isLive = year === today.getFullYear() && month === today.getMonth() + 1;
  const lastDay = isLive ? addDays(today, -1) : new Date(year, month - 1, daysInMonth);

  // Only complete days; today is partial and would look like a drop.
  const rows = input.rows
    .filter((r) => r.date <= isoDate(lastDay))
    .sort((a, b) => a.date.localeCompare(b.date));

  const google = windowOf(rows, (r) => ({ spend: r.googleSpend, leads: r.googleLeads }), rows.length);
  const meta = windowOf(rows, (r) => ({ spend: r.metaSpend, leads: r.metaLeads }), rows.length);
  const spend = google.spend + meta.spend;
  const leads = google.leads + meta.leads;
  const cpl = ratio(spend, leads);

  const budgetToDate = scope.dailyBudget * elapsed;
  const leadsToDate = (scope.leadTarget / daysInMonth) * elapsed;
  const spendVsPlanPct = budgetToDate > 0 ? spend / budgetToDate - 1 : null;
  const leadsVsPlanPct = leadsToDate > 0 ? leads / leadsToDate - 1 : null;
  const projectedSpend = elapsed > 0 ? (spend / elapsed) * daysInMonth : null;
  const projectedLeads = elapsed > 0 ? (leads / elapsed) * daysInMonth : null;

  const both = (r: DayRow) => ({ spend: r.googleSpend + r.metaSpend, leads: r.googleLeads + r.metaLeads });
  // Calendar windows ending at the last complete day: a gap in the data must not pull older days in.
  const between = (from: number, to: number) => {
    const a = isoDate(addDays(lastDay, -from)), b = isoDate(addDays(lastDay, -to));
    return rows.filter((r) => r.date >= a && r.date <= b);
  };
  const last7Rows = between(6, 0);
  const prev7Rows = between(13, 7);
  const last7 = windowOf(last7Rows, both, last7Rows.length);
  const prev7 = windowOf(prev7Rows, both, prev7Rows.length);

  const findings: Finding[] = [];
  const add = (code: string, severity: Severity, title: string, detail: string) =>
    findings.push({ code, severity, title, detail });

  if (elapsed > 0) {
    // 1. Data freshness: a missing yesterday means the sync broke, not that spend stopped.
    const yesterday = isoDate(lastDay);
    if (isLive && scope.dailyBudget > 0 && !rows.some((r) => r.date === yesterday)) {
      add("stale_data", "warning", "No data for yesterday", `There is no row for ${yesterday}; the sync may have failed, so the numbers below could be out of date.`);
    }

    // 2. Spend pacing against the plan up to yesterday.
    if (spendVsPlanPct !== null && elapsed >= 3) {
      if (spendVsPlanPct > 0.15)
        add("overspend", spendVsPlanPct > 0.3 ? "critical" : "warning", "Spending ahead of plan", `${inr(spend)} spent against ${inr(budgetToDate)} planned so far (${pct(spendVsPlanPct)} over). At this rate the month ends near ${inr(projectedSpend ?? 0)}.`);
      else if (spendVsPlanPct < -0.2)
        add("underspend", spendVsPlanPct < -0.4 ? "critical" : "warning", "Spending behind plan", `${inr(spend)} spent against ${inr(budgetToDate)} planned so far (${pct(-spendVsPlanPct)} under). Budget may be limited by bids, audiences or approvals.`);
    }

    // 3. Lead pacing.
    if (leadsVsPlanPct !== null && elapsed >= 3 && leadsVsPlanPct < -0.15) {
      const left = daysInMonth - elapsed;
      const needed = left > 0 ? Math.ceil((scope.leadTarget - leads) / left) : 0;
      add("leads_behind", leadsVsPlanPct < -0.35 ? "critical" : "warning", "Leads behind target", `${Math.round(leads)} leads against ${Math.round(leadsToDate)} expected by now (${pct(-leadsVsPlanPct)} short).${left > 0 ? ` About ${needed} a day are needed for the remaining ${left} days to reach ${scope.leadTarget}.` : ""}`);
    }

    // 4. Cost per lead against target.
    if (scope.targetCpl > 0 && cpl !== null && leads >= 5 && cpl > scope.targetCpl * 1.2)
      add("cpl_high", cpl > scope.targetCpl * 1.5 ? "critical" : "warning", "Cost per lead above target", `${inr(cpl)} per lead against a ${inr(scope.targetCpl)} target (${pct(cpl / scope.targetCpl - 1)} over).`);

    // 5. Recent trend: last 7 complete days vs the 7 before.
    if (last7.days >= 5 && prev7.days >= 5) {
      if (last7.cpl !== null && prev7.cpl !== null && last7.leads >= 5 && prev7.leads >= 5 && last7.cpl > prev7.cpl * 1.3)
        add("cpl_spike", "warning", "Cost per lead rising", `Last ${last7.days} days cost ${inr(last7.cpl)} per lead, up ${pct(last7.cpl / prev7.cpl - 1)} from ${inr(prev7.cpl)} the week before.`);
      // Per day, so a week with a missing day is compared fairly.
      const perDay = (w: Window) => ({ leads: w.leads / w.days, spend: w.spend / w.days });
      const now = perDay(last7), before = perDay(prev7);
      if (prev7.leads >= 10 && now.leads < before.leads * 0.7 && now.spend >= before.spend * 0.8)
        add("lead_drop", "warning", "Leads dropping at steady spend", `${now.leads.toFixed(1)} leads a day over the last week against ${before.leads.toFixed(1)} the week before, with spend roughly unchanged.`);
    }

    // 6. Tracking break: money spent, nothing recorded, in the last two complete days.
    const recent = between(1, 0);
    const splitKnown = (scope.googleBudget ?? 0) + (scope.metaBudget ?? 0) > 0;
    for (const [name, connected, budget, pick] of [
      ["Google", scope.googleConnected, scope.googleBudget, (r: DayRow) => ({ spend: r.googleSpend, leads: r.googleLeads })],
      ["Meta", scope.metaConnected, scope.metaBudget, (r: DayRow) => ({ spend: r.metaSpend, leads: r.metaLeads })],
    ] as const) {
      const funded = splitKnown ? (budget ?? 0) > 0 : scope.dailyBudget > 0;
      if (!connected || recent.length < 2) continue;
      const w = windowOf(recent, pick, recent.length);
      if (w.spend > 0 && w.leads === 0)
        add(`${name.toLowerCase()}_no_leads`, "critical", `${name} spending with zero leads`, `${name} spent ${inr(w.spend)} over the last ${recent.length} days and recorded no leads. Check conversion tracking or the lead form.`);
      else if (w.spend === 0 && funded)
        add(`${name.toLowerCase()}_not_spending`, "warning", `${name} not spending`, `${name} recorded no spend for the last ${recent.length} days. Check for paused campaigns, billing or disapproved ads.`);
    }

    // 7. Platform efficiency gap, worth a note when both have enough volume.
    if (google.cpl !== null && meta.cpl !== null && google.leads >= 10 && meta.leads >= 10) {
      const hi = Math.max(google.cpl, meta.cpl);
      const lo = Math.min(google.cpl, meta.cpl);
      if (hi / lo > 1.5)
        add("platform_gap", "info", "Big cost gap between platforms", `${google.cpl < meta.cpl ? "Google" : "Meta"} delivers leads at ${inr(lo)} against ${inr(hi)} on ${google.cpl < meta.cpl ? "Meta" : "Google"}. Worth testing a budget shift.`);
    }
  }

  const order: Record<Severity, number> = { critical: 0, warning: 1, info: 2 };
  findings.sort((a, b) => order[a.severity] - order[b.severity]);

  return {
    month, year, daysInMonth, daysElapsed: elapsed,
    spend, leads, cpl, budgetToDate, leadsToDate, spendVsPlanPct, leadsVsPlanPct,
    projectedSpend, projectedLeads, google, meta, last7, prev7, findings,
  };
}

/** Overall health used to sort clients: worst first. */
export function healthOf(findings: Finding[]): Severity | "ok" {
  if (findings.some((f) => f.severity === "critical")) return "critical";
  if (findings.some((f) => f.severity === "warning")) return "warning";
  return "ok";
}

/** The target cost per lead: as set, else what the budget and lead target imply (as the monthly report does). */
export const targetCplOf = (averageCpl: number, totalBudget: number, leadTarget: number) =>
  averageCpl > 0 ? averageCpl : totalBudget > 0 && leadTarget > 0 ? totalBudget / leadTarget : 0;

/** "On track" only means something once there are a few days of data and something to compare them with. */
export const canJudge = (a: Analysis, scope: ScopeInput) =>
  a.daysElapsed >= 3 && (scope.dailyBudget > 0 || scope.leadTarget > 0);

/** Months a scheduled run covers. In a month's first week the one just ended gets a closing report. */
export function periodsToRun(today: Date): { month: number; year: number }[] {
  const current = { month: today.getMonth() + 1, year: today.getFullYear() };
  if (today.getDate() > 7) return [current];
  const prev = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  return [{ month: prev.getMonth() + 1, year: prev.getFullYear() }, current];
}
