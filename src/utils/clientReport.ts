// Builds the client-facing monthly Excel report (5 tabs), in the format of
// the agency's hand-made reports:
//   1. Overall Monthly Summary  2. Meta Campaign Report
//   3. Google Campaign Report   4. Quality Analysis   5. Analysis & Next Steps
//
// buildClientReport() is pure (data in, workbook out) so it can be tested
// without Supabase; the dashboard gathers the data and downloads the file.
import ExcelJS from "exceljs";

export interface GoogleCampaign {
  name: string;
  type: string;
  status: string;
  statusReasons: string[];
  dailyBudget: number;
  cost: number;
  impressions: number;
  clicks: number;
  conversions: number;
  invalidClicks: number;
}

export interface MetaCampaign {
  name: string;
  objective: string;
  status: string;
  dailyBudget: number;
  spend: number;
  impressions: number;
  reach: number;
  frequency: number;
  linkClicks: number;
  leads: number;
}

type Side<T> = T | { error: string } | null;

export interface ClientReportData {
  clientName: string;
  location?: string;
  configuration?: string;
  periodLabel: string; // "November 1 – November 30, 2026"
  monthLabel: string; // "Nov2026"
  daysInPeriod: number;
  google: Side<{ accountId: string; accountName: string; currency: string; campaigns: GoogleCampaign[] }>;
  meta: Side<{ accountId: string; accountName: string; businessName: string; currency: string; campaigns: MetaCampaign[] }>;
  /** Platform totals as synced into daily_performance (what the dashboard shows). */
  totals: { meta: { spend: number; leads: number }; google: { spend: number; leads: number } };
  /** Positive leads per channel from weekly meetings; null when none were entered. */
  positive: { meta: number | null; google: number | null };
  siteVisits: number | null;
  targets: { budget: number; leads: number; cpl: number | null; siteVisits: number; positivePct: number | null };
}

const hasData = <T extends object>(s: Side<T>): s is T => !!s && !("error" in s);

// ---- styling --------------------------------------------------------------
const GOLD = "FFB7790B";
const INK = "FF1F2937";
const BAND = "FFF7F3EA";
const MUTED = "FF6B7280";
const THIN = { style: "thin" as const, color: { argb: "FFE5E7EB" } };

const FMT = {
  inr: '"₹"#,##0.00',
  inr0: '"₹"#,##0',
  int: "#,##0",
  dec2: "#,##0.00",
  pct: "0.0%",
  pctSigned: '+0.0%;-0.0%;0.0%',
};

function title(ws: ExcelJS.Worksheet, text: string, width: number) {
  ws.mergeCells(1, 1, 1, width);
  const c = ws.getCell(1, 1);
  c.value = text;
  c.font = { bold: true, size: 14, color: { argb: INK } };
  c.alignment = { vertical: "middle" };
  ws.getRow(1).height = 26;
}

function note(ws: ExcelJS.Worksheet, row: number, text: string, width = 1) {
  if (width > 1) ws.mergeCells(row, 1, row, width);
  const c = ws.getCell(row, 1);
  c.value = text;
  c.font = { size: 10, color: { argb: MUTED } };
  c.alignment = { wrapText: width > 1, vertical: "top" };
}

function section(ws: ExcelJS.Worksheet, row: number, text: string, width: number) {
  ws.mergeCells(row, 1, row, width);
  const c = ws.getCell(row, 1);
  c.value = text;
  c.font = { bold: true, size: 12, color: { argb: INK } };
}

function header(ws: ExcelJS.Worksheet, row: number, labels: string[]) {
  labels.forEach((l, i) => {
    const c = ws.getCell(row, i + 1);
    c.value = l;
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GOLD } };
    c.alignment = { horizontal: i === 0 ? "left" : "center", vertical: "middle", wrapText: true };
    c.border = { top: THIN, bottom: THIN, left: THIN, right: THIN };
  });
  ws.getRow(row).height = 30;
}

type Cell = string | number | null | undefined;
function dataRow(ws: ExcelJS.Worksheet, row: number, values: Cell[], formats: (string | null)[], opts: { total?: boolean; band?: boolean } = {}) {
  values.forEach((v, i) => {
    const c = ws.getCell(row, i + 1);
    c.value = v === undefined || v === null || (typeof v === "number" && !isFinite(v)) ? "—" : v;
    if (typeof c.value === "number" && formats[i]) c.numFmt = formats[i]!;
    c.alignment = { horizontal: i === 0 ? "left" : typeof c.value === "number" ? "right" : "center", vertical: "middle" };
    c.border = { top: THIN, bottom: THIN, left: THIN, right: THIN };
    if (opts.total) c.font = { bold: true };
    if (opts.total || opts.band) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BAND } };
  });
}

const div = (a: number, b: number) => (b > 0 ? a / b : null);

/** Wilson score interval: better than the normal approximation at small n. */
export function wilson(positive: number, n: number, z = 1.96): [number, number] | null {
  if (n <= 0) return null;
  const p = positive / n;
  const denom = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}

const humanize = (s: string) =>
  s
    .toLowerCase()
    .split("_")
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");

const META_RESULT: Record<string, string> = {
  OUTCOME_LEADS: "Leads",
  LEAD_GENERATION: "Leads",
  OUTCOME_TRAFFIC: "Traffic",
  LINK_CLICKS: "Link Clicks",
  OUTCOME_AWARENESS: "Awareness",
  OUTCOME_ENGAGEMENT: "Engagement",
  OUTCOME_SALES: "Sales",
  CONVERSIONS: "Conversions",
};

// ---- tabs -------------------------------------------------------------------

function summarySheet(wb: ExcelJS.Workbook, d: ClientReportData) {
  const ws = wb.addWorksheet("Overall Monthly Summary");
  ws.columns = [{ width: 34 }, { width: 20 }, { width: 20 }, { width: 20 }];
  title(ws, `${d.clientName} — Monthly Performance Report`, 4);

  let r = 2;
  if (d.location) note(ws, r++, `Location: ${d.location}`, 4);
  if (d.configuration) note(ws, r++, `Configuration: ${d.configuration}`, 4);
  note(ws, r++, `Reporting Period: ${d.periodLabel}`, 4);
  if (hasData(d.meta)) {
    const biz = d.meta.businessName ? `${d.meta.businessName} · ` : "";
    note(ws, r++, `Meta business account: ${biz}${d.meta.accountName} (act_${d.meta.accountId})`, 4);
  }
  if (hasData(d.google)) {
    note(ws, r++, `Google Ads account: ${d.google.accountName} (${d.google.accountId})`, 4);
  }
  r++;

  const m = d.totals.meta;
  const g = d.totals.google;
  const spend = m.spend + g.spend;
  const leads = m.leads + g.leads;
  const pm = d.positive.meta;
  const pg = d.positive.google;
  const pAll = pm === null && pg === null ? null : (pm ?? 0) + (pg ?? 0);

  header(ws, r++, ["Metric", "Meta Ads", "Google Ads", "Combined"]);
  const rows: [string, Cell, Cell, Cell, string][] = [
    ["Amount Spent (₹)", m.spend, g.spend, spend, FMT.inr],
    ["Leads", m.leads, g.leads, leads, FMT.int],
    ["Cost per Lead (₹)", div(m.spend, m.leads), div(g.spend, g.leads), div(spend, leads), FMT.inr],
    ["Positive Leads", pm, pg, pAll, FMT.int],
    ["Positive Rate", pm !== null ? div(pm, m.leads) : null, pg !== null ? div(pg, g.leads) : null, pAll !== null ? div(pAll, leads) : null, FMT.pct],
    ["Cost per Positive Lead (₹)", pm ? div(m.spend, pm) : null, pg ? div(g.spend, pg) : null, pAll ? div(spend, pAll) : null, FMT.inr],
    ["Site Visits", null, null, d.siteVisits, FMT.int],
    ["Cost per Site Visit (₹)", null, null, d.siteVisits ? div(spend, d.siteVisits) : null, FMT.inr],
    ["Positive Lead → Site Visit", null, null, d.siteVisits !== null && pAll ? div(d.siteVisits, pAll) : null, FMT.pct],
  ];
  rows.forEach(([label, a, b, c, f], i) => dataRow(ws, r++, [label, a, b, c], [null, f, f, f], { band: i % 2 === 1 }));
  note(ws, r++, "Site visits are recorded for the project as a whole, not per channel.", 4);
  r++;

  section(ws, r++, "Targets vs Actual", 4);
  header(ws, r++, ["Metric", "Monthly Target", "Actual", "Achievement"]);
  const t = d.targets;
  const posPct = pAll !== null ? div(pAll, leads) : null;
  const targetRows: [string, Cell, Cell, Cell, string][] = [
    ["Budget (₹)", t.budget || null, spend, t.budget ? div(spend, t.budget) : null, FMT.inr0],
    ["Leads", t.leads || null, leads, t.leads ? div(leads, t.leads) : null, FMT.int],
    ["Cost per Lead (₹)", t.cpl, div(spend, leads), null, FMT.inr0],
    ["Site Visits", t.siteVisits || null, d.siteVisits, t.siteVisits && d.siteVisits !== null ? div(d.siteVisits, t.siteVisits) : null, FMT.int],
    ["Positive Rate", t.positivePct !== null ? t.positivePct / 100 : null, posPct, null, FMT.pct],
  ];
  targetRows.forEach(([label, a, b, c, f], i) => dataRow(ws, r++, [label, a, b, c], [null, f, f, FMT.pct], { band: i % 2 === 1 }));
  note(ws, r++, "Achievement = actual ÷ monthly target. For cost per lead and positive rate compare the two figures directly.", 4);
}

function metaSheet(wb: ExcelJS.Workbook, d: ClientReportData) {
  const ws = wb.addWorksheet("Meta Campaign Report");
  const cols = [
    "Campaign Name", "Result Type", "Status (at export)", "Ad Set Daily Budget (₹)", "Spend (₹)", "Avg. Daily Spend (₹)",
    "% of Daily Budget", "Impressions", "Reach", "Frequency", "CPM (₹)", "Link Clicks", "Link CTR", "Cost / Link Click (₹)",
    "Leads (Results)", "Cost / Lead (₹)", "Link Click → Lead",
  ];
  ws.columns = cols.map((_, i) => ({ width: i === 0 ? 46 : 15 }));
  title(ws, "Meta Ads — Campaign Level Report", cols.length);
  note(ws, 2, `Reporting Period: ${d.periodLabel}`);
  if (!d.meta) return note(ws, 4, "No Meta ad account is connected for this client.", cols.length);
  if (!hasData(d.meta)) return note(ws, 4, `Couldn't load Meta campaigns: ${d.meta.error}`, cols.length);

  let r = 4;
  header(ws, r++, cols);
  const f = [null, null, null, FMT.inr0, FMT.inr, FMT.inr0, FMT.pct, FMT.int, FMT.int, FMT.dec2, FMT.inr, FMT.int, FMT.pct, FMT.inr, FMT.int, FMT.inr, FMT.pct];
  for (const c of d.meta.campaigns) {
    const avg = c.spend / d.daysInPeriod;
    dataRow(ws, r++, [
      c.name, META_RESULT[c.objective] ?? humanize(c.objective), humanize(c.status), c.dailyBudget || null, c.spend, avg,
      div(avg, c.dailyBudget), c.impressions, c.reach, c.frequency, div(c.spend * 1000, c.impressions), c.linkClicks,
      div(c.linkClicks, c.impressions), div(c.spend, c.linkClicks), c.leads, div(c.spend, c.leads), div(c.leads, c.linkClicks),
    ], f);
  }
  const s = d.meta.campaigns.reduce(
    (t, c) => ({ budget: t.budget + c.dailyBudget, spend: t.spend + c.spend, imp: t.imp + c.impressions, clicks: t.clicks + c.linkClicks, leads: t.leads + c.leads }),
    { budget: 0, spend: 0, imp: 0, clicks: 0, leads: 0 },
  );
  const avg = s.spend / d.daysInPeriod;
  dataRow(ws, r++, [
    `Total: ${d.meta.campaigns.length} campaigns (reach not summed — people overlap)`, null, null, s.budget || null, s.spend, avg,
    div(avg, s.budget), s.imp, null, null, div(s.spend * 1000, s.imp), s.clicks, div(s.clicks, s.imp), div(s.spend, s.clicks),
    s.leads, div(s.spend, s.leads), div(s.leads, s.clicks),
  ], f, { total: true });
  r++;

  section(ws, r++, "Meta Lead Funnel (positive leads from client feedback)", 6);
  header(ws, r++, ["Stage", "Count", "Conversion from previous"]);
  const pm = d.positive.meta;
  const funnel: [string, number | null, number | null][] = [
    ["Impressions", s.imp, null],
    ["Link Clicks", s.clicks, div(s.clicks, s.imp)],
    ["Leads", s.leads, div(s.leads, s.clicks)],
    ["Positive Leads", pm, pm !== null ? div(pm, s.leads) : null],
  ];
  funnel.forEach(([label, n, p], i) => dataRow(ws, r++, [label, n, p], [null, FMT.int, FMT.pct], { band: i % 2 === 1 }));
  ws.views = [{ state: "frozen", ySplit: 4, xSplit: 1 }];
}

function googleSheet(wb: ExcelJS.Workbook, d: ClientReportData) {
  const ws = wb.addWorksheet("Google Campaign Report");
  const cols = [
    "Campaign Name", "Type", "Status (at export)", "Daily Budget (₹)", "Cost (₹)", "% of Google Spend", "Impressions", "Clicks",
    "CTR (%)", "Avg. CPC (₹)", "Conversions*", "Conv. per Click (%)", "Cost / Conv. (₹)", "Cost / Conv. vs Account", "Invalid Clicks",
    "Invalid % of Clicks",
  ];
  ws.columns = cols.map((_, i) => ({ width: i === 0 ? 46 : i === 2 ? 30 : 15 }));
  title(ws, "Google Ads — Campaign Level Report", cols.length);
  note(ws, 2, `Reporting Period: ${d.periodLabel}`);
  if (!d.google) return note(ws, 4, "No Google Ads account is connected for this client.", cols.length);
  if (!hasData(d.google)) return note(ws, 4, `Couldn't load Google campaigns: ${d.google.error}`, cols.length);

  const s = d.google.campaigns.reduce(
    (t, c) => ({ budget: t.budget + c.dailyBudget, cost: t.cost + c.cost, imp: t.imp + c.impressions, clicks: t.clicks + c.clicks, conv: t.conv + c.conversions, inv: t.inv + c.invalidClicks }),
    { budget: 0, cost: 0, imp: 0, clicks: 0, conv: 0, inv: 0 },
  );
  const acctCpa = div(s.cost, s.conv);

  let r = 4;
  header(ws, r++, cols);
  const f = [null, null, null, FMT.inr0, FMT.inr, FMT.pct, FMT.int, FMT.int, FMT.pct, FMT.inr, FMT.dec2, FMT.pct, FMT.inr, FMT.pctSigned, FMT.int, FMT.pct];
  for (const c of d.google.campaigns) {
    const cpa = div(c.cost, c.conversions);
    const status = humanize(c.status) + (c.statusReasons.length ? `: ${c.statusReasons.map(humanize).join(", ").toLowerCase()}` : "");
    dataRow(ws, r++, [
      c.name, humanize(c.type), status, c.dailyBudget || null, c.cost, div(c.cost, s.cost), c.impressions, c.clicks,
      div(c.clicks, c.impressions), div(c.cost, c.clicks), c.conversions, div(c.conversions, c.clicks), cpa,
      cpa !== null && acctCpa ? cpa / acctCpa - 1 : null, c.invalidClicks, div(c.invalidClicks, c.clicks),
    ], f);
  }
  dataRow(ws, r++, [
    `Total: ${d.google.campaigns.length} campaigns`, null, null, s.budget || null, s.cost, s.cost > 0 ? 1 : null, s.imp, s.clicks,
    div(s.clicks, s.imp), div(s.cost, s.clicks), s.conv, div(s.conv, s.clicks), acctCpa, null, s.inv, div(s.inv, s.clicks),
  ], f, { total: true });
  r++;
  note(ws, r++, "*Conversions are as counted by Google Ads and can differ from leads recorded in the CRM.", cols.length);
  ws.views = [{ state: "frozen", ySplit: 4, xSplit: 1 }];
}

function qualitySheet(wb: ExcelJS.Workbook, d: ClientReportData) {
  const ws = wb.addWorksheet("Quality Analysis");
  ws.columns = [{ width: 30 }, ...Array.from({ length: 7 }, () => ({ width: 16 }))];
  title(ws, "Lead Quality, Site Visits & Conversion", 8);
  note(ws, 2, `Reporting Period: ${d.periodLabel}`);

  let r = 4;
  section(ws, r++, "1. Lead Quality by Channel (positive leads from client feedback)", 8);
  header(ws, r++, ["Channel", "Leads", "Positive Leads", "Not Positive", "Positive Rate", "95% Range — Low", "95% Range — High", "Share of Positives"]);
  const pm = d.positive.meta;
  const pg = d.positive.google;
  const pAll = pm === null && pg === null ? null : (pm ?? 0) + (pg ?? 0);
  const rows: [string, number, number | null][] = [
    ["Meta Ads", d.totals.meta.leads, pm],
    ["Google Ads", d.totals.google.leads, pg],
    ["Combined", d.totals.meta.leads + d.totals.google.leads, pAll],
  ];
  const f = [null, FMT.int, FMT.int, FMT.int, FMT.pct, FMT.pct, FMT.pct, FMT.pct];
  rows.forEach(([label, leads, pos], i) => {
    const ci = pos !== null ? wilson(pos, leads) : null;
    dataRow(ws, r++, [
      label, leads, pos, pos !== null ? leads - pos : null, pos !== null ? div(pos, leads) : null,
      ci?.[0] ?? null, ci?.[1] ?? null, pos !== null && pAll ? div(pos, pAll) : null,
    ], f, { total: i === 2 });
  });
  r++;
  dataRow(ws, r++, ["z-value used for the ranges (95%)", 1.96], [null, FMT.dec2]);
  note(ws, r++, "The 95% range (Wilson interval) shows how much the positive rate could move by chance with this many leads.", 8);
  if (pAll === null) note(ws, r++, "No positive leads were entered in this month's weekly meetings.", 8);
  r++;

  section(ws, r++, "2. Site Visits & Conversion", 8);
  header(ws, r++, ["Metric", "Value"]);
  const spend = d.totals.meta.spend + d.totals.google.spend;
  const leads = d.totals.meta.leads + d.totals.google.leads;
  const sv = d.siteVisits;
  const svRows: [string, Cell, string][] = [
    ["Site Visits", sv, FMT.int],
    ["Lead → Site Visit", sv !== null ? div(sv, leads) : null, FMT.pct],
    ["Positive Lead → Site Visit", sv !== null && pAll ? div(sv, pAll) : null, FMT.pct],
    ["Cost per Site Visit (₹)", sv ? div(spend, sv) : null, FMT.inr],
    ["Site Visit Target", d.targets.siteVisits || null, FMT.int],
  ];
  svRows.forEach(([label, v, fmt], i) => dataRow(ws, r++, [label, v], [null, fmt], { band: i % 2 === 1 }));
}

function analysisSheet(wb: ExcelJS.Workbook, d: ClientReportData) {
  const ws = wb.addWorksheet("Analysis & Next Steps");
  ws.columns = [{ width: 6 }, { width: 40 }, { width: 40 }, { width: 40 }];
  title(ws, "Analysis & Recommended Next Steps", 4);
  note(ws, 2, [d.clientName, d.location, d.periodLabel].filter(Boolean).join(" — "), 4);

  let r = 4;
  for (const heading of ["Key Takeaways", "Recommended Next Steps"]) {
    section(ws, r++, heading, 4);
    for (let i = 1; i <= 5; i++) {
      ws.getCell(r, 1).value = i;
      ws.getCell(r, 1).alignment = { horizontal: "center", vertical: "top" };
      ws.mergeCells(r, 2, r, 4);
      const c = ws.getCell(r, 2);
      c.alignment = { wrapText: true, vertical: "top" };
      for (let col = 1; col <= 4; col++) ws.getCell(r, col).border = { bottom: THIN };
      ws.getRow(r).height = 36;
      r++;
    }
    r++;
  }
}

export async function buildClientReport(d: ClientReportData): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "QC Sheet";
  wb.created = new Date();
  summarySheet(wb, d);
  metaSheet(wb, d);
  googleSheet(wb, d);
  qualitySheet(wb, d);
  analysisSheet(wb, d);
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

export const reportFileName = (clientName: string, monthLabel: string) =>
  `${clientName.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "")}_Monthly_Report_${monthLabel}.xlsx`;
