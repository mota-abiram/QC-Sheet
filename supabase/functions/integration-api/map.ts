// Pure mapping to integration contract v1. Figures follow src/utils/calculations.ts and
// components/dashboard/MetricsOverview.tsx. Every field is listed explicitly.
import type { ClientListResponse, ClientSummary, Metric, MyWorkResponse, Section } from "./contract.ts";

export type ClientRow = {
  id: string; name: string; display_name: string | null; client_type?: string | null;
  meta_ad_account_id?: string | null; // only decides how creatives are counted; never returned
};
export type Scope = {
  total_scope: number | null; daily_budget: number | null; google_leads: number | null; meta_leads: number | null;
  site_visit_target: number | null; manual_site_visits: number | null; client_rating: number | null;
};
export type Day = { date: string; google_spend: number | null; meta_spend: number | null; google_leads: number | null; meta_leads: number | null };
export type GaDay = { date: string; sessions: number | null; users: number | null; organic_sessions: number | null; bounce_rate: number | null };
export type Content = { activity: string; name?: string; target: number; delivered: number };
export type Task = { id: string; client_id: string; task_description: string; category: string; is_completed: boolean; carried_forward_from: string | null };
export type SummaryInput = {
  client: ClientRow; scope: Scope | null; performance: Day[]; siteVisits: { site_visits_actual: number | null }[];
  ga: GaDay[]; content: Content[]; reportUrl: string | null; month: string; now: Date; appUrl: string;
};

const MAX_PAGE_SIZE = 25;
const MAX_ITEMS = 50;
const n = (v: number | null | undefined) => Number(v) || 0;
const total = <T>(rows: T[], pick: (row: T) => number) => rows.reduce((s, r) => s + pick(r), 0);
const per = (amount: number, count: number) => (count > 0 ? Math.round(amount / count) : null);

export const istDate = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const previousMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
};

/** Calendar days of the month already complete: up to yesterday, as the dashboard counts them. */
function daysElapsed(month: string, now: Date) {
  const [y, m] = month.split("-").map(Number);
  const inMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const today = istDate(now);
  const current = today.slice(0, 7);
  const tillYesterday = month > current ? 0 : month === current ? Number(today.slice(8)) - 1 : inMonth;
  return { inMonth, tillYesterday };
}

export function toClientList(
  clients: ClientRow[],
  query: { search: string; page: number; pageSize: number },
  now: Date,
): ClientListResponse {
  const needle = query.search.trim().toLowerCase();
  const name = (c: ClientRow) => c.display_name || c.name;
  const matches = clients
    .filter((c) => !needle || `${name(c)} ${c.name}`.toLowerCase().includes(needle))
    .sort((a, b) => name(a).localeCompare(name(b)));
  const page = Math.max(1, Math.floor(query.page) || 1);
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(query.pageSize) || MAX_PAGE_SIZE));
  const items = matches.slice((page - 1) * pageSize, page * pageSize).map((c) => ({
    id: c.id,
    name: name(c),
    ...(c.client_type ? { subtitle: c.client_type.replace(/_/g, " ") } : {}),
  }));
  return { items, total: matches.length, page, pageSize, asOf: now.toISOString() };
}

export function toClientSummary(input: SummaryInput): ClientSummary {
  const { client, scope, performance, siteVisits, ga, content, reportUrl, month, now, appUrl } = input;
  const asOf = now.toISOString();
  const { inMonth, tillYesterday } = daysElapsed(month, now);

  const days = performance.filter((d) => n(d.google_spend) > 0 || n(d.meta_spend) > 0 || n(d.google_leads) > 0 || n(d.meta_leads) > 0);
  const some = days.length > 0;
  const spend = total(days, (d) => n(d.google_spend) + n(d.meta_spend));
  const leads = total(days, (d) => n(d.google_leads) + n(d.meta_leads));

  const budget = n(scope?.total_scope) || null;
  const dailyBudget = n(scope?.daily_budget);
  const leadTarget = n(scope?.google_leads) + n(scope?.meta_leads) || null;
  const cplTarget = budget && leadTarget ? budget / leadTarget : null;
  const visitTarget = n(scope?.site_visit_target) || null;
  const visits = scope?.manual_site_visits ?? (siteVisits.length ? total(siteVisits, (v) => n(v.site_visits_actual)) : null);

  type Status = NonNullable<Metric["status"]>;
  /** `over` is actual minus expected; `bad` says which direction the dashboard marks red. */
  const rate = (over: number | null, bad: "below" | "above", otherwise: Status = "good"): Status => {
    if (over === null) return "na";
    if (over === 0) return "neutral";
    return (bad === "below" ? over < 0 : over > 0) ? "critical" : otherwise;
  };

  const metric = (key: string, label: string, value: number | null, extra: Partial<Metric> = {}): Metric => ({
    key, label, value, window: "MTD", asOf, sensitivity: "standard", ...extra,
  });

  const metrics: Metric[] = [
    metric("leads", "Leads", some ? leads : null, {
      target: leadTarget, better: "higher",
      status: rate(some && leadTarget ? (leads / days.length) * tillYesterday - (leadTarget / inMonth) * tillYesterday : null, "below"),
    }),
    metric("spend", "Spend", some ? spend : null, {
      unit: "INR", sensitivity: "money", target: budget,
      // underspending is red on the dashboard, overspending is a warning
      status: rate(some && dailyBudget ? spend - dailyBudget * tillYesterday : null, "below", "warning"),
    }),
    metric("cpl", "Cost per lead", some ? per(spend, leads) : null, {
      unit: "INR", sensitivity: "money", better: "lower", target: cplTarget === null ? null : Math.round(cplTarget),
      status: rate(some && leads > 0 && cplTarget !== null ? spend / leads - cplTarget : null, "above"),
    }),
    metric("site_visits", "Site visits", visits, {
      target: visitTarget, better: "higher",
      status: rate(visits !== null && visitTarget ? visits - (visitTarget / inMonth) * tillYesterday : null, "below"),
    }),
    metric("meta_leads", "Meta leads", some ? total(days, (d) => n(d.meta_leads)) : null),
    metric("google_leads", "Google leads", some ? total(days, (d) => n(d.google_leads)) : null),
    metric("rating", "Client rating", n(scope?.client_rating) || null),
  ];

  const sections: Section[] = [];
  if (some) {
    const platform = (label: string, s: (d: Day) => number, l: (d: Day) => number) => {
      const amount = total(days, s);
      const count = total(days, l);
      return { platform: label, spend: amount, leads: count, cpl: per(amount, count) };
    };
    const money = [
      { key: "spend", label: "Spend", unit: "INR" }, { key: "leads", label: "Leads" }, { key: "cpl", label: "Cost per lead", unit: "INR" },
    ];
    sections.push(
      {
        type: "table", title: "Meta vs Google", sensitivity: "money",
        columns: [{ key: "platform", label: "Platform" }, ...money],
        rows: [
          platform("Meta", (d) => n(d.meta_spend), (d) => n(d.meta_leads)),
          platform("Google", (d) => n(d.google_spend), (d) => n(d.google_leads)),
        ],
      },
      {
        type: "table", title: "Last 14 days", sensitivity: "money",
        columns: [{ key: "date", label: "Date" }, ...money],
        rows: [...days].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 14).map((d) => {
          const amount = n(d.google_spend) + n(d.meta_spend);
          const count = n(d.google_leads) + n(d.meta_leads);
          return { date: d.date, spend: amount, leads: count, cpl: per(amount, count) };
        }),
      },
    );
  }

  if (ga.length) {
    const rows = (m: string) => ga.filter((g) => g.date.startsWith(m));
    const values = (m: string) => {
      const r = rows(m);
      if (!r.length) return [null, null, null, null];
      return [
        total(r, (g) => n(g.sessions)), total(r, (g) => n(g.organic_sessions)), total(r, (g) => n(g.users)),
        Math.round((total(r, (g) => n(g.bounce_rate)) / r.length) * 10) / 10,
      ];
    };
    const current = values(month);
    const before = values(previousMonth(month));
    sections.push({
      type: "table", title: "Website and SEO", sensitivity: "standard",
      columns: [{ key: "measure", label: "Measure" }, { key: "this_month", label: "This month" }, { key: "last_month", label: "Last month" }],
      rows: ["Sessions", "Organic sessions", "Users", "Average bounce rate %"].map((measure, i) => ({
        measure, this_month: current[i], last_month: before[i],
      })),
    });
  }

  // QC Sheet shows no content for performance-only clients.
  if (content.length && client.client_type !== "performance") {
    sections.push({
      type: "table", title: "Content delivered", sensitivity: "standard",
      columns: [
        { key: "activity", label: "Activity" }, { key: "delivered", label: "Delivered" },
        { key: "target", label: "Target" }, { key: "percent", label: "Done", unit: "%" },
      ],
      rows: content.slice(0, MAX_ITEMS).map((c) => {
        // QC Sheet counts these live from Meta when an ad account is connected; this API calls no ad service.
        if (c.name === "social_media_creatives" && client.meta_ad_account_id) {
          return { activity: `${c.activity} (counted from Meta, see QC Sheet)`, delivered: null, target: c.target, percent: null };
        }
        return {
          activity: c.activity, delivered: c.delivered, target: c.target,
          percent: c.target > 0 ? Math.round((c.delivered / c.target) * 100) : null,
        };
      }),
    });
  }

  if (reportUrl && /^https?:\/\//i.test(reportUrl)) {
    sections.push({
      type: "table", title: "Monthly report", sensitivity: "money",
      columns: [{ key: "report", label: "Report" }],
      rows: [{ report: "Open the monthly report", url: reportUrl }],
      rowUrlKey: "url",
    });
  }

  return {
    client: { id: client.id, name: client.display_name || client.name },
    period: { month },
    metrics,
    sections,
    sourceUrl: `${appUrl}/#/dashboard/${client.id}`,
    asOf,
  };
}

export function toMyWork(
  user: { id: string; full_name: string | null } | null,
  tasks: Task[],
  clientNames: Record<string, string>,
  now: Date,
  appUrl: string,
): MyWorkResponse {
  const asOf = now.toISOString();
  if (!user) return { user: null, groups: [], asOf };
  const items = [...tasks]
    .sort((a, b) => Number(a.is_completed) - Number(b.is_completed))
    .map((t) => ({
      id: t.id,
      title: t.task_description.slice(0, 200),
      subtitle: [clientNames[t.client_id], t.category.replace(/_/g, " ")].filter(Boolean).join(" · "),
      status: t.is_completed ? "done" : "open",
      ...(t.carried_forward_from ? { flags: ["carried_forward"] } : {}),
      url: `${appUrl}/#/dashboard/${t.client_id}`,
    }));
  return {
    user: { id: user.id, name: user.full_name || "Unnamed" },
    groups: [{ key: "qc_today", title: "Today's QC to-dos", count: items.length, items: items.slice(0, MAX_ITEMS) }],
    asOf,
  };
}
