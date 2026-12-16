// Run: node --test supabase/functions/_shared/report-agent.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { transformSync } from "esbuild";

const load = async (file: string) => {
  const src = readFileSync(new URL(file, import.meta.url), "utf8");
  return import(`data:text/javascript,${encodeURIComponent(transformSync(src, { loader: "ts", format: "esm" }).code)}`);
};
const { analyze, healthOf, daysElapsed, targetCplOf, canJudge, periodsToRun } = await load("./report-agent-analysis.ts");
const { narrate, templateNarrative, factsFor } = await load("./report-agent-narrative.ts");

const scope = { dailyBudget: 1000, leadTarget: 300, targetCpl: 100, googleConnected: true, metaConnected: true };
const day = (d: number, gs: number, gl: number, ms: number, ml: number) => ({
  date: `2026-11-${String(d).padStart(2, "0")}`, googleSpend: gs, googleLeads: gl, metaSpend: ms, metaLeads: ml,
});
// A steady healthy month: ₹1000/day, 10 leads/day (CPL 100).
const steady = (n: number) => Array.from({ length: n }, (_, i) => day(i + 1, 500, 5, 500, 5));
const codes = (a: { findings: { code: string }[] }) => a.findings.map((f) => f.code);
const today = new Date(2026, 10, 16); // 16 Nov: 15 complete days

test("counts only complete days: today is excluded from the live month", () => {
  assert.equal(daysElapsed(11, 2026, today), 15);
  assert.equal(daysElapsed(10, 2026, today), 31);
  assert.equal(daysElapsed(12, 2026, today), 0);
  const rows = [...steady(15), day(16, 9999, 0, 0, 0)]; // partial today must not look like a spike
  const a = analyze({ rows, scope, month: 11, year: 2026, today });
  assert.equal(a.spend, 15000);
  assert.deepEqual(codes(a), []);
});

test("a healthy month produces no findings", () => {
  const a = analyze({ rows: steady(15), scope, month: 11, year: 2026, today });
  assert.equal(a.findings.length, 0);
  assert.equal(healthOf(a.findings), "ok");
  assert.equal(Math.round(a.projectedLeads), 300);
});

test("overspend and underspend are flagged against the plan to date, with severity", () => {
  const over = analyze({ rows: steady(15).map((r) => ({ ...r, googleSpend: 800, metaSpend: 800 })), scope, month: 11, year: 2026, today });
  assert.ok(codes(over).includes("overspend"));
  assert.equal(over.findings.find((f: any) => f.code === "overspend").severity, "critical");
  const under = analyze({ rows: steady(15).map((r) => ({ ...r, googleSpend: 350, metaSpend: 350 })), scope, month: 11, year: 2026, today });
  assert.ok(codes(under).includes("underspend"));
  const mild = analyze({ rows: steady(15).map((r) => ({ ...r, googleSpend: 600, metaSpend: 600 })), scope, month: 11, year: 2026, today });
  assert.equal(mild.findings.find((f: any) => f.code === "overspend").severity, "warning");
});

test("pacing is not judged in the first days of a month (too little data)", () => {
  const early = new Date(2026, 10, 3); // 2 complete days
  const a = analyze({ rows: steady(2).map((r) => ({ ...r, googleSpend: 5000 })), scope, month: 11, year: 2026, today: early });
  assert.ok(!codes(a).includes("overspend"));
});

test("leads behind target says how many a day are needed", () => {
  const rows = steady(15).map((r) => ({ ...r, googleLeads: 2, metaLeads: 2 }));
  const a = analyze({ rows, scope, month: 11, year: 2026, today });
  const f = a.findings.find((x: any) => x.code === "leads_behind");
  assert.ok(f);
  assert.match(f.detail, /60 leads against 150 expected/);
  assert.match(f.detail, /About 16 a day are needed for the remaining 15 days/); // (300-60)/15
});

test("cost per lead above target is flagged, and not on tiny samples", () => {
  const rows = steady(15).map((r) => ({ ...r, googleLeads: 3, metaLeads: 3 })); // CPL 167
  assert.ok(codes(analyze({ rows, scope, month: 11, year: 2026, today })).includes("cpl_high"));
  const tiny = [day(1, 500, 1, 500, 1)];
  assert.ok(!codes(analyze({ rows: tiny, scope, month: 11, year: 2026, today })).includes("cpl_high"));
});

test("a week-on-week CPL jump and a lead drop at steady spend are caught", () => {
  const rows = steady(15).map((r, i) => (i >= 8 ? { ...r, googleLeads: 3, metaLeads: 3 } : r)); // last 7 days: CPL 167 vs 100
  const c = codes(analyze({ rows, scope, month: 11, year: 2026, today }));
  assert.ok(c.includes("cpl_spike"));
  assert.ok(c.includes("lead_drop"));
});

test("spend with no leads on a platform is critical; a platform that stopped is a warning", () => {
  const rows = steady(15);
  rows[13] = { ...rows[13], metaLeads: 0 };
  rows[14] = { ...rows[14], metaLeads: 0 };
  const noLeads = analyze({ rows, scope, month: 11, year: 2026, today });
  const f = noLeads.findings.find((x: any) => x.code === "meta_no_leads");
  assert.equal(f.severity, "critical");
  assert.equal(healthOf(noLeads.findings), "critical");

  const stopped = steady(15);
  for (const i of [13, 14]) stopped[i] = { ...stopped[i], googleSpend: 0, googleLeads: 0 };
  assert.ok(codes(analyze({ rows: stopped, scope, month: 11, year: 2026, today })).includes("google_not_spending"));
});

test("a platform that is not connected is never reported as broken", () => {
  const rows = steady(15).map((r) => ({ ...r, metaSpend: 0, metaLeads: 0 }));
  const a = analyze({ rows, scope: { ...scope, metaConnected: false }, month: 11, year: 2026, today });
  assert.ok(!codes(a).some((c: string) => c.startsWith("meta_")));
});

test("missing yesterday is reported as a data problem, not as zero spend", () => {
  const a = analyze({ rows: steady(14), scope, month: 11, year: 2026, today }); // no row for the 15th
  assert.ok(codes(a).includes("stale_data"));
});

test("findings are sorted worst first", () => {
  const rows = steady(15).map((r) => ({ ...r, googleSpend: 800, metaSpend: 800, googleLeads: 0, metaLeads: 0 }));
  const sev = analyze({ rows, scope, month: 11, year: 2026, today }).findings.map((f: any) => f.severity);
  assert.deepEqual(sev, [...sev].sort((a: string, b: string) => ["critical", "warning", "info"].indexOf(a) - ["critical", "warning", "info"].indexOf(b)));
});

test("narrative: no API key falls back to the template, which mentions only computed figures", async () => {
  const a = analyze({ rows: steady(15), scope, month: 11, year: 2026, today });
  const n = await narrate("Acme", "Nov 2026", a, undefined);
  assert.equal(n.source, "template");
  assert.equal(n.note, "ANTHROPIC_API_KEY is not set");
  assert.match(n.summary, /150 leads from ₹15,000 spend \(₹100 per lead\) over 15 days/);
});

test("narrative: uses Claude's JSON when valid and sends only computed facts", async () => {
  const a = analyze({ rows: steady(15), scope, month: 11, year: 2026, today });
  let sent: any;
  const fake = async (_url: string, init: any) => {
    sent = JSON.parse(init.body);
    return { ok: true, json: async () => ({ content: [{ type: "text", text: 'Here: {"summary":"All on track.","actions":["a","b","c","d"]}' }] }) };
  };
  const n = await narrate("Acme", "Nov 2026", a, "key", fake as any);
  assert.deepEqual(n, { summary: "All on track.", actions: ["a", "b", "c"], source: "claude" });
  assert.deepEqual(JSON.parse(sent.messages[0].content), factsFor("Acme", "Nov 2026", a));
});

test("narrative: an API error or garbage reply falls back to the template instead of failing the report", async () => {
  const a = analyze({ rows: steady(15), scope, month: 11, year: 2026, today });
  const bad = async () => ({ ok: false, status: 529, json: async () => ({}) });
  assert.equal((await narrate("Acme", "p", a, "key", bad as any)).source, "template");
  const junk = async () => ({ ok: true, json: async () => ({ content: [{ type: "text", text: "sorry, no" }] }) });
  assert.equal((await narrate("Acme", "p", a, "key", junk as any)).source, "template");
  assert.equal(templateNarrative("Acme", a).source, "template");
});

test("narrative: a rejected key reports why, without ever echoing the key", async () => {
  const a = analyze({ rows: steady(15), scope, month: 11, year: 2026, today });
  const secret = "sk-ant-SECRET-VALUE";
  const rejected = async () => ({ ok: false, status: 401, json: async () => ({ error: { type: "authentication_error", message: "invalid x-api-key" } }) });
  const n = await narrate("Acme", "p", a, secret, rejected as any);
  assert.equal(n.source, "template");
  assert.equal(n.note, "Claude API 401: invalid x-api-key");
  assert.ok(!JSON.stringify(n).includes(secret));
  const noBody = async () => ({ ok: false, status: 529, json: async () => { throw new Error("no json"); } });
  assert.equal((await narrate("Acme", "p", a, secret, noBody as any)).note, "Claude API 529");
  const netDown = async () => { throw new Error("fetch failed"); };
  assert.equal((await narrate("Acme", "p", a, secret, netDown as any)).note, "Claude call failed: fetch failed");
  const junk = async () => ({ ok: true, json: async () => ({ content: [{ type: "text", text: "sorry, no" }], stop_reason: "end_turn" }) });
  assert.match((await narrate("Acme", "p", a, secret, junk as any)).note, /Claude call failed/);
});

test("narrative: a reply with no JSON says what came back and why it stopped", async () => {
  const a = analyze({ rows: steady(15), scope, month: 11, year: 2026, today });
  const prose = async () => ({ ok: true, json: async () => ({ stop_reason: "end_turn", content: [{ type: "text", text: "Here is my\n analysis of Acme: it is going well." }] }) });
  const p = await narrate("Acme", "p", a, "k", prose as any);
  assert.equal(p.source, "template");
  assert.match(p.note, /no JSON in Claude's reply \(stop_reason: end_turn, reply began: "Here is my analysis of Acme: it is going well\."\)/);
  const cut = async () => ({ ok: true, json: async () => ({ stop_reason: "max_tokens", content: [{ type: "text", text: '{"summary":"Acme has 150 leads","actions":["Check' }] }) });
  assert.match((await narrate("Acme", "p", a, "k", cut as any)).note, /stop_reason: max_tokens/);
  const empty = async () => ({ ok: true, json: async () => ({ stop_reason: "refusal", content: [] }) });
  assert.match((await narrate("Acme", "p", a, "k", empty as any)).note, /stop_reason: refusal, reply had no text/);
  const long = async () => ({ ok: true, json: async () => ({ content: [{ type: "text", text: "x".repeat(500) }] }) });
  assert.ok((await narrate("Acme", "p", a, "k", long as any)).note.length < 300);
});

test("narrative: the request asks for room for a full reply", async () => {
  const a = analyze({ rows: steady(15), scope, month: 11, year: 2026, today });
  let sent: any;
  const spy = async (_u: string, init: any) => { sent = JSON.parse(init.body); return { ok: true, json: async () => ({ content: [{ type: "text", text: '{"summary":"s","actions":[]}' }] }) }; };
  await narrate("Acme", "p", a, "k", spy as any);
  assert.equal(sent.max_tokens, 1200);
});

test("narrative: whitespace around the key is trimmed before it is sent, and a blank key counts as not set", async () => {
  const a = analyze({ rows: steady(15), scope, month: 11, year: 2026, today });
  let header = "";
  const ok = async (_u: string, init: any) => { header = init.headers["x-api-key"]; return { ok: true, json: async () => ({ content: [{ type: "text", text: '{"summary":"s","actions":[]}' }] }) }; };
  assert.equal((await narrate("Acme", "p", a, "  sk-ant-abc\n", ok as any)).source, "claude");
  assert.equal(header, "sk-ant-abc");
  assert.equal((await narrate("Acme", "p", a, "   ", ok as any)).note, "ANTHROPIC_API_KEY is not set");
});

test("target cost per lead falls back to budget over lead target", () => {
  assert.equal(targetCplOf(250, 90000, 300), 250);
  assert.equal(targetCplOf(0, 90000, 300), 300);
  assert.equal(targetCplOf(0, 0, 300), 0);
  assert.equal(targetCplOf(0, 90000, 0), 0);
});

test("a month is not judged before it has data and something to compare with", () => {
  const first = analyze({ rows: [], scope, month: 11, year: 2026, today: new Date(2026, 10, 1) });
  assert.equal(canJudge(first, scope), false);
  const mid = analyze({ rows: steady(15), scope, month: 11, year: 2026, today });
  assert.equal(canJudge(mid, scope), true);
  assert.equal(canJudge(mid, { ...scope, dailyBudget: 0, leadTarget: 0 }), false);
});

test("a first-week run also closes the previous month, across a year end", () => {
  assert.deepEqual(periodsToRun(new Date(2027, 0, 4)), [{ month: 12, year: 2026 }, { month: 1, year: 2027 }]);
  assert.deepEqual(periodsToRun(new Date(2026, 11, 21)), [{ month: 12, year: 2026 }]);
});

test("a platform with no budget is not reported as not spending", () => {
  const rows = steady(15).map((r) => ({ ...r, googleSpend: 0, googleLeads: 0, metaSpend: 1000, metaLeads: 10 }));
  const metaOnly = { ...scope, googleBudget: 0, metaBudget: 30000 };
  assert.ok(!codes(analyze({ rows, scope: metaOnly, month: 11, year: 2026, today })).includes("google_not_spending"));
  const both = { ...scope, googleBudget: 15000, metaBudget: 15000 };
  assert.ok(codes(analyze({ rows, scope: both, month: 11, year: 2026, today })).includes("google_not_spending"));
});

test("old days are not reported as the last two days after the sync stops", () => {
  const rows = steady(8);
  rows[6] = { ...rows[6], metaLeads: 0 };
  rows[7] = { ...rows[7], metaLeads: 0 };
  const c = codes(analyze({ rows, scope, month: 11, year: 2026, today }));
  assert.ok(c.includes("stale_data"));
  assert.ok(!c.includes("meta_no_leads"));
});

test("narrative: template next steps do not repeat the findings and stop at three", () => {
  const rows = steady(15).map((r) => ({ ...r, googleSpend: 900, metaSpend: 900, googleLeads: 0, metaLeads: 0 }));
  const a = analyze({ rows, scope, month: 11, year: 2026, today });
  const n = templateNarrative("Acme", a);
  assert.equal(n.actions.length, 3);
  assert.ok(n.actions.every((x: string) => !a.findings.some((f: any) => x.includes(f.detail))));
});
