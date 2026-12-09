// Builds the client-facing monthly Excel report (5 tabs) in the layout and
// styling of the agency's hand-made Google Sheet report:
//   1. Overall Monthly Summary  2. Meta Campaign Report
//   3. Google Campaign Report   4. Quality Analysis   5. Analysis & Next Steps
//
// Styling follows that sheet: navy title bars and table headers, light-blue
// section bands, thin grey borders, figures taken from the platforms in blue
// and calculated figures (live formulas) in black, with green / yellow / red
// cell fills to flag good, limited and poor results.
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
  /** Logos as PNG data URLs for the header of every tab. */
  branding?: { agencyLogo?: string; clientLogo?: string };
  /** Pre-rendered chart images (PNG data URLs) for the summary tab. */
  charts?: { summary?: string };
  /** Where each channel's leads come from: its ad platform, or the client's Google Sheet when no ad account is linked. */
  leadSource?: { meta: "platform" | "sheet"; google: "platform" | "sheet" };
  /** Set when the positive leads are the sheet's total, split between channels in proportion to their leads. */
  positiveFromSheet?: "total" | "leads";
  /** Set when positive leads are estimated as leads × this Positive % (no counts were entered in the weekly meetings). */
  positiveEstimatedPct?: number;
  /** Date shown in the header, e.g. "9 Dec 2026"; today when omitted. */
  generatedOn?: string;
}

const hasData = <T extends object>(s: Side<T>): s is T => !!s && !("error" in s);

// ---- the reference sheet's palette -------------------------------------------
const C = {
  navy: "FF1F3864", // title bars, table headers, section text
  band: "FFD9E1F2", // section bands and total rows
  border: "FFBFBFBF",
  input: "FF0000FF", // figures taken from the platforms / client
  black: "FF000000",
  sub: "FF404040", // subtitle lines
  note: "FF595959", // notes under tables
  white: "FFFFFFFF",
  good: "FFE2EFDA",
  warn: "FFFFF2CC",
  bad: "FFFCE4E4",
  accent: "FFFBBF24", // yellow rule under the logo band
  card: "FFF2F5FB", // KPI card background
  goodText: "FF2E7D32",
  badText: "FFC62828",
};

/** Fonts per tab, as in the reference sheet. */
type Style = { font: string; size: number; title: number; sub: number; section: number; note: number };
const CALIBRI: Style = { font: "Calibri", size: 12, title: 12, sub: 12, section: 12, note: 12 };
const ARIAL: Style = { font: "Arial", size: 10, title: 16, sub: 11, section: 11, note: 9 };

// Indian digit grouping (₹4,63,981; 1,00,00,000). Excel number formats allow
// two conditions, so crores and lakhs get their own sections; numbers under a
// lakh use ordinary grouping, which is the same there. Negatives of a lakh or
// more (only possible in the reconciliation differences) fall back to western
// grouping, e.g. -100,000.
const indian = (prefix: string, dec: string) =>
  `[>=10000000]${prefix}##\\,##\\,##\\,##0${dec};[>=100000]${prefix}##\\,##\\,##0${dec};${prefix}#,##0${dec}`;
const FMT = {
  inr0: indian('"₹"', ""),
  inr2: indian('"₹"', ".00"),
  int: indian("", ""),
  dec2: "#,##0.00",
  pct: "0.0%",
  pctSigned: "+0.0%;-0.0%;0.0%",
  arrow: '"▲ "+0.0%;"▼ "0.0%;0.0%',
};
const inrText = (v: number) => `₹${Math.round(v).toLocaleString("en-IN")}`;
const pctText = (v: number) => `${(v * 100).toFixed(1)}%`;

const fill = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const thin = { style: "thin" as const, color: { argb: C.border } };
const box: Partial<ExcelJS.Borders> = { top: thin, bottom: thin, left: thin, right: thin };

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

// ---- cell values -----------------------------------------------------------------

/** A live formula with its computed value cached, so previews show the number. */
type Fx = { f: string; v: number | string | null };
const fx = (f: string, v: number | string | null): Fx => ({ f, v });
type Val = string | number | null | undefined | Fx;
const isFx = (v: Val): v is Fx => !!v && typeof v === "object";

/** IFERROR(expr,"n/a") with its value. */
const safe = (expr: string, v: number | null) => fx(`IFERROR(${expr},"n/a")`, v);

// ---- sheet building blocks ---------------------------------------------------------

function newSheet(wb: ExcelJS.Workbook, name: string, widths: number[], ySplit: number, landscape: boolean) {
  const ws = wb.addWorksheet(name, {
    views: [{ state: "frozen", xSplit: 0, ySplit, showGridLines: false }],
    pageSetup: {
      paperSize: 9,
      orientation: landscape ? "landscape" : "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 },
    },
  });
  widths.forEach((w, i) => (ws.getColumn(i + 1).width = w));
  return ws;
}

/** Navy title bar across the table width. */
function title(ws: ExcelJS.Worksheet, S: Style, row: number, lastCol: number, text: string) {
  ws.mergeCells(row, 1, row, lastCol);
  const c = ws.getCell(row, 1);
  c.value = text;
  c.font = { name: S.font, size: S.title, bold: true, color: { argb: C.white } };
  c.fill = fill(C.navy);
  c.alignment = { horizontal: "left", vertical: "middle" };
  ws.getRow(row).height = S.title > 12 ? 24 : 20;
  return row + 1;
}

// ---- branded header and images -------------------------------------------------------

/** Width and height of a PNG data URL, read from its header; null for anything else. */
function pngSize(dataUrl: string): { w: number; h: number } | null {
  try {
    const bin = atob(dataUrl.slice(dataUrl.indexOf(",") + 1, dataUrl.indexOf(",") + 33));
    if (bin.charCodeAt(1) !== 0x50 || bin.charCodeAt(2) !== 0x4e || bin.charCodeAt(3) !== 0x47) return null;
    const u32 = (o: number) => ((bin.charCodeAt(o) << 24) | (bin.charCodeAt(o + 1) << 16) | (bin.charCodeAt(o + 2) << 8) | bin.charCodeAt(o + 3)) >>> 0;
    const w = u32(16);
    const h = u32(20);
    return w > 0 && h > 0 ? { w, h } : null;
  } catch {
    return null;
  }
}

/** Approximate pixel width of a column of `chars` characters. */
const colPx = (chars: number) => Math.round(chars * 7 + 5);

type Logo = { id: number; w: number; h: number };
const LOGOS = new WeakMap<ExcelJS.Workbook, Logo[]>();

/** Registers the agency and client logos once per workbook. */
function addLogos(wb: ExcelJS.Workbook, branding: ClientReportData["branding"]) {
  const logos: Logo[] = [];
  for (const src of [branding?.agencyLogo, branding?.clientLogo]) {
    const size = src ? pngSize(src) : null;
    if (src && size) logos.push({ id: wb.addImage({ base64: src, extension: "png" }), ...size });
  }
  LOGOS.set(wb, logos);
}

/** Image anchor at a pixel offset inside a cell (exceljs's fractional anchors assume the default column width). */
const nativeAnchor = (col: number, xPx: number, row: number, yPx: number) =>
  ({ nativeCol: col, nativeColOff: Math.round(xPx * 9525), nativeRow: row, nativeRowOff: Math.round(yPx * 9525) }) as unknown as ExcelJS.Anchor;

/** A PNG scaled to the width of the given columns, registered for placement. */
function chartImage(wb: ExcelJS.Workbook, src: string | undefined, widths: number[]) {
  const size = src ? pngSize(src) : null;
  if (!src || !size) return null;
  const width = widths.reduce((t, w) => t + colPx(w), 0) - 6;
  return { id: wb.addImage({ base64: src, extension: "png" }), width, height: Math.round((width * size.h) / size.w) };
}

/**
 * Top of every tab: white band with the agency (and client) logo and a
 * "prepared by" line, a thin yellow rule, then the navy title bar. Returns the
 * first free row.
 */
function top(wb: ExcelJS.Workbook, ws: ExcelJS.Worksheet, d: ClientReportData, S: Style, lastCol: number, text: string) {
  const BAND = 48; // pt
  ws.getRow(1).height = BAND;
  ws.getRow(2).height = 4;
  for (let col = 1; col <= lastCol; col++) ws.getCell(2, col).fill = fill(C.accent);

  const logos = LOGOS.get(wb) ?? [];
  const H = 40; // logo height, px
  let x = 8;
  for (const logo of logos) {
    const w = Math.min(190, Math.round((H * logo.w) / logo.h));
    const h = Math.round((w * logo.h) / logo.w);
    let col = 0;
    let left = x;
    while (col < lastCol - 1 && left >= colPx(ws.getColumn(col + 1).width ?? 9)) {
      left -= colPx(ws.getColumn(col + 1).width ?? 9);
      col++;
    }
    const rowPx = BAND / 0.75;
    ws.addImage(logo.id, { tl: nativeAnchor(col, left, 0, (rowPx - h) / 2), ext: { width: w, height: h }, editAs: "oneCell" });
    x += w + 24;
  }
  if (!logos.length) {
    const c = ws.getCell(1, 1);
    c.value = "DIGITAL MOJO";
    c.font = { name: S.font, size: 16, bold: true, color: { argb: C.navy } };
    c.alignment = { horizontal: "left", vertical: "middle", indent: 1 };
  }

  // "Prepared by" on the right, over as many columns as it needs
  let from = lastCol;
  for (let width = 0; from > 1 && width < 44; from--) width += ws.getColumn(from).width ?? 9;
  from = Math.max(2, from + 1);
  if (from <= lastCol) {
    if (from < lastCol) ws.mergeCells(1, from, 1, lastCol);
    const c = ws.getCell(1, from);
    const date = d.generatedOn ?? new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    c.value = `Prepared by Digital Mojo  ·  ${date}`;
    c.font = { name: "Arial", size: 9, color: { argb: C.note } };
    c.alignment = { horizontal: "right", vertical: "middle", indent: 1 };
  }
  return title(ws, S, 3, lastCol, text);
}

/** Italic grey line under a title (location, period, source). */
function subline(ws: ExcelJS.Worksheet, S: Style, row: number, text: string) {
  const c = ws.getCell(row, 1);
  c.value = text;
  c.font = { name: S.font, size: S.sub, italic: true, color: { argb: C.sub } };
  return row + 1;
}

/** Light-blue section band. */
function band(ws: ExcelJS.Worksheet, S: Style, row: number, lastCol: number, text: string, firstCol = 1) {
  ws.mergeCells(row, firstCol, row, lastCol);
  const c = ws.getCell(row, firstCol);
  c.value = text;
  c.font = { name: S.font, size: S.section, bold: true, color: { argb: C.navy } };
  c.fill = fill(C.band);
  c.alignment = { horizontal: "left", vertical: "middle" };
  for (let col = firstCol; col <= lastCol; col++) ws.getCell(row, col).border = box;
  return row + 1;
}

/** Navy table header row. */
function head(ws: ExcelJS.Worksheet, S: Style, row: number, labels: string[], height?: number, firstCol = 1) {
  labels.forEach((label, i) => {
    const c = ws.getCell(row, firstCol + i);
    c.value = label;
    c.font = { name: S.font, size: S.size, bold: true, color: { argb: C.white } };
    c.fill = fill(C.navy);
    c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    c.border = box;
  });
  const longest = Math.max(...labels.map((l, i) => l.length / Math.max(6, (ws.getColumn(firstCol + i).width ?? 10) - 2)));
  ws.getRow(row).height = height ?? (longest > 1 ? S.size * 2.6 + 4 : S.size * 1.6 + 2);
  return row + 1;
}

/**
 * Height for a row whose wrapped cells must show in full: the most lines any
 * of them needs in its column at this font size. Campaign names break at odd
 * places (hyphens, brackets), so the estimate leaves some slack.
 */
function rowHeight(ws: ExcelJS.Worksheet, S: Style, cells: [number, string][], minLines = 1) {
  const lines = cells.map(([col, text]) => {
    const perLine = ((ws.getColumn(col).width ?? 10) - 1) * 0.85 * (11 / S.size);
    return Math.ceil(text.length / Math.max(4, perLine));
  });
  return Math.max(minLines, ...lines) * S.size * 1.3 + 6;
}

type CellOpts = { fmt?: string | null; bold?: boolean; input?: boolean; fill?: string | null; left?: boolean; wrap?: boolean; italic?: boolean };

/** One bordered table cell. */
function put(ws: ExcelJS.Worksheet, S: Style, row: number, col: number, v: Val, o: CellOpts = {}) {
  const c = ws.getCell(row, col);
  if (isFx(v)) c.value = { formula: v.f, result: v.v ?? "n/a" } as ExcelJS.CellFormulaValue;
  else c.value = v ?? null;
  c.font = { name: S.font, size: S.size, bold: !!o.bold, italic: !!o.italic, color: { argb: o.input ? C.input : C.black } };
  if (o.fmt) c.numFmt = o.fmt;
  if (o.fill) c.fill = fill(o.fill);
  c.alignment = { horizontal: o.left ? "left" : "center", vertical: "middle", wrapText: !!o.wrap };
  c.border = box;
  return c;
}

/** A row label (bold, left) followed by cells. */
function line(ws: ExcelJS.Worksheet, S: Style, row: number, label: string, cells: [Val, CellOpts][], o: { fill?: string | null; bold?: boolean } = {}) {
  put(ws, S, row, 1, label, { bold: true, left: true, fill: o.fill, wrap: label.length > 48 });
  cells.forEach(([v, co], i) => put(ws, S, row, i + 2, v, { fill: o.fill, bold: o.bold, ...co }));
  return row + 1;
}

/** Italic grey note under a table, wrapped across the table width. */
function note(ws: ExcelJS.Worksheet, S: Style, row: number, lastCol: number, text: string) {
  ws.mergeCells(row, 1, row, lastCol);
  const c = ws.getCell(row, 1);
  c.value = text;
  c.font = { name: S.font, size: S.note, italic: true, color: { argb: C.note } };
  c.alignment = { horizontal: "left", vertical: "top", wrapText: true };
  let width = 0;
  for (let col = 1; col <= lastCol; col++) width += ws.getColumn(col).width ?? 9;
  const perLine = (width * 1.4 * 11) / S.note;
  ws.getRow(row).height = Math.max(1, Math.ceil(text.length / perLine)) * S.note * 1.45 + 4;
  return row + 1;
}

const accountLabel = (d: ClientReportData, ch: "meta" | "google") => {
  if (ch === "meta" && hasData(d.meta)) return `${d.meta.businessName ? `${d.meta.businessName} · ` : ""}${d.meta.accountName} (act_${d.meta.accountId.replace(/^act_/, "")})`;
  if (ch === "google" && hasData(d.google)) {
    const id = d.google.accountId;
    return `${d.google.accountName} (${/^\d{10}$/.test(id) ? `${id.slice(0, 3)}-${id.slice(3, 6)}-${id.slice(6)}` : id})`;
  }
  return "";
};

// ---- campaign tables (used on their own tabs and on the summary) --------------------

const META_COLS = [
  "Campaign Name", "Result Type", "Status (at export)", "Ad Set Daily Budget (₹)", "Spend (₹)", "Avg. Daily Spend (₹)",
  "% of Daily Budget", "Impressions", "Reach", "Frequency", "CPM (₹)", "Link Clicks", "Link CTR", "Cost / Link Click (₹)",
  "Leads (Results)", "Cost / Lead (₹)", "Link Click → Lead",
];
const GOOGLE_COLS = [
  "Campaign Name", "Type", "Status (at export)", "Daily Budget (₹)", "Cost (₹)", "% of Google Spend", "Impressions", "Clicks",
  "CTR (%)", "Avg. CPC (₹)", "Conversions*", "Conv. per Click (%)", "Cost / Conv. (₹)", "Cost / Conv. vs Account",
  "Invalid Clicks", "Invalid % of Clicks",
];

const metaRows = (d: ClientReportData) => (hasData(d.meta) ? [...d.meta.campaigns].filter((c) => c.spend > 0).sort((a, b) => b.spend - a.spend) : []);
const googleRows = (d: ClientReportData) => (hasData(d.google) ? [...d.google.campaigns].filter((c) => c.cost > 0).sort((a, b) => b.cost - a.cost) : []);

function metaSource(d: ClientReportData) {
  if (!hasData(d.meta)) return "";
  const all = d.meta.campaigns;
  const spent = all.filter((c) => c.spend > 0);
  const active = spent.filter((c) => /ACTIVE/i.test(c.status)).length;
  return `Source: Meta Ads account ${accountLabel(d, "meta")} (${all.length} campaign${all.length === 1 ? "" : "s"}; ${spent.length} with spend${active !== spent.length ? `, ${active} active` : ""}${all.length > spent.length ? `, ${all.length - spent.length} with no spend` : ""})`;
}
function googleSource(d: ClientReportData) {
  if (!hasData(d.google)) return "";
  const all = d.google.campaigns;
  const spent = all.filter((c) => c.cost > 0);
  return `Source: Google Ads account ${accountLabel(d, "google")} (${all.length} campaign${all.length === 1 ? "" : "s"}; ${spent.length} with spend${all.length > spent.length ? `, ${all.length - spent.length} with no spend` : ""})`;
}

/** Meta campaign table from `row` (the header); returns the next free row and the total row. */
function metaTable(ws: ExcelJS.Worksheet, S: Style, row: number, d: ClientReportData) {
  const days = d.daysInPeriod;
  let r = head(ws, S, row, META_COLS, S.size * 3.6 + 4);
  const first = r;
  const rows = metaRows(d);
  for (const c of rows) {
    const avg = c.spend / days;
    const active = /ACTIVE/i.test(c.status);
    put(ws, S, r, 1, c.name, { left: true, wrap: true });
    put(ws, S, r, 2, META_RESULT[c.objective] ?? humanize(c.objective));
    put(ws, S, r, 3, humanize(c.status), { fill: active ? C.good : null });
    put(ws, S, r, 4, c.dailyBudget || null, { fmt: FMT.inr0, input: true });
    put(ws, S, r, 5, c.spend, { fmt: FMT.inr2, input: true });
    put(ws, S, r, 6, fx(`E${r}/${days}`, avg), { fmt: FMT.inr0 });
    put(ws, S, r, 7, safe(`F${r}/D${r}`, div(avg, c.dailyBudget)), { fmt: FMT.pct, fill: C.warn });
    put(ws, S, r, 8, c.impressions, { fmt: FMT.int, input: true });
    put(ws, S, r, 9, c.reach, { fmt: FMT.int, input: true });
    put(ws, S, r, 10, safe(`H${r}/I${r}`, div(c.impressions, c.reach)), { fmt: FMT.dec2 });
    put(ws, S, r, 11, safe(`E${r}/H${r}*1000`, div(c.spend * 1000, c.impressions)), { fmt: FMT.inr2 });
    put(ws, S, r, 12, c.linkClicks, { fmt: FMT.int, input: true });
    put(ws, S, r, 13, safe(`L${r}/H${r}`, div(c.linkClicks, c.impressions)), { fmt: "0.00%" });
    put(ws, S, r, 14, safe(`E${r}/L${r}`, div(c.spend, c.linkClicks)), { fmt: FMT.inr2 });
    put(ws, S, r, 15, c.leads, { fmt: FMT.int, input: true });
    put(ws, S, r, 16, safe(`E${r}/O${r}`, div(c.spend, c.leads)), { fmt: FMT.inr2 });
    put(ws, S, r, 17, safe(`O${r}/L${r}`, div(c.leads, c.linkClicks)), { fmt: "0.00%" });
    ws.getRow(r).height = rowHeight(ws, S, [[1, c.name]], 1);
    r++;
  }
  const last = r - 1;
  const sum = (k: keyof MetaCampaign) => rows.reduce((t, c) => t + (c[k] as number), 0);
  const s = { budget: sum("dailyBudget"), spend: sum("spend"), imp: sum("impressions"), clicks: sum("linkClicks"), leads: sum("leads") };
  const has = rows.length > 0;
  const SUM = (col: string, v: number) => (has ? fx(`SUM(${col}${first}:${col}${last})`, v) : 0);
  const o: CellOpts = { bold: true, fill: C.band };
  put(ws, S, r, 1, "Total: Campaigns (reach not summed — audiences overlap)", { ...o, left: true, wrap: true });
  put(ws, S, r, 2, null, o);
  put(ws, S, r, 3, null, o);
  put(ws, S, r, 4, SUM("D", s.budget), { ...o, fmt: FMT.inr0 });
  put(ws, S, r, 5, SUM("E", s.spend), { ...o, fmt: FMT.inr2 });
  put(ws, S, r, 6, fx(`E${r}/${days}`, s.spend / days), { ...o, fmt: FMT.inr0 });
  put(ws, S, r, 7, safe(`F${r}/D${r}`, div(s.spend / days, s.budget)), { ...o, fmt: FMT.pct, fill: C.warn });
  put(ws, S, r, 8, SUM("H", s.imp), { ...o, fmt: FMT.int });
  put(ws, S, r, 9, null, o);
  put(ws, S, r, 10, null, o);
  put(ws, S, r, 11, safe(`E${r}/H${r}*1000`, div(s.spend * 1000, s.imp)), { ...o, fmt: FMT.inr2 });
  put(ws, S, r, 12, SUM("L", s.clicks), { ...o, fmt: FMT.int });
  put(ws, S, r, 13, safe(`L${r}/H${r}`, div(s.clicks, s.imp)), { ...o, fmt: "0.00%" });
  put(ws, S, r, 14, safe(`E${r}/L${r}`, div(s.spend, s.clicks)), { ...o, fmt: FMT.inr2 });
  put(ws, S, r, 15, SUM("O", s.leads), { ...o, fmt: FMT.int });
  put(ws, S, r, 16, safe(`E${r}/O${r}`, div(s.spend, s.leads)), { ...o, fmt: FMT.inr2 });
  put(ws, S, r, 17, safe(`O${r}/L${r}`, div(s.leads, s.clicks)), { ...o, fmt: "0.00%" });
  ws.getRow(r).height = S.size * 2.6 + 4;
  return { next: r + 1, total: r, s };
}

/** Status cell text and fill: green when only budget-limited, yellow for other limits. */
function googleStatus(c: GoogleCampaign) {
  const reasons = c.statusReasons.map((x) => humanize(x).toLowerCase());
  const text = humanize(c.status) + (reasons.length ? `: ${reasons.join("; ")}` : "");
  const other = c.statusReasons.filter((x) => !/BUDGET_CONSTRAINED|^BUDGET/i.test(x));
  const live = /ELIGIBLE|ENABLED|LIMITED|LEARNING/i.test(c.status);
  return { text, fillColor: !live ? null : other.length ? C.warn : C.good };
}

function googleTable(ws: ExcelJS.Worksheet, S: Style, row: number, d: ClientReportData) {
  let r = head(ws, S, row, GOOGLE_COLS, S.size * 3.6 + 4);
  const first = r;
  const rows = googleRows(d);
  const s = rows.reduce(
    (t, c) => ({ budget: t.budget + c.dailyBudget, cost: t.cost + c.cost, imp: t.imp + c.impressions, clicks: t.clicks + c.clicks, conv: t.conv + c.conversions, inv: t.inv + c.invalidClicks }),
    { budget: 0, cost: 0, imp: 0, clicks: 0, conv: 0, inv: 0 },
  );
  const total = first + rows.length;
  const acctCpa = div(s.cost, s.conv);
  for (const c of rows) {
    const st = googleStatus(c);
    const cpa = div(c.cost, c.conversions);
    const rel = cpa !== null && acctCpa ? cpa / acctCpa - 1 : null;
    const inv = div(c.invalidClicks, c.clicks);
    put(ws, S, r, 1, c.name, { left: true, wrap: true });
    put(ws, S, r, 2, humanize(c.type));
    put(ws, S, r, 3, st.text, { left: true, wrap: true, fill: st.fillColor });
    put(ws, S, r, 4, c.dailyBudget || null, { fmt: FMT.inr0, input: true });
    put(ws, S, r, 5, c.cost, { fmt: FMT.inr2, input: true });
    put(ws, S, r, 6, safe(`E${r}/$E$${total}`, div(c.cost, s.cost)), { fmt: FMT.pct });
    put(ws, S, r, 7, c.impressions, { fmt: FMT.int, input: true });
    put(ws, S, r, 8, c.clicks, { fmt: FMT.int, input: true });
    put(ws, S, r, 9, safe(`H${r}/G${r}`, div(c.clicks, c.impressions)), { fmt: "0.00%" });
    put(ws, S, r, 10, safe(`E${r}/H${r}`, div(c.cost, c.clicks)), { fmt: FMT.inr2 });
    put(ws, S, r, 11, c.conversions, { fmt: FMT.dec2, input: true });
    put(ws, S, r, 12, safe(`K${r}/H${r}`, div(c.conversions, c.clicks)), { fmt: "0.00%" });
    put(ws, S, r, 13, safe(`E${r}/K${r}`, cpa), { fmt: FMT.inr2 });
    put(ws, S, r, 14, safe(`M${r}/M$${total}-1`, rel), { fmt: FMT.arrow, fill: rel === null ? null : rel < 0 ? C.good : C.bad });
    put(ws, S, r, 15, c.invalidClicks, { fmt: FMT.int, input: true });
    put(ws, S, r, 16, safe(`O${r}/H${r}`, inv), { fmt: FMT.pct, fill: inv !== null && inv > 0.1 ? C.bad : null });
    ws.getRow(r).height = rowHeight(ws, S, [[1, c.name], [3, st.text]], 2);
    r++;
  }
  const last = r - 1;
  const has = rows.length > 0;
  const SUM = (col: string, v: number) => (has ? fx(`SUM(${col}${first}:${col}${last})`, v) : 0);
  const o: CellOpts = { bold: true, fill: C.band };
  put(ws, S, r, 1, "Total: Campaigns", { ...o, left: true });
  put(ws, S, r, 2, null, o);
  put(ws, S, r, 3, null, o);
  put(ws, S, r, 4, SUM("D", s.budget), { ...o, fmt: FMT.inr0 });
  put(ws, S, r, 5, SUM("E", s.cost), { ...o, fmt: FMT.inr2 });
  put(ws, S, r, 6, safe(`E${r}/E${r}`, s.cost > 0 ? 1 : null), { ...o, fmt: FMT.pct });
  put(ws, S, r, 7, SUM("G", s.imp), { ...o, fmt: FMT.int });
  put(ws, S, r, 8, SUM("H", s.clicks), { ...o, fmt: FMT.int });
  put(ws, S, r, 9, safe(`H${r}/G${r}`, div(s.clicks, s.imp)), { ...o, fmt: "0.00%" });
  put(ws, S, r, 10, safe(`E${r}/H${r}`, div(s.cost, s.clicks)), { ...o, fmt: FMT.inr2 });
  put(ws, S, r, 11, SUM("K", s.conv), { ...o, fmt: FMT.dec2 });
  put(ws, S, r, 12, safe(`K${r}/H${r}`, div(s.conv, s.clicks)), { ...o, fmt: "0.00%" });
  put(ws, S, r, 13, safe(`E${r}/K${r}`, acctCpa), { ...o, fmt: FMT.inr2 });
  put(ws, S, r, 14, null, o);
  put(ws, S, r, 15, SUM("O", s.inv), { ...o, fmt: FMT.int });
  put(ws, S, r, 16, safe(`O${r}/H${r}`, div(s.inv, s.clicks)), { ...o, fmt: FMT.pct });
  ws.getRow(r).height = S.size * 1.6 + 4;
  return { next: r + 1, total: r, first, last, s, rows };
}

const GOOGLE_NOTE =
  "*Conversions = Google's platform conversions; they can differ from the leads recorded in the CRM. Cost / Conv. vs Account compares each campaign with the account's cost per conversion (green = cheaper, red = dearer). Invalid % above 10% is shaded red. Status green = limited only by budget; yellow = other limits.";

// ---- 1. Overall Monthly Summary ------------------------------------------------------

const SUMMARY = "'Overall Monthly Summary'";
/** Rows of the summary's main table; the other tabs refer to them in formulas. */
type SumRows = { spend: number; leads: number; positive: number; visits: number };

/** Ten-block progress bar for an achievement ratio, as text so it works in Excel and Google Sheets. */
const barText = (a: number) => {
  const n = Math.max(0, Math.min(10, Math.round(a * 10)));
  return `${"█".repeat(n)}${"░".repeat(10 - n)}  ${pctText(a)}`;
};
const barFormula = (x: string) =>
  `IFERROR(REPT("█",MIN(10,ROUND(${x}*10,0)))&REPT("░",10-MIN(10,ROUND(${x}*10,0)))&"  "&TEXT(${x},"0.0%"),"n/a")`;

function summarySheet(wb: ExcelJS.Workbook, d: ClientReportData): SumRows {
  const S = CALIBRI;
  const ws = newSheet(wb, "Overall Monthly Summary", [40, 22, 22, 26], 3, false);
  ws.pageSetup.fitToHeight = 1; // the summary prints on one page
  let r = top(wb, ws, d, S, 4, `${d.clientName} — Monthly Performance Summary`);
  if (d.location) r = subline(ws, S, r, `Location: ${d.location}`);
  if (d.configuration) r = subline(ws, S, r, `Configuration: ${d.configuration}`);
  r = subline(ws, S, r, `Reporting Period: ${d.periodLabel}`);
  r++;

  const m = d.totals.meta;
  const g = d.totals.google;
  const pm = d.positive.meta;
  const pg = d.positive.google;
  const pAll = pm === null && pg === null ? null : (pm ?? 0) + (pg ?? 0);
  const sv = d.siteVisits;
  const spend = m.spend + g.spend;
  const leads = m.leads + g.leads;
  const dash = "—";
  const t = d.targets;
  const gone = d.daysInMonth ? Math.min(1, d.daysInPeriod / d.daysInMonth) : 1;
  const cplTarget = t.cpl || (t.budget && t.leads ? t.budget / t.leads : null);

  // Layout: KPI cards, the chart, then the main table. Rows are fixed up front so
  // the cards and the other tabs can point at the table.
  const cardsAt = r;
  r += 4;
  const chart = chartImage(wb, d.charts?.summary, [40, 22, 22, 26]);
  const chartAt = chart ? r : 0;
  if (chart) r += 2;
  const hr = r;
  const R: SumRows = { spend: hr + 1, leads: hr + 2, positive: hr + 3, visits: hr + 4 };

  // KPI cards
  type Tone = "good" | "bad" | null;
  const toneColor = (tone: Tone) => (tone === "good" ? C.goodText : tone === "bad" ? C.badText : C.note);
  const pace = (a: number): Tone => (a >= gone * 0.97 ? "good" : "bad");
  const gap = { style: "thick" as const, color: { argb: C.white } };
  const card = (col: number, label: string, value: Val, fmt: string, sub: string, tone: Tone) => {
    const rows = [cardsAt, cardsAt + 1, cardsAt + 2];
    rows.forEach((rr) => {
      const c = ws.getCell(rr, col);
      c.fill = fill(C.card);
      c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      c.border = { left: gap, right: gap, ...(rr === rows[0] ? { top: { style: "medium", color: { argb: C.navy } } } : {}), ...(rr === rows[2] ? { bottom: thin } : {}) };
    });
    const [l, v, s] = rows.map((rr) => ws.getCell(rr, col));
    l.value = label.toUpperCase();
    l.font = { name: S.font, size: 10, bold: true, color: { argb: C.note } };
    v.value = isFx(value) ? ({ formula: value.f, result: value.v ?? "n/a" } as ExcelJS.CellFormulaValue) : (value ?? null);
    v.numFmt = fmt;
    v.font = { name: S.font, size: 24, bold: true, color: { argb: C.navy } };
    s.value = sub;
    s.font = { name: S.font, size: 10, bold: tone !== null, color: { argb: toneColor(tone) } };
  };
  ws.getRow(cardsAt).height = 22;
  ws.getRow(cardsAt + 1).height = 40;
  ws.getRow(cardsAt + 2).height = 32;
  card(
    1,
    "Ad spend",
    fx(`D${R.spend}`, spend),
    FMT.inr0,
    t.budget ? `${pctText(spend / t.budget)} of ${inrText(t.budget)} budget` : `Meta ${inrText(m.spend)} · Google ${inrText(g.spend)}`,
    null,
  );
  card(
    2,
    "Leads",
    fx(`D${R.leads}`, leads),
    FMT.int,
    t.leads ? `${pctText(leads / t.leads)} of ${t.leads.toLocaleString("en-IN")} target` : `Meta ${m.leads} · Google ${g.leads}`,
    t.leads ? pace(leads / t.leads) : null,
  );
  const cpl = div(spend, leads);
  card(
    3,
    "Cost per lead",
    safe(`D${R.spend}/D${R.leads}`, cpl),
    FMT.inr0,
    cplTarget && cpl !== null ? `${cpl <= cplTarget ? "On target" : "Above target"} · target ${inrText(cplTarget)}` : "Spend ÷ leads",
    cplTarget && cpl !== null ? (cpl <= cplTarget ? "good" : "bad") : null,
  );
  card(
    4,
    "Site visits",
    sv === null ? dash : fx(`D${R.visits}`, sv),
    FMT.int,
    sv === null ? "Not recorded" : t.siteVisits ? `${pctText(sv / t.siteVisits)} of ${t.siteVisits.toLocaleString("en-IN")} target` : "Recorded for the project",
    sv !== null && t.siteVisits ? pace(sv / t.siteVisits) : null,
  );

  // Chart: channel split and daily leads
  if (chart) {
    ws.mergeCells(chartAt, 1, chartAt, 4);
    ws.getRow(chartAt).height = chart.height * 0.75 + 4;
    ws.addImage(chart.id, { tl: nativeAnchor(0, 3, chartAt - 1, 2), ext: { width: chart.width, height: chart.height }, editAs: "oneCell" });
  }

  r = head(ws, S, hr, ["Metric", "Meta Ads", "Google Ads", "Combined"]);
  r = line(ws, S, r, "Amount Spent (₹)", [
    [m.spend, { fmt: FMT.inr2, input: true }],
    [g.spend, { fmt: FMT.inr2, input: true }],
    [fx(`B${R.spend}+C${R.spend}`, spend), { fmt: FMT.inr2, bold: true }],
  ]);
  r = line(ws, S, r, "Leads", [
    [m.leads, { fmt: FMT.int, input: true }],
    [g.leads, { fmt: FMT.int, input: true }],
    [fx(`B${R.leads}+C${R.leads}`, leads), { fmt: FMT.int, bold: true }],
  ]);
  r = line(ws, S, r, "Positive Leads", [
    [pm ?? dash, { fmt: FMT.int, input: pm !== null }],
    [pg ?? dash, { fmt: FMT.int, input: pg !== null }],
    [pAll === null ? dash : fx(`SUM(B${R.positive}:C${R.positive})`, pAll), { fmt: FMT.int, bold: true }],
  ]);
  // Site visits are recorded for the project, not per channel
  r = line(ws, S, r, "Site Visits", [
    [dash, {}],
    [dash, {}],
    [sv ?? dash, { fmt: FMT.int, bold: true, input: sv !== null }],
  ]);
  r = note(
    ws,
    S,
    r,
    4,
    "Source: platform spend and leads as synced from Meta Ads and Google Ads; positive leads from the client's feedback in weekly meetings; site visits as recorded for the project (not split by channel, so shown under Combined only). Meta and Google campaign-level figures are on the next two sheets, and lead quality is on the Quality Analysis sheet.",
  );
  r++;

  // Derived efficiency metrics
  r = band(ws, S, r, 4, "Derived Efficiency Metrics");
  r = head(ws, S, r, ["Metric", "Meta Ads", "Google Ads", "Combined"]);
  const rate = (a: number | null, b: number) => (a === null ? null : div(a, b));
  const per = (a: number, b: number | null) => (b ? a / b : null);
  type Row = [string, Val, Val, Val, string, string | null];
  const rows: Row[] = [
    ["Positive Lead Rate (% of Leads)", safe(`B${R.positive}/B${R.leads}`, rate(pm, m.leads)), safe(`C${R.positive}/C${R.leads}`, rate(pg, g.leads)), safe(`D${R.positive}/D${R.leads}`, rate(pAll, leads)), FMT.pct, null],
    ["Site Visit Rate (% of Positive Leads)", dash, dash, safe(`D${R.visits}/D${R.positive}`, sv !== null && pAll ? sv / pAll : null), FMT.pct, C.good],
    ["Site Visit Rate (% of Leads)", dash, dash, safe(`D${R.visits}/D${R.leads}`, sv !== null ? div(sv, leads) : null), FMT.pct, null],
    ["Cost per Lead (₹)", safe(`B${R.spend}/B${R.leads}`, div(m.spend, m.leads)), safe(`C${R.spend}/C${R.leads}`, div(g.spend, g.leads)), safe(`D${R.spend}/D${R.leads}`, div(spend, leads)), FMT.inr2, null],
    ["Cost per Positive Lead (₹)", safe(`B${R.spend}/B${R.positive}`, per(m.spend, pm)), safe(`C${R.spend}/C${R.positive}`, per(g.spend, pg)), safe(`D${R.spend}/D${R.positive}`, per(spend, pAll)), FMT.inr2, null],
    ["Cost per Site Visit (₹)", dash, dash, safe(`D${R.spend}/D${R.visits}`, per(spend, sv)), FMT.inr2, C.good],
  ];
  for (const [label, a, b, c, f, fl] of rows)
    r = line(ws, S, r, label, [[a, { fmt: f }], [b, { fmt: f }], [c, { fmt: f, bold: true }]], { fill: fl });
  r = note(ws, S, r, 4, "'n/a' means the figure cannot be calculated (nothing to divide by, or positive leads not yet entered). '—' means the figure is not recorded per channel.");
  r++;

  // Channel contribution share
  r = band(ws, S, r, 4, "Channel Contribution Share");
  r = head(ws, S, r, ["Metric", "Meta Ads Share", "Google Ads Share", "Combined"]);
  const share = (label: string, row: number, a: number | null, b: number | null) => {
    const tot = (a ?? 0) + (b ?? 0);
    r = line(ws, S, r, label, [
      [safe(`B${row}/D${row}`, a === null ? null : div(a, tot)), { fmt: FMT.pct }],
      [safe(`C${row}/D${row}`, b === null ? null : div(b, tot)), { fmt: FMT.pct }],
      [safe(`B${r}+C${r}`, tot > 0 && a !== null && b !== null ? 1 : null), { fmt: FMT.pct, bold: true }],
    ]);
  };
  share("Share of Total Spend", R.spend, m.spend, g.spend);
  share("Share of Total Leads", R.leads, m.leads, g.leads);
  share("Share of Total Positive Leads", R.positive, pm, pg);
  r++;

  // Targets vs actual
  r = band(ws, S, r, 4, gone < 1 ? `Targets vs Actual (${d.daysInPeriod} of ${d.daysInMonth} days)` : "Targets vs Actual");
  r = head(ws, S, r, ["Metric", "Monthly Target", "Actual", "Achievement"]);
  const ach = (label: string, target: number | null, actualRef: string, actual: number | null, fmt: string, higherIsBetter: boolean | null = true) => {
    const a = target && actual !== null ? actual / target : null;
    // Counts are judged against the share of the month gone; cost per lead against the target itself.
    // Budget use is shown without a colour: under-spending is not in itself good or bad.
    const ok = a === null || higherIsBetter === null ? null : higherIsBetter ? a >= gone * 0.97 : a <= 1;
    const at = r;
    r = line(ws, S, r, label, [
      [target || dash, { fmt, input: !!target }],
      [actual === null ? dash : fx(actualRef, actual), { fmt, bold: true }],
      [fx(barFormula(`C${r}/B${r}`), a === null ? "n/a" : barText(a)), { fill: ok === null ? null : ok ? C.good : C.bad }],
    ]);
    // Bar in the status colour rather than black, so it reads as a gauge
    ws.getCell(at, 4).font = { name: S.font, size: S.size, bold: true, color: { argb: ok === null ? C.navy : ok ? C.goodText : C.badText } };
  };
  ach("Budget (₹)", t.budget, `D${R.spend}`, spend, FMT.inr0, null);
  ach("Leads", t.leads, `D${R.leads}`, leads, FMT.int);
  ach("Site Visits", t.siteVisits, `D${R.visits}`, sv, FMT.int);
  ach(`Cost per Lead (₹)${t.cpl ? "" : "*"}`, cplTarget, `D${R.spend}/D${R.leads}`, div(spend, leads), FMT.inr0, false);
  ach("Positive Lead Rate", t.positivePct ? t.positivePct / 100 : null, `D${R.positive}/D${R.leads}`, pAll === null ? null : div(pAll, leads), FMT.pct);
  r = note(
    ws,
    S,
    r,
    4,
    `Achievement = actual ÷ target. Green = on track${gone < 1 ? ` for the ${Math.round(gone * 100)}% of the month gone` : ""} (cost per lead at or under target); red = behind. Budget use is not shaded.${t.cpl ? "" : " *No cost-per-lead target is set, so the budget ÷ the leads target is used."}`,
  );
  ws.getRow(r).height = 8; // keeps the last note clear of the page edge
  return R;
}

// ---- 2. Meta Campaign Report -------------------------------------------------------------

function metaSheet(wb: ExcelJS.Workbook, d: ClientReportData, SUM_ROW: SumRows) {
  const S = ARIAL;
  const ws = newSheet(wb, "Meta Campaign Report", [52, 10, 11, 12, 13, 12, 10, 12, 12, 10, 10, 10, 10, 11, 11, 11, 11], 3, true);
  const W = META_COLS.length;
  const base = top(wb, ws, d, S, W, "Meta Ads — Campaign Level Report");
  if (!d.meta) return subline(ws, S, base, "No Meta ad account is connected for this client.");
  if (!hasData(d.meta)) return subline(ws, S, base, `Couldn't load Meta campaigns: ${d.meta.error}`);
  subline(ws, S, base, `Reporting Period: ${d.periodLabel}  |  ${metaSource(d)}`);

  const { next, total, s } = metaTable(ws, S, base + 2, d);
  let r = note(
    ws,
    S,
    next,
    W,
    "Figures in blue are taken from the Meta Ads export; black figures are calculated. Reach is not summed in the total because the same people can be reached by more than one campaign. Avg. daily spend is over the days in the period; % of daily budget compares it with the ad-set daily budgets.",
  );
  r++;

  // Funnel
  const pm = d.positive.meta;
  const crm = d.totals.meta;
  r = band(ws, S, r, 6, "Meta Lead Funnel (positive leads from the client's feedback)");
  r = head(ws, S, r, ["Stage", "Count", "% of Previous Stage", "Cost per Stage (₹)"], S.size * 2.6 + 4);
  r = line(ws, S, r, "Impressions", [[fx(`H${total}`, s.imp), { fmt: FMT.int }], ["—", {}], [safe(`E${total}/B${r}*1000`, div(s.spend * 1000, s.imp)), { fmt: FMT.inr2 }]]);
  r = line(ws, S, r, "Link clicks", [[fx(`L${total}`, s.clicks), { fmt: FMT.int }], [safe(`B${r}/B${r - 1}`, div(s.clicks, s.imp)), { fmt: FMT.pct }], [safe(`E${total}/B${r}`, div(s.spend, s.clicks)), { fmt: FMT.inr2 }]]);
  r = line(ws, S, r, "Leads (form results)", [[fx(`O${total}`, s.leads), { fmt: FMT.int }], [safe(`B${r}/B${r - 1}`, div(s.leads, s.clicks)), { fmt: FMT.pct }], [safe(`E${total}/B${r}`, div(s.spend, s.leads)), { fmt: FMT.inr2 }]]);
  r = line(ws, S, r, "Positive leads", [
    [pm === null ? "—" : fx(`${SUMMARY}!B${SUM_ROW.positive}`, pm), { fmt: FMT.int }],
    [safe(`B${r}/B${r - 1}`, pm === null ? null : div(pm, s.leads)), { fmt: FMT.pct }],
    [safe(`E${total}/B${r}`, pm ? s.spend / pm : null), { fmt: FMT.inr2 }],
  ], { fill: pm === 0 ? C.bad : null });
  r = note(
    ws,
    S,
    r,
    W,
    `${s.clicks ? `About ${pctText(s.leads / s.clicks)} of link clicks became leads` : "No link clicks were recorded"}${pm !== null && s.leads ? ` and ${pctText(pm / s.leads)} of leads were positive` : ""}. Site visits are recorded for the project as a whole and are on the summary sheet.`,
  );
  r++;

  // Reconciliation
  r = band(ws, S, r, 6, "Export vs Client Figures (Reconciliation)");
  r = head(ws, S, r, ["Check", "Meta Export", "Client Figure", "Difference", "Difference %", "Status"]);
  const recon = (label: string, exportRef: string, ev: number, clientRef: string, cv: number, fmt: string, tol: number, okText: string) => {
    const diff = ev - cv;
    const pct = div(diff, cv);
    const ok = pct !== null && Math.abs(pct) <= tol;
    r = line(ws, S, r, label, [
      [fx(exportRef, ev), { fmt }],
      [fx(clientRef, cv), { fmt }],
      [fx(`B${r}-C${r}`, diff), { fmt }],
      [safe(`D${r}/C${r}`, pct), { fmt: FMT.arrow }],
      [fx(`IF(ABS(IFERROR(E${r},1))<=${tol},"✔ ${okText}","⚠ Gap")`, ok ? `✔ ${okText}` : "⚠ Gap"), { fill: ok ? C.good : C.warn }],
    ]);
  };
  recon("Meta spend (₹)", `E${total}`, s.spend, `${SUMMARY}!B${SUM_ROW.spend}`, crm.spend, FMT.inr2, 0.001, "Matches");
  recon("Lead-form results vs leads on the dashboard", `O${total}`, s.leads, `${SUMMARY}!B${SUM_ROW.leads}`, crm.leads, FMT.int, 0.001, "Matches");
  note(ws, S, r, W, "The client figures are the totals on the Overall Monthly Summary (synced daily from the platforms). A gap usually means campaigns were edited, or leads were added by hand, after the daily sync.");
}

// ---- 3. Google Campaign Report -----------------------------------------------------------

function googleSheet(wb: ExcelJS.Workbook, d: ClientReportData, SUM_ROW: SumRows) {
  const S = ARIAL;
  const ws = newSheet(wb, "Google Campaign Report", [58, 11, 34, 11, 14, 10, 13, 10, 8, 10, 11, 10, 12, 11, 10, 10], 3, true);
  const W = GOOGLE_COLS.length;
  const base = top(wb, ws, d, S, W, "Google Ads — Campaign Level Report");
  if (!d.google) return subline(ws, S, base, "No Google Ads account is connected for this client.");
  if (!hasData(d.google)) return subline(ws, S, base, `Couldn't load Google campaigns: ${d.google.error}`);
  subline(ws, S, base, `Reporting Period: ${d.periodLabel}  |  ${googleSource(d)}`);

  const { next, total, first, last, s, rows } = googleTable(ws, S, base + 2, d);
  let r = note(ws, S, next, W, GOOGLE_NOTE);
  r++;

  // Split by campaign type
  const types = [...new Set(rows.map((c) => humanize(c.type)))];
  if (types.length) {
    r = band(ws, S, r, 7, "Campaign Type Split");
    r = head(ws, S, r, ["Campaign Type", "Spend (₹)", "% of Spend", "Conversions*", "% of Conversions", "Cost / Conv. (₹)", "Conv. per Click (%)"], S.size * 2.6 + 4);
    const range = (col: string) => `$${col}$${first}:$${col}$${last}`;
    for (const type of types) {
      const of = rows.filter((c) => humanize(c.type) === type);
      const cost = of.reduce((t, c) => t + c.cost, 0);
      const conv = of.reduce((t, c) => t + c.conversions, 0);
      const clicks = of.reduce((t, c) => t + c.clicks, 0);
      r = line(ws, S, r, type, [
        [fx(`SUMIF(${range("B")},A${r},${range("E")})`, cost), { fmt: FMT.inr2 }],
        [safe(`B${r}/$E$${total}`, div(cost, s.cost)), { fmt: FMT.pct }],
        [fx(`SUMIF(${range("B")},A${r},${range("K")})`, conv), { fmt: FMT.dec2 }],
        [safe(`D${r}/$K$${total}`, div(conv, s.conv)), { fmt: FMT.pct }],
        [safe(`B${r}/D${r}`, div(cost, conv)), { fmt: FMT.inr2 }],
        [safe(`D${r}/SUMIF(${range("B")},A${r},${range("H")})`, div(conv, clicks)), { fmt: "0.00%" }],
      ]);
    }
    r++;
  }

  // Reconciliation
  const crm = d.totals.google;
  r = band(ws, S, r, 6, "Export vs Client Figures (Reconciliation)");
  r = head(ws, S, r, ["Check", "Google Export", "Client Figure", "Difference", "Difference %", "Status"]);
  const recon = (label: string, exportRef: string, ev: number, clientRef: string, cv: number, fmt: string, tol: number, okText: string) => {
    const diff = ev - cv;
    const pct = div(diff, cv);
    const ok = pct !== null && Math.abs(pct) <= tol;
    r = line(ws, S, r, label, [
      [fx(exportRef, ev), { fmt }],
      [fx(clientRef, cv), { fmt }],
      [fx(`B${r}-C${r}`, diff), { fmt }],
      [safe(`D${r}/C${r}`, pct), { fmt: FMT.arrow }],
      [fx(`IF(ABS(IFERROR(E${r},1))<=${tol},"✔ ${okText}","⚠ Gap")`, ok ? `✔ ${okText}` : "⚠ Gap"), { fill: ok ? C.good : C.warn }],
    ]);
  };
  recon("Google spend (₹)", `E${total}`, s.cost, `${SUMMARY}!C${SUM_ROW.spend}`, crm.spend, FMT.inr2, 0.001, "Matches");
  recon("Platform conversions vs leads on the dashboard", `K${total}`, s.conv, `${SUMMARY}!C${SUM_ROW.leads}`, crm.leads, FMT.dec2, 0.1, "Consistent");
  note(
    ws,
    S,
    r,
    W,
    "Spend should tie out to the summary. Platform conversions and leads often differ: the dashboard can include calls, WhatsApp and other leads Google does not record, and Google can count conversions that never reach the CRM.",
  );
}

// ---- 4. Quality Analysis ------------------------------------------------------------------

function qualitySheet(wb: ExcelJS.Workbook, d: ClientReportData, SUM_ROW: SumRows) {
  const S = CALIBRI;
  const ws = newSheet(wb, "Quality Analysis", [42, 14, 14, 14, 14, 14, 14, 14, 14, 14], 3, true);
  const base = top(wb, ws, d, S, 10, "Lead Quality, Site Visits & Conversion Analysis");
  subline(ws, S, base, `Reporting Period: ${d.periodLabel}`);

  const pm = d.positive.meta;
  const pg = d.positive.google;
  const pAll = pm === null && pg === null ? null : (pm ?? 0) + (pg ?? 0);
  const leads = d.totals.meta.leads + d.totals.google.leads;
  const target = d.targets.positivePct ? d.targets.positivePct / 100 : null;

  let r = band(ws, S, base + 2, 10, "1. Lead Quality by Channel");
  r = head(ws, S, r, ["Channel", "Leads", "Positive Leads", "Not Positive", "Positive Rate", "95% Range — Low", "95% Range — High", "Share of Positives", "Lead Source"]);
  const zRow = r + 4;
  const Z = `$B$${zRow}`;
  const lo = (p: string, n: string) => `IFERROR(MAX(0,((${p}+${Z}^2/(2*${n}))-${Z}*SQRT(${p}*(1-${p})/${n}+${Z}^2/(4*${n}^2)))/(1+${Z}^2/${n})),"n/a")`;
  const hi = (p: string, n: string) => `IFERROR(MIN(1,((${p}+${Z}^2/(2*${n}))+${Z}*SQRT(${p}*(1-${p})/${n}+${Z}^2/(4*${n}^2)))/(1+${Z}^2/${n})),"n/a")`;
  const combinedRow = r + 2;
  // Leads of a channel with no ad account come from the client's sheet, so they
  // are the figures to check against it.
  const sourceCell = (label: string): [Val, CellOpts][] => {
    const src = label === "Meta Ads" ? d.leadSource?.meta : label === "Google Ads" ? d.leadSource?.google : undefined;
    if (!src) return [[null, {}]];
    return [[src === "sheet" ? "Sheet (fallback)" : "Ad platform", { fill: src === "sheet" ? C.warn : null }]];
  };
  const channels: [string, string, number, number | null][] = [
    ["Meta Ads", "B", d.totals.meta.leads, pm],
    ["Google Ads", "C", d.totals.google.leads, pg],
    ["Combined", "D", leads, pAll],
  ];
  for (const [label, col, n, pos] of channels) {
    const rate = pos === null ? null : div(pos, n);
    const ci = pos !== null && n > 0 ? wilson(pos, n) : null;
    r = line(ws, S, r, label, [
      [fx(`${SUMMARY}!${col}${SUM_ROW.leads}`, n), { fmt: FMT.int }],
      [pos === null ? "—" : fx(`${SUMMARY}!${col}${SUM_ROW.positive}`, pos), { fmt: FMT.int }],
      [safe(`B${r}-C${r}`, pos === null ? null : n - pos), { fmt: FMT.int }],
      [safe(`C${r}/B${r}`, rate), { fmt: FMT.pct, bold: true, fill: target !== null && rate !== null ? (rate >= target ? C.good : C.bad) : null }],
      [fx(lo(`E${r}`, `B${r}`), ci?.[0] ?? null), { fmt: FMT.pct }],
      [fx(hi(`E${r}`, `B${r}`), ci?.[1] ?? null), { fmt: FMT.pct }],
      [safe(`C${r}/$C$${combinedRow}`, pos !== null && pAll ? pos / pAll : null), { fmt: FMT.pct }],
      ...sourceCell(label),
    ]);
  }
  r++;
  put(ws, S, r, 1, "z-value used for the ranges (95%)", { left: true, italic: true });
  put(ws, S, r, 2, 1.96, { fmt: FMT.dec2, input: true });
  r++;
  const ciM = pm !== null && d.totals.meta.leads ? wilson(pm, d.totals.meta.leads) : null;
  const ciG = pg !== null && d.totals.google.leads ? wilson(pg, d.totals.google.leads) : null;
  const compare =
    ciM && ciG && pm !== null && pg !== null
      ? `Meta's positive rate (${pctText(pm / d.totals.meta.leads)}, plausible range ${pctText(ciM[0])}–${pctText(ciM[1])}) and Google's (${pctText(pg / d.totals.google.leads)}, range ${pctText(ciG[0])}–${pctText(ciG[1])}) ${ciM[0] <= ciG[1] && ciG[0] <= ciM[1] ? "overlap, so at the positive-lead stage the two channels look similar in quality" : "do not overlap, so the difference between the channels is larger than chance alone would explain"}. `
      : pAll === null
        ? "No positive leads were entered in this month's weekly meetings. "
        : "";
  const fromSheet = (["meta", "google"] as const).filter((k) => d.leadSource?.[k] === "sheet").map((k) => (k === "meta" ? "Meta" : "Google"));
  const estNote = d.positiveEstimatedPct !== undefined ? `Positive leads are estimated as leads × the Positive % of ${d.positiveEstimatedPct}% entered on the dashboard, because no counts were entered in the weekly meetings; enter the counts there for exact figures. ` : "";
  const sheetPosNote =
    d.positiveFromSheet === "leads"
      ? "Positive leads are the leads marked Positive in the Quality column of the client's lead sheet, counted per channel; leads not yet rated are not counted as positive. "
      : d.positiveFromSheet === "total"
        ? "Positive leads are the totals recorded in the client's sheet, split between Meta and Google in proportion to their leads. "
        : "";
  const sourceNote = sheetPosNote + estNote + (fromSheet.length ? `${fromSheet.join(" and ")} leads come from the client's Google Sheet (no ad account is linked), so check these counts against that sheet. ` : "");
  r = note(ws, S, r, 10, `${sourceNote}${compare}The 95% range is a Wilson confidence interval for the true rate given the leads observed; smaller channels have wider ranges.${target !== null ? ` Positive rates are shaded against the ${d.targets.positivePct}% target.` : ""}`);
  r++;

  // Site visits
  const sv = d.siteVisits;
  const spend = d.totals.meta.spend + d.totals.google.spend;
  r = band(ws, S, r, 10, "2. Do Positive Leads Become Site Visits? (visit rate with 95% range)");
  r = head(ws, S, r, ["Channel / Period", "Positive Leads", "Site Visits", "Visit Rate", "95% Range — Low", "95% Range — High", "Spend (₹)", "Cost per Visit (₹)"]);
  const ci = sv !== null && pAll ? wilson(Math.min(sv, pAll), pAll) : null;
  const vr = sv !== null && pAll ? sv / pAll : null;
  r = line(ws, S, r, `Combined — ${d.periodLabel}`, [
    [pAll === null ? "—" : fx(`${SUMMARY}!D${SUM_ROW.positive}`, pAll), { fmt: FMT.int }],
    [sv === null ? "—" : fx(`${SUMMARY}!D${SUM_ROW.visits}`, sv), { fmt: FMT.int }],
    [safe(`C${r}/B${r}`, vr), { fmt: FMT.pct, bold: true }],
    [fx(lo(`D${r}`, `B${r}`), ci?.[0] ?? null), { fmt: FMT.pct }],
    [fx(hi(`D${r}`, `B${r}`), ci?.[1] ?? null), { fmt: FMT.pct }],
    [fx(`${SUMMARY}!D${SUM_ROW.spend}`, spend), { fmt: FMT.inr0 }],
    [safe(`G${r}/C${r}`, sv ? spend / sv : null), { fmt: FMT.inr0, bold: true }],
  ]);
  r = line(ws, S, r, "All leads → site visits", [
    [fx(`${SUMMARY}!D${SUM_ROW.leads}`, leads), { fmt: FMT.int }],
    [sv === null ? "—" : fx(`C${r - 1}`, sv), { fmt: FMT.int }],
    [safe(`C${r}/B${r}`, sv === null ? null : div(sv, leads)), { fmt: FMT.pct, bold: true }],
    [null, {}],
    [null, {}],
    [null, {}],
    [null, {}],
  ]);
  r = note(
    ws,
    S,
    r,
    10,
    `${vr !== null ? `${pctText(vr)} of positive leads visited the site${d.targets.siteVisits ? ` (${sv} visits against a target of ${d.targets.siteVisits})` : ""}. ` : sv === null ? "No site visits were recorded for this period. " : ""}Site visits are recorded for the project as a whole, so they are not split by channel.`,
  );
}

// ---- 5. Analysis & Next Steps ---------------------------------------------------------------

function analysisSheet(wb: ExcelJS.Workbook, d: ClientReportData) {
  const S = ARIAL;
  const body: Style = CALIBRI;
  const ws = newSheet(wb, "Analysis & Next Steps", [4, 64, 24, 18], 3, false);
  const base = top(wb, ws, d, S, 4, "Analysis & Recommended Next Steps");
  subline(ws, S, base, `${d.clientName}${d.location ? ` — ${d.location}` : ""}  |  Reporting Period: ${d.periodLabel}`);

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
  const generated = !written.takeaways.length || !written.nextSteps.length;
  const lists: [string, string[]][] = [
    ["Key Takeaways", written.takeaways.length ? written.takeaways : auto.takeaways],
    ["Recommendations", written.nextSteps.length ? written.nextSteps : auto.nextSteps],
  ];
  let r = base + 2;
  for (const [heading, items] of lists) {
    r = band(ws, S, r, 4, heading);
    for (const text of items) {
      ws.mergeCells(r, 2, r, 4);
      const c = ws.getCell(r, 2);
      c.value = text;
      c.font = { name: body.font, size: body.size, color: { argb: C.black } };
      c.alignment = { horizontal: "left", vertical: "middle", wrapText: true };
      for (let col = 2; col <= 4; col++) ws.getCell(r, col).border = box;
      ws.getRow(r).height = Math.max(2, Math.ceil(text.length / 105)) * 16 + 14;
      r++;
    }
    r++;
  }
  if (generated) note(ws, S, r, 4, "These points were generated from the month's numbers as a starting draft; edit or replace them before sending.");
}

function buildWorkbook(d: ClientReportData): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Digital Mojo";
  wb.title = `${d.clientName} — Monthly Performance Report`;
  wb.company = "Digital Mojo";
  wb.created = new Date();
  addLogos(wb, d.branding);
  const R = summarySheet(wb, d);
  metaSheet(wb, d, R);
  googleSheet(wb, d, R);
  qualitySheet(wb, d, R);
  analysisSheet(wb, d);
  return wb;
}

export async function buildClientReport(d: ClientReportData): Promise<ArrayBuffer> {
  return (await buildWorkbook(d).xlsx.writeBuffer()) as ArrayBuffer;
}

/** The file plus an HTML rendering of every tab, for reading it without a spreadsheet app. */
export async function buildClientReportWithPreview(d: ClientReportData) {
  const wb = buildWorkbook(d);
  const { renderWorkbookPreview } = await import("./reportPreview");
  return { buffer: (await wb.xlsx.writeBuffer()) as ArrayBuffer, preview: renderWorkbookPreview(wb) };
}

export const reportFileName = (clientName: string, monthLabel: string) =>
  `${clientName.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "")}_Monthly_Report_${monthLabel}.xlsx`;
