// Guards against the two ways dashboard figures have drifted from the real data.
// Run: node --test supabase/functions/_shared/data-accuracy.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { transformSync } from "esbuild";
import { detectDateOrder, isDateCell, parseCsv } from "./sheet-dates.ts";

const read = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");
const js = transformSync(read("src/utils/calculations.ts"), { loader: "ts", format: "esm" }).code;
const { getPace } = await import(`data:text/javascript,${encodeURIComponent(js)}`);

test("over/under is measured against the target up to yesterday, not the whole month", () => {
  const pace = getPace({ spend: 271945, leads: 96, dailyBudget: 38710, leadTarget: 886, month: 12, year: 2026, today: new Date(2026, 11, 10) });
  assert.equal(pace.daysElapsed, 9);
  assert.equal(Math.round(pace.leadMTDTarget), 257);
  assert.equal(Math.round(pace.leadOverUnder), -161);
  assert.equal(Math.round(pace.spendOverUnder), -76445);
});

test("home cards and client dashboard both use that one calculation", () => {
  for (const path of ["src/hooks/useClientData.ts", "src/components/dashboard/MetricsOverview.tsx"]) {
    assert.match(read(path), /getPace\(/, path);
  }
});

test("month-first dates are recognised even when the saved setting says day-first", () => {
  assert.equal(detectDateOrder(["12/1/2026", "12/2/2026", "12/13/2026", "12/14/2026"])["/"], "mm/dd/yyyy");
  // before any day above 12 exists, the changing part is the day
  assert.equal(detectDateOrder(["12/1/2026", "12/2/2026", "12/3/2026", "12/4/2026"])["/"], "mm/dd/yyyy");
  assert.equal(detectDateOrder(["01/12/2026", "02/12/2026", "03/12/2026", "04/12/2026"])["/"], "dd/mm/yyyy");
  assert.equal(detectDateOrder(["05/06/2026"])["/"], null);
});

test("a one-line header does not cost the first day, and titles and totals are not dates", () => {
  const rows = parseCsv('Date,Meta Leads\r\n01/12/2026,2\r\n02/12/2026,1\r\nTotal,3\r\n');
  assert.deepEqual(rows.filter((r) => isDateCell(r[0])).map((r) => r[1]), ["2", "1"]);
  assert.equal(isDateCell("December 2026"), false);
  assert.equal(parseCsv('"Total \nAd Spend","1,234"\n')[0].join("|"), "Total \nAd Spend|1,234");
});
