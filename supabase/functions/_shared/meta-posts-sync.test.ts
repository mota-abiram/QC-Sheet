// Run: node --test supabase/functions/_shared/meta-posts-sync.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { monthRange, recentMonths } from "./months.ts";

test("recentMonths counts back from the current month, across a year boundary", () => {
  assert.deepEqual(recentMonths(3, new Date("2027-01-10T00:00:00Z")), [
    { month: 1, year: 2027 }, { month: 12, year: 2026 }, { month: 11, year: 2026 },
  ]);
});

test("recentMonths uses the India date: 19:00 UTC on 31 Dec is already January there", () => {
  assert.deepEqual(recentMonths(1, new Date("2026-12-31T19:00:00Z")), [{ month: 1, year: 2027 }]);
});

test("monthRange covers the whole month, including leap-year February", () => {
  assert.deepEqual(monthRange(2, 2028), { since: "2028-02-01", until: "2028-02-29" });
  assert.deepEqual(monthRange(12, 2026), { since: "2026-12-01", until: "2026-12-31" });
});
