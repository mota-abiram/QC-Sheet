// Run: node --test src/utils/agentReports.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { transformSync } from "esbuild";

const src = readFileSync(new URL("./agentReports.ts", import.meta.url), "utf8");
const m = await import(`data:text/javascript,${encodeURIComponent(transformSync(src, { loader: "ts", format: "esm" }).code)}`);
const { toAgentReport, latestPerClient, needingAttention, isStale, ageLabel, currentPeriod } = m;

const finding = (severity: string, title = "T") => ({ code: title, severity, title, detail: "d" });
const row = (o: Record<string, unknown> = {}) => ({
  client_id: "c1", month: 12, year: 2026, run_date: "2026-12-14", health: "ok", summary: "s",
  actions: ["a"], analysis: { findings: [] }, source: "claude", created_at: "2026-12-14T04:00:00Z", ...o,
});

test("a stored row maps to the dashboard shape", () => {
  const r = toAgentReport(row({ health: "critical", analysis: { findings: [finding("critical", "Overspend")] } }));
  assert.equal(r.clientId, "c1");
  assert.equal(r.health, "critical");
  assert.equal(r.source, "claude");
  assert.equal(r.findings[0].title, "Overspend");
  assert.deepEqual(r.actions, ["a"]);
});

test("malformed rows degrade quietly instead of breaking the client list", () => {
  const r = toAgentReport(row({ health: "weird", summary: null, actions: "nope", analysis: null, source: null }));
  assert.equal(r.health, "ok");
  assert.equal(r.summary, "");
  assert.deepEqual(r.actions, []);
  assert.deepEqual(r.findings, []);
  assert.equal(r.source, "template");
  const bad = toAgentReport(row({ analysis: { findings: [{ severity: "critical" }, null, finding("nonsense"), finding("info", "Ok")] } }));
  assert.deepEqual(bad.findings.map((f: any) => f.title), ["Ok"]);
});

test("the newest report per client wins, including a same-day rerun", () => {
  const reports = [
    toAgentReport(row({ client_id: "a", run_date: "2026-12-07", health: "critical" })),
    toAgentReport(row({ client_id: "a", run_date: "2026-12-14", health: "ok" })),
    toAgentReport(row({ client_id: "b", run_date: "2026-12-14", health: "warning", created_at: "2026-12-14T04:00:00Z" })),
    toAgentReport(row({ client_id: "b", run_date: "2026-12-14", health: "critical", created_at: "2026-12-14T09:00:00Z" })),
  ];
  const latest = latestPerClient(reports);
  assert.equal(latest.get("a").health, "ok");
  assert.equal(latest.get("b").health, "critical");
  assert.equal(latest.size, 2);
});

test("attention list leaves out healthy clients and puts urgent ones first", () => {
  const map = latestPerClient([
    toAgentReport(row({ client_id: "ok", health: "ok" })),
    toAgentReport(row({ client_id: "w", health: "warning", analysis: { findings: [finding("warning")] } })),
    toAgentReport(row({ client_id: "c1", health: "critical", analysis: { findings: [finding("critical")] } })),
    toAgentReport(row({ client_id: "c2", health: "critical", analysis: { findings: [finding("critical"), finding("warning", "T2")] } })),
  ]);
  assert.deepEqual(needingAttention(map).map((r: any) => r.clientId), ["c2", "c1", "w"]);
});

test("a report older than the weekly cadence is stale and says how old it is", () => {
  const r = toAgentReport(row({ run_date: "2026-12-01" }));
  assert.equal(isStale(r, new Date("2026-12-09T12:00:00")), false); // 8.5 days
  assert.equal(isStale(r, new Date("2026-12-11T12:00:00")), true); // 10.5 days
  assert.equal(ageLabel(r, new Date("2026-12-01T10:00:00")), "today");
  assert.equal(ageLabel(r, new Date("2026-12-02T10:00:00")), "yesterday");
  assert.equal(ageLabel(r, new Date("2026-12-05T10:00:00")), "4 days ago");
});

test("the current period follows the IST calendar", () => {
  assert.deepEqual(currentPeriod(new Date("2026-12-31T19:00:00Z")), { month: 1, year: 2027 });
  assert.deepEqual(currentPeriod(new Date("2026-12-31T18:00:00Z")), { month: 12, year: 2026 });
});
