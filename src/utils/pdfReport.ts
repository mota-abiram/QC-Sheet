// ============================================================
// Client monthly performance report (PDF)
// ============================================================
// Pure layout: takes the month's numbers and returns a jsPDF document. The
// caller fetches the data, fonts and logos (see DownloadReportButton).
//
// Layout follows the usual agency-report shape: header with both logos and
// the period, an executive summary of KPI cards with targets and pace, plain
// language highlights, budget split by platform, daily charts, then detail
// tables. One accent colour; status colours only for status.
// ============================================================

import jsPDF from "jspdf";
import autoTable, { type CellHookData } from "jspdf-autotable";
import type { GoogleCampaign, MetaCampaign } from "./clientReport";
import { wilson } from "./wilson";

type Side<T> = T | { error: string } | null;
const hasData = <T extends object>(s: Side<T>): s is T => !!s && !("error" in s);

export interface PdfReportInput {
  clientName: string;
  month: number; // 1–12
  year: number;
  /** "Now", for pace and the prepared-on date. */
  today: Date;
  sections: string[]; // summary | channels | quality | analysis | daily | weekly | activities | scope | gbp | meta | google
  scope: {
    totalScope: number;
    googleBudget: number;
    metaBudget: number;
    leadsTarget: number;
    cplTarget: number;
    siteVisitTarget: number;
    costPerSvTarget: number;
    positiveTarget: number;
  } | null;
  daily: { date: string; googleSpend: number; googleLeads: number; metaSpend: number; metaLeads: number }[];
  weekly: {
    weekNumber: number;
    siteVisits: number | null;
    quality: number | null;
    seo: number | null;
    engagement: number | null;
    cpm: number | null;
    notes: string | null;
  }[];
  activities: { name: string; target: number; entries: { date: string; count: number }[] }[];
  /** Project details shown under the title. */
  client?: { location?: string | null; configuration?: string | null };
  /** Positive leads per channel from weekly meetings; null when none were entered. */
  positive?: { meta: number | null; google: number | null };
  /** Site visits entered for the month as a whole; overrides the weekly sum. */
  siteVisitsOverride?: number | null;
  /** Ad accounts and campaign-level numbers (the campaign-report function). */
  google?: Side<{ accountId: string; accountName: string; currency: string; campaigns: GoogleCampaign[] }>;
  meta?: Side<{ accountId: string; accountName: string; businessName: string; currency: string; campaigns: MetaCampaign[] }>;
  /** Google Business Profile for the client's location. */
  gbp?: Side<GbpData>;
  /** Written by the account manager in the download dialog; generated when empty. */
  analysis?: { takeaways: string[]; nextSteps: string[] };
}

export interface PdfAssets {
  /** Base64 TTF data. Without them the report falls back to Helvetica and "Rs". */
  fonts?: { regular: string; semibold: string; bold: string; display: string };
  agencyLogo?: string; // data URL
  clientLogo?: string; // data URL
}

/** Google Business Profile numbers for the period (the campaign-report function). */
export interface GbpTotals {
  searchMobile: number;
  searchDesktop: number;
  mapsMobile: number;
  mapsDesktop: number;
  calls: number;
  website: number;
  directions: number;
  conversations: number;
  bookings: number;
}
export interface GbpData {
  locationId: string;
  title: string;
  address: string | null;
  mapsUri: string | null;
  daily: ({ date: string } & GbpTotals)[];
  /** The same days of the previous month, for comparison. */
  previous: ({ startDate: string; endDate: string } & GbpTotals) | null;
  /** Monthly search terms; null until Google publishes them after the month ends. */
  keywords: { keyword: string; impressions: number | null; threshold: number | null }[] | null;
  reviews:
    | { averageRating: number | null; totalCount: number; inPeriod: { rating: number; date: string; comment: string | null; replied: boolean }[] }
    | { error: string };
}

type RGB = [number, number, number];
const C = {
  ink: [24, 24, 27] as RGB,
  body: [63, 63, 70] as RGB,
  muted: [113, 113, 122] as RGB,
  faint: [161, 161, 170] as RGB,
  line: [228, 228, 231] as RGB,
  soft: [250, 249, 246] as RGB,
  track: [237, 236, 232] as RGB,
  gold: [183, 121, 11] as RGB,
  goldBright: [251, 191, 36] as RGB,
  goldTint: [254, 247, 224] as RGB,
  google: [26, 115, 232] as RGB,
  meta: [193, 53, 132] as RGB,
  good: [22, 128, 61] as RGB,
  goodTint: [220, 252, 231] as RGB,
  warn: [180, 83, 9] as RGB,
  warnTint: [254, 243, 199] as RGB,
  bad: [185, 28, 28] as RGB,
  badTint: [254, 226, 226] as RGB,
  neutralTint: [244, 244, 245] as RGB,
};
type Tone = "good" | "warn" | "bad" | "neutral";
const TONE: Record<Tone, { fg: RGB; bg: RGB }> = {
  good: { fg: C.good, bg: C.goodTint },
  warn: { fg: C.warn, bg: C.warnTint },
  bad: { fg: C.bad, bg: C.badTint },
  neutral: { fg: C.muted, bg: C.neutralTint },
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const parseDate = (s: string) => {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
};

/** Weeks of the month as the app counts them: 7-day blocks from the 1st. */
const weeksOf = (month: number, year: number) => {
  const dim = new Date(year, month, 0).getDate();
  const out: { n: number; from: number; to: number }[] = [];
  for (let d = 1, n = 1; d <= dim; d += 7, n++) out.push({ n, from: d, to: Math.min(d + 6, dim) });
  return out;
};
/** A week's share of a monthly target, split by its days; the weeks sum to the month. */
const shareOf = (monthly: number, from: number, to: number, dim: number) =>
  Math.round((monthly * to) / dim) - Math.round((monthly * (from - 1)) / dim);

export function buildPdfReport(input: PdfReportInput, assets: PdfAssets = {}): jsPDF {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  // Page size changes on landscape pages (the campaign tables)
  let W = doc.internal.pageSize.getWidth();
  let H = doc.internal.pageSize.getHeight();
  const M = 14; // page margin
  let CW = W - 2 * M; // content width

  // ── Fonts ──────────────────────────────────────────────────────────────
  const hasFonts = !!assets.fonts;
  if (assets.fonts) {
    const f = assets.fonts;
    doc.addFileToVFS("Inter-Regular.ttf", f.regular);
    doc.addFont("Inter-Regular.ttf", "Inter", "normal");
    doc.addFileToVFS("Inter-Bold.ttf", f.bold);
    doc.addFont("Inter-Bold.ttf", "Inter", "bold");
    doc.addFileToVFS("Inter-SemiBold.ttf", f.semibold);
    doc.addFont("Inter-SemiBold.ttf", "InterSemi", "normal");
    doc.addFileToVFS("SpaceGrotesk-Bold.ttf", f.display);
    doc.addFont("SpaceGrotesk-Bold.ttf", "Display", "normal");
  }
  const font = (kind: "regular" | "semibold" | "bold" | "display") => {
    if (!hasFonts) doc.setFont("helvetica", kind === "regular" ? "normal" : "bold");
    else if (kind === "regular") doc.setFont("Inter", "normal");
    else if (kind === "bold") doc.setFont("Inter", "bold");
    else if (kind === "semibold") doc.setFont("InterSemi", "normal");
    else doc.setFont("Display", "normal");
  };
  const TABLE_FONT = hasFonts ? "Inter" : "helvetica";
  const R = hasFonts ? "₹" : "Rs ";
  const inr = (v: number) => `${R}${Math.round(v).toLocaleString("en-IN")}`;
  const num = (v: number) => Math.round(v).toLocaleString("en-IN");
  const pct = (v: number, dp = 0) => `${v.toFixed(dp)}%`;
  const text = (s: string, x: number, y: number, o: { size: number; color?: RGB; kind?: "regular" | "semibold" | "bold" | "display"; align?: "left" | "right" | "center"; maxWidth?: number; charSpace?: number }) => {
    font(o.kind ?? "regular");
    doc.setFontSize(o.size);
    doc.setTextColor(...(o.color ?? C.ink));
    doc.text(s, x, y, { align: o.align, maxWidth: o.maxWidth, charSpace: o.charSpace });
  };
  const label = (s: string, x: number, y: number, color: RGB = C.muted, align?: "left" | "right") =>
    text(s.toUpperCase(), x, y, { size: 6.5, kind: "semibold", color, charSpace: 0.35, align });

  // ── The month's numbers ────────────────────────────────────────────────
  const { month, year, today, scope } = input;
  const dim = new Date(year, month, 0).getDate();
  const isCurrent = today.getMonth() + 1 === month && today.getFullYear() === year;
  const isFuture = new Date(year, month - 1, 1) > today;
  const days = [...input.daily].sort((a, b) => a.date.localeCompare(b.date));
  const active = days.filter((d) => d.googleSpend || d.metaSpend || d.googleLeads || d.metaLeads);
  const lastDay = active.length ? parseDate(active[active.length - 1].date).getDate() : 0;
  const elapsed = isFuture ? 0 : isCurrent ? lastDay || Math.max(0, today.getDate() - 1) : dim;
  const expected = dim ? (elapsed / dim) * 100 : 0; // % of the month gone
  const sum = (f: (d: (typeof days)[number]) => number) => days.reduce((t, d) => t + (f(d) || 0), 0);
  const gSpend = sum((d) => d.googleSpend);
  const mSpend = sum((d) => d.metaSpend);
  const gLeads = sum((d) => d.googleLeads);
  const mLeads = sum((d) => d.metaLeads);
  const spend = gSpend + mSpend;
  const leads = gLeads + mLeads;
  const cpl = leads ? spend / leads : null;
  const budget = scope?.totalScope || 0;
  const leadsTarget = scope?.leadsTarget || 0;
  // CPL target: as set, else what the budget and leads target imply
  const cplTarget = scope?.cplTarget || (budget && leadsTarget ? budget / leadsTarget : 0);
  const cplImplied = !scope?.cplTarget && !!cplTarget;
  const weeks = weeksOf(month, year);
  const meetingFor = (n: number) => input.weekly.find((w) => w.weekNumber === n);
  const weekNums = weeks.map((w) => {
    const ds = days.filter((d) => {
      const day = parseDate(d.date).getDate();
      return day >= w.from && day <= w.to;
    });
    const s = ds.reduce((t, d) => t + d.googleSpend + d.metaSpend, 0);
    const l = ds.reduce((t, d) => t + d.googleLeads + d.metaLeads, 0);
    return { ...w, spend: s, leads: l, started: !isFuture && (!isCurrent || w.from <= Math.max(elapsed, today.getDate())), m: meetingFor(w.n) };
  });
  const siteVisits = input.siteVisitsOverride ?? input.weekly.reduce((t, w) => t + (w.siteVisits || 0), 0);
  const svSpend = weekNums.filter((w) => (w.m?.siteVisits || 0) > 0).reduce((t, w) => t + w.spend, 0);
  // A month-level site-visit count covers all spend; weekly counts only the weeks that recorded visits
  const costPerSv = !siteVisits ? null : input.siteVisitsOverride != null ? spend / siteVisits : svSpend ? svSpend / siteVisits : null;
  const posTotal = input.positive && (input.positive.meta !== null || input.positive.google !== null) ? (input.positive.meta ?? 0) + (input.positive.google ?? 0) : null;
  const q = weekNums.reduce(
    (a, w) => (w.m?.quality != null && w.leads > 0 ? { pos: a.pos + (w.m.quality * w.leads) / 100, l: a.l + w.leads } : a),
    { pos: 0, l: 0 },
  );
  const quality = posTotal !== null && leads > 0 ? (posTotal / leads) * 100 : q.l ? (q.pos / q.l) * 100 : null;
  const daysLeft = dim - elapsed;

  // Status of a count goal against the share of the month gone
  const paceStatus = (actualPct: number): { label: string; tone: Tone } => {
    if (actualPct >= 100) return { label: "Target met", tone: "good" };
    if (isFuture) return { label: "Not started", tone: "neutral" };
    if (!isCurrent) return { label: "Missed", tone: "bad" };
    if (expected <= 0) return { label: "Just started", tone: "neutral" };
    return actualPct >= expected
      ? { label: "On pace", tone: "good" }
      : actualPct >= expected * 0.85
        ? { label: "Slightly behind", tone: "warn" }
        : { label: "Behind pace", tone: "bad" };
  };
  const costStatus = (v: number | null, t: number): { label: string; tone: Tone } =>
    v === null ? { label: "No data", tone: "neutral" } : !t ? { label: "No target", tone: "neutral" } : v <= t ? { label: "Under target", tone: "good" } : v <= t * 1.15 ? { label: "Slightly over", tone: "warn" } : { label: "Over target", tone: "bad" };

  // ── Drawing helpers ────────────────────────────────────────────────────
  const chip = (s: string, tone: Tone, xRight: number, yTop: number) => {
    font("semibold");
    doc.setFontSize(6.3);
    const w = doc.getTextWidth(s) + 4;
    doc.setFillColor(...TONE[tone].bg);
    doc.roundedRect(xRight - w, yTop, w, 4.2, 2.1, 2.1, "F");
    doc.setTextColor(...TONE[tone].fg);
    doc.text(s, xRight - w / 2, yTop + 2.95, { align: "center" });
  };
  const bar = (x: number, y: number, w: number, valuePct: number, color: RGB, tickPct?: number | null) => {
    doc.setFillColor(...C.track);
    doc.roundedRect(x, y, w, 1.6, 0.8, 0.8, "F");
    const fw = Math.max(0, Math.min(100, valuePct)) / 100 * w;
    if (fw > 0.4) {
      doc.setFillColor(...color);
      doc.roundedRect(x, y, Math.max(fw, 1.6), 1.6, 0.8, 0.8, "F");
    }
    if (tickPct !== null && tickPct !== undefined && tickPct > 0 && tickPct < 100) {
      doc.setFillColor(...C.ink);
      doc.rect(x + (tickPct / 100) * w - 0.2, y - 0.9, 0.4, 3.4, "F");
    }
  };

  let y = 0;
  const newPage = (orientation: "portrait" | "landscape" = "portrait") => {
    doc.addPage("a4", orientation);
    W = doc.internal.pageSize.getWidth();
    H = doc.internal.pageSize.getHeight();
    CW = W - 2 * M;
    // Running header on continuation pages
    text(input.clientName, M, 11, { size: 8, kind: "semibold", color: C.body });
    text(`Monthly Performance Report · ${MONTHS[month - 1]} ${year}`, W - M, 11, { size: 8, color: C.muted, align: "right" });
    doc.setDrawColor(...C.line);
    doc.setLineWidth(0.2);
    doc.line(M, 14, W - M, 14);
    y = 22;
  };
  const ensure = (h: number) => {
    if (y + h > H - 18) newPage();
  };
  const section = (title: string, caption?: string, need = 30) => {
    ensure(need);
    doc.setFillColor(...C.gold);
    doc.rect(M, y - 3.6, 1.1, 4.6, "F");
    text(title, M + 3.5, y, { size: 11.5, kind: "display" });
    if (caption) text(caption, W - M, y, { size: 7.5, color: C.muted, align: "right" });
    y += 5;
  };

  // ── Header ─────────────────────────────────────────────────────────────
  doc.setFillColor(...C.goldBright);
  doc.rect(0, 0, W, 2.2, "F");
  let logoRight = W - M;
  if (assets.agencyLogo) {
    try {
      // The agency mark sits in a padded 544×392 canvas
      doc.addImage(assets.agencyLogo, "PNG", W - M - 30, 4, 30, 21.6);
      logoRight = W - M - 32;
    } catch {
      /* logo is optional */
    }
  }
  let titleX = M;
  if (assets.clientLogo) {
    try {
      const p = doc.getImageProperties(assets.clientLogo);
      const h = 13;
      const w = Math.min(40, (p.width / p.height) * h);
      doc.addImage(assets.clientLogo, M, 9, w, h);
      titleX = M;
      y = 9 + h + 6;
    } catch {
      y = 12;
    }
  } else y = 12;
  label("Monthly performance report", titleX, y + 2, C.gold);
  text(input.clientName, titleX, y + 11, { size: 20, kind: "display", maxWidth: logoRight - titleX });
  const periodTxt = isCurrent
    ? `${MONTHS[month - 1]} ${year} · month to date, 1–${elapsed} ${MONTHS[month - 1].slice(0, 3)} (${elapsed} of ${dim} days)`
    : `${MONTHS[month - 1]} ${year} · full month`;
  text(periodTxt, titleX, y + 17.5, { size: 8.5, color: C.body });
  text(`Prepared ${today.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}`, W - M, y + 17.5, { size: 7.5, color: C.muted, align: "right" });
  y += 22;
  // Project and ad-account details, as on the sheet's summary tab
  const fmtGoogleId = (id: string) => (/^\d{10}$/.test(id) ? `${id.slice(0, 3)}-${id.slice(3, 6)}-${id.slice(6)}` : id);
  const details: [string, string][] = [];
  if (input.client?.location) details.push(["Location", input.client.location]);
  if (input.client?.configuration) details.push(["Configuration", input.client.configuration]);
  if (input.meta && hasData(input.meta))
    details.push(["Meta business account", `${input.meta.businessName ? `${input.meta.businessName} · ` : ""}${input.meta.accountName} (act_${input.meta.accountId.replace(/^act_/, "")})`]);
  if (input.google && hasData(input.google)) details.push(["Google Ads account", `${input.google.accountName} (${fmtGoogleId(input.google.accountId)})`]);
  if (details.length) {
    doc.setDrawColor(...C.line);
    doc.setLineWidth(0.25);
    doc.line(M, y, W - M, y);
    const colW = CW / details.length;
    let rowH = 0;
    details.forEach(([k, v], i) => {
      label(k, M + i * colW, y + 5.5);
      font("regular");
      doc.setFontSize(7.8);
      const lines = doc.splitTextToSize(v, colW - 4) as string[];
      text(lines.join("\n"), M + i * colW, y + 9.6, { size: 7.8, color: C.ink });
      rowH = Math.max(rowH, 9.6 + (lines.length - 1) * 3.4);
    });
    y += rowH + 4;
  }
  doc.setDrawColor(...C.line);
  doc.setLineWidth(0.25);
  doc.line(M, y, W - M, y);
  y += 8;

  // ── Executive summary ──────────────────────────────────────────────────
  if (input.sections.includes("summary")) {
    section("Executive summary", isCurrent ? `${Math.round(expected)}% of the month gone · tick marks where it should be by now` : undefined, 80);
    y += 1;
    type Card = { label: string; value: string; of: string; status: { label: string; tone: Tone }; pct: number | null; tick: number | null; color: RGB; note: string };
    const spendPct = budget ? (spend / budget) * 100 : 0;
    const spendStatus: { label: string; tone: Tone } = !budget
      ? { label: "No budget", tone: "neutral" }
      : spendPct > 100
        ? { label: "Over budget", tone: "bad" }
        : isCurrent && spendPct > expected * 1.1
          ? { label: "Spending fast", tone: "warn" }
          : isCurrent && spendPct < expected * 0.85
            ? { label: "Underspending", tone: "warn" }
            : { label: "On budget", tone: "good" };
    const leadsPct = leadsTarget ? (leads / leadsTarget) * 100 : 0;
    const svTarget = scope?.siteVisitTarget || 0;
    const svPct = svTarget ? (siteVisits / svTarget) * 100 : 0;
    const qTarget = scope?.positiveTarget || 0;
    const need = (actual: number, target: number) => {
      const gap = Math.max(0, Math.ceil(target - actual));
      if (!gap) return `${num(actual - target)} over target`;
      if (!isCurrent) return `Short by ${num(gap)}`;
      return daysLeft > 0 ? `Need ${num(gap)} more · ~${num(Math.ceil(gap / daysLeft))} a day` : `Need ${num(gap)} more`;
    };
    const cards: Card[] = [
      {
        label: "Ad spend",
        value: inr(spend),
        of: budget ? `of ${inr(budget)} budget` : "No budget set",
        status: spendStatus,
        pct: budget ? spendPct : null,
        tick: isCurrent ? expected : null,
        color: spendPct > 100 ? C.bad : C.gold,
        note: budget ? (spend <= budget ? `${inr(budget - spend)} left${isCurrent && daysLeft ? ` · ~${inr((budget - spend) / daysLeft)} a day` : ""}` : `${inr(spend - budget)} over`) : "",
      },
      {
        label: "Leads",
        value: num(leads),
        of: leadsTarget ? `of ${num(leadsTarget)} target` : "No target set",
        status: leadsTarget ? paceStatus(leadsPct) : { label: "No target", tone: "neutral" },
        pct: leadsTarget ? leadsPct : null,
        tick: isCurrent ? expected : null,
        color: TONE[leadsTarget ? paceStatus(leadsPct).tone : "neutral"].fg,
        note: leadsTarget ? need(leads, leadsTarget) : `${num(gLeads)} Google · ${num(mLeads)} Meta`,
      },
      {
        label: "Cost per lead",
        value: cpl !== null ? inr(cpl) : "—",
        of: cplTarget ? `target ${inr(cplTarget)}${cplImplied ? " (budget ÷ leads target)" : ""}` : "No target set",
        status: costStatus(cpl, cplTarget),
        pct: null,
        tick: null,
        color: C.gold,
        note: cpl !== null && cplTarget ? `${Math.abs(Math.round(((cpl - cplTarget) / cplTarget) * 100))}% ${cpl <= cplTarget ? "below" : "above"} target` : "",
      },
      {
        label: "Site visits",
        value: num(siteVisits),
        of: svTarget ? `of ${num(svTarget)} target` : "No target set",
        status: svTarget ? paceStatus(svPct) : { label: "No target", tone: "neutral" },
        pct: svTarget ? svPct : null,
        tick: isCurrent ? expected : null,
        color: TONE[svTarget ? paceStatus(svPct).tone : "neutral"].fg,
        note: svTarget ? need(siteVisits, svTarget) : "From weekly meetings",
      },
      {
        label: "Cost per site visit",
        value: costPerSv !== null ? inr(costPerSv) : "—",
        of: scope?.costPerSvTarget ? `target ${inr(scope.costPerSvTarget)}` : "No target set",
        status: costStatus(costPerSv, scope?.costPerSvTarget || 0),
        pct: null,
        tick: null,
        color: C.gold,
        note: costPerSv === null ? "No site visits entered yet" : "Spend ÷ site visits",
      },
      {
        label: "Lead quality",
        value: quality !== null ? pct(quality, 1) : "—",
        of: qTarget ? `target ${qTarget}% positive` : "Positive leads ÷ leads",
        status:
          quality === null
            ? { label: "Not entered", tone: "neutral" }
            : !qTarget
              ? { label: "No target", tone: "neutral" }
              : quality >= qTarget
                ? { label: "On target", tone: "good" }
                : quality >= qTarget - 5
                  ? { label: "Slightly under", tone: "warn" }
                  : { label: "Under target", tone: "bad" },
        pct: quality,
        tick: qTarget || null,
        color: quality !== null && qTarget ? TONE[quality >= qTarget ? "good" : quality >= qTarget - 5 ? "warn" : "bad"].fg : C.gold,
        note: posTotal !== null && leads > 0 ? `${num(posTotal)} positive of ${num(leads)} leads` : quality !== null ? `From ${input.weekly.filter((w) => w.quality != null).length} weekly meeting(s)` : "Add positive leads in weekly meetings",
      },
    ];
    const gap = 4;
    const cw = (CW - 2 * gap) / 3;
    const ch = 29;
    cards.forEach((c, i) => {
      const cx = M + (i % 3) * (cw + gap);
      const cy = y + Math.floor(i / 3) * (ch + gap);
      doc.setFillColor(...C.soft);
      doc.setDrawColor(...C.line);
      doc.setLineWidth(0.2);
      doc.roundedRect(cx, cy, cw, ch, 2.2, 2.2, "FD");
      label(c.label, cx + 4, cy + 6);
      chip(c.status.label, c.status.tone, cx + cw - 3.5, cy + 3.2);
      text(c.value, cx + 4, cy + 14.5, { size: 15, kind: "display" });
      text(c.of, cx + 4, cy + 19, { size: 6.8, color: C.muted, maxWidth: cw - 8 });
      if (c.pct !== null) bar(cx + 4, cy + 21.6, cw - 8, c.pct, c.color, c.tick);
      if (c.note) text(c.note, cx + 4, cy + 26.4, { size: 6.6, color: C.body, maxWidth: cw - 8 });
    });
    y += 2 * ch + gap + 8;

    // ── Highlights ───────────────────────────────────────────────────────
    const bullets: string[] = [];
    if (leadsTarget) {
      const st = paceStatus(leadsPct);
      bullets.push(
        isCurrent
          ? `${num(leads)} leads so far, ${Math.round(leadsPct)}% of the ${num(leadsTarget)} target with ${Math.round(expected)}% of the month gone — ${st.label.toLowerCase()}.${leads < leadsTarget && daysLeft ? ` About ${num(Math.ceil((leadsTarget - leads) / daysLeft))} leads a day are needed to finish on target.` : ""}`
          : `${num(leads)} leads against a target of ${num(leadsTarget)} (${Math.round(leadsPct)}%).`,
      );
    }
    if (cpl !== null && cplTarget)
      bullets.push(`Cost per lead is ${inr(cpl)}, ${Math.abs(Math.round(((cpl - cplTarget) / cplTarget) * 100))}% ${cpl <= cplTarget ? "below" : "above"} the ${inr(cplTarget)} target.`);
    if (gLeads + mLeads > 0 && gSpend + mSpend > 0) {
      const gc = gLeads ? gSpend / gLeads : null;
      const mc = mLeads ? mSpend / mLeads : null;
      const parts = [
        gSpend ? `Google Ads: ${num(gLeads)} leads at ${gc !== null ? inr(gc) : "—"} each (${inr(gSpend)} spent)` : null,
        mSpend ? `Meta Ads: ${num(mLeads)} leads at ${mc !== null ? inr(mc) : "—"} each (${inr(mSpend)} spent)` : null,
      ].filter(Boolean);
      if (parts.length) bullets.push(`${parts.join("; ")}.`);
    }
    if (budget)
      bullets.push(
        `${inr(spend)} spent, ${pct(spendPct, 1)} of the ${inr(budget)} budget${isCurrent ? `; ${inr(Math.max(0, budget - spend))} remains for the last ${daysLeft} day${daysLeft === 1 ? "" : "s"}` : ""}.`,
      );
    if (svTarget || siteVisits)
      bullets.push(`${num(siteVisits)} site visit${siteVisits === 1 ? "" : "s"}${svTarget ? ` against a target of ${num(svTarget)}` : ""}${costPerSv !== null ? `, at ${inr(costPerSv)} each` : ""}.`);
    if (bullets.length) {
      font("regular");
      doc.setFontSize(8.3);
      const lines = bullets.map((b) => doc.splitTextToSize(b, CW - 14) as string[]);
      const bh = 10 + lines.reduce((t, l) => t + l.length * 3.9 + 1.6, 0);
      ensure(bh + 6);
      doc.setFillColor(...C.goldTint);
      doc.roundedRect(M, y, CW, bh, 2.2, 2.2, "F");
      doc.setFillColor(...C.gold);
      doc.rect(M, y + 2.2, 1.1, bh - 4.4, "F");
      label("Highlights", M + 5, y + 6, C.gold);
      let by = y + 11.2;
      lines.forEach((l) => {
        doc.setFillColor(...C.gold);
        doc.circle(M + 6, by - 1.1, 0.55, "F");
        text(l.join("\n"), M + 9, by, { size: 8.3, color: C.body });
        by += l.length * 3.9 + 1.6;
      });
      y += bh + 9;
    }

    // ── Budget by platform ───────────────────────────────────────────────
    section("Budget and results by platform", undefined, 40);
    const rows = [
      { name: "Google Ads", color: C.google, budget: scope?.googleBudget || 0, spend: gSpend, leads: gLeads },
      { name: "Meta Ads", color: C.meta, budget: scope?.metaBudget || 0, spend: mSpend, leads: mLeads },
    ];
    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M },
      head: [["Platform", "Budget", "Spent", "Budget used", "Leads", "Share of leads", "Cost per lead"]],
      body: [
        ...rows.map((r) => [
          r.name,
          r.budget ? inr(r.budget) : "—",
          inr(r.spend),
          r.budget ? pct((r.spend / r.budget) * 100, 1) : "—",
          num(r.leads),
          leads ? pct((r.leads / leads) * 100) : "—",
          r.leads ? inr(r.spend / r.leads) : "—",
        ]),
      ],
      foot: [["Total", budget ? inr(budget) : "—", inr(spend), budget ? pct((spend / budget) * 100, 1) : "—", num(leads), leads ? "100%" : "—", cpl !== null ? inr(cpl) : "—"]],
      theme: "plain",
      styles: { font: TABLE_FONT, fontSize: 8, cellPadding: { top: 2.4, bottom: 2.4, left: 2.5, right: 2.5 }, textColor: C.body, lineColor: C.line },
      headStyles: { fontStyle: "bold", textColor: C.muted, fontSize: 6.8, fillColor: C.soft },
      footStyles: { fontStyle: "bold", textColor: C.ink, fillColor: C.goldTint },
      columnStyles: { 0: { cellWidth: 34, fontStyle: "bold", textColor: C.ink }, 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right", cellWidth: 34 }, 4: { halign: "right" }, 5: { halign: "right" }, 6: { halign: "right" } },
      didParseCell: (d) => {
        if (d.column.index > 0) d.cell.styles.halign = "right";
        if (d.section === "body" && d.column.index === 0) d.cell.styles.cellPadding = { top: 2.4, bottom: 2.4, left: 6, right: 2.5 };
        if (d.section === "body" && d.column.index === 3) d.cell.styles.cellPadding = { top: 2.4, bottom: 2.4, left: 16, right: 2.5 };
      },
      didDrawCell: (d: CellHookData) => {
        if (d.section === "body") {
          doc.setDrawColor(...C.line);
          doc.setLineWidth(0.2);
          doc.line(d.cell.x, d.cell.y + d.cell.height, d.cell.x + d.cell.width, d.cell.y + d.cell.height);
          const r = rows[d.row.index];
          if (d.column.index === 0) {
            doc.setFillColor(...r.color);
            doc.circle(d.cell.x + 3.2, d.cell.y + d.cell.height / 2, 1.1, "F");
          }
          if (d.column.index === 3 && r.budget) bar(d.cell.x + 2.5, d.cell.y + d.cell.height / 2 - 0.8, 12, (r.spend / r.budget) * 100, r.color, isCurrent ? expected : null);
        }
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;

    // ── Daily charts ─────────────────────────────────────────────────────
    if (active.length) {
      section("Daily trend", undefined, 62);
      const chartW = (CW - 6) / 2;
      const chart = (x0: number, title: string, get: (d: (typeof days)[number]) => [number, number], fmt: (v: number) => string) => {
        const top = y;
        const h = 40;
        label(title, x0, top + 1);
        // legend
        let lx = x0 + chartW;
        [["Meta Ads", C.meta], ["Google Ads", C.google]].forEach(([n, col]) => {
          font("regular");
          doc.setFontSize(6.5);
          const tw = doc.getTextWidth(n as string);
          lx -= tw;
          text(n as string, lx, top + 1, { size: 6.5, color: C.muted });
          lx -= 3.2;
          doc.setFillColor(...(col as RGB));
          doc.roundedRect(lx, top - 1.2, 2.2, 2.2, 0.5, 0.5, "F");
          lx -= 4;
        });
        const byDay: [number, number][] = Array.from({ length: dim }, (_, i) => {
          const d = days.find((r) => parseDate(r.date).getDate() === i + 1);
          return d ? get(d) : [0, 0];
        });
        const maxV = Math.max(1, ...byDay.map(([a, b]) => a + b));
        // a tidy axis max
        const mag = Math.pow(10, Math.floor(Math.log10(maxV)));
        const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s * 4 >= maxV) ?? mag * 10;
        const axisMax = step * 4;
        const plotX = x0 + 13;
        const plotW = chartW - 13;
        const plotY = top + 5;
        const plotH = h - 9;
        for (let i = 0; i <= 4; i++) {
          const gy = plotY + plotH - (i / 4) * plotH;
          doc.setDrawColor(...C.line);
          doc.setLineWidth(0.15);
          doc.line(plotX, gy, plotX + plotW, gy);
          text(fmt(step * i), plotX - 1.5, gy + 1, { size: 5.8, color: C.faint, align: "right" });
        }
        const slot = plotW / dim;
        const bw = slot * 0.62;
        byDay.forEach(([g, mv], i) => {
          const bx = plotX + i * slot + (slot - bw) / 2;
          const gh = (g / axisMax) * plotH;
          const mh = (mv / axisMax) * plotH;
          const base = plotY + plotH;
          if (gh > 0) {
            doc.setFillColor(...C.google);
            doc.rect(bx, base - gh, bw, gh, "F");
          }
          if (mh > 0) {
            doc.setFillColor(...C.meta);
            doc.rect(bx, base - gh - mh - (gh > 0 ? 0.35 : 0), bw, mh, "F");
          }
          if ((i + 1) % 5 === 0 || i === 0) text(String(i + 1), bx + bw / 2, base + 3.2, { size: 5.8, color: C.faint, align: "center" });
        });
        return top + h;
      };
      const compact = (v: number) => (v >= 1e5 ? `${R}${(v / 1e5).toFixed(v >= 1e6 ? 0 : 1)}L` : v >= 1e3 ? `${R}${Math.round(v / 1e3)}k` : `${R}${Math.round(v)}`);
      chart(M, "Leads per day", (d) => [d.googleLeads, d.metaLeads], (v) => num(v));
      const end = chart(M + chartW + 6, "Spend per day", (d) => [d.googleSpend, d.metaSpend], compact);
      y = end + 8;
    }
  }

  // ── Shared numbers for the sheet-style sections ───────────────────────
  const finalY = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  const div = (a: number, b: number) => (b > 0 ? a / b : null);
  const pm = input.positive?.meta ?? null;
  const pg = input.positive?.google ?? null;
  const pAll = pm === null && pg === null ? null : (pm ?? 0) + (pg ?? 0);
  const fmtOr = (v: number | null | undefined, f: (n: number) => string) => (v === null || v === undefined || !isFinite(v) ? "—" : f(v));
  const pct1 = (v: number) => `${(v * 100).toFixed(1)}%`;
  const humanize = (t: string) =>
    t
      .toLowerCase()
      .split("_")
      .filter(Boolean)
      .map((w) => w[0].toUpperCase() + w.slice(1))
      .join(" ");
  const META_RESULT: Record<string, string> = {
    OUTCOME_LEADS: "Leads",
    LEAD_GENERATION: "Leads",
    OUTCOME_TRAFFIC: "Traffic",
    LINK_CLICKS: "Link clicks",
    OUTCOME_AWARENESS: "Awareness",
    OUTCOME_ENGAGEMENT: "Engagement",
    OUTCOME_SALES: "Sales",
    CONVERSIONS: "Conversions",
  };
  const daysInPeriod = Math.max(1, elapsed || dim);
  const metaData = input.meta && hasData(input.meta) ? input.meta : null;
  const googleData = input.google && hasData(input.google) ? input.google : null;
  const metaTot = metaData?.campaigns.reduce(
    (t, c) => ({ budget: t.budget + c.dailyBudget, spend: t.spend + c.spend, imp: t.imp + c.impressions, clicks: t.clicks + c.linkClicks, leads: t.leads + c.leads }),
    { budget: 0, spend: 0, imp: 0, clicks: 0, leads: 0 },
  );
  const gTot = googleData?.campaigns.reduce(
    (t, c) => ({ budget: t.budget + c.dailyBudget, cost: t.cost + c.cost, imp: t.imp + c.impressions, clicks: t.clicks + c.clicks, conv: t.conv + c.conversions, inv: t.inv + c.invalidClicks }),
    { budget: 0, cost: 0, imp: 0, clicks: 0, conv: 0, inv: 0 },
  );
  const acctCpa = gTot ? div(gTot.cost, gTot.conv) : null;
  const plainTable = {
    theme: "plain" as const,
    styles: { font: TABLE_FONT, fontSize: 7.8, cellPadding: { top: 2.2, bottom: 2.2, left: 2.4, right: 2.4 }, textColor: C.body, valign: "middle" as const },
    headStyles: { fontStyle: "bold" as const, fontSize: 6.6, textColor: C.muted, fillColor: C.soft },
    footStyles: { fontStyle: "bold" as const, textColor: C.ink, fillColor: C.goldTint },
  };
  const rowRule = (d: CellHookData) => {
    if (d.section !== "body") return;
    doc.setDrawColor(...C.line);
    doc.setLineWidth(0.2);
    doc.line(d.cell.x, d.cell.y + d.cell.height, d.cell.x + d.cell.width, d.cell.y + d.cell.height);
  };
  const note = (s: string) => {
    font("regular");
    doc.setFontSize(7);
    const lines = doc.splitTextToSize(s, CW) as string[];
    ensure(lines.length * 3.2 + 2);
    text(lines.join("\n"), M, y, { size: 7, color: C.muted });
    y += lines.length * 3.2 + 1.5;
  };

  // ── Channel summary (sheet: Overall Monthly Summary) ──────────────────
  if (input.sections.includes("channels")) {
    section("Channel summary", "Meta Ads, Google Ads and combined", 70);
    const rows: [string, number | null, number | null, number | null, (n: number) => string][] = [
      ["Amount spent", mSpend, gSpend, spend, inr],
      ["Leads", mLeads, gLeads, leads, num],
      ["Cost per lead", div(mSpend, mLeads), div(gSpend, gLeads), div(spend, leads), inr],
      ["Positive leads", pm, pg, pAll, num],
      ["Positive rate", pm !== null ? div(pm, mLeads) : null, pg !== null ? div(pg, gLeads) : null, pAll !== null ? div(pAll, leads) : null, pct1],
      ["Cost per positive lead", pm ? div(mSpend, pm) : null, pg ? div(gSpend, pg) : null, pAll ? div(spend, pAll) : null, inr],
      ["Site visits", null, null, siteVisits || null, num],
      ["Cost per site visit", null, null, siteVisits ? div(spend, siteVisits) : null, inr],
      ["Positive lead to site visit", null, null, siteVisits && pAll ? div(siteVisits, pAll) : null, pct1],
    ];
    autoTable(doc, {
      ...plainTable,
      startY: y,
      margin: { left: M, right: M, top: 22 },
      head: [["Metric", "Meta Ads", "Google Ads", "Combined"]],
      body: rows.map(([l, a, b, c, f]) => [l, fmtOr(a, f), fmtOr(b, f), fmtOr(c, f)]),
      columnStyles: { 0: { textColor: C.ink, cellWidth: 62 }, 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right", fontStyle: "bold", textColor: C.ink } },
      didParseCell: (d) => {
        if (d.section === "head" && d.column.index > 0) d.cell.styles.halign = "right";
        if (d.section === "head" && d.column.index === 1) d.cell.styles.textColor = C.meta;
        if (d.section === "head" && d.column.index === 2) d.cell.styles.textColor = C.google;
      },
      didDrawCell: rowRule,
    });
    y = finalY() + 4;
    note("Site visits are recorded for the project as a whole, not per channel. Positive leads come from the client's feedback in weekly meetings.");
    y += 5;

    section("Targets vs actual", undefined, 50);
    const posRate = pAll !== null ? div(pAll, leads) : null;
    const tRows: { label: string; target: string; actual: string; ach: number | null; better: "up" | "down" | null; diff?: string }[] = [
      { label: "Budget", target: budget ? inr(budget) : "—", actual: inr(spend), ach: budget ? (spend / budget) * 100 : null, better: null },
      { label: "Leads", target: leadsTarget ? num(leadsTarget) : "—", actual: num(leads), ach: leadsTarget ? (leads / leadsTarget) * 100 : null, better: "up" },
      {
        label: "Cost per lead",
        target: cplTarget ? `${inr(cplTarget)}${cplImplied ? "*" : ""}` : "—",
        actual: fmtOr(cpl, inr),
        ach: null,
        better: "down",
        diff: cpl !== null && cplTarget ? `${cpl <= cplTarget ? "" : "+"}${Math.round(((cpl - cplTarget) / cplTarget) * 100)}% vs target` : undefined,
      },
      {
        label: "Site visits",
        target: scope?.siteVisitTarget ? num(scope.siteVisitTarget) : "—",
        actual: num(siteVisits),
        ach: scope?.siteVisitTarget ? (siteVisits / scope.siteVisitTarget) * 100 : null,
        better: "up",
      },
      {
        label: "Positive rate",
        target: scope?.positiveTarget ? `${scope.positiveTarget}%` : "—",
        actual: fmtOr(posRate, pct1),
        ach: null,
        better: "up",
        diff: posRate !== null && scope?.positiveTarget ? `${posRate * 100 >= scope.positiveTarget ? "+" : ""}${(posRate * 100 - scope.positiveTarget).toFixed(1)} pts vs target` : undefined,
      },
    ];
    autoTable(doc, {
      ...plainTable,
      startY: y,
      margin: { left: M, right: M, top: 22 },
      head: [["Metric", "Monthly target", "Actual", "Achievement", ""]],
      body: tRows.map((r) => [r.label, r.target, r.actual, r.ach !== null ? pct(r.ach) : r.diff ?? "—", ""]),
      columnStyles: { 0: { textColor: C.ink, cellWidth: 46 }, 1: { halign: "right" }, 2: { halign: "right", fontStyle: "bold", textColor: C.ink }, 3: { halign: "right" }, 4: { cellWidth: 52 } },
      didParseCell: (d) => {
        if (d.section === "head" && d.column.index > 0) d.cell.styles.halign = "right";
        if (d.section === "body" && d.column.index === 3) {
          const r = tRows[d.row.index];
          const tone: Tone | null =
            r.ach !== null && r.better === "up" ? paceStatus(r.ach).tone : r.diff ? (r.diff.startsWith("+") === (r.better === "up") ? "good" : "bad") : null;
          if (tone) d.cell.styles.textColor = TONE[tone].fg;
        }
      },
      didDrawCell: (d) => {
        rowRule(d);
        if (d.section === "body" && d.column.index === 4) {
          const r = tRows[d.row.index];
          if (r.ach !== null)
            bar(d.cell.x + 4, d.cell.y + d.cell.height / 2 - 0.8, d.cell.width - 8, r.ach, r.better === null ? C.gold : TONE[paceStatus(r.ach).tone].fg, isCurrent ? expected : null);
        }
      },
    });
    y = finalY() + 4;
    note(
      `Achievement = actual ÷ monthly target${isCurrent ? "; the tick shows where the month should be by today" : ""}. For cost per lead and positive rate the two figures are compared directly.${cplImplied ? " *No cost-per-lead target is set, so the target shown is the budget ÷ the leads target." : ""}`,
    );
    y += 6;
  }

  // ── Lead quality & site visits (sheet: Quality Analysis) ──────────────
  if (input.sections.includes("quality")) {
    section("Lead quality by channel", "Positive leads from the client's feedback", 55);
    const qRows: [string, number, number | null, RGB][] = [
      ["Meta Ads", mLeads, pm, C.meta],
      ["Google Ads", gLeads, pg, C.google],
      ["Combined", leads, pAll, C.ink],
    ];
    if (pAll === null) {
      note("No positive leads were entered in this month's weekly meetings, so lead quality can't be shown yet.");
      y += 4;
    } else {
      const maxHigh = Math.max(
        0.1,
        ...qRows.map(([, n, p]) => (p !== null ? wilson(p, n)?.[1] ?? 0 : 0)),
        scope?.positiveTarget ? scope.positiveTarget / 100 : 0,
      );
      const axisMax = Math.min(1, Math.ceil((maxHigh + 0.05) * 10) / 10);
      autoTable(doc, {
        ...plainTable,
        startY: y,
        margin: { left: M, right: M, top: 22 },
        head: [["Channel", "Leads", "Positive", "Not positive", "Positive rate", "95% range", "Share of positives", `Range (0–${Math.round(axisMax * 100)}%)`]],
        body: qRows.map(([l, n, p]) => {
          const ci = p !== null ? wilson(p, n) : null;
          return [
            l,
            num(n),
            fmtOr(p, num),
            p !== null ? num(n - p) : "—",
            p !== null ? fmtOr(div(p, n), pct1) : "—",
            ci ? `${pct1(ci[0])} – ${pct1(ci[1])}` : "—",
            p !== null && pAll ? fmtOr(div(p, pAll), pct1) : "—",
            "",
          ];
        }),
        columnStyles: {
          0: { textColor: C.ink, fontStyle: "bold", cellWidth: 24 },
          1: { halign: "right" },
          2: { halign: "right" },
          3: { halign: "right" },
          4: { halign: "right", fontStyle: "bold", textColor: C.ink },
          5: { halign: "right", cellWidth: 28 },
          6: { halign: "right" },
          7: { cellWidth: 44 },
        },
        didParseCell: (d) => {
          if (d.section === "head" && d.column.index > 0 && d.column.index < 7) d.cell.styles.halign = "right";
          if (d.section === "body" && d.row.index === 2) d.cell.styles.fillColor = C.goldTint;
        },
        didDrawCell: (d) => {
          rowRule(d);
          if (d.section !== "body" || d.column.index !== 7) return;
          const [, n, p, col] = qRows[d.row.index];
          const ci = p !== null ? wilson(p, n) : null;
          if (!ci || p === null) return;
          const x0 = d.cell.x + 3;
          const w = d.cell.width - 6;
          const cy = d.cell.y + d.cell.height / 2;
          const xs = (v: number) => x0 + (Math.min(v, axisMax) / axisMax) * w;
          doc.setDrawColor(...C.track);
          doc.setLineWidth(0.4);
          doc.line(x0, cy, x0 + w, cy);
          if (scope?.positiveTarget) {
            doc.setFillColor(...C.faint);
            doc.rect(xs(scope.positiveTarget / 100) - 0.15, cy - 2, 0.3, 4, "F");
          }
          doc.setDrawColor(...col);
          doc.setLineWidth(1.1);
          doc.line(xs(ci[0]), cy, xs(ci[1]), cy);
          doc.setFillColor(...col);
          doc.setDrawColor(255, 255, 255);
          doc.setLineWidth(0.4);
          doc.circle(xs(p / n), cy, 1.1, "FD");
        },
      });
      y = finalY() + 4;
      note(
        `95% range (Wilson interval, z = 1.96): how far the positive rate could move by chance with this many leads. Where two channels' ranges overlap, the difference between them may not be real.${scope?.positiveTarget ? ` The grey mark is the ${scope.positiveTarget}% target.` : ""}`,
      );
      y += 5;
    }

    section("Site visits and conversion", undefined, 34);
    const tiles: [string, string, string][] = [
      ["Site visits", num(siteVisits), scope?.siteVisitTarget ? `Target ${num(scope.siteVisitTarget)}` : "No target set"],
      ["Lead to site visit", fmtOr(siteVisits ? div(siteVisits, leads) : null, pct1), `${num(siteVisits)} of ${num(leads)} leads`],
      ["Positive to site visit", fmtOr(siteVisits && pAll ? div(siteVisits, pAll) : null, pct1), pAll !== null ? `${num(siteVisits)} of ${num(pAll)} positive` : "Positive leads not entered"],
      ["Cost per site visit", fmtOr(siteVisits ? div(spend, siteVisits) : null, inr), scope?.costPerSvTarget ? `Target ${inr(scope.costPerSvTarget)}` : "Spend ÷ site visits"],
    ];
    const tw = (CW - 3 * 3) / 4;
    tiles.forEach(([k, v, sub], i) => {
      const tx = M + i * (tw + 3);
      doc.setFillColor(...C.soft);
      doc.setDrawColor(...C.line);
      doc.setLineWidth(0.2);
      doc.roundedRect(tx, y, tw, 19, 2, 2, "FD");
      label(k, tx + 3.5, y + 5.5);
      text(v, tx + 3.5, y + 12.3, { size: 13, kind: "display" });
      text(sub, tx + 3.5, y + 16.4, { size: 6.6, color: C.muted, maxWidth: tw - 6 });
    });
    y += 19 + 10;
  }

  // ── Analysis & next steps (sheet: Analysis & Next Steps) ──────────────
  if (input.sections.includes("analysis")) {
    const written = input.analysis;
    const takeaways = written?.takeaways.filter((t) => t.trim()) ?? [];
    const steps = written?.nextSteps.filter((t) => t.trim()) ?? [];
    const autoTake: string[] = [];
    const autoSteps: string[] = [];
    const mCpl = div(mSpend, mLeads);
    const gCpl = div(gSpend, gLeads);
    if (leads)
      autoTake.push(
        `${num(leads)} leads at ${fmtOr(cpl, inr)} each${mCpl !== null && gCpl !== null ? `; Meta at ${inr(mCpl)} per lead against Google at ${inr(gCpl)}` : ""}.`,
      );
    if (pAll !== null && leads) {
      const ciM = pm !== null ? wilson(pm, mLeads) : null;
      const ciG = pg !== null ? wilson(pg, gLeads) : null;
      const overlap = ciM && ciG ? ciM[0] <= ciG[1] && ciG[0] <= ciM[1] : true;
      autoTake.push(
        `${num(pAll)} positive leads, a ${pct1(pAll / leads)} positive rate${pm !== null && pg !== null && mLeads && gLeads ? ` (Meta ${pct1(pm / mLeads)}, Google ${pct1(pg / gLeads)}${overlap ? "; the ranges overlap, so neither channel is clearly better on quality" : "; the gap is larger than chance alone would explain"})` : ""}.`,
      );
    }
    if (siteVisits)
      autoTake.push(
        `${num(siteVisits)} site visits at ${inr(spend / siteVisits)} each${pAll ? `; ${pct1(siteVisits / pAll)} of positive leads visited` : ""}${scope?.siteVisitTarget ? ` (target ${num(scope.siteVisitTarget)})` : ""}.`,
      );
    if (googleData && acctCpa) {
      const ranked = googleData.campaigns.filter((c) => c.conversions >= 1).map((c) => ({ c, rel: c.cost / c.conversions / acctCpa - 1 }));
      const best = [...ranked].sort((a, b) => a.rel - b.rel)[0];
      const worst = [...ranked].sort((a, b) => b.rel - a.rel)[0];
      if (best && best.rel < -0.15) {
        autoTake.push(`${best.c.name} is the most efficient Google campaign: ${inr(best.c.cost / best.c.conversions)} per conversion, ${Math.round(-best.rel * 100)}% below the account.`);
        if (best.c.statusReasons.some((r) => /BUDGET/i.test(r))) autoSteps.push(`Raise the budget on ${best.c.name}: it is limited by budget and converts ${Math.round(-best.rel * 100)}% cheaper than the account.`);
      }
      if (worst && worst.rel > 0.2) autoSteps.push(`Review ${worst.c.name}: its cost per conversion is ${Math.round(worst.rel * 100)}% above the account average.`);
      const invalid = googleData.campaigns.filter((c) => c.clicks > 100 && c.invalidClicks / c.clicks > 0.1).sort((a, b) => b.invalidClicks / b.clicks - a.invalidClicks / a.clicks);
      if (invalid.length) {
        autoTake.push(`Invalid clicks are high on ${invalid.length} Google campaign${invalid.length === 1 ? "" : "s"} (up to ${pct1(invalid[0].invalidClicks / invalid[0].clicks)} on ${invalid[0].name}).`);
        autoSteps.push(`Add placement and audience exclusions on ${invalid[0].name} to cut invalid clicks (${pct1(invalid[0].invalidClicks / invalid[0].clicks)} of clicks).`);
      }
    }
    if (metaData && metaTot && metaTot.budget > 0) {
      const used = metaTot.spend / daysInPeriod / metaTot.budget;
      if (used < 0.7) autoSteps.push(`Meta is spending ${pct1(used)} of its ad-set daily budgets; widen audiences or lift bid limits so the budget is used.`);
    }
    if (leadsTarget && isCurrent && leads < leadsTarget && daysLeft > 0 && paceStatus((leads / leadsTarget) * 100).tone !== "good")
      autoSteps.push(`Leads are behind pace: about ${num(Math.ceil((leadsTarget - leads) / daysLeft))} a day are needed for the rest of the month to reach ${num(leadsTarget)}.`);
    if (pAll && siteVisits / pAll < 0.25) autoSteps.push("Follow up positive leads faster and offer fixed visit slots; under a quarter of them are turning into site visits.");
    if (!autoSteps.length) autoSteps.push("Keep the current allocation and review again at the next weekly meeting.");

    const list = (heading: string, items: string[], auto: boolean) => {
      font("regular");
      doc.setFontSize(8.3);
      const wrapped = items.slice(0, 8).map((t) => doc.splitTextToSize(t, CW - 12) as string[]);
      ensure(14 + wrapped.slice(0, 2).reduce((t, l) => t + l.length * 3.9 + 2, 0));
      label(heading, M, y, C.gold);
      if (auto) text("Generated from this month's numbers", W - M, y, { size: 6.6, color: C.faint, align: "right" });
      y += 5;
      wrapped.forEach((lines, i) => {
        ensure(lines.length * 3.9 + 3);
        doc.setFillColor(...C.goldTint);
        doc.circle(M + 2.4, y - 1.1, 2.3, "F");
        text(String(i + 1), M + 2.4, y - 0.1, { size: 6.8, kind: "bold", color: C.gold, align: "center" });
        text(lines.join("\n"), M + 8, y, { size: 8.3, color: C.body });
        y += lines.length * 3.9 + 2.6;
      });
      y += 4;
    };
    section("Analysis and next steps", undefined, 40);
    y += 1;
    list("Key takeaways", takeaways.length ? takeaways : autoTake, !takeaways.length);
    list(steps.length ? "Recommended next steps" : "Suggested next steps", steps.length ? steps : autoSteps, !steps.length);
    y += 2;
  }

  // ── Daily performance table ─────────────────────────────────────────────
  if (input.sections.includes("daily") && active.length) {
    section("Daily performance", `${active.length} day${active.length === 1 ? "" : "s"} with activity`, 40);
    const c = (s: number, l: number) => (l ? inr(s / l) : "—");
    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M, top: 22 },
      head: [
        [
          { content: "Date", rowSpan: 2, styles: { valign: "bottom" } },
          { content: "GOOGLE ADS", colSpan: 3, styles: { halign: "center", textColor: C.google } },
          { content: "META ADS", colSpan: 3, styles: { halign: "center", textColor: C.meta } },
          { content: "TOTAL", colSpan: 3, styles: { halign: "center", textColor: C.ink } },
        ],
        ["Spend", "Leads", "CPL", "Spend", "Leads", "CPL", "Spend", "Leads", "CPL"],
      ],
      body: active.map((d) => [
        parseDate(d.date).toLocaleDateString("en-IN", { day: "2-digit", month: "short", weekday: "short" }),
        inr(d.googleSpend),
        num(d.googleLeads),
        c(d.googleSpend, d.googleLeads),
        inr(d.metaSpend),
        num(d.metaLeads),
        c(d.metaSpend, d.metaLeads),
        inr(d.googleSpend + d.metaSpend),
        num(d.googleLeads + d.metaLeads),
        c(d.googleSpend + d.metaSpend, d.googleLeads + d.metaLeads),
      ]),
      foot: [[isCurrent ? "Month to date" : "Month total", inr(gSpend), num(gLeads), c(gSpend, gLeads), inr(mSpend), num(mLeads), c(mSpend, mLeads), inr(spend), num(leads), c(spend, leads)]],
      theme: "plain",
      styles: { font: TABLE_FONT, fontSize: 7.4, cellPadding: { top: 1.9, bottom: 1.9, left: 1.8, right: 1.8 }, textColor: C.body, halign: "right" },
      headStyles: { fontStyle: "bold", fontSize: 6.5, textColor: C.muted, fillColor: C.soft },
      footStyles: { fontStyle: "bold", textColor: C.ink, fillColor: C.goldTint },
      alternateRowStyles: { fillColor: [252, 252, 251] },
      columnStyles: { 0: { halign: "left", textColor: C.ink, cellWidth: 25 }, 7: { fontStyle: "bold", textColor: C.ink }, 8: { fontStyle: "bold", textColor: C.ink }, 9: { fontStyle: "bold", textColor: C.ink } },
      didParseCell: (d) => {
        if (d.column.index === 0) d.cell.styles.halign = "left";
        if (d.section === "head" && d.row.index === 1 && d.column.index > 0) d.cell.styles.halign = "right";
      },
      didDrawCell: (d) => {
        // Rules: under the header, and before each platform group
        doc.setDrawColor(...C.line);
        doc.setLineWidth(0.2);
        if (d.section === "head" && d.row.index === 1) doc.line(d.cell.x, d.cell.y + d.cell.height, d.cell.x + d.cell.width, d.cell.y + d.cell.height);
        if ([1, 4, 7].includes(d.column.index)) doc.line(d.cell.x, d.cell.y, d.cell.x, d.cell.y + d.cell.height);
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  }

  // ── Weekly summary ──────────────────────────────────────────────────────
  if (input.sections.includes("weekly") && weekNums.some((w) => w.started)) {
    section("Week by week", "Targets split by the days in each week", 40);
    const shown = weekNums.filter((w) => w.started);
    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M, top: 22 },
      head: [["Week", "Leads", "Target", "Spend", "CPL", "Site visits", "Cost / SV", "Lead quality", "SEO", "Engagement", "CPM"]],
      body: shown.map((w) => {
        const lt = leadsTarget ? shareOf(leadsTarget, w.from, w.to, dim) : 0;
        const sv = w.m?.siteVisits ?? null;
        return [
          `Week ${w.n}\n${w.from}–${w.to} ${MONTHS[month - 1].slice(0, 3)}`,
          num(w.leads),
          lt ? num(lt) : "—",
          inr(w.spend),
          w.leads ? inr(w.spend / w.leads) : "—",
          sv !== null ? num(sv) : "—",
          sv && w.spend ? inr(w.spend / sv) : "—",
          w.m?.quality != null ? pct(w.m.quality, 1) : "—",
          w.m?.seo != null ? w.m.seo.toFixed(0) : "—",
          w.m?.engagement != null ? pct(w.m.engagement, 2) : "—",
          w.m?.cpm != null ? inr(w.m.cpm) : "—",
        ];
      }),
      theme: "plain",
      styles: { font: TABLE_FONT, fontSize: 7.4, cellPadding: { top: 2, bottom: 2, left: 1.8, right: 1.8 }, textColor: C.body, halign: "right", valign: "middle" },
      headStyles: { fontStyle: "bold", fontSize: 6.5, textColor: C.muted, fillColor: C.soft },
      columnStyles: { 0: { halign: "left", textColor: C.ink, cellWidth: 22 }, 1: { fontStyle: "bold", textColor: C.ink } },
      didParseCell: (d) => {
        if (d.column.index === 0) d.cell.styles.halign = "left";
        if (d.section === "body" && d.column.index === 1) {
          const w = shown[d.row.index];
          const lt = leadsTarget ? shareOf(leadsTarget, w.from, w.to, dim) : 0;
          if (lt && (!isCurrent || w.to <= elapsed)) d.cell.styles.textColor = w.leads >= lt ? C.good : w.leads >= lt * 0.85 ? C.warn : C.bad;
        }
      },
      didDrawCell: (d) => {
        if (d.section === "body") {
          doc.setDrawColor(...C.line);
          doc.setLineWidth(0.2);
          doc.line(d.cell.x, d.cell.y + d.cell.height, d.cell.x + d.cell.width, d.cell.y + d.cell.height);
        }
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4;
    const notes = shown.filter((w) => w.m?.notes?.trim());
    if (notes.length) {
      ensure(10);
      label("Meeting notes", M, y + 3);
      y += 7;
      notes.forEach((w) => {
        font("regular");
        doc.setFontSize(7.8);
        const lines = doc.splitTextToSize(w.m!.notes!.trim(), CW - 18) as string[];
        ensure(lines.length * 3.6 + 2);
        text(`Week ${w.n}`, M, y, { size: 7.8, kind: "semibold" });
        text(lines.join("\n"), M + 16, y, { size: 7.8, color: C.body });
        y += lines.length * 3.6 + 1.8;
      });
    }
    y += 6;
  }

  // ── Marketing activities ────────────────────────────────────────────────
  const acts = input.activities.map((a) => ({ ...a, delivered: a.entries.reduce((t, e) => t + (e.count || 0), 0) }));
  const actStatus = (delivered: number, target: number): { label: string; tone: Tone } => {
    if (!target) return { label: "No target", tone: "neutral" };
    const p = (delivered / target) * 100;
    if (p >= 100) return { label: "Done", tone: "good" };
    if (isCurrent) return p >= expected ? { label: "On track", tone: "good" } : p >= expected * 0.7 ? { label: "Behind", tone: "warn" } : { label: "At risk", tone: "bad" };
    return p >= 70 ? { label: "Partly done", tone: "warn" } : { label: "Missed", tone: "bad" };
  };
  if (input.sections.includes("activities") && acts.length) {
    const tDel = acts.reduce((t, a) => t + a.delivered, 0);
    const tTar = acts.reduce((t, a) => t + a.target, 0);
    section("Marketing activities", tTar ? `${num(tDel)} of ${num(tTar)} delivered` : undefined, 30);
    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M, top: 22 },
      head: [["Activity", "Delivered", "Monthly target", "Progress", "Status"]],
      body: acts.map((a) => [a.name, num(a.delivered), num(a.target), a.target ? pct((a.delivered / a.target) * 100) : "—", actStatus(a.delivered, a.target).label]),
      theme: "plain",
      styles: { font: TABLE_FONT, fontSize: 8, cellPadding: { top: 2.6, bottom: 2.6, left: 2.5, right: 2.5 }, textColor: C.body, valign: "middle" },
      headStyles: { fontStyle: "bold", fontSize: 6.8, textColor: C.muted, fillColor: C.soft },
      columnStyles: {
        0: { textColor: C.ink, fontStyle: "bold" },
        1: { halign: "right", cellWidth: 22 },
        2: { halign: "right", cellWidth: 26 },
        3: { cellWidth: 52, halign: "right" },
        4: { cellWidth: 26 },
      },
      didParseCell: (d) => {
        if (d.section === "head" && (d.column.index === 1 || d.column.index === 2 || d.column.index === 3)) d.cell.styles.halign = "right";
        if (d.section === "body" && d.column.index === 4) d.cell.text = [""]; // drawn as a chip
      },
      didDrawCell: (d) => {
        if (d.section !== "body") return;
        doc.setDrawColor(...C.line);
        doc.setLineWidth(0.2);
        doc.line(d.cell.x, d.cell.y + d.cell.height, d.cell.x + d.cell.width, d.cell.y + d.cell.height);
        const a = acts[d.row.index];
        const st = actStatus(a.delivered, a.target);
        if (d.column.index === 3 && a.target) bar(d.cell.x + 2.5, d.cell.y + d.cell.height / 2 - 0.8, d.cell.width - 16, (a.delivered / a.target) * 100, TONE[st.tone === "neutral" ? "good" : st.tone].fg, isCurrent ? expected : null);
        if (d.column.index === 4) {
          font("semibold");
          doc.setFontSize(6.3);
          const w = doc.getTextWidth(st.label) + 4;
          chip(st.label, st.tone, d.cell.x + 2.5 + w, d.cell.y + d.cell.height / 2 - 2.1);
        }
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  }

  // ── Scope by week ───────────────────────────────────────────────────────
  if (input.sections.includes("scope") && acts.length) {
    section("Scope by week", "Delivered / target · targets split by the days in each week", 30);
    const cellFor = (a: (typeof acts)[number], w: (typeof weeks)[number]) => {
      const delivered = a.entries.filter((e) => {
        const day = parseDate(e.date).getDate();
        return day >= w.from && day <= w.to;
      }).reduce((t, e) => t + (e.count || 0), 0);
      return { delivered, target: shareOf(a.target, w.from, w.to, dim) };
    };
    const started = (w: (typeof weeks)[number]) => !isFuture && (!isCurrent || w.from <= Math.max(elapsed, today.getDate()));
    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M, top: 22 },
      head: [["Activity", ...weeks.map((w) => `Week ${w.n}\n${w.from}–${w.to}`), "Month"]],
      body: acts.map((a) => [
        a.name,
        ...weeks.map((w) => {
          const c = cellFor(a, w);
          return started(w) ? `${c.delivered} / ${c.target}` : `– / ${c.target}`;
        }),
        `${a.delivered} / ${a.target}`,
      ]),
      theme: "plain",
      styles: { font: TABLE_FONT, fontSize: 7.8, cellPadding: { top: 2.4, bottom: 2.4, left: 2, right: 2 }, textColor: C.body, halign: "center", valign: "middle" },
      headStyles: { fontStyle: "bold", fontSize: 6.6, textColor: C.muted, fillColor: C.soft },
      columnStyles: { 0: { halign: "left", textColor: C.ink, fontStyle: "bold", cellWidth: 46 } },
      didParseCell: (d) => {
        if (d.column.index === 0) d.cell.styles.halign = "left";
        if (d.section !== "body" || d.column.index === 0) return;
        const a = acts[d.row.index];
        const isMonth = d.column.index === weeks.length + 1;
        if (isMonth) {
          d.cell.styles.fontStyle = "bold";
          d.cell.styles.textColor = TONE[actStatus(a.delivered, a.target).tone].fg;
          return;
        }
        const w = weeks[d.column.index - 1];
        const c = cellFor(a, w);
        const finished = !isCurrent || w.to <= elapsed;
        if (!started(w)) d.cell.styles.textColor = C.faint;
        else if (c.delivered >= c.target && c.target > 0) d.cell.styles.textColor = C.good;
        else if (finished && c.target > 0) d.cell.styles.textColor = c.delivered / c.target >= 0.7 ? C.warn : C.bad;
      },
      didDrawCell: (d) => {
        if (d.section !== "body") return;
        doc.setDrawColor(...C.line);
        doc.setLineWidth(0.2);
        doc.line(d.cell.x, d.cell.y + d.cell.height, d.cell.x + d.cell.width, d.cell.y + d.cell.height);
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  }

  // ── Campaign reports (sheet: Meta / Google Campaign Report) ───────────
  // ── Google Business Profile ───────────────────────────────────────────
  if (input.sections.includes("gbp") && input.gbp !== undefined) {
    const g = input.gbp && hasData(input.gbp) ? input.gbp : null;
    const gPeriod = `${MONTHS[month - 1].slice(0, 3)} 1–${isCurrent ? elapsed : dim}, ${year}`;
    section("Google Business Profile", g ? `${g.title} · ${gPeriod}` : gPeriod, 70);
    if (!g) {
      note(
        input.gbp === null
          ? "No Google Business Profile location is linked to this client."
          : `Google Business Profile data couldn't be loaded: ${(input.gbp as { error: string }).error}`,
      );
      y += 5;
    } else {
      const SEARCH: RGB = C.google;
      const MAPS: RGB = [15, 157, 88];
      const tot = g.daily.reduce(
        (t, d) => {
          (Object.keys(t) as (keyof GbpTotals)[]).forEach((k) => (t[k] += d[k] || 0));
          return t;
        },
        { searchMobile: 0, searchDesktop: 0, mapsMobile: 0, mapsDesktop: 0, calls: 0, website: 0, directions: 0, conversations: 0, bookings: 0 } as GbpTotals,
      );
      const views = (t: GbpTotals) => t.searchMobile + t.searchDesktop + t.mapsMobile + t.mapsDesktop;
      const actions = (t: GbpTotals) => t.calls + t.website + t.directions + t.conversations + t.bookings;
      const prev = g.previous;
      const fmtRange = (a: string, b: string) => {
        const pa = parseDate(a);
        const pb = parseDate(b);
        return `${MONTHS[pa.getMonth()].slice(0, 3)} ${pa.getDate()}–${pb.getDate()}`;
      };
      const prevLabel = prev ? fmtRange(prev.startDate, prev.endDate) : null;
      const change = (cur: number, before: number | null): { s: string; tone: Tone } => {
        if (before === null) return { s: "No earlier data", tone: "neutral" };
        if (before === 0) return cur > 0 ? { s: `New vs ${prevLabel}`, tone: "good" } : { s: `Same as ${prevLabel}`, tone: "neutral" };
        const c = ((cur - before) / before) * 100;
        if (Math.abs(c) < 0.5) return { s: `Same as ${prevLabel}`, tone: "neutral" };
        return { s: `${c > 0 ? "+" : "−"}${Math.abs(c).toFixed(0)}% vs ${prevLabel}`, tone: c > 0 ? "good" : "bad" };
      };
      const rv = "error" in g.reviews ? null : g.reviews;
      const newReviews = rv?.inPeriod ?? [];
      const newAvg = newReviews.length ? newReviews.reduce((t, r) => t + r.rating, 0) / newReviews.length : null;
      const replied = newReviews.filter((r) => r.replied).length;
      const vCur = views(tot);
      const aCur = actions(tot);

      // Headline tiles: two rows of four
      const tiles: { k: string; v: string; sub: string; tone: Tone }[] = [
        { k: "Profile views", v: num(vCur), ...((c) => ({ sub: c.s, tone: c.tone }))(change(vCur, prev ? views(prev) : null)) },
        { k: "Customer actions", v: num(aCur), ...((c) => ({ sub: c.s, tone: c.tone }))(change(aCur, prev ? actions(prev) : null)) },
        { k: "Calls", v: num(tot.calls), ...((c) => ({ sub: c.s, tone: c.tone }))(change(tot.calls, prev ? prev.calls : null)) },
        { k: "Website clicks", v: num(tot.website), ...((c) => ({ sub: c.s, tone: c.tone }))(change(tot.website, prev ? prev.website : null)) },
        { k: "Direction requests", v: num(tot.directions), ...((c) => ({ sub: c.s, tone: c.tone }))(change(tot.directions, prev ? prev.directions : null)) },
        { k: "Action rate", v: vCur ? pct((aCur / vCur) * 100, 1) : "—", sub: "Actions ÷ profile views", tone: "neutral" },
        {
          k: "Average rating",
          v: rv?.averageRating != null ? `${rv.averageRating.toFixed(1)} / 5` : "—",
          sub: rv ? `${num(rv.totalCount)} reviews in all` : "Reviews couldn't be loaded",
          tone: "neutral",
        },
        {
          k: "New reviews",
          v: rv ? num(newReviews.length) : "—",
          sub: newReviews.length ? `${newAvg!.toFixed(1)} average · ${replied} of ${newReviews.length} replied` : rv ? "None this period" : "—",
          tone: "neutral",
        },
      ];
      const tw = (CW - 3 * 3) / 4;
      ensure(2 * 19 + 3);
      tiles.forEach((t, i) => {
        const tx = M + (i % 4) * (tw + 3);
        const ty = y + Math.floor(i / 4) * 22;
        doc.setFillColor(...C.soft);
        doc.setDrawColor(...C.line);
        doc.setLineWidth(0.2);
        doc.roundedRect(tx, ty, tw, 19, 2, 2, "FD");
        label(t.k, tx + 3.5, ty + 5.5);
        text(t.v, tx + 3.5, ty + 12.3, { size: 13, kind: "display" });
        text(t.sub, tx + 3.5, ty + 16.4, { size: 6.6, color: t.tone === "neutral" ? C.muted : TONE[t.tone].fg, maxWidth: tw - 6 });
      });
      y += 2 * 22 + 6;

      // Daily charts: views by surface, actions by type
      if (g.daily.length) {
        ensure(52);
        const chartW = (CW - 6) / 2;
        const stacked = (x0: number, title: string, series: { name: string; color: RGB; get: (d: GbpData["daily"][number]) => number }[]) => {
          const top = y;
          const h = 40;
          label(title, x0, top + 1);
          // Legend beside the title, or on its own line when they'd collide
          font("regular");
          doc.setFontSize(6.5);
          const legendW = series.reduce((t, s) => t + doc.getTextWidth(s.name) + 7.2, 0);
          font("semibold");
          doc.setFontSize(6.5);
          const titleW = doc.getTextWidth(title.toUpperCase()) + title.length * 0.35;
          const legendY = titleW + legendW + 4 > chartW ? top + 5 : top + 1;
          const drop = legendY - (top + 1);
          let lx = x0 + chartW;
          [...series].reverse().forEach((s) => {
            font("regular");
            doc.setFontSize(6.5);
            lx -= doc.getTextWidth(s.name);
            text(s.name, lx, legendY, { size: 6.5, color: C.muted });
            lx -= 3.2;
            doc.setFillColor(...s.color);
            doc.roundedRect(lx, legendY - 2.2, 2.2, 2.2, 0.5, 0.5, "F");
            lx -= 4;
          });
          const byDay = Array.from({ length: dim }, (_, i) => {
            const d = g.daily.find((r) => parseDate(r.date).getDate() === i + 1);
            return series.map((s) => (d ? s.get(d) : 0));
          });
          const maxV = Math.max(1, ...byDay.map((v) => v.reduce((a, b) => a + b, 0)));
          const mag = Math.pow(10, Math.floor(Math.log10(maxV)));
          const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s * 4 >= maxV) ?? mag * 10;
          const axisMax = Math.max(1, step * 4);
          const plotX = x0 + 11;
          const plotW = chartW - 11;
          const plotY = top + 5 + drop;
          const plotH = h - 9 - drop;
          for (let i = 0; i <= 4; i++) {
            const gy = plotY + plotH - (i / 4) * plotH;
            doc.setDrawColor(...C.line);
            doc.setLineWidth(0.15);
            doc.line(plotX, gy, plotX + plotW, gy);
            text(num((axisMax / 4) * i), plotX - 1.5, gy + 1, { size: 5.8, color: C.faint, align: "right" });
          }
          const slot = plotW / dim;
          const bw = slot * 0.62;
          byDay.forEach((vals, i) => {
            const bx = plotX + i * slot + (slot - bw) / 2;
            let base = plotY + plotH;
            vals.forEach((v, si) => {
              const bh = (v / axisMax) * plotH;
              if (bh <= 0) return;
              doc.setFillColor(...series[si].color);
              doc.rect(bx, base - bh, bw, bh, "F");
              base -= bh + 0.35;
            });
            if ((i + 1) % 5 === 0 || i === 0) text(String(i + 1), bx + bw / 2, plotY + plotH + 3.2, { size: 5.8, color: C.faint, align: "center" });
          });
        };
        stacked(M, "Profile views per day", [
          { name: "Search", color: SEARCH, get: (d) => d.searchMobile + d.searchDesktop },
          { name: "Maps", color: MAPS, get: (d) => d.mapsMobile + d.mapsDesktop },
        ]);
        stacked(M + chartW + 6, "Customer actions per day", [
          { name: "Calls", color: C.gold, get: (d) => d.calls },
          { name: "Website", color: SEARCH, get: (d) => d.website },
          { name: "Directions", color: MAPS, get: (d) => d.directions },
          { name: "Messages", color: C.meta, get: (d) => d.conversations + d.bookings },
        ]);
        y += 40 + 8;
      }

      // Month-on-month table
      const curLabel = fmtRange(g.daily[0]?.date ?? `${year}-${String(month).padStart(2, "0")}-01`, g.daily[g.daily.length - 1]?.date ?? `${year}-${String(month).padStart(2, "0")}-01`);
      const mRows: [string, number, number | null, boolean?][] = [
        ["Views on Google Search, mobile", tot.searchMobile, prev?.searchMobile ?? null],
        ["Views on Google Search, desktop", tot.searchDesktop, prev?.searchDesktop ?? null],
        ["Views on Google Maps, mobile", tot.mapsMobile, prev?.mapsMobile ?? null],
        ["Views on Google Maps, desktop", tot.mapsDesktop, prev?.mapsDesktop ?? null],
        ["Total profile views", vCur, prev ? views(prev) : null, true],
        ["Calls", tot.calls, prev?.calls ?? null],
        ["Website clicks", tot.website, prev?.website ?? null],
        ["Direction requests", tot.directions, prev?.directions ?? null],
        ["Messages", tot.conversations, prev?.conversations ?? null],
        ["Bookings", tot.bookings, prev?.bookings ?? null],
        ["Total customer actions", aCur, prev ? actions(prev) : null, true],
      ];
      ensure(70);
      autoTable(doc, {
        ...plainTable,
        startY: y,
        margin: { left: M, right: M, top: 22 },
        head: [["Metric", "Share", curLabel, prevLabel ?? "Previous", "Change"]],
        body: mRows.map(([k, cur, before]) => {
          const c = change(cur, before);
          return [k, "", num(cur), before === null ? "—" : num(before), before === null ? "—" : c.s.replace(/ vs .*$/, "").replace(/^Same as.*$/, "No change")];
        }),
        columnStyles: { 0: { cellWidth: 62 }, 1: { cellWidth: 46 }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" } },
        didParseCell: (d) => {
          if (d.section === "head" && d.column.index > 1) d.cell.styles.halign = "right";
          if (d.section !== "body") return;
          const [, cur, before, total] = mRows[d.row.index];
          if (total) {
            d.cell.styles.fillColor = C.goldTint;
            d.cell.styles.fontStyle = "bold";
            d.cell.styles.textColor = C.ink;
          }
          if (d.column.index === 4 && before !== null) {
            const c = change(cur, before);
            if (c.tone !== "neutral") d.cell.styles.textColor = TONE[c.tone].fg;
          }
        },
        didDrawCell: (d) => {
          rowRule(d);
          if (d.section !== "body" || d.column.index !== 1) return;
          const i = d.row.index;
          const [, cur, , total] = mRows[i];
          if (total) return;
          const whole = i < 4 ? vCur : aCur;
          const color = i < 2 ? SEARCH : i < 4 ? MAPS : C.gold;
          const share = whole ? (cur / whole) * 100 : 0;
          bar(d.cell.x + 2.5, d.cell.y + d.cell.height / 2 - 0.8, d.cell.width - 14, share, color);
          text(`${share.toFixed(0)}%`, d.cell.x + d.cell.width - 2.4, d.cell.y + d.cell.height / 2 + 1, { size: 6.4, color: C.muted, align: "right" });
        },
      });
      y = finalY() + 4;
      note("Share: of all profile views (the four view rows) or of all customer actions. Google reports Business Profile figures a few days late, so the latest days can still rise.");
      y += 5;

      // Search terms (monthly, published after the month ends)
      section("Searches that showed the profile", "Google Business Profile search terms", 40);
      if (!g.keywords) {
        note(`Google publishes search terms once the month is complete${isCurrent ? "; they will appear in the report after the month ends" : ""}.`);
        y += 5;
      } else if (!g.keywords.length) {
        note("Google reported no search terms for this month.");
        y += 5;
      } else {
        const kws = [...g.keywords].sort((a, b) => (b.impressions ?? 0) - (a.impressions ?? 0)).slice(0, 10);
        const top = Math.max(1, ...kws.map((k) => k.impressions ?? 0));
        autoTable(doc, {
          ...plainTable,
          startY: y,
          margin: { left: M, right: M, top: 22 },
          head: [["#", "Search term", "", "Searches"]],
          body: kws.map((k, i) => [String(i + 1), k.keyword, "", k.impressions !== null ? num(k.impressions) : `< ${num(k.threshold ?? 15)}`]),
          columnStyles: { 0: { cellWidth: 8, textColor: C.muted }, 1: { cellWidth: 80, textColor: C.ink }, 3: { halign: "right", cellWidth: 24 } },
          didParseCell: (d) => {
            if (d.section === "head" && d.column.index === 3) d.cell.styles.halign = "right";
          },
          didDrawCell: (d) => {
            rowRule(d);
            if (d.section !== "body" || d.column.index !== 2) return;
            const k = kws[d.row.index];
            bar(d.cell.x + 2.5, d.cell.y + d.cell.height / 2 - 0.8, d.cell.width - 5, ((k.impressions ?? 0) / top) * 100, SEARCH);
          },
        });
        y = finalY() + 4;
        note(`Top ${kws.length} of ${g.keywords.length} search terms. Google hides exact counts below a threshold, shown as "< 15".`);
        y += 5;
      }

      // Reviews received in the period
      section("Reviews this period", rv ? `${num(newReviews.length)} new · ${rv.averageRating != null ? `${rv.averageRating.toFixed(1)} / 5 overall` : "no rating yet"}` : undefined, 30);
      if (!rv) {
        note(`Reviews couldn't be loaded: ${(g.reviews as { error: string }).error}`);
        y += 5;
      } else if (!newReviews.length) {
        note("No new reviews in this period.");
        y += 5;
      } else {
        const shown = newReviews.slice(0, 8);
        autoTable(doc, {
          ...plainTable,
          startY: y,
          margin: { left: M, right: M, top: 22 },
          head: [["Date", "Rating", "Review", "Replied"]],
          body: shown.map((r) => {
            const c = (r.comment ?? "").replace(/\s*\(Translated by Google\)[\s\S]*$/, "").replace(/\s+/g, " ").trim();
            return [
              parseDate(r.date).toLocaleDateString("en-IN", { day: "2-digit", month: "short" }),
              `${r.rating} / 5`,
              c ? (c.length > 220 ? `${c.slice(0, 217)}…` : c) : "Rating only, no text",
              r.replied ? "Yes" : "No",
            ];
          }),
          columnStyles: { 0: { cellWidth: 18 }, 1: { cellWidth: 16, fontStyle: "bold", textColor: C.ink }, 3: { cellWidth: 16, halign: "right" } },
          didParseCell: (d) => {
            if (d.section === "head" && d.column.index === 3) d.cell.styles.halign = "right";
            if (d.section !== "body") return;
            const r = shown[d.row.index];
            if (d.column.index === 2 && !r.comment) d.cell.styles.textColor = C.faint;
            if (d.column.index === 3) d.cell.styles.textColor = r.replied ? C.good : C.bad;
            if (d.column.index === 1) d.cell.styles.textColor = r.rating >= 4 ? C.good : r.rating === 3 ? C.warn : C.bad;
          },
          didDrawCell: rowRule,
        });
        y = finalY() + 4;
        note(
          `${newReviews.length > shown.length ? `The latest ${shown.length} of ${newReviews.length} new reviews. ` : ""}${replied < newReviews.length ? `${newReviews.length - replied} review${newReviews.length - replied === 1 ? "" : "s"} still need${newReviews.length - replied === 1 ? "s" : ""} a reply.` : "Every new review has a reply."}`,
        );
        y += 5;
      }
    }
  }

  // Landscape pages; pages autoTable adds while drawing them stay landscape.
  const landscape = (draw: () => void) => {
    const orig = doc.addPage.bind(doc);
    (doc as unknown as { addPage: (...a: unknown[]) => jsPDF }).addPage = (...a: unknown[]) => {
      const r = a.length ? (orig as (...x: unknown[]) => jsPDF)(...a) : orig("a4", "landscape");
      W = doc.internal.pageSize.getWidth();
      H = doc.internal.pageSize.getHeight();
      CW = W - 2 * M;
      return r;
    };
    try {
      draw();
    } finally {
      (doc as unknown as { addPage: typeof orig }).addPage = orig;
    }
  };
  const periodShort = `${MONTHS[month - 1].slice(0, 3)} 1–${isCurrent ? elapsed : dim}, ${year}`;
  const unavailable = (side: Side<object> | undefined, platform: string) =>
    side === undefined || side === null
      ? `No ${platform} account is connected for this client.`
      : "error" in side
        ? `${platform} campaign data couldn't be loaded: ${side.error}`
        : null;
  const campTable = {
    theme: "plain" as const,
    styles: { font: TABLE_FONT, fontSize: 6.6, cellPadding: { top: 1.8, bottom: 1.8, left: 1.4, right: 1.4 }, textColor: C.body, valign: "middle" as const, halign: "right" as const, overflow: "linebreak" as const },
    headStyles: { fontStyle: "bold" as const, fontSize: 5.9, textColor: C.muted, fillColor: C.soft, valign: "bottom" as const },
    footStyles: { fontStyle: "bold" as const, textColor: C.ink, fillColor: C.goldTint },
  };

  if (input.sections.includes("meta") && input.meta !== undefined) {
    landscape(() => {
      newPage("landscape");
      section(`Meta Ads — campaign report`, metaData ? `${metaData.accountName} · ${periodShort}` : periodShort, 30);
      const why = unavailable(input.meta, "Meta Ads");
      if (why || !metaData || !metaTot) {
        note(why ?? "No Meta campaign data.");
        return;
      }
      const cols = ["Campaign", "Result type", "Status", "Ad set daily budget", "Spend", "Avg. daily spend", "% of daily budget", "Impressions", "Reach", "Frequency", "CPM", "Link clicks", "Link CTR", "Cost / link click", "Leads", "Cost / lead", "Link click to lead"];
      const row = (c: MetaCampaign) => {
        const avg = c.spend / daysInPeriod;
        return [
          c.name,
          META_RESULT[c.objective] ?? humanize(c.objective),
          humanize(c.status),
          c.dailyBudget ? inr(c.dailyBudget) : "—",
          inr(c.spend),
          inr(avg),
          fmtOr(div(avg, c.dailyBudget), pct1),
          num(c.impressions),
          num(c.reach),
          c.frequency ? c.frequency.toFixed(2) : "—",
          fmtOr(div(c.spend * 1000, c.impressions), inr),
          num(c.linkClicks),
          fmtOr(div(c.linkClicks * 100, c.impressions), (v) => `${v.toFixed(2)}%`),
          fmtOr(div(c.spend, c.linkClicks), (v) => `${R}${v.toFixed(2)}`),
          num(c.leads),
          fmtOr(div(c.spend, c.leads), inr),
          fmtOr(div(c.leads, c.linkClicks), pct1),
        ];
      };
      const t = metaTot;
      const avg = t.spend / daysInPeriod;
      autoTable(doc, {
        ...campTable,
        startY: y,
        margin: { left: M, right: M, top: 22, bottom: 18 },
        head: [cols],
        body: [...metaData.campaigns].sort((a, b) => b.spend - a.spend).map(row),
        foot: [[
          `Total · ${metaData.campaigns.length} campaign${metaData.campaigns.length === 1 ? "" : "s"}`, "", "", t.budget ? inr(t.budget) : "—", inr(t.spend), inr(avg), fmtOr(div(avg, t.budget), pct1), num(t.imp), "—", "—",
          fmtOr(div(t.spend * 1000, t.imp), inr), num(t.clicks), fmtOr(div(t.clicks * 100, t.imp), (v) => `${v.toFixed(2)}%`), fmtOr(div(t.spend, t.clicks), (v) => `${R}${v.toFixed(2)}`),
          num(t.leads), fmtOr(div(t.spend, t.leads), inr), fmtOr(div(t.leads, t.clicks), pct1),
        ]],
        columnStyles: { 0: { halign: "left", textColor: C.ink, cellWidth: 52 }, 1: { halign: "left", cellWidth: 14 }, 2: { halign: "left", cellWidth: 13 }, 14: { fontStyle: "bold", textColor: C.ink }, 15: { fontStyle: "bold", textColor: C.ink } },
        didParseCell: (d) => {
          if (d.column.index <= 2) d.cell.styles.halign = "left";
        },
        didDrawCell: rowRule,
      });
      y = finalY() + 4;
      note("Reach is not summed in the total because the same people can be reached by more than one campaign. Average daily spend is over the days in the period.");
      y += 6;

      // Funnel: impressions → link clicks → leads → positive leads
      section("Meta lead funnel", "Positive leads from the client's feedback", 34);
      const steps: [string, number | null][] = [
        ["Impressions", t.imp],
        ["Link clicks", t.clicks],
        ["Leads", t.leads],
        ["Positive leads", pm],
      ];
      const bw = (CW - 3 * 12) / 4;
      steps.forEach(([k, v], i) => {
        const bx = M + i * (bw + 12);
        doc.setFillColor(...(i === 3 ? C.goldTint : C.soft));
        doc.setDrawColor(...C.line);
        doc.setLineWidth(0.2);
        doc.roundedRect(bx, y, bw, 17, 2, 2, "FD");
        label(k, bx + 4, y + 5.5);
        text(v === null ? "—" : num(v), bx + 4, y + 13, { size: 14, kind: "display" });
        if (i > 0) {
          const prev = steps[i - 1][1];
          const rate = v !== null && prev ? v / prev : null;
          const ax = bx - 12;
          doc.setDrawColor(...C.faint);
          doc.setLineWidth(0.3);
          doc.line(ax + 1.5, y + 11, ax + 10, y + 11);
          doc.setFillColor(...C.faint);
          doc.triangle(ax + 10.5, y + 11, ax + 9, y + 10.1, ax + 9, y + 11.9, "F");
          text(rate === null ? "—" : rate < 0.001 ? `${(rate * 100).toFixed(2)}%` : pct1(rate), ax + 6, y + 8.6, { size: 6.4, kind: "semibold", color: C.body, align: "center" });
        }
      });
      y += 17 + 4;
      note("The figure above each arrow is the conversion from the previous stage.");
      y += 4;
    });
  }

  if (input.sections.includes("google") && input.google !== undefined) {
    landscape(() => {
      newPage("landscape");
      section(`Google Ads — campaign report`, googleData ? `${googleData.accountName} · ${periodShort}` : periodShort, 30);
      const why = unavailable(input.google, "Google Ads");
      if (why || !googleData || !gTot) {
        note(why ?? "No Google Ads campaign data.");
        return;
      }
      const cols = ["Campaign", "Type", "Status", "Daily budget", "Cost", "% of Google spend", "Impressions", "Clicks", "CTR", "Avg. CPC", "Conversions*", "Conv. per click", "Cost / conv.", "Cost / conv. vs account", "Invalid clicks", "Invalid % of clicks"];
      const sorted = [...googleData.campaigns].sort((a, b) => b.cost - a.cost);
      const rel = (c: GoogleCampaign) => (c.conversions > 0 && acctCpa ? c.cost / c.conversions / acctCpa - 1 : null);
      autoTable(doc, {
        ...campTable,
        startY: y,
        margin: { left: M, right: M, top: 22, bottom: 18 },
        head: [cols],
        body: sorted.map((c) => {
          const r = rel(c);
          return [
            c.name,
            humanize(c.type),
            humanize(c.status) + (c.statusReasons.length ? `: ${c.statusReasons.map(humanize).join(", ").toLowerCase()}` : ""),
            c.dailyBudget ? inr(c.dailyBudget) : "—",
            inr(c.cost),
            fmtOr(div(c.cost, gTot.cost), pct1),
            num(c.impressions),
            num(c.clicks),
            fmtOr(div(c.clicks * 100, c.impressions), (v) => `${v.toFixed(2)}%`),
            fmtOr(div(c.cost, c.clicks), (v) => `${R}${v.toFixed(2)}`),
            c.conversions.toFixed(2),
            fmtOr(div(c.conversions * 100, c.clicks), (v) => `${v.toFixed(2)}%`),
            fmtOr(div(c.cost, c.conversions), inr),
            r === null ? "—" : `${r >= 0 ? "+" : ""}${(r * 100).toFixed(1)}%`,
            num(c.invalidClicks),
            fmtOr(div(c.invalidClicks, c.clicks), pct1),
          ];
        }),
        foot: [[
          `Total · ${googleData.campaigns.length} campaign${googleData.campaigns.length === 1 ? "" : "s"}`, "", "", gTot.budget ? inr(gTot.budget) : "—", inr(gTot.cost), gTot.cost ? "100%" : "—", num(gTot.imp), num(gTot.clicks),
          fmtOr(div(gTot.clicks * 100, gTot.imp), (v) => `${v.toFixed(2)}%`), fmtOr(div(gTot.cost, gTot.clicks), (v) => `${R}${v.toFixed(2)}`), gTot.conv.toFixed(2),
          fmtOr(div(gTot.conv * 100, gTot.clicks), (v) => `${v.toFixed(2)}%`), fmtOr(acctCpa, inr), "", num(gTot.inv), fmtOr(div(gTot.inv, gTot.clicks), pct1),
        ]],
        columnStyles: { 0: { halign: "left", textColor: C.ink, cellWidth: 50 }, 1: { halign: "left", cellWidth: 15 }, 2: { halign: "left", cellWidth: 30 }, 12: { fontStyle: "bold", textColor: C.ink } },
        didParseCell: (d) => {
          if (d.column.index <= 2) d.cell.styles.halign = "left";
          if (d.section !== "body") return;
          const c = sorted[d.row.index];
          // Cost per conversion vs the account: green when cheaper, red when 15%+ dearer
          if (d.column.index === 13) {
            const r = rel(c);
            if (r !== null) d.cell.styles.textColor = r <= 0 ? C.good : r > 0.15 ? C.bad : C.warn;
          }
          if (d.column.index === 15 && c.clicks > 0 && c.invalidClicks / c.clicks > 0.1) {
            d.cell.styles.textColor = C.bad;
            d.cell.styles.fontStyle = "bold";
          }
        },
        didDrawCell: rowRule,
      });
      y = finalY() + 4;
      note("*Conversions are as counted by Google Ads and can differ from leads recorded in the CRM. Cost / conv. vs account compares each campaign with the account's average cost per conversion: green is cheaper, red 15% or more dearer. Invalid clicks above 10% are in red.");
      y += 4;
    });
  }

  // ── Running header (tables that broke onto new pages) and footer ────────
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    W = doc.internal.pageSize.getWidth();
    H = doc.internal.pageSize.getHeight();
    if (i > 1) {
      // Blank out and redraw so pages added by autoTable match pages added by newPage
      doc.setFillColor(255, 255, 255);
      doc.rect(0, 0, W, 16, "F");
      text(input.clientName, M, 11, { size: 8, kind: "semibold", color: C.body });
      text(`Monthly Performance Report · ${MONTHS[month - 1]} ${year}`, W - M, 11, { size: 8, color: C.muted, align: "right" });
      doc.setDrawColor(...C.line);
      doc.setLineWidth(0.2);
      doc.line(M, 14, W - M, 14);
    }
    doc.setDrawColor(...C.line);
    doc.setLineWidth(0.2);
    doc.line(M, H - 12, W - M, H - 12);
    text(`${input.clientName} · ${MONTHS[month - 1]} ${year} · Confidential`, M, H - 7, { size: 6.8, color: C.muted });
    text(`Page ${i} of ${pages}`, W - M, H - 7, { size: 6.8, color: C.muted, align: "right" });
  }
  return doc;
}

export const pdfReportFileName = (clientName: string, month: number, year: number) =>
  `${clientName.replace(/[\\/:*?"<>|]+/g, "").trim()} - Performance Report - ${MONTHS[month - 1]} ${year}.pdf`;
