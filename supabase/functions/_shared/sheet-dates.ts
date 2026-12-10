// Reading a client's sheet without losing or misfiling days. Pure functions, so
// they can be tested with `node --test`.

/** Whole-document CSV parse: quoted fields may contain commas and line breaks. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n") {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = "";
    } else if (ch !== "\r") cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell.trim());
    rows.push(row);
  }
  return rows;
}

/** True only for a cell that is a single day, so headers, titles and totals are never read as dates. */
export function isDateCell(value: string | undefined): boolean {
  const v = (value ?? "").trim();
  return (
    /^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$/.test(v) ||
    /^\d{4}[/-]\d{1,2}[/-]\d{1,2}$/.test(v) ||
    /^\d{1,2}[\s-]+[A-Za-z]{3,9}\.?,?[\s-]+\d{2,4}$/.test(v) ||
    /^[A-Za-z]{3,9}\.?[\s-]+\d{1,2},?[\s-]+\d{2,4}$/.test(v) ||
    /^[3-6]\d{4}$/.test(v) // spreadsheet serial number
  );
}

export type DayMonthOrder = "mm/dd/yyyy" | "dd/mm/yyyy";

/**
 * Works out from the column itself whether numeric dates are month-first or
 * day-first, separately for "/" and "-" (one sheet can mix the two). A part
 * above 12 settles it; otherwise the part that changes from row to row is the
 * day. Returns null for a separator the column doesn't settle.
 */
export function detectDateOrder(values: (string | undefined)[]): Record<"/" | "-", DayMonthOrder | null> {
  const result: Record<"/" | "-", DayMonthOrder | null> = { "/": null, "-": null };
  for (const sep of ["/", "-"] as const) {
    const pattern = new RegExp(`^(\\d{1,2})\\${sep}(\\d{1,2})\\${sep}\\d{2,4}$`);
    const parts = values.flatMap((v) => {
      const m = (v ?? "").trim().match(pattern);
      return m ? [[Number(m[1]), Number(m[2])]] : [];
    });
    const firstOver12 = parts.filter(([a]) => a > 12).length;
    const secondOver12 = parts.filter(([, b]) => b > 12).length;
    let firstChanges = 0;
    let secondChanges = 0;
    for (let i = 1; i < parts.length; i++) {
      if (parts[i][0] !== parts[i - 1][0]) firstChanges++;
      if (parts[i][1] !== parts[i - 1][1]) secondChanges++;
    }
    // Clear majorities only, so one mistyped cell can't flip a whole column
    if (secondOver12 > firstOver12 * 3) result[sep] = "mm/dd/yyyy";
    else if (firstOver12 > secondOver12 * 3) result[sep] = "dd/mm/yyyy";
    else if (secondChanges >= 3 && secondChanges > firstChanges * 3) result[sep] = "mm/dd/yyyy";
    else if (firstChanges >= 3 && firstChanges > secondChanges * 3) result[sep] = "dd/mm/yyyy";
  }
  return result;
}
