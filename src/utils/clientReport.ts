// Builds the client-facing monthly Excel report (5 tabs), in the format of
// the agency's hand-made reports, styled to match the PDF report:
//   1. Overall Monthly Summary  2. Meta Campaign Report
//   3. Google Campaign Report   4. Quality Analysis   5. Analysis & Next Steps
//
// buildClientReport() is pure (data in, workbook out) so it can be tested
// without Supabase; the dashboard gathers the data and downloads the file.
import ExcelJS from "exceljs";
import { wilson } from "./wilson";
import { generateInsights } from "./reportInsights";

export { wilson };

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
  /** Days in the calendar month; with daysInPeriod it gives the share of the month gone. */
  daysInMonth?: number;
  google: Side<{ accountId: string; accountName: string; currency: string; campaigns: GoogleCampaign[] }>;
  meta: Side<{ accountId: string; accountName: string; businessName: string; currency: string; campaigns: MetaCampaign[] }>;
  /** Platform totals as synced into daily_performance (what the dashboard shows). */
  totals: { meta: { spend: number; leads: number }; google: { spend: number; leads: number } };
  /** Positive leads per channel from weekly meetings; null when none were entered. */
  positive: { meta: number | null; google: number | null };
  siteVisits: number | null;
  targets: { budget: number; leads: number; cpl: number | null; siteVisits: number; positivePct: number | null };
  /** Written by the account manager; generated from the numbers when empty. */
  analysis?: { takeaways: string[]; nextSteps: string[] };
}

const hasData = <T extends object>(s: Side<T>): s is T => !!s && !("error" in s);

// ---- design tokens (same palette as the PDF report) ------------------------
const C = {
  ink: "FF18181B",
  body: "FF3F3F46",
  muted: "FF71717A",
  faint: "FFA1A1AA",
  line: "FFE4E4E7",
  soft: "FFFAF9F6",
  gold: "FFB7790B",
  goldBright: "FFFBBF24",
  goldTint: "FFFEF7E0",
  google: "FF1A73E8",
  meta: "FFC13584",
  good: "FF16803D",
  warn: "FFB45309",
  bad: "FFB91C1C",
  white: "FFFFFFFF",
};
const FONT = "Calibri";
const fill = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const hair = { style: "thin" as const, color: { argb: C.line } };

// Plain formats only: Excel's conditional (lakh-grouping) formats are not
// understood by Numbers, Quick Look or many previewers, which then show raw
// decimals. Text built here uses the same grouping as the cells.
const FMT = {
  inr0: '"₹"#,##0',
  inr2: '"₹"#,##0.00',
  int: "#,##0",
  dec2: "#,##0.00",
  pct: "0.0%",
  pctSigned: "+0.0%;-0.0%;0.0%",
};
const inrText = (v: number) => `₹${Math.round(v).toLocaleString("en-US")}`;
const numText = (v: number) => Math.round(v).toLocaleString("en-US");
const pctText = (v: number) => `${(v * 100).toFixed(1)}%`;

const G = 2; // first content column; column A is a narrow margin

type Cell = string | number | null | undefined;
const div = (a: number, b: number) => (b > 0 ? a / b : null);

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

// ---- sheet building blocks ---------------------------------------------------

/** A sheet with the margin column, no gridlines, print setup and a tab colour. */
function sheet(
  wb: ExcelJS.Workbook,
  d: ClientReportData,
  name: string,
  widths: number[],
  o: { landscape?: boolean; tab: string; freeze?: { row: number; col?: number } },
) {
  const ws = wb.addWorksheet(name, {
    properties: { tabColor: { argb: o.tab }, defaultRowHeight: 18 },
    views: [{ showGridLines: false, ...(o.freeze ? { state: "frozen" as const, ySplit: o.freeze.row, xSplit: o.freeze.col ?? 0 } : {}) }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: o.landscape ? "landscape" : "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.3, footer: 0.3 },
    },
    headerFooter: {
      oddFooter: `&L&8&K71717A${d.clientName.replace(/&/g, "&&")} · ${d.periodLabel} · Confidential&R&8&K71717APage &P of &N`,
    },
  });
  ws.columns = [{ width: 2.5 }, ...widths.map((width) => ({ width }))];
  return ws;
}

const cell = (ws: ExcelJS.Worksheet, row: number, col: number) => ws.getCell(row, G + col);
const span = (ws: ExcelJS.Worksheet, row: number, from: number, to: number) => {
  if (to > from) ws.mergeCells(row, G + from, row, G + to);
  return cell(ws, row, from);
};

/** Gold band, kicker, client name and subtitle. Returns the next free row. */
function banner(ws: ExcelJS.Worksheet, width: number, kicker: string, title: string, subtitle: string) {
  for (let c = 1; c <= width + G; c++) ws.getCell(1, c).fill = fill(C.goldBright);
  ws.getRow(1).height = 5;
  ws.getRow(2).height = 10;
  const k = span(ws, 3, 0, width - 1);
  k.value = kicker.toUpperCase();
  k.font = { name: FONT, size: 9, bold: true, color: { argb: C.gold } };
  const t = span(ws, 4, 0, width - 1);
  t.value = title;
  t.font = { name: FONT, size: 20, bold: true, color: { argb: C.ink } };
  t.alignment = { vertical: "middle" };
  ws.getRow(4).height = 30;
  const s = span(ws, 5, 0, width - 1);
  s.value = subtitle;
  s.font = { name: FONT, size: 10, color: { argb: C.muted } };
  return 7;
}

/** Label / value lines under the banner (location, accounts…). */
function details(ws: ExcelJS.Worksheet, row: number, width: number, pairs: [string, string][]) {
  pairs.forEach(([k, v], i) => {
    const r = row + i;
    const kc = cell(ws, r, 0);
    kc.value = k.toUpperCase();
    kc.font = { name: FONT, size: 8, bold: true, color: { argb: C.muted } };
    kc.alignment = { vertical: "middle" };
    const vc = span(ws, r, 1, width - 1);
    vc.value = v;
    vc.font = { name: FONT, size: 10, color: { argb: C.ink } };
    vc.alignment = { vertical: "middle" };
    for (let c = 0; c < width; c++) cell(ws, r, c).border = { bottom: hair };
  });
  return row + pairs.length + 1;
}

/** Section title with a gold rule on its left, and an optional caption on the right. */
function section(ws: ExcelJS.Worksheet, row: number, width: number, title: string, caption?: string) {
  const t = span(ws, row, 0, caption ? Math.max(0, width - 3) : width - 1);
  t.value = title;
  t.font = { name: FONT, size: 13, bold: true, color: { argb: C.ink } };
  t.alignment = { vertical: "middle", indent: 1 };
  t.border = { left: { style: "thick", color: { argb: C.gold } } };
  if (caption && width >= 3) {
    const c = span(ws, row, width - 2, width - 1);
    c.value = caption;
    c.font = { name: FONT, size: 9, color: { argb: C.muted } };
    c.alignment = { horizontal: "right", vertical: "middle" };
  }
  ws.getRow(row).height = 24;
  return row + 1;
}

function header(ws: ExcelJS.Worksheet, row: number, labels: string[], height = 30, textCols: number[] = [0]) {
  labels.forEach((l, i) => {
    const c = cell(ws, row, i);
    c.value = l;
    c.font = { name: FONT, size: 9, bold: true, color: { argb: C.body } };
    c.fill = fill(C.soft);
    c.alignment = { horizontal: textCols.includes(i) ? "left" : "right", vertical: "middle", wrapText: true, indent: i === 0 ? 1 : 0 };
    c.border = { bottom: { style: "medium", color: { argb: C.gold } } };
  });
  ws.getRow(row).height = height;
  return row + 1;
}

/** A table row. `colors` sets the text colour of individual columns. */
function dataRow(
  ws: ExcelJS.Worksheet,
  row: number,
  values: Cell[],
  formats: (string | null)[],
  o: { total?: boolean; colors?: (string | null | undefined)[]; boldCols?: number[]; wrap?: boolean } = {},
) {
  values.forEach((v, i) => {
    const c = cell(ws, row, i);
    // In a total row, a missing value is simply blank; elsewhere it reads "—"
    c.value = v === undefined || v === null || (typeof v === "number" && !isFinite(v)) ? (o.total ? "" : "—") : v;
    if (typeof c.value === "number" && formats[i]) c.numFmt = formats[i]!;
    const isText = typeof c.value === "string" && c.value !== "—";
    c.alignment = {
      horizontal: i === 0 || isText ? "left" : "right",
      vertical: "middle",
      indent: i === 0 ? 1 : 0,
      wrapText: !!o.wrap,
    };
    const color = o.colors?.[i] ?? (c.value === "—" ? C.faint : i === 0 ? C.ink : C.body);
    c.font = { name: FONT, size: 10, bold: !!o.total || !!o.boldCols?.includes(i), color: { argb: o.total && !o.colors?.[i] ? C.ink : color } };
    c.border = o.total ? { top: { style: "thin", color: { argb: C.gold } }, bottom: { style: "thin", color: { argb: C.gold } } } : { bottom: hair };
    if (o.total) c.fill = fill(C.goldTint);
  });
  ws.getRow(row).height = o.wrap ? 30 : 20;
  return row + 1;
}

/** Muted note across the table width; the row grows to fit the text. */
function note(ws: ExcelJS.Worksheet, row: number, width: number, text: string, widthChars: number) {
  const c = span(ws, row, 0, width - 1);
  c.value = text;
  c.font = { name: FONT, size: 9, italic: true, color: { argb: C.muted } };
  c.alignment = { wrapText: true, vertical: "top" };
  ws.getRow(row).height = Math.max(16, Math.ceil(text.length / Math.max(30, widthChars * 1.15)) * 13 + 4);
  return row + 1;
}

type Card = { label: string; value: number | string | null; fmt?: string; sub: string; subColor?: string };
/** A row of KPI cards, one per column: label, big number, sub-line. */
function cards(ws: ExcelJS.Worksheet, row: number, items: Card[]) {
  items.forEach((k, i) => {
    const edge = { style: "thin" as const, color: { argb: C.line } };
    const l = cell(ws, row, i);
    l.value = k.label.toUpperCase();
    l.font = { name: FONT, size: 8, bold: true, color: { argb: C.muted } };
    l.alignment = { vertical: "bottom", indent: 1 };
    const v = cell(ws, row + 1, i);
    v.value = k.value === null || (typeof k.value === "number" && !isFinite(k.value)) ? "—" : k.value;
    if (typeof v.value === "number" && k.fmt) v.numFmt = k.fmt;
    v.font = { name: FONT, size: 18, bold: true, color: { argb: C.ink } };
    v.alignment = { horizontal: "left", vertical: "middle", indent: 1 };
    const s = cell(ws, row + 2, i);
    s.value = k.sub;
    s.font = { name: FONT, size: 9, color: { argb: k.subColor ?? C.muted } };
    s.alignment = { vertical: "top", indent: 1, wrapText: true };
    [l, v, s].forEach((c, j) => {
      c.fill = fill(C.soft);
      c.border = { left: edge, right: edge, ...(j === 0 ? { top: edge } : {}), ...(j === 2 ? { bottom: edge } : {}) };
    });
  });
  ws.getRow(row).height = 20;
  ws.getRow(row + 1).height = 28;
  ws.getRow(row + 2).height = 28;
  return row + 4;
}

const tone = (ok: boolean | null, close = false) => (ok === null ? C.muted : ok ? C.good : close ? C.warn : C.bad);

// ---- tabs -------------------------------------------------------------------

function summarySheet(wb: ExcelJS.Workbook, d: ClientReportData) {
  const W = [34, 20, 20, 20, 16];
  const ws = sheet(wb, d, "Overall Monthly Summary", W, { tab: C.gold });
  const width = W.length;
  let r = banner(ws, width, "Monthly performance report", d.clientName, d.periodLabel);

  const pairs: [string, string][] = [];
  if (d.location) pairs.push(["Location", d.location]);
  if (d.configuration) pairs.push(["Configuration", d.configuration]);
  if (hasData(d.meta)) pairs.push(["Meta business account", `${d.meta.businessName ? `${d.meta.businessName} · ` : ""}${d.meta.accountName} (act_${d.meta.accountId.replace(/^act_/, "")})`]);
  if (hasData(d.google)) {
    const id = d.google.accountId;
    pairs.push(["Google Ads account", `${d.google.accountName} (${/^\d{10}$/.test(id) ? `${id.slice(0, 3)}-${id.slice(3, 6)}-${id.slice(6)}` : id})`]);
  }
  if (pairs.length) r = details(ws, r, width, pairs);

  const m = d.totals.meta;
  const g = d.totals.google;
  const spend = m.spend + g.spend;
  const leads = m.leads + g.leads;
  const pm = d.positive.meta;
  const pg = d.positive.google;
  const pAll = pm === null && pg === null ? null : (pm ?? 0) + (pg ?? 0);
  const t = d.targets;
  const cplTarget = t.cpl || (t.budget && t.leads ? t.budget / t.leads : null);
  const cpl = div(spend, leads);
  const gone = d.daysInMonth ? Math.min(1, d.daysInPeriod / d.daysInMonth) : 1;

  // Headline cards
  r = cards(ws, r, [
    {
      label: "Ad spend",
      value: spend,
      fmt: FMT.inr0,
      sub: t.budget ? `of ${inrText(t.budget)} budget · ${pctText(spend / t.budget)} used` : "No budget set",
    },
    {
      label: "Leads",
      value: leads,
      fmt: FMT.int,
      sub: t.leads ? `of ${numText(t.leads)} target · ${pctText(leads / t.leads)}` : "No target set",
      subColor: t.leads ? tone(leads / t.leads >= gone * 0.97, leads / t.leads >= gone * 0.85) : undefined,
    },
    {
      label: "Cost per lead",
      value: cpl,
      fmt: FMT.inr0,
      sub: cplTarget ? `Target ${inrText(cplTarget)}${t.cpl ? "" : " (budget ÷ leads)"}` : "No target set",
      subColor: cplTarget && cpl !== null ? tone(cpl <= cplTarget, cpl <= cplTarget * 1.15) : undefined,
    },
    {
      label: "Site visits",
      value: d.siteVisits,
      fmt: FMT.int,
      sub: t.siteVisits ? `of ${numText(t.siteVisits)} target` : "No target set",
      subColor: t.siteVisits && d.siteVisits !== null ? tone(d.siteVisits / t.siteVisits >= gone * 0.97, d.siteVisits / t.siteVisits >= gone * 0.85) : undefined,
    },
    {
      label: "Positive rate",
      value: pAll !== null ? div(pAll, leads) : null,
      fmt: FMT.pct,
      sub: t.positivePct ? `Target ${t.positivePct}%` : pAll === null ? "Not entered yet" : "No target set",
      subColor: t.positivePct && pAll !== null && leads ? tone(pAll / leads >= t.positivePct / 100, pAll / leads >= t.positivePct / 100 - 0.05) : undefined,
    },
  ]);

  // Channel summary
  r = section(ws, r, width, "Channel summary", "Meta Ads, Google Ads and combined");
  r = header(ws, r, ["Metric", "Meta Ads", "Google Ads", "Combined"], 24);
  cell(ws, r - 1, 1).font = { name: FONT, size: 9, bold: true, color: { argb: C.meta } };
  cell(ws, r - 1, 2).font = { name: FONT, size: 9, bold: true, color: { argb: C.google } };
  const rows: [string, Cell, Cell, Cell, string][] = [
    ["Amount spent", m.spend, g.spend, spend, FMT.inr0],
    ["Leads", m.leads, g.leads, leads, FMT.int],
    ["Cost per lead", div(m.spend, m.leads), div(g.spend, g.leads), cpl, FMT.inr0],
    ["Positive leads", pm, pg, pAll, FMT.int],
    ["Positive rate", pm !== null ? div(pm, m.leads) : null, pg !== null ? div(pg, g.leads) : null, pAll !== null ? div(pAll, leads) : null, FMT.pct],
    ["Cost per positive lead", pm ? div(m.spend, pm) : null, pg ? div(g.spend, pg) : null, pAll ? div(spend, pAll) : null, FMT.inr0],
    ["Site visits", null, null, d.siteVisits, FMT.int],
    ["Cost per site visit", null, null, d.siteVisits ? div(spend, d.siteVisits) : null, FMT.inr0],
    ["Positive lead → site visit", null, null, d.siteVisits !== null && pAll ? div(d.siteVisits, pAll) : null, FMT.pct],
  ];
  rows.forEach(([label, a, b, c, f]) => (r = dataRow(ws, r, [label, a, b, c], [null, f, f, f], { boldCols: [3] })));
  r = note(ws, r, 4, "Site visits are recorded for the project as a whole, not per channel. Positive leads come from the client's feedback in weekly meetings.", 94);
  r++;

  // Targets vs actual
  r = section(ws, r, width, "Targets vs actual", d.daysInMonth && gone < 1 ? `${d.daysInPeriod} of ${d.daysInMonth} days · expected = target × days gone` : "Full month");
  r = header(ws, r, ["Metric", "Monthly target", "Expected to date", "Actual", "Achievement"], 24);
  const status = (actual: number | null, target: number) => (actual === null || !target ? null : actual / target);
  const countRow = (label: string, target: number, actual: number | null, fmt: string, higherIsBetter = true) => {
    const ach = status(actual, target);
    const ok = ach === null ? null : higherIsBetter ? ach >= gone * 0.97 : ach <= gone * 1.03;
    const close = ach !== null && (higherIsBetter ? ach >= gone * 0.85 : ach <= gone * 1.15);
    r = dataRow(ws, r, [label, target || null, target ? target * gone : null, actual, ach], [null, fmt, fmt, fmt, FMT.pct], {
      boldCols: [3],
      colors: [null, null, C.muted, null, ach === null ? null : tone(ok, close)],
    });
  };
  // Budget: spending at pace is right; well under or over both matter less than leads
  countRow("Budget", t.budget, spend, FMT.inr0, false);
  countRow("Leads", t.leads, leads, FMT.int);
  countRow("Site visits", t.siteVisits, d.siteVisits, FMT.int);
  const cplDiff = cplTarget && cpl !== null ? cpl / cplTarget - 1 : null;
  r = dataRow(ws, r, [`Cost per lead${t.cpl ? "" : "*"}`, cplTarget, null, cpl, cplDiff], [null, FMT.inr0, null, FMT.inr0, FMT.pctSigned], {
    boldCols: [3],
    colors: [null, null, null, null, cplDiff === null ? null : tone(cplDiff <= 0, cplDiff <= 0.15)],
  });
  const posPct = pAll !== null ? div(pAll, leads) : null;
  const posDiff = t.positivePct && posPct !== null ? posPct - t.positivePct / 100 : null;
  r = dataRow(ws, r, ["Positive rate", t.positivePct ? t.positivePct / 100 : null, null, posPct, posDiff], [null, FMT.pct, null, FMT.pct, '+0.0" pts";-0.0" pts";0.0" pts"'], {
    boldCols: [3],
    colors: [null, null, null, null, posDiff === null ? null : tone(posDiff >= 0, posDiff >= -0.05)],
  });
  // percentage points read better as whole numbers
  if (posDiff !== null) cell(ws, r - 1, 4).value = posDiff * 100;
  note(
    ws,
    r,
    width,
    `Achievement = actual ÷ monthly target, coloured against the share of the month gone. Cost per lead shows the difference from target; positive rate the difference in percentage points.${t.cpl ? "" : " *No cost-per-lead target is set, so the target shown is the budget ÷ the leads target."}`,
    110,
  );
}

function metaSheet(wb: ExcelJS.Workbook, d: ClientReportData) {
  const cols = [
    "Campaign", "Result type", "Status (at export)", "Ad set daily budget", "Spend", "Avg. daily spend",
    "% of daily budget", "Impressions", "Reach", "Frequency", "CPM", "Link clicks", "Link CTR", "Cost / link click",
    "Leads (results)", "Cost / lead", "Link click → lead",
  ];
  const W = cols.map((_, i) => (i === 0 ? 44 : i === 2 ? 14 : 13));
  const headerRow = 9;
  const ws = sheet(wb, d, "Meta Campaign Report", W, { landscape: true, tab: C.meta, freeze: { row: headerRow, col: G } });
  const width = cols.length;
  let r = banner(ws, width, "Meta Ads · campaign report", d.clientName, d.periodLabel);
  if (!d.meta) return note(ws, r, width, "No Meta ad account is connected for this client.", 200);
  if (!hasData(d.meta)) return note(ws, r, width, `Couldn't load Meta campaigns: ${d.meta.error}`, 200);
  r = details(ws, r, width, [["Ad account", `${d.meta.businessName ? `${d.meta.businessName} · ` : ""}${d.meta.accountName} (act_${d.meta.accountId.replace(/^act_/, "")})`]]);

  r = header(ws, headerRow, cols, 32, [0, 1, 2]);
  const f = [null, null, null, FMT.inr0, FMT.inr0, FMT.inr0, FMT.pct, FMT.int, FMT.int, FMT.dec2, FMT.inr2, FMT.int, FMT.pct, FMT.inr2, FMT.int, FMT.inr0, FMT.pct];
  const campaigns = [...d.meta.campaigns].sort((a, b) => b.spend - a.spend);
  for (const c of campaigns) {
    const avg = c.spend / d.daysInPeriod;
    const active = /ACTIVE/i.test(c.status);
    r = dataRow(
      ws,
      r,
      [
        c.name, META_RESULT[c.objective] ?? humanize(c.objective), humanize(c.status), c.dailyBudget || null, c.spend, avg,
        div(avg, c.dailyBudget), c.impressions, c.reach, c.frequency, div(c.spend * 1000, c.impressions), c.linkClicks,
        div(c.linkClicks, c.impressions), div(c.spend, c.linkClicks), c.leads, div(c.spend, c.leads), div(c.leads, c.linkClicks),
      ],
      f,
      { boldCols: [14, 15], colors: [null, null, active ? C.good : C.muted], wrap: c.name.length > 44 },
    );
  }
  const s = campaigns.reduce(
    (t, c) => ({ budget: t.budget + c.dailyBudget, spend: t.spend + c.spend, imp: t.imp + c.impressions, clicks: t.clicks + c.linkClicks, leads: t.leads + c.leads }),
    { budget: 0, spend: 0, imp: 0, clicks: 0, leads: 0 },
  );
  const avg = s.spend / d.daysInPeriod;
  r = dataRow(
    ws,
    r,
    [
      `Total · ${campaigns.length} campaign${campaigns.length === 1 ? "" : "s"}`, null, null, s.budget || null, s.spend, avg,
      div(avg, s.budget), s.imp, null, null, div(s.spend * 1000, s.imp), s.clicks, div(s.clicks, s.imp), div(s.spend, s.clicks),
      s.leads, div(s.spend, s.leads), div(s.leads, s.clicks),
    ],
    f,
    { total: true },
  );
  r = note(ws, r, width, "Reach is not summed in the total because the same people can be reached by more than one campaign. Average daily spend is over the days in the period.", 260);
  r++;

  r = section(ws, r, 4, "Meta lead funnel", "Positive leads from the client's feedback");
  r = header(ws, r, ["Stage", "Count", "Conversion from previous stage"], 32);
  const pm = d.positive.meta;
  const funnel: [string, number | null, number | null][] = [
    ["Impressions", s.imp, null],
    ["Link clicks", s.clicks, div(s.clicks, s.imp)],
    ["Leads", s.leads, div(s.leads, s.clicks)],
    ["Positive leads", pm, pm !== null ? div(pm, s.leads) : null],
  ];
  funnel.forEach(([label, n, p], i) => (r = dataRow(ws, r, [label, n, p], [null, FMT.int, FMT.pct], { total: i === funnel.length - 1 })));
}

function googleSheet(wb: ExcelJS.Workbook, d: ClientReportData) {
  const cols = [
    "Campaign", "Type", "Status (at export)", "Daily budget", "Cost", "% of Google spend", "Impressions", "Clicks",
    "CTR", "Avg. CPC", "Conversions*", "Conv. per click", "Cost / conv.", "Cost / conv. vs account", "Invalid clicks",
    "Invalid % of clicks",
  ];
  const W = cols.map((_, i) => (i === 0 ? 44 : i === 2 ? 26 : 13));
  const headerRow = 9;
  const ws = sheet(wb, d, "Google Campaign Report", W, { landscape: true, tab: C.google, freeze: { row: headerRow, col: G } });
  const width = cols.length;
  let r = banner(ws, width, "Google Ads · campaign report", d.clientName, d.periodLabel);
  if (!d.google) return note(ws, r, width, "No Google Ads account is connected for this client.", 200);
  if (!hasData(d.google)) return note(ws, r, width, `Couldn't load Google campaigns: ${d.google.error}`, 200);
  const id = d.google.accountId;
  r = details(ws, r, width, [["Google Ads account", `${d.google.accountName} (${/^\d{10}$/.test(id) ? `${id.slice(0, 3)}-${id.slice(3, 6)}-${id.slice(6)}` : id})`]]);

  const campaigns = [...d.google.campaigns].sort((a, b) => b.cost - a.cost);
  const s = campaigns.reduce(
    (t, c) => ({ budget: t.budget + c.dailyBudget, cost: t.cost + c.cost, imp: t.imp + c.impressions, clicks: t.clicks + c.clicks, conv: t.conv + c.conversions, inv: t.inv + c.invalidClicks }),
    { budget: 0, cost: 0, imp: 0, clicks: 0, conv: 0, inv: 0 },
  );
  const acctCpa = div(s.cost, s.conv);

  r = header(ws, headerRow, cols, 32, [0, 1, 2]);
  const f = [null, null, null, FMT.inr0, FMT.inr0, FMT.pct, FMT.int, FMT.int, FMT.pct, FMT.inr2, FMT.dec2, FMT.pct, FMT.inr0, FMT.pctSigned, FMT.int, FMT.pct];
  for (const c of campaigns) {
    const cpa = div(c.cost, c.conversions);
    const rel = cpa !== null && acctCpa ? cpa / acctCpa - 1 : null;
    const invPct = div(c.invalidClicks, c.clicks);
    const status = humanize(c.status) + (c.statusReasons.length ? `: ${c.statusReasons.map(humanize).join(", ").toLowerCase()}` : "");
    r = dataRow(
      ws,
      r,
      [
        c.name, humanize(c.type), status, c.dailyBudget || null, c.cost, div(c.cost, s.cost), c.impressions, c.clicks,
        div(c.clicks, c.impressions), div(c.cost, c.clicks), c.conversions, div(c.conversions, c.clicks), cpa,
        rel, c.invalidClicks, invPct,
      ],
      f,
      {
        boldCols: [12],
        wrap: true,
        colors: [
          null, null, /LIMITED|CONSTRAINED|LEARNING/i.test(status) ? C.warn : null, null, null, null, null, null, null, null, null, null, null,
          rel === null ? null : rel < 0 ? C.good : rel >= 0.15 ? C.bad : C.warn,
          null,
          invPct !== null && invPct > 0.1 ? C.bad : null,
        ],
      },
    );
  }
  r = dataRow(
    ws,
    r,
    [
      `Total · ${campaigns.length} campaign${campaigns.length === 1 ? "" : "s"}`, null, null, s.budget || null, s.cost, s.cost > 0 ? 1 : null, s.imp, s.clicks,
      div(s.clicks, s.imp), div(s.cost, s.clicks), s.conv, div(s.conv, s.clicks), acctCpa, null, s.inv, div(s.inv, s.clicks),
    ],
    f,
    { total: true },
  );
  note(
    ws,
    r,
    width,
    "*Conversions are as counted by Google Ads and can differ from leads recorded in the CRM. Cost / conv. vs account compares each campaign with the account's average: green is cheaper, red 15% or more dearer. Invalid clicks above 10% are in red.",
    260,
  );
}

function qualitySheet(wb: ExcelJS.Workbook, d: ClientReportData) {
  const W = [26, 14, 14, 14, 14, 15, 15, 14];
  const ws = sheet(wb, d, "Quality Analysis", W, { landscape: true, tab: C.good });
  const width = W.length;
  let r = banner(ws, width, "Lead quality, site visits & conversion", d.clientName, d.periodLabel);

  r = section(ws, r, width, "Lead quality by channel", "Positive leads from the client's feedback");
  r = header(ws, r, ["Channel", "Leads", "Positive leads", "Not positive", "Positive rate", "95% range: low", "95% range: high", "Share of positives"]);
  const pm = d.positive.meta;
  const pg = d.positive.google;
  const pAll = pm === null && pg === null ? null : (pm ?? 0) + (pg ?? 0);
  const target = d.targets.positivePct ? d.targets.positivePct / 100 : null;
  const rows: [string, number, number | null][] = [
    ["Meta Ads", d.totals.meta.leads, pm],
    ["Google Ads", d.totals.google.leads, pg],
    ["Combined", d.totals.meta.leads + d.totals.google.leads, pAll],
  ];
  const f = [null, FMT.int, FMT.int, FMT.int, FMT.pct, FMT.pct, FMT.pct, FMT.pct];
  rows.forEach(([label, leads, pos], i) => {
    const ci = pos !== null ? wilson(pos, leads) : null;
    const rate = pos !== null ? div(pos, leads) : null;
    r = dataRow(
      ws,
      r,
      [label, leads, pos, pos !== null ? leads - pos : null, rate, ci?.[0] ?? null, ci?.[1] ?? null, pos !== null && pAll ? div(pos, pAll) : null],
      f,
      {
        total: i === 2,
        boldCols: [4],
        colors: [i === 0 ? C.meta : i === 1 ? C.google : null, null, null, null, target !== null && rate !== null ? tone(rate >= target, rate >= target - 0.05) : null, C.muted, C.muted],
      },
    );
  });
  r = note(
    ws,
    r,
    width,
    `95% range (Wilson interval, z = 1.96): how far the positive rate could move by chance with this many leads. Where two channels' ranges overlap, the difference between them may not be real.${target !== null ? ` Positive rates are coloured against the ${d.targets.positivePct}% target.` : ""}${pAll === null ? " No positive leads were entered in this month's weekly meetings." : ""}`,
    130,
  );
  r++;

  r = section(ws, r, width, "Site visits and conversion");
  const spend = d.totals.meta.spend + d.totals.google.spend;
  const leads = d.totals.meta.leads + d.totals.google.leads;
  const sv = d.siteVisits;
  cards(ws, r, [
    { label: "Site visits", value: sv, fmt: FMT.int, sub: d.targets.siteVisits ? `Target ${numText(d.targets.siteVisits)}` : "No target set" },
    { label: "Lead → site visit", value: sv !== null ? div(sv, leads) : null, fmt: FMT.pct, sub: `${numText(sv ?? 0)} of ${numText(leads)} leads` },
    { label: "Positive → visit", value: sv !== null && pAll ? div(sv, pAll) : null, fmt: FMT.pct, sub: pAll !== null ? `${numText(sv ?? 0)} of ${numText(pAll)} positive` : "Positive leads not entered" },
    { label: "Cost per visit", value: sv ? div(spend, sv) : null, fmt: FMT.inr0, sub: "Spend ÷ site visits" },
  ]);
}

function analysisSheet(wb: ExcelJS.Workbook, d: ClientReportData) {
  const W = [5, 100];
  const ws = sheet(wb, d, "Analysis & Next Steps", W, { tab: C.muted });
  let r = banner(ws, 2, "Analysis & next steps", d.clientName, [d.location, d.periodLabel].filter(Boolean).join(" · "));

  const auto = generateInsights({
    meta: d.totals.meta,
    google: d.totals.google,
    positive: d.positive,
    siteVisits: d.siteVisits ?? 0,
    siteVisitTarget: d.targets.siteVisits,
    googleCampaigns: hasData(d.google) ? d.google.campaigns : null,
    metaCampaigns: hasData(d.meta) ? d.meta.campaigns : null,
    daysInPeriod: d.daysInPeriod,
    leadsPace:
      d.daysInMonth && d.daysInPeriod < d.daysInMonth && d.targets.leads
        ? (d.totals.meta.leads + d.totals.google.leads) / d.targets.leads < (d.daysInPeriod / d.daysInMonth) * 0.97
          ? { target: d.targets.leads, daysLeft: d.daysInMonth - d.daysInPeriod }
          : null
        : null,
    inr: inrText,
  });
  const written = {
    takeaways: d.analysis?.takeaways.filter((t) => t.trim()) ?? [],
    nextSteps: d.analysis?.nextSteps.filter((t) => t.trim()) ?? [],
  };
  const lists: [string, string[], boolean][] = [
    ["Key takeaways", written.takeaways.length ? written.takeaways : auto.takeaways, !written.takeaways.length],
    [written.nextSteps.length ? "Recommended next steps" : "Suggested next steps", written.nextSteps.length ? written.nextSteps : auto.nextSteps, !written.nextSteps.length],
  ];
  for (const [heading, items, generated] of lists) {
    r = section(ws, r, 2, heading);
    if (generated) {
      // Two columns leave no room for a right-hand caption; add it after the title
      cell(ws, r - 1, 0).value = {
        richText: [
          { text: heading, font: { name: FONT, size: 13, bold: true, color: { argb: C.ink } } },
          { text: "    Generated from this month's numbers", font: { name: FONT, size: 9, color: { argb: C.muted } } },
        ],
      };
    }
    const rows = [...items, "", ""]; // two spare lines to add your own
    rows.forEach((text, i) => {
      const n = cell(ws, r, 0);
      n.value = i + 1;
      n.font = { name: FONT, size: 10, bold: true, color: { argb: C.gold } };
      n.alignment = { horizontal: "center", vertical: "top" };
      const t = cell(ws, r, 1);
      t.value = text;
      t.font = { name: FONT, size: 10, color: { argb: C.body } };
      t.alignment = { wrapText: true, vertical: "top" };
      [n, t].forEach((c) => (c.border = { bottom: hair }));
      ws.getRow(r).height = Math.max(22, Math.ceil(text.length / 135) * 14 + 8);
      r++;
    });
    r++;
  }
  note(ws, r, 2, "Generated points are a starting draft from the month's numbers; edit or replace them before sending.", 100);
}

export async function buildClientReport(d: ClientReportData): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Digital Mojo";
  wb.title = `${d.clientName} — Monthly Performance Report`;
  wb.company = "Digital Mojo";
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
