// Reads the lead-quality ratings the quality team records against each lead in the
// client's Google Sheet (one tab of leads per channel, with a Quality column) and
// stores, per day and channel, how many leads were rated Positive:
//   daily_performance.google_positive_leads / meta_positive_leads
// A day where no lead has a rating yet is stored as NULL ("not recorded"), never 0.
//
// The tabs and the Quality column come from clients.sheet_column_mappings:
//   googleQualityGid / googleQualityColumn, metaQualityGid / metaQualityColumn
// (the lead's date is in column A). The sheet must be readable by link.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { authorizeSyncRequest } from '../_shared/sync-auth.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const colToIndex = (col: string): number => {
  let index = 0;
  for (const ch of col.toUpperCase()) index = index * 26 + (ch.charCodeAt(0) - 64);
  return index - 1;
};

/**
 * Lead dates arrive as text in the sheet's own display format, and tabs differ: some are
 * month-first (12/09/2026 = 9 Dec), some day-first (26/05/2024), and old and new rows can differ
 * within one tab. Plain slash dates follow the order read from the tab itself: a first number above 12 can only be a day, a second number above 12 only a day.
 */
type DateOrder = 'dmy' | 'mdy';
const SLASH_DATE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/;

function detectDateOrder(values: string[]): DateOrder {
  let dayFirst = 0;
  let monthFirst = 0;
  for (const v of values) {
    const m = v.trim().match(SLASH_DATE);
    if (!m) continue;
    if (+m[1] > 12) dayFirst++;
    else if (+m[2] > 12) monthFirst++;
  }
  return dayFirst > monthFirst ? 'dmy' : 'mdy';
}

function parseLeadDate(raw: string, order: DateOrder): string | null {
  const s = raw.trim();
  let y: number, mo: number, d: number;
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    [y, mo, d] = [+iso[1], +iso[2], +iso[3]];
  } else {
    const m = s.match(SLASH_DATE);
    if (!m) return null;
    // Form timestamps (with a time of day) are month-first; hand-typed dashed dates day-first;
    // plain slash dates follow the tab's own order.
    const hasTime = /\d:\d\d/.test(s);
    const dashed = /^\d{1,2}-\d{1,2}-\d{2,4}/.test(s);
    const dayFirst = hasTime ? false : dashed ? true : order === 'dmy';
    [d, mo] = dayFirst ? [+m[1], +m[2]] : [+m[2], +m[1]];
    y = +m[3];
    if (y < 100) y += 2000;
  }
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Minimal CSV parser (quoted fields, doubled quotes, newlines inside quotes). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

type Tally = Map<string, { rated: number; positive: number }>;

async function tallyTab(spreadsheetId: string, gid: string, qualityCol: string, start: string, end: string): Promise<Tally> {
  const res = await fetch(`https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?format=csv&gid=${gid}`);
  if (!res.ok) throw new Error(`Couldn't read tab ${gid} (HTTP ${res.status}); the sheet must be readable by link`);
  const rows = parseCsv(await res.text());
  const q = colToIndex(qualityCol);
  const order = detectDateOrder(rows.slice(1).map((r) => r[0] ?? ''));
  const out: Tally = new Map();
  for (let i = 1; i < rows.length; i++) {
    const date = parseLeadDate(rows[i][0] ?? '', order);
    if (!date || date < start || date > end) continue;
    const quality = (rows[i][q] ?? '').trim();
    const t = out.get(date) ?? { rated: 0, positive: 0 };
    if (quality !== '') t.rated++;
    if (/^positive$/i.test(quality)) t.positive++;
    out.set(date, t);
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  const auth = await authorizeSyncRequest(req);
  if (!auth.ok) return json({ success: false, error: auth.error }, auth.status);

  const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');

  try {
    const { clientId, startDate, endDate } = await req.json();
    if (!clientId) return json({ success: false, error: 'clientId is required' }, 400);

    const { data: client, error } = await supabase
      .from('clients')
      .select('google_sheets_url, sheet_column_mappings')
      .eq('id', clientId)
      .maybeSingle();
    if (error || !client) throw new Error('Client not found');

    const maps = (client.sheet_column_mappings ?? {}) as Record<string, string | undefined>;
    const channels = (['google', 'meta'] as const)
      .map((ch) => ({ ch, gid: (maps[`${ch}QualityGid`] ?? '').trim(), col: (maps[`${ch}QualityColumn`] ?? '').trim() }))
      .filter((c) => /^\d+$/.test(c.gid) && /^[A-Za-z]{1,2}$/.test(c.col));
    if (channels.length === 0 || !client.google_sheets_url) {
      return json({ success: true, message: 'No lead-quality tabs configured', updated: 0 });
    }

    const idMatch = client.google_sheets_url.match(/\/d\/([a-zA-Z0-9-_]+)/);
    if (!idMatch) throw new Error('Invalid Google Sheets URL');

    const today = new Date().toISOString().slice(0, 10);
    const end = (endDate as string | undefined) ?? today;
    const start = (startDate as string | undefined) ?? new Date(Date.now() - 70 * 86400000).toISOString().slice(0, 10);

    const tallies = new Map<string, Tally>();
    for (const c of channels) tallies.set(c.ch, await tallyTab(idMatch[1], c.gid, c.col, start, end));

    const { data: days, error: daysError } = await supabase
      .from('daily_performance')
      .select('id, date')
      .eq('client_id', clientId)
      .gte('date', start)
      .lte('date', end);
    if (daysError) throw daysError;

    let updated = 0;
    let failed = 0;
    for (const day of days ?? []) {
      const patch: Record<string, number | null> = {};
      for (const c of channels) {
        const t = tallies.get(c.ch)?.get(day.date as string);
        patch[`${c.ch}_positive_leads`] = t && t.rated > 0 ? t.positive : null;
      }
      const { error: writeError } = await supabase.from('daily_performance').update(patch).eq('id', day.id);
      if (writeError) {
        console.error('Write failed for', day.date, writeError.message);
        failed++;
      } else updated++;
    }

    return json({ success: failed === 0, message: `Updated ${updated} day(s)${failed ? `, ${failed} failed` : ''}`, updated, failed });
  } catch (err) {
    console.error('sync-lead-quality failed:', err);
    return json({ success: false, error: err instanceof Error ? err.message : 'Unknown error' }, 500);
  }
});
