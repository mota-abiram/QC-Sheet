// Chart image for the Excel report's summary tab.
//
// Excel files made here can't hold native charts, so the charts are drawn on a
// canvas and embedded as one PNG. Browser only (uses a canvas).
//
// Left: Meta vs Google share of spend and of leads (two 100% bars).
// Right: leads per day, stacked by channel.

export interface SummaryChartInput {
  meta: { spend: number; leads: number };
  google: { spend: number; leads: number };
  /** One entry per day of the period, in date order. */
  daily: { date: string; metaLeads: number; googleLeads: number }[];
}

const META = "#C13584";
const GOOGLE = "#1A73E8";
const INK = "#1F2937";
const MUTED = "#6B7280";
const GRID = "#E5E7EB";
const FONT = "Arial, Helvetica, sans-serif";

const inr = (v: number) => `₹${Math.round(v).toLocaleString("en-IN")}`;
const num = (v: number) => Math.round(v).toLocaleString("en-IN");

/** Round a maximum up to a tidy axis top (e.g. 37 -> 40, 112 -> 120). */
function niceMax(v: number) {
  if (v <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(v));
  const f = v / pow;
  const step = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return step * pow;
}

/** PNG as a data URL: 1500 x 520 px. */
export function renderSummaryChart(input: SummaryChartInput): string {
  const W = 1500;
  const H = 520;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";

  const text = (s: string, x: number, y: number, o: { size?: number; bold?: boolean; color?: string; align?: CanvasTextAlign } = {}) => {
    ctx.font = `${o.bold ? "bold " : ""}${o.size ?? 22}px ${FONT}`;
    ctx.fillStyle = o.color ?? INK;
    ctx.textAlign = o.align ?? "left";
    ctx.fillText(s, x, y);
  };
  const dot = (x: number, y: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.fill();
  };
  const legend = (xRight: number, y: number) => {
    ctx.font = `22px ${FONT}`;
    const gW = ctx.measureText("Google Ads").width;
    const mW = ctx.measureText("Meta Ads").width;
    const gx = xRight - gW;
    text("Google Ads", gx, y, { color: MUTED });
    dot(gx - 18, y - 7, GOOGLE);
    const mx = gx - 18 - 22 - mW;
    text("Meta Ads", mx, y, { color: MUTED });
    dot(mx - 18, y - 7, META);
  };

  // ---------- left panel: share of spend and of leads ----------
  const LX = 40;
  const LW = 600;
  text("Meta vs Google", LX, 52, { size: 28, bold: true });
  text("Share of spend and of leads", LX, 84, { size: 21, color: MUTED });

  const bars: { label: string; value: string; meta: number; google: number }[] = [
    { label: "Spend", value: inr(input.meta.spend + input.google.spend), meta: input.meta.spend, google: input.google.spend },
    { label: "Leads", value: num(input.meta.leads + input.google.leads), meta: input.meta.leads, google: input.google.leads },
  ];
  bars.forEach((b, i) => {
    const y = 160 + i * 150;
    const total = b.meta + b.google;
    text(b.label, LX, y, { size: 24, bold: true });
    text(`${b.value} total`, LX + LW, y, { size: 22, color: MUTED, align: "right" });
    const top = y + 18;
    const h = 62;
    if (total <= 0) {
      ctx.fillStyle = GRID;
      ctx.fillRect(LX, top, LW, h);
      text("No data", LX + LW / 2, top + 40, { size: 22, color: MUTED, align: "center" });
      return;
    }
    const gap = 3; // surface-coloured gap between the two segments
    const mw = (b.meta / total) * LW;
    const segs: [number, number, string, string, number][] = [
      [LX, mw, META, "Meta", b.meta],
      [LX + mw, LW - mw, GOOGLE, "Google", b.google],
    ];
    segs.forEach(([x, w, color, name, v], k) => {
      if (w <= 0) return;
      ctx.fillStyle = color;
      ctx.fillRect(x + (k === 1 ? gap / 2 : 0), top, w - gap / 2, h);
      const pct = `${((v / total) * 100).toFixed(1)}%`;
      // Label inside when the segment is wide enough, otherwise beside the bar
      if (w > 150) {
        text(`${name} ${pct}`, x + w / 2, top + 40, { size: 22, bold: true, color: "#FFFFFF", align: "center" });
      } else {
        text(`${name} ${pct}`, k === 0 ? x : x + w, top + h + 30, { size: 20, bold: true, color, align: k === 0 ? "left" : "right" });
      }
    });
  });
  legend(LX + LW, 84);

  // divider
  ctx.fillStyle = GRID;
  ctx.fillRect(690, 36, 2, H - 72);

  // ---------- right panel: leads per day ----------
  const RX = 740;
  const RW = W - RX - 40;
  text("Leads per day", RX, 52, { size: 28, bold: true });
  text("Daily leads by channel", RX, 84, { size: 21, color: MUTED });
  legend(RX + RW, 84);

  const days = input.daily;
  const plotTop = 130;
  const plotBottom = H - 70;
  const plotLeft = RX + 54;
  const plotRight = RX + RW;
  if (!days.length) {
    text("No daily data yet", (plotLeft + plotRight) / 2, (plotTop + plotBottom) / 2, { size: 24, color: MUTED, align: "center" });
    return canvas.toDataURL("image/png");
  }
  const max = niceMax(Math.max(...days.map((d) => d.metaLeads + d.googleLeads)));
  const ticks = 4;
  for (let t = 0; t <= ticks; t++) {
    const v = (max / ticks) * t;
    const y = plotBottom - ((plotBottom - plotTop) * t) / ticks;
    ctx.fillStyle = t === 0 ? "#9CA3AF" : GRID;
    ctx.fillRect(plotLeft, y - (t === 0 ? 1 : 0.5), plotRight - plotLeft, t === 0 ? 2 : 1);
    text(Number.isInteger(v) ? String(v) : v.toFixed(1), plotLeft - 12, y + 7, { size: 19, color: MUTED, align: "right" });
  }
  const slot = (plotRight - plotLeft) / days.length;
  const barW = Math.min(34, slot * 0.64);
  const scale = (plotBottom - plotTop) / max;
  const every = Math.max(1, Math.ceil(days.length / 12));
  days.forEach((d, i) => {
    const cx = plotLeft + slot * i + slot / 2;
    const gH = d.googleLeads * scale;
    const mH = d.metaLeads * scale;
    // Google at the bottom, Meta on top; a 2px surface gap between them
    if (gH > 0) {
      ctx.fillStyle = GOOGLE;
      ctx.fillRect(cx - barW / 2, plotBottom - gH, barW, gH);
    }
    if (mH > 0) {
      ctx.fillStyle = META;
      ctx.fillRect(cx - barW / 2, plotBottom - gH - mH - (gH > 0 ? 2 : 0), barW, mH);
    }
    if (i % every === 0 || i === days.length - 1) {
      text(String(Number(d.date.slice(8, 10))), cx, plotBottom + 30, { size: 19, color: MUTED, align: "center" });
    }
  });
  text("Day of month", (plotLeft + plotRight) / 2, H - 14, { size: 18, color: MUTED, align: "center" });

  return canvas.toDataURL("image/png");
}
