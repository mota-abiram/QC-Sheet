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

export interface PdfReportInput {
  clientName: string;
  month: number; // 1–12
  year: number;
  /** "Now", for pace and the prepared-on date. */
  today: Date;
  sections: string[]; // summary | daily | activities | weekly | scope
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
}

export interface PdfAssets {
  /** Base64 TTF data. Without them the report falls back to Helvetica and "Rs". */
  fonts?: { regular: string; semibold: string; bold: string; display: string };
  agencyLogo?: string; // data URL
  clientLogo?: string; // data URL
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
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 14; // page margin
  const CW = W - 2 * M; // content width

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
  const siteVisits = input.weekly.reduce((t, w) => t + (w.siteVisits || 0), 0);
  const svSpend = weekNums.filter((w) => (w.m?.siteVisits || 0) > 0).reduce((t, w) => t + w.spend, 0);
  const costPerSv = siteVisits && svSpend ? svSpend / siteVisits : null;
  const q = weekNums.reduce(
    (a, w) => (w.m?.quality != null && w.leads > 0 ? { pos: a.pos + (w.m.quality * w.leads) / 100, l: a.l + w.leads } : a),
    { pos: 0, l: 0 },
  );
  const quality = q.l ? (q.pos / q.l) * 100 : null;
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
  const newPage = () => {
    doc.addPage();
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
        note: quality !== null ? `From ${input.weekly.filter((w) => w.quality != null).length} weekly meeting(s)` : "Add positive leads in weekly meetings",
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

  // ── Running header (tables that broke onto new pages) and footer ────────
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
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
