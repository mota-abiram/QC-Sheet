// Renders the finished report workbook as HTML, so it can be read in the
// dashboard without a spreadsheet application. Layout follows the workbook:
// column widths, row heights, merged cells, fills, fonts, borders and images.
import type ExcelJS from "exceljs";

export interface PreviewSheet {
  name: string;
  html: string;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const colPx = (chars: number) => Math.round(chars * 7 + 5);
const ptPx = (pt: number) => Math.round(pt * (4 / 3));
const hex = (argb?: string) => (argb && argb.length === 8 ? `#${argb.slice(2)}` : undefined);

const colNumber = (letters: string) => letters.split("").reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);

/** Display text of a cell, following the number formats this report uses. */
function formatValue(raw: ExcelJS.CellValue, fmt: string | undefined): string {
  let v: unknown = raw;
  if (v && typeof v === "object" && "formula" in v) v = (v as { result?: unknown }).result;
  if (v === null || v === undefined) return "";
  if (typeof v !== "number") return String(v);
  const decimals = (fmt?.match(/\.(0+)/)?.[1] ?? "").length;
  const en = (n: number, d: number, locale = "en-IN") => n.toLocaleString(locale, { minimumFractionDigits: d, maximumFractionDigits: d });
  if (!fmt || fmt === "General") return String(v);
  if (fmt.includes("▲")) return v > 0 ? `▲ +${en(v * 100, decimals)}%` : v < 0 ? `▼ ${en(Math.abs(v) * 100, decimals)}%` : `${en(0, decimals)}%`;
  if (fmt.includes("%")) return `${fmt.startsWith("+") ? (v > 0 ? "+" : "") : ""}${en(v * 100, decimals)}%`;
  if (fmt.includes("₹")) return `${v < 0 ? "-" : ""}₹${en(Math.abs(v), decimals)}`;
  if (fmt.includes("[>=")) return en(v, decimals);
  return en(v, decimals, "en-US");
}

const BORDER_PX: Record<string, number> = { thin: 1, medium: 2, thick: 3, hair: 1 };
const borderCss = (side: string, b?: Partial<ExcelJS.Border>) =>
  b?.style ? `border-${side}:${BORDER_PX[b.style] ?? 1}px solid ${hex(b.color?.argb) ?? "#bfbfbf"};` : `border-${side}:0;`;

function renderSheet(wb: ExcelJS.Workbook, ws: ExcelJS.Worksheet): string {
  const cols = ws.columnCount;
  const rows = ws.rowCount;
  const widths = Array.from({ length: cols }, (_, i) => colPx(ws.getColumn(i + 1).width ?? 9));
  const heights = Array.from({ length: rows }, (_, i) => ptPx(ws.getRow(i + 1).height || 15));

  // Merged ranges: the top-left cell spans, the rest are skipped
  const span = new Map<string, { cs: number; rs: number }>();
  const hidden = new Set<string>();
  for (const range of (ws.model as { merges?: string[] }).merges ?? []) {
    const m = range.match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/);
    if (!m) continue;
    const [c1, r1, c2, r2] = [colNumber(m[1]), Number(m[2]), colNumber(m[3]), Number(m[4])];
    span.set(`${r1},${c1}`, { cs: c2 - c1 + 1, rs: r2 - r1 + 1 });
    for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) if (r !== r1 || c !== c1) hidden.add(`${r},${c}`);
  }

  let html = `<div style="position:relative;width:${widths.reduce((a, b) => a + b, 0)}px"><table style="border-collapse:collapse;table-layout:fixed;width:${widths.reduce((a, b) => a + b, 0)}px">`;
  html += `<colgroup>${widths.map((w) => `<col style="width:${w}px">`).join("")}</colgroup>`;
  for (let r = 1; r <= rows; r++) {
    html += `<tr style="height:${heights[r - 1]}px">`;
    for (let c = 1; c <= cols; c++) {
      if (hidden.has(`${r},${c}`)) continue;
      const cell = ws.getRow(r).getCell(c);
      const sp = span.get(`${r},${c}`);
      const f = cell.font ?? {};
      const fillColor = cell.fill && cell.fill.type === "pattern" ? hex((cell.fill.fgColor as { argb?: string } | undefined)?.argb) : undefined;
      const al = cell.alignment ?? {};
      const b = cell.border ?? {};
      // Text only spills into the next cell when that one is empty, as in a spreadsheet
      const next = ws.getRow(r).getCell(c + (sp?.cs ?? 1));
      const nextFilled = next.value !== null && next.value !== undefined && next.value !== "";
      const maxH = heights.slice(r - 1, r - 1 + (sp?.rs ?? 1)).reduce((a, x) => a + x, 0);
      const style = [
        fillColor ? `background:${fillColor};` : "",
        `color:${hex((f.color as { argb?: string } | undefined)?.argb) ?? "#000"};`,
        `font-family:${f.name ?? "Calibri"},Arial,sans-serif;font-size:${ptPx(f.size ?? 11)}px;`,
        f.bold ? "font-weight:700;" : "",
        f.italic ? "font-style:italic;" : "",
        `text-align:${al.horizontal ?? "left"};vertical-align:${al.vertical === "middle" ? "middle" : al.vertical === "top" ? "top" : "bottom"};`,
        `padding:0 ${4 + (al.indent ?? 0) * 8}px;`,
        borderCss("top", b.top),
        borderCss("bottom", b.bottom),
        borderCss("left", b.left),
        borderCss("right", b.right),
        // Unwrapped text runs over empty neighbours, as in a spreadsheet
        al.wrapText || sp || nextFilled ? "overflow:hidden;box-sizing:border-box;" : "overflow:visible;box-sizing:border-box;",
      ].join("");
      const text = esc(formatValue(cell.value, cell.numFmt));
      const wrap = al.wrapText ? "white-space:normal;word-break:break-word;" : "white-space:nowrap;";
      html += `<td${sp ? ` colspan="${sp.cs}" rowspan="${sp.rs}"` : ""} style="${style}"><div style="max-height:${maxH}px;${al.wrapText || sp || nextFilled ? "overflow:hidden;" : ""}${wrap}">${text}</div></td>`;
    }
    html += "</tr>";
  }
  html += "</table>";

  // Images sit at their anchor, in pixels from the sheet's top-left
  for (const img of ws.getImages()) {
    const media = wb.getImage(Number(img.imageId));
    const tl = img.range.tl as unknown as { nativeCol: number; nativeColOff: number; nativeRow: number; nativeRowOff: number };
    const ext = (img.range as { ext?: { width: number; height: number } }).ext;
    if (!media?.base64 || !ext) continue;
    const left = widths.slice(0, tl.nativeCol).reduce((a, x) => a + x, 0) + tl.nativeColOff / 9525;
    const top = heights.slice(0, tl.nativeRow).reduce((a, x) => a + x, 0) + tl.nativeRowOff / 9525;
    const src = media.base64.startsWith("data:") ? media.base64 : `data:image/${media.extension};base64,${media.base64}`;
    html += `<img alt="" src="${src}" style="position:absolute;left:${left}px;top:${top}px;width:${ext.width}px;height:${ext.height}px">`;
  }
  return `${html}</div>`;
}

export function renderWorkbookPreview(wb: ExcelJS.Workbook): PreviewSheet[] {
  return wb.worksheets.map((ws) => ({ name: ws.name, html: renderSheet(wb, ws) }));
}
