import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { transformSync } from "esbuild";
import { toClientList, toClientSummary, toMyWork, istDate, type SummaryInput } from "./map.ts";

// The dashboard's own formulas, compiled from its source, so the two cannot drift apart unnoticed.
const source = readFileSync(new URL("../../../src/utils/calculations.ts", import.meta.url), "utf8");
const { code } = transformSync(source, { loader: "ts", format: "esm" });
const { calculateMetrics } = await import(`data:text/javascript,${encodeURIComponent(code)}`);

const now = new Date("2026-11-11T06:00:00Z"); // 11 Nov in India: ten days up to yesterday
const day = (date: string, google_spend: number, meta_spend: number, google_leads: number, meta_leads: number) => ({
  date, google_spend, meta_spend, google_leads, meta_leads,
});
const performance = [day("2026-11-01", 10000, 5000, 10, 5), day("2026-11-02", 8000, 4000, 6, 6), day("2026-11-03", 0, 0, 0, 0)];
const scope = {
  total_scope: 600000, daily_budget: 20000, google_leads: 300, meta_leads: 300, site_visit_target: 90,
  manual_site_visits: null, client_rating: 4,
};
const input = (over: Partial<SummaryInput> = {}): SummaryInput => ({
  client: { id: "c1", name: "amara", display_name: "Amara" },
  scope, performance, siteVisits: [{ site_visits_actual: 3 }, { site_visits_actual: 4 }, { site_visits_actual: null }],
  ga: [], content: [], reportUrl: null, month: "2026-11", now, appUrl: "https://qc.digitalmojo.in", ...over,
});
const metric = (r: ReturnType<typeof toClientSummary>, key: string) => r.metrics.find((m) => m.key === key)!;

test("spend, leads and CPL equal the dashboard's own calculation", () => {
  const r = toClientSummary(input());
  const expected = calculateMetrics(
    { scope: { totalScope: 600000, dailyBudget: 20000, googleLeads: 300, metaLeads: 300 },
      dailyPerformance: performance.map((d) => ({ googleSpend: d.google_spend, metaSpend: d.meta_spend, googleLeads: d.google_leads, metaLeads: d.meta_leads, averageCPL: 0 })) }, 30);
  assert.equal(metric(r, "spend").value, expected.amountSpent);
  assert.equal(metric(r, "leads").value, expected.totalLeads);
  assert.equal(metric(r, "leads").target, expected.targetLeads);
  assert.equal(metric(r, "cpl").value, Math.round(expected.totalCPL));
  assert.equal(metric(r, "cpl").target, 1000);
  assert.equal(metric(r, "spend").target, 600000);
});

test("status follows the dashboard's over and under rules, prorated to yesterday", () => {
  const r = toClientSummary(input());
  assert.equal(metric(r, "spend").status, "critical"); // 20000 x 10 days expected, 27000 spent: underspent
  assert.equal(metric(r, "cpl").status, "neutral");    // 27000 / 27 = 1000, exactly on target
});

test("site visits: a manual total wins over weekly meetings", () => {
  assert.equal(metric(toClientSummary(input()), "site_visits").value, 7);
  assert.equal(metric(toClientSummary(input({ scope: { ...scope, manual_site_visits: 12 } })), "site_visits").value, 12);
});

test("no scope and no data give n/a, never zero or critical", () => {
  const r = toClientSummary(input({ scope: null, performance: [], siteVisits: [] }));
  for (const key of ["spend", "leads", "cpl", "site_visits", "rating"]) {
    assert.equal(metric(r, key).value, null, key);
    assert.equal(metric(r, key).status ?? "na", "na", key);
    assert.equal(metric(r, key).target ?? null, null, key);
  }
});

test("money is tagged money everywhere it appears", () => {
  const r = toClientSummary(input());
  for (const key of ["spend", "cpl"]) assert.equal(metric(r, key).sensitivity, "money");
  for (const key of ["leads", "google_leads", "meta_leads", "site_visits", "rating"]) assert.equal(metric(r, key).sensitivity, "standard");
  for (const s of r.sections.filter((s) => s.sensitivity === "standard")) assert.doesNotMatch(JSON.stringify(s), /spend|cpl|27000|15000/i);
  assert.deepEqual(r.sections.filter((s) => s.sensitivity === "money").map((s) => s.title), ["Meta vs Google", "Last 14 days"]);
});

test("website, content and report sections", () => {
  const r = toClientSummary(input({
    ga: [
      { date: "2026-11-02", sessions: 100, users: 80, organic_sessions: 40, bounce_rate: 50 },
      { date: "2026-11-03", sessions: 50, users: 30, organic_sessions: 10, bounce_rate: 70 },
      { date: "2026-10-02", sessions: 90, users: 70, organic_sessions: 20, bounce_rate: 40 },
    ],
    content: [{ activity: "Reels", target: 8, delivered: 2 }],
    reportUrl: "https://files.example/report.pdf",
  }));
  const table = (title: string) => r.sections.find((s) => s.title === title) as Extract<typeof r.sections[number], { type: "table" }>;
  assert.deepEqual(table("Website and SEO").rows[0], { measure: "Sessions", this_month: 150, last_month: 90 });
  assert.deepEqual(table("Website and SEO").rows[3], { measure: "Average bounce rate %", this_month: 60, last_month: 40 });
  assert.deepEqual(table("Content delivered").rows[0], { activity: "Reels", delivered: 2, target: 8, percent: 25 });
  assert.equal(table("Monthly report").rows[0].url, "https://files.example/report.pdf");
});

test("only fields on the list leave the tool", () => {
  const r = toClientSummary(input({ client: { id: "c1", name: "a", display_name: "A", google_sheets_api_key: "SECRET", whatsapp_group_id: "SECRET" } as never }));
  assert.doesNotMatch(JSON.stringify(r), /SECRET/);
});

test("list searches, pages by 25 and uses the display name", () => {
  const clients = Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, name: `n${i}`, display_name: i ? `Client ${i}` : "Amara", client_type: "performance" }));
  const first = toClientList(clients, { search: "", page: 1, pageSize: 99 }, now);
  assert.equal(first.items.length, 25);
  assert.equal(first.total, 30);
  assert.deepEqual(first.items[0], { id: "c0", name: "Amara", subtitle: "performance" });
  assert.equal(toClientList(clients, { search: "amar", page: 1, pageSize: 25 }, now).total, 1);
});

test("today is the Indian date", () => {
  assert.equal(istDate(new Date("2026-11-10T19:00:00Z")), "2026-11-11");
  assert.equal(istDate(new Date("2026-11-10T18:00:00Z")), "2026-11-10");
});

test("my to-dos: open first, carried forward flagged, description cut", () => {
  const tasks = [
    { id: "t1", client_id: "c1", task_description: "done one", category: "account_manager", is_completed: true, carried_forward_from: null },
    { id: "t2", client_id: "c1", task_description: "x".repeat(400), category: "performance_marketer", is_completed: false, carried_forward_from: "t0" },
  ];
  const r = toMyWork({ id: "u1", full_name: "Q" }, tasks, { c1: "Amara" }, now, "https://qc.digitalmojo.in");
  const g = r.groups[0];
  assert.deepEqual(g.items.map((i) => i.id), ["t2", "t1"]);
  assert.equal(g.count, 2);
  assert.equal(g.items[0].title.length, 200);
  assert.deepEqual(g.items[0].flags, ["carried_forward"]);
  assert.equal(g.items[0].subtitle, "Amara · performance marketer");
  assert.equal(g.items[0].url, "https://qc.digitalmojo.in/#/dashboard/c1");
  assert.equal(toMyWork(null, [], {}, now, "x").user, null);
});

const content = [
  { activity: "Social Media Creatives", name: "social_media_creatives", target: 20, delivered: 0 },
  { activity: "Reels", name: "reels", target: 8, delivered: 2 },
];
const contentRows = (client: Record<string, unknown>) => {
  const r = toClientSummary(input({ client: { id: "c1", name: "a", display_name: "A", ...client } as never, content }));
  const section = r.sections.find((s) => s.title === "Content delivered");
  return section && section.type === "table" ? section.rows : undefined;
};

test("creatives that QC counts from Meta are not shown as a manual count", () => {
  assert.deepEqual(contentRows({ client_type: "social_media", meta_ad_account_id: "act_1" })![0], {
    activity: "Social Media Creatives (counted from Meta, see QC Sheet)", delivered: null, target: 20, percent: null,
  });
  assert.equal(contentRows({ client_type: "social_media", meta_ad_account_id: null })![0].delivered, 0);
  assert.equal(contentRows({ client_type: "social_media", meta_ad_account_id: "act_1" })![1].delivered, 2);
  assert.doesNotMatch(JSON.stringify(contentRows({ meta_ad_account_id: "act_1" })), /act_1/);
});

test("content is hidden for performance-only clients, as in QC Sheet", () => {
  assert.equal(contentRows({ client_type: "performance" }), undefined);
});

test("links match the QC Sheet router: hash addresses to a route that exists", () => {
  const app = readFileSync(new URL("../../../src/App.tsx", import.meta.url), "utf8");
  assert.match(app, /HashRouter/);
  assert.match(app, /path="\/dashboard\/:clientId"/);
  assert.equal(toClientSummary(input()).sourceUrl, "https://qc.digitalmojo.in/#/dashboard/c1");
});
