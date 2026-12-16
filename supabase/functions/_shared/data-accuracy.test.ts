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

const localSeo = transformSync(read("src/utils/localSeo.ts"), { loader: "ts", format: "esm" }).code;
const { gbpPeriod, gbpTotals, change } = await import(`data:text/javascript,${encodeURIComponent(localSeo)}`);

test("Local SEO asks only for days Google can have published", () => {
  assert.deepEqual(gbpPeriod(12, 2026, new Date(2026, 11, 10)), { startDate: "2026-12-01", endDate: "2026-12-07" });
  assert.deepEqual(gbpPeriod(11, 2026, new Date(2026, 11, 10)), { startDate: "2026-11-01", endDate: "2026-11-30" });
  assert.equal(gbpPeriod(12, 2026, new Date(2026, 11, 2)), null);
});

test("Local SEO totals add search and maps views and have no change without a previous period", () => {
  const day = { searchMobile: 5, searchDesktop: 1, mapsMobile: 3, mapsDesktop: 1, calls: 2, website: 3, directions: 4, conversations: 0, bookings: 0 };
  assert.deepEqual(gbpTotals([day, day]), { search: 12, maps: 8, views: 20, calls: 4, website: 6, directions: 8, actions: 18 });
  assert.equal(change(10, 0), null);
  assert.equal(change(15, 10), 50);
});

const oauthState = transformSync(read("supabase/functions/_shared/oauth-state.ts"), { loader: "ts", format: "esm" }).code;
const { signState, verifyState } = await import(`data:text/javascript,${encodeURIComponent(oauthState)}`);

test("Business Profile connect accepts only a fresh state signed by this server", async () => {
  const state = await signState("secret", 1000);
  assert.equal(await verifyState("secret", state, 2000), true);
  assert.equal(await verifyState("other", state, 2000), false);
  assert.equal(await verifyState("secret", state, 1000 + 11 * 60 * 1000), false);
  assert.equal(await verifyState("secret", "gbp", 2000), false);
  assert.equal(await verifyState("secret", state.replace(/\.\d+\./, ".9999999999999."), 2000), false);
});

const addFunds = transformSync(read("src/utils/addFunds.ts"), { loader: "ts", format: "esm" }).code;
const { googleAddFundsUrl, metaAddFundsUrl, formatGoogleId } = await import(`data:text/javascript,${encodeURIComponent(addFunds)}`);

test("Add Funds links carry only the account's digits, and still open billing without an ID", () => {
  assert.equal(googleAddFundsUrl("123-456-7890"), "https://ads.google.com/aw/billing/summary?__e=1234567890");
  assert.equal(googleAddFundsUrl(undefined), "https://ads.google.com/aw/billing/summary");
  assert.match(metaAddFundsUrl("act_998877"), /asset_id=998877&/);
  assert.equal(metaAddFundsUrl(""), "https://business.facebook.com/billing_hub/accounts");
  assert.equal(formatGoogleId("1234567890"), "123-456-7890");
});

const sfAccounts = transformSync(read("supabase/functions/_shared/spendflow-accounts.ts"), { loader: "ts", format: "esm" }).code;
const { adAccountsFor } = await import(`data:text/javascript,${encodeURIComponent(sfAccounts)}`);

test("SpendFlow ad accounts come only from the one client with exactly that name", () => {
  const list = [
    { name: "Amara", platforms: { google: { customerId: "123-456-7890" }, meta: { accountIds: ["act_55", "55", ""] } } },
    { name: "Amara Phase 2", platforms: { meta: { accountIds: ["99"] } } },
  ];
  assert.deepEqual(adAccountsFor(list, "Amara"), { google: "1234567890", meta: ["55"] });
  assert.equal(adAccountsFor(list, "Ama"), null);
  assert.equal(adAccountsFor([list[0], list[0]], "Amara"), null);
});

const load = async (path) => import(`data:text/javascript,${encodeURIComponent(transformSync(read(path), { loader: "ts", format: "esm" }).code)}`);
const { CLIENT_GROUPS, projectName, combineDays, combineScopes } = await load("src/utils/clientGroups.ts");
const { mergeFunds } = await load("src/utils/mergeFunds.ts");

test("Om Sree group takes its projects only and adds their days and budgets", () => {
  const omSree = CLIENT_GROUPS[0];
  assert.equal(projectName(omSree, "OM sree- Madhuban"), "Madhuban");
  assert.equal(projectName(omSree, "Om Sreenivasa - Towers"), null);
  const day = { date: "2026-12-01", googleSpend: 100, googleLeads: 2, metaSpend: 0, metaLeads: 0, positiveLeads: null };
  const [d] = combineDays([[day], [{ ...day, googleSpend: 50, googleLeads: 1, metaSpend: 30 }]]);
  assert.deepEqual([d.googleSpend, d.googleLeads, d.metaSpend, d.averageCPL, d.positiveLeads], [150, 3, 30, 60, null]);
  const s = combineScopes([{ totalScope: 100, googleBudget: 60, googleLeads: 6 }, null, { totalScope: 100, googleBudget: 40, googleLeads: 4 }]);
  assert.deepEqual([s.totalScope, s.googleBudget, s.googleCPL, s.googleBudgetPercentage], [200, 100, 10, 50]);
  assert.equal(combineScopes([null, null]), null);
});

test("a SpendFlow balance shared by two projects is counted once", () => {
  const funds = (name, availableFunds, daysRemaining) => ({
    matched: true, name, payments: [],
    platforms: { google: { postpaid: false, availableFunds, daysRemaining, dailyBudget: null, todaySpend: 0, monthlySpend: 10, updatedAt: null } },
  });
  const merged = mergeFunds([funds("A", 100, 10), funds("A", 100, 10), funds("B", 300, 10), { matched: false, platforms: {}, payments: [] }]);
  assert.equal(merged.platforms.google.availableFunds, 400);
  assert.equal(merged.platforms.google.daysRemaining, 10);
});

const reach = transformSync(read("src/utils/reach.ts"), { loader: "ts", format: "esm" }).code;
const { deliverySummary } = await import(`data:text/javascript,${encodeURIComponent(reach)}`);

test("impressions add across platforms while reach stays Meta's own total", () => {
  const s = deliverySummary(
    { totals: { impressions: 3000, reach: 1200, frequency: 2.5, spend: 600 } },
    { campaigns: [{ impressions: 500, cost: 100 }, { impressions: 500, cost: 100 }] },
  );
  assert.equal(s.impressions, 4000);
  assert.equal(s.meta.reach, 1200);
  assert.equal(s.meta.cpm, 200);
  assert.deepEqual(s.google, { impressions: 1000, spend: 200, cpm: 200 });
  assert.deepEqual(deliverySummary({ error: "x" }, null), { meta: null, google: null, impressions: null });
});
