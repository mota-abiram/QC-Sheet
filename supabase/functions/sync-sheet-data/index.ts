import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { authorizeSyncRequest } from '../_shared/sync-auth.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface SheetColumnMappings {
  dateColumn?: string;
  firstRowDateFormat?: string;
  otherRowsDateFormat?: string;
  googleSpendColumn?: string;
  googleLeadsColumn?: string;
  metaSpendColumn?: string;
  metaLeadsColumn?: string;
  /** Optional: positive (good-quality) leads per day, all channels together. */
  positiveLeadsColumn?: string;
}

const MONTH_NAMES: Record<string, number> = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
  may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7,
  sep: 8, sept: 8, september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
};

// Handles cells like "25 Dec 2024", "Dec 25, 2024" that the mm/dd/yyyy-style
// configured formats can't express at all.
function tryMonthNameDate(trimmed: string): Date | null {
  let day: number, year: number, monthName: string;
  let m = trimmed.match(/^(\d{1,2})[\s-]+([A-Za-z]{3,9})\.?,?[\s-]+(\d{2,4})$/);
  if (m) {
    day = parseInt(m[1], 10);
    monthName = m[2];
    year = parseInt(m[3], 10);
  } else {
    m = trimmed.match(/^([A-Za-z]{3,9})\.?[\s-]+(\d{1,2}),?[\s-]+(\d{2,4})$/);
    if (!m) return null;
    monthName = m[1];
    day = parseInt(m[2], 10);
    year = parseInt(m[3], 10);
  }
  const month = MONTH_NAMES[monthName.toLowerCase()];
  if (month === undefined) return null;
  if (year < 100) year = year > 50 ? 1900 + year : 2000 + year;
  if (day < 1 || day > 31 || year < 1970 || year > 2100) return null;
  const date = new Date(year, month, day);
  if (date.getFullYear() === year && date.getMonth() === month && date.getDate() === day) return date;
  return null;
}

// Parse date based on format - auto-detects separator (/ or -) and auto-corrects yyyy-first
function parseDate(dateStr: string, format: string): Date | null {
  const trimmed = dateStr.trim();

  const monthNameDate = tryMonthNameDate(trimmed);
  if (monthNameDate) return monthNameDate;

  try {
    let day: number, month: number, year: number;

    const separator = trimmed.includes('/') ? '/' : trimmed.includes('-') ? '-' : null;
    if (!separator) {
      // A bare integer with no separator is almost always a Google Sheets /
      // Excel date serial number (the CSV export lost the cell's date
      // formatting), not a real date string. new Date("46204") would
      // otherwise misinterpret this as the year 46204, silently producing a
      // bogus far-future date that then gets skipped as "future data" —
      // converting it properly here is what actually fixes that.
      if (/^\d+$/.test(trimmed)) {
        const serial = parseInt(trimmed, 10);
        // Reject implausible serials (Sheets epoch 1899-12-30; ~73000 ≈ year 2099)
        if (serial < 1 || serial > 73000) return null;
        return new Date(Date.UTC(1899, 11, 30) + serial * 86400000);
      }
      const date = new Date(trimmed);
      return isNaN(date.getTime()) ? null : date;
    }

    const parts = trimmed.split(separator);
    if (parts.length !== 3) return null;

    const normalizedFormat = format.toLowerCase();
    let isMonthFirst = normalizedFormat.startsWith('mm');
    let isYearFirst = normalizedFormat.startsWith('yyyy');

    // Auto-detect: if the first part is a 4-digit number, it's yyyy-first regardless of configured format
    if (parts[0].length === 4 && /^\d{4}$/.test(parts[0])) {
      isYearFirst = true;
      isMonthFirst = false;
    }

    if (isYearFirst) {
      year = parseInt(parts[0]);
      month = parseInt(parts[1]) - 1;
      day = parseInt(parts[2]);
    } else if (isMonthFirst) {
      month = parseInt(parts[0]) - 1;
      day = parseInt(parts[1]);
      year = parseInt(parts[2]);
    } else {
      day = parseInt(parts[0]);
      month = parseInt(parts[1]) - 1;
      year = parseInt(parts[2]);
    }

    if (year < 100) {
      year = year > 50 ? 1900 + year : 2000 + year;
    }

    if (isNaN(month) || isNaN(day) || isNaN(year) || year < 1970 || year > 2100) {
      console.log(`Rejected date "${trimmed}" with format "${format}" → y=${year} m=${month + 1} d=${day}`);
      return null;
    }

    // The configured format is a per-client setting, but individual cells sometimes
    // don't match it (e.g. a client pastes one dd/mm row into an otherwise mm/dd
    // sheet). If month is out of range but swapping day/month would be valid, the
    // order was almost certainly flipped for this cell — recover instead of
    // dropping the row.
    if (month < 0 || month > 11 || day < 1 || day > 31) {
      const swappedMonth = day - 1;
      const swappedDay = month + 1;
      if (swappedMonth >= 0 && swappedMonth <= 11 && swappedDay >= 1 && swappedDay <= 31) {
        month = swappedMonth;
        day = swappedDay;
      } else {
        console.log(`Rejected date "${trimmed}" with format "${format}" → y=${year} m=${month + 1} d=${day}`);
        return null;
      }
    }

    const date = new Date(year, month, day);
    if (!isNaN(date.getTime()) && date.getFullYear() === year && date.getMonth() === month && date.getDate() === day) {
      return date;
    }
  } catch (e) {
    console.error('Date parse error:', e);
  }

  return null;
}

// Parse a spend/leads cell that may carry a currency symbol ($, ₹, €...), thousands
// separators, accounting-style negatives in parentheses, or plain whitespace.
// Returns 0 for empty/unparseable input rather than NaN, so a bad cell never
// crashes the sync — it just contributes zero for that day.
function parseNumber(value: string | undefined): number {
  if (!value) return 0;
  const trimmed = value.trim();
  if (trimmed === '') return 0;

  const isNegative = /^\(.*\)$/.test(trimmed);
  let cleaned = trimmed.replace(/^\(|\)$/g, '');
  // Strip currency symbols/codes wrapping the number ("Rs. ", "$", "USD ", " INR") —
  // done before the charset filter so a stray period in "Rs." doesn't get
  // mistaken for a decimal point.
  cleaned = cleaned.replace(/^[^0-9-]+/, '').replace(/[^0-9]+$/, '');
  cleaned = cleaned.replace(/[^0-9.,-]/g, '');
  if (cleaned === '') return 0;

  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');

  if (lastComma > -1 && lastDot > -1) {
    // Both separators present — whichever comes last is the decimal point.
    cleaned = lastComma > lastDot
      ? cleaned.replace(/\./g, '').replace(',', '.') // "1.200,50" (EU style)
      : cleaned.replace(/,/g, '');                    // "1,200.50" (US style)
  } else if (lastComma > -1) {
    // Only commas: 3-digit groups like "1,200" or "12,345,678" are thousands
    // separators; anything else ("1200,5") is a decimal comma.
    cleaned = /^\d{1,3}(,\d{3})+$/.test(cleaned) ? cleaned.replace(/,/g, '') : cleaned.replace(',', '.');
  }
  // Only dots, or nothing: already in parseFloat-friendly form.

  const num = parseFloat(cleaned);
  if (isNaN(num)) return 0;
  return isNegative ? -num : num;
}

// Merge sheet-derived values with whatever's already in daily_performance,
// honoring writeGoogle/writeMeta so this function never clobbers a side that's
// owned by sync-google-ads / sync-meta-ads. Mirrors the preserve-the-other-side
// logic in those two functions.
function buildDailyRow(
  existing: { google_spend?: number; google_leads?: number; meta_spend?: number; meta_leads?: number } | null,
  sheetValues: { googleSpend: number; googleLeads: number; metaSpend: number; metaLeads: number },
  writeGoogle: boolean,
  writeMeta: boolean,
  // undefined = the sheet has no positive column mapped (leave the stored value alone);
  // null = mapped but this day's cell is empty (store 'not recorded', not 0)
  positiveLeads?: number | null,
) {
  const googleSpend = writeGoogle ? sheetValues.googleSpend : existing?.google_spend ?? 0;
  const googleLeads = writeGoogle ? sheetValues.googleLeads : existing?.google_leads ?? 0;
  const metaSpend = writeMeta ? sheetValues.metaSpend : existing?.meta_spend ?? 0;
  const metaLeads = writeMeta ? sheetValues.metaLeads : existing?.meta_leads ?? 0;

  const googleCPL = googleLeads > 0 ? googleSpend / googleLeads : 0;
  const metaCPL = metaLeads > 0 ? metaSpend / metaLeads : 0;
  const totalLeads = googleLeads + metaLeads;
  const totalSpend = googleSpend + metaSpend;
  const averageCPL = totalLeads > 0 ? totalSpend / totalLeads : 0;

  const row: Record<string, number | null> = { average_cpl: averageCPL };
  // Only written when the sheet records it, so other clients are untouched
  if (positiveLeads !== undefined) row.positive_leads = positiveLeads;
  if (writeGoogle) {
    row.google_spend = googleSpend;
    row.google_leads = googleLeads;
    row.google_cpl = googleCPL;
  }
  if (writeMeta) {
    row.meta_spend = metaSpend;
    row.meta_leads = metaLeads;
    row.meta_cpl = metaCPL;
  }
  return row;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const auth = await authorizeSyncRequest(req);
  if (!auth.ok) {
    return new Response(
      JSON.stringify({ success: false, error: auth.error }),
      { status: auth.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  const supabaseClient = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  );
  // Declared outside the try so the catch block can still log a failure
  // against the right client if something throws after this point.
  let clientIdForLog: string | undefined;

  try {

    const {
      clientId,
      writeGoogle = true,
      writeMeta = true,
    }: { clientId?: string; writeGoogle?: boolean; writeMeta?: boolean } = await req.json().catch(() => ({}));
    clientIdForLog = clientId;

    // Scheduled fan-out: with no clientId, the cron (SYNC_SECRET only) syncs
    // every client that has a sheet, writing just the side(s) with no ad
    // account connected (the same rule the dashboard uses). Each client runs
    // as its own invocation so one bad sheet can't fail the rest.
    if (!clientId) {
      const syncSecret = Deno.env.get('SYNC_SECRET');
      if (!syncSecret || req.headers.get('Authorization') !== `Bearer ${syncSecret}`) {
        throw new Error('Client ID is required');
      }
      const { data: sheetClients, error: listError } = await supabaseClient
        .from('clients')
        .select('id, google_ads_customer_id, meta_ad_account_id')
        .not('google_sheets_url', 'is', null);
      if (listError) throw listError;

      const selfUrl = `${Deno.env.get('SUPABASE_URL')}/functions/v1/sync-sheet-data`;
      const jobs = (sheetClients ?? [])
        .map((c) => ({ clientId: c.id, writeGoogle: !c.google_ads_customer_id, writeMeta: !c.meta_ad_account_id }))
        .filter((b) => b.writeGoogle || b.writeMeta);

      // Each client is its own invocation; run them 5 at a time in the
      // background so the cron request returns at once instead of hitting the
      // 150s gateway timeout. Per-client outcomes land in sync_logs.
      const runAll = async () => {
        for (let i = 0; i < jobs.length; i += 5) {
          await Promise.allSettled(
            jobs.slice(i, i + 5).map(async (body) => {
              try {
                const res = await fetch(selfUrl, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${syncSecret}` },
                  body: JSON.stringify(body),
                });
                await res.body?.cancel();
                if (!res.ok) console.error('Sheet fan-out: client', body.clientId, 'returned', res.status);
              } catch (err) {
                console.error('Sheet fan-out failed for client', body.clientId, err);
              }
            }),
          );
        }
      };
      // deno-lint-ignore no-explicit-any
      const runtime = (globalThis as any).EdgeRuntime;
      if (runtime?.waitUntil) runtime.waitUntil(runAll());
      else await runAll();

      return new Response(
        JSON.stringify({ success: true, dispatched: jobs.length }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Skip entirely if the caller doesn't want either side written (defensive; the
    // Dashboard only invokes this when at least one side needs the sheet).
    if (!writeGoogle && !writeMeta) {
      return new Response(
        JSON.stringify({ success: true, message: 'Nothing to sync (both sides handled by APIs)' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Get today's date to limit syncing to current date only
    const today = new Date();
    today.setHours(23, 59, 59, 999); // End of today
    console.log('Syncing only up to date:', today.toISOString().split('T')[0]);

    if (!clientId) {
      throw new Error('Client ID is required');
    }

    console.log('Syncing sheet data for client:', clientId);

    // sync_logs.sync_date is normally "the day of data this run covers" for
    // the other syncs (yesterday); a sheet sync processes many dates at
    // once, so this instead just marks when the attempt itself ran — enough
    // for a UI staleness/failure indicator.
    const todaysDate = new Date().toISOString().split('T')[0];
    const logSync = (status: 'success' | 'failed', recordsSynced: number, errorMessage?: string) =>
      supabaseClient.from('sync_logs').insert({
        client_id: clientId,
        sync_date: todaysDate,
        platform: 'sheets',
        status,
        records_synced: recordsSynced,
        error_message: errorMessage ?? null,
      });

    const { data: client, error: clientError } = await supabaseClient
      .from('clients')
      .select('google_sheets_url, google_sheets_api_key, sheet_column_mappings')
      .eq('id', clientId)
      .single();

    if (clientError || !client) {
      throw new Error('Client not found');
    }

    if (!client.google_sheets_url) {
      await logSync('failed', 0, 'No Google Sheets URL configured');
      return new Response(
        JSON.stringify({ success: false, message: 'No Google Sheets URL configured' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const mappings = client.sheet_column_mappings as SheetColumnMappings;

    if (!mappings || !mappings.dateColumn) {
      await logSync('failed', 0, 'Column mappings not configured');
      return new Response(
        JSON.stringify({ success: false, message: 'Column mappings not configured' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Get date formats from mappings, with fallbacks
    // Support legacy dateFormat field as well as newer firstRowDateFormat/otherRowsDateFormat
    const legacyDateFormat = (mappings as any).dateFormat || 'mm/dd/yyyy';
    const firstRowDateFormat = mappings.firstRowDateFormat || legacyDateFormat;
    const otherRowsDateFormat = mappings.otherRowsDateFormat || legacyDateFormat;
    
    console.log(`Date formats - First row: ${firstRowDateFormat}, Other rows: ${otherRowsDateFormat}`);

    const sheetIdMatch = client.google_sheets_url.match(/\/d\/([a-zA-Z0-9-_]+)/);
    if (!sheetIdMatch) {
      throw new Error('Invalid Google Sheets URL');
    }
    const spreadsheetId = sheetIdMatch[1];
    
    const gidMatch = client.google_sheets_url.match(/[#&]gid=([0-9]+)/);
    const gid = gidMatch ? gidMatch[1] : '0';

    console.log(`Sheet ID: ${spreadsheetId}, GID: ${gid}`);

    const colToIndex = (col: string): number => {
      let index = 0;
      for (let i = 0; i < col.length; i++) {
        index = index * 26 + (col.charCodeAt(i) - 'A'.charCodeAt(0) + 1);
      }
      return index - 1;
    };

    const dateColIndex = colToIndex(mappings.dateColumn);
    const googleSpendColIndex = mappings.googleSpendColumn ? colToIndex(mappings.googleSpendColumn) : -1;
    const googleLeadsColIndex = mappings.googleLeadsColumn ? colToIndex(mappings.googleLeadsColumn) : -1;
    const metaSpendColIndex = mappings.metaSpendColumn ? colToIndex(mappings.metaSpendColumn) : -1;
    const metaLeadsColIndex = mappings.metaLeadsColumn ? colToIndex(mappings.metaLeadsColumn) : -1;
    const positiveColIndex = mappings.positiveLeadsColumn ? colToIndex(mappings.positiveLeadsColumn.toUpperCase()) : -1;

    let syncedCount = 0;
    let skippedCount = 0;
    let writeErrors = 0;
    let dataRowNumber = 0; // Track which data row we're on (after headers)

    // Prefer the Sheets API when a key is configured, but fall back to the
    // public CSV export if that call fails — the API range is hardcoded to a
    // tab literally named "Sheet1", so it breaks on renamed tabs (the sheet
    // URL's gid is ignored by the API path), and keys can expire. The CSV
    // export honors the gid and needs no key for public sheets.
    let apiRows: string[][] | null = null;
    if (client.google_sheets_api_key) {
      console.log('Using API key');
      const range = 'Sheet1!A3:Z100'; // Skip first two header rows, limit rows
      const sheetsUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}?key=${client.google_sheets_api_key}`;
      const response = await fetch(sheetsUrl);
      if (response.ok) {
        const data = await response.json();
        apiRows = data.values || [];
      } else {
        console.warn(`Sheets API fetch failed (${response.status}) — falling back to public CSV export`);
      }
    }

    if (apiRows === null) {
      console.log('Using CSV export - streaming line by line');
      const csvUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?format=csv&gid=${gid}`;
      
      const csvResponse = await fetch(csvUrl);
      if (!csvResponse.ok) {
        throw new Error('Failed to fetch CSV from Google Sheets');
      }

      const reader = csvResponse.body?.getReader();
      if (!reader) throw new Error('No response body');

      const decoder = new TextDecoder();
      let buffer = '';
      let lineNumber = 0;

      while (true) {
        const { done, value } = await reader.read();
        
        if (value) {
          buffer += decoder.decode(value, { stream: true });
        }

        if (done) {
          // Process last line
          if (buffer.trim()) {
            lineNumber++;
            if (lineNumber > 2) { // Skip first two header rows
              dataRowNumber++;
              await processCSVLine(buffer, lineNumber, dataRowNumber);
            }
          }
          break;
        }

        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (!line.trim()) continue;
          
          lineNumber++;
          
          // Skip first TWO lines (name row + header row)
          if (lineNumber <= 2) {
            console.log(`Skipping row ${lineNumber} (header)`);
            continue;
          }

          dataRowNumber++;
          await processCSVLine(line, lineNumber, dataRowNumber);
        }
      }

      async function processCSVLine(line: string, lineNum: number, dataRowNum: number) {
        try {
          // Parse CSV line (handle quoted fields)
          const row: string[] = [];
          let current = '';
          let inQuotes = false;

          for (let i = 0; i < line.length; i++) {
            const char = line[i];
            if (char === '"') {
              inQuotes = !inQuotes;
            } else if (char === ',' && !inQuotes) {
              row.push(current.trim());
              current = '';
            } else {
              current += char;
            }
          }
          row.push(current.trim());

          const dateValue = row[dateColIndex];
          if (!dateValue) {
            skippedCount++;
            return;
          }

          // Use first row format for first data row, other format for rest
          const dateFormat = dataRowNum === 1 ? firstRowDateFormat : otherRowsDateFormat;
          const date = parseDate(dateValue, dateFormat);
          
          if (!date) {
            console.log(`Line ${lineNum} (data row ${dataRowNum}): Invalid date format: ${dateValue} (expected ${dateFormat})`);
            skippedCount++;
            return;
          }

          const parsedDate = date.toISOString().split('T')[0];

          // Treat empty values as 0
          const googleSpendValue = googleSpendColIndex >= 0 ? row[googleSpendColIndex] : '';
          const googleLeadsValue = googleLeadsColIndex >= 0 ? row[googleLeadsColIndex] : '';
          const metaSpendValue = metaSpendColIndex >= 0 ? row[metaSpendColIndex] : '';
          const metaLeadsValue = metaLeadsColIndex >= 0 ? row[metaLeadsColIndex] : '';

          const googleSpend = parseNumber(googleSpendValue);
          const googleLeads = Math.round(parseNumber(googleLeadsValue));
          const metaSpend = parseNumber(metaSpendValue);
          const metaLeads = Math.round(parseNumber(metaLeadsValue));

          // Skip future dates - only sync up to today
          if (date > today) {
            console.log(`Line ${lineNum}: Skipping future date ${parsedDate}`);
            skippedCount++;
            return;
          }

          const month = date.getMonth() + 1;
          const year = date.getFullYear();

          // Look up by (client_id, date) only — that's daily_performance's
          // UNIQUE constraint. Including month/year here made a row whose
          // month column disagreed with its own date invisible to this query:
          // the lookup missed, the insert below then hit the unique constraint
          // and failed, so such a row could never be corrected. month/year are
          // re-derived from the date on write instead.
          const { data: existing } = await supabaseClient
            .from('daily_performance')
            .select('id, google_spend, google_leads, meta_spend, meta_leads')
            .eq('client_id', clientId)
            .eq('date', parsedDate)
            .maybeSingle();

          const dailyRow = buildDailyRow(
            existing,
            { googleSpend, googleLeads, metaSpend, metaLeads },
            writeGoogle,
            writeMeta,
            positiveColIndex >= 0 ? ((row[positiveColIndex] ?? '').trim() === '' ? null : Math.round(parseNumber(row[positiveColIndex]))) : undefined,
          );

          if (existing) {
            const { error: writeError } = await supabaseClient
              .from('daily_performance')
              .update({ month, year, ...dailyRow })
              .eq('id', existing.id);
            if (writeError) {
              console.error(`Update failed for line ${lineNum} (${parsedDate}):`, writeError.message);
              writeErrors++;
              return;
            }
          } else {
            const { error: writeError } = await supabaseClient
              .from('daily_performance')
              .upsert({ client_id: clientId, date: parsedDate, month, year, ...dailyRow }, { onConflict: 'client_id,date' });
            if (writeError) {
              console.error(`Write failed for line ${lineNum} (${parsedDate}):`, writeError.message);
              writeErrors++;
              return;
            }
          }
          syncedCount++;
        } catch (error) {
          console.error(`Error processing line ${lineNum}:`, error);
          skippedCount++;
        }
      }
    } else {
      // Rows were already fetched from the Sheets API above.
      const rows = apiRows;

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const dataRowNum = i + 1; // 1-indexed data row number
        
        const dateValue = row[dateColIndex];
        if (!dateValue) continue;

        // Use first row format for first data row, other format for rest
        const dateFormat = dataRowNum === 1 ? firstRowDateFormat : otherRowsDateFormat;
        const date = parseDate(dateValue, dateFormat);
        
        if (!date) {
          console.log(`Row ${i + 3}: Invalid date format: ${dateValue} (expected ${dateFormat})`);
          continue;
        }

        const parsedDate = date.toISOString().split('T')[0];

        // Treat empty values as 0
        const googleSpendValue = googleSpendColIndex >= 0 ? row[googleSpendColIndex] : '';
        const googleLeadsValue = googleLeadsColIndex >= 0 ? row[googleLeadsColIndex] : '';
        const metaSpendValue = metaSpendColIndex >= 0 ? row[metaSpendColIndex] : '';
        const metaLeadsValue = metaLeadsColIndex >= 0 ? row[metaLeadsColIndex] : '';

        const googleSpend = parseNumber(googleSpendValue);
        const googleLeads = Math.round(parseNumber(googleLeadsValue));
        const metaSpend = parseNumber(metaSpendValue);
        const metaLeads = Math.round(parseNumber(metaLeadsValue));

        // Skip future dates - only sync up to today
        if (date > today) {
          console.log(`Row ${i + 3}: Skipping future date ${parsedDate}`);
          skippedCount++;
          continue;
        }

        const month = date.getMonth() + 1;
        const year = date.getFullYear();

        const { data: existing } = await supabaseClient
          .from('daily_performance')
          .select('id, google_spend, google_leads, meta_spend, meta_leads')
          .eq('client_id', clientId)
          .eq('date', parsedDate)
          .maybeSingle();

        const dailyRow = buildDailyRow(
          existing,
          { googleSpend, googleLeads, metaSpend, metaLeads },
          writeGoogle,
          writeMeta,
          positiveColIndex >= 0 ? ((row[positiveColIndex] ?? '').trim() === '' ? null : Math.round(parseNumber(row[positiveColIndex]))) : undefined,
        );

        if (existing) {
          const { error: writeError } = await supabaseClient
            .from('daily_performance')
            .update({ month, year, ...dailyRow })
            .eq('id', existing.id);
          if (writeError) {
            console.error(`Update failed for row ${i + 3} (${parsedDate}):`, writeError.message);
            writeErrors++;
            continue;
          }
        } else {
          const { error: writeError } = await supabaseClient
            .from('daily_performance')
            .upsert({ client_id: clientId, date: parsedDate, month, year, ...dailyRow }, { onConflict: 'client_id,date' });
          if (writeError) {
            console.error(`Write failed for row ${i + 3} (${parsedDate}):`, writeError.message);
            writeErrors++;
            continue;
          }
        }
        syncedCount++;
      }
    }

    console.log(`Sync complete: ${syncedCount} synced, ${skippedCount} skipped, ${writeErrors} write errors`);

    await logSync(
      writeErrors === 0 ? 'success' : 'failed',
      syncedCount,
      writeErrors > 0 ? `${writeErrors} row(s) failed to write` : undefined,
    );

    return new Response(
      JSON.stringify({
        success: writeErrors === 0,
        message: writeErrors === 0
          ? `Synced ${syncedCount} records, skipped ${skippedCount}`
          : `Synced ${syncedCount} records, skipped ${skippedCount}, ${writeErrors} row(s) failed to write`,
        syncedCount,
        skippedCount,
        writeErrors
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Error in sync:', error);
    const message = error instanceof Error ? error.message : 'Unknown error';
    if (clientIdForLog) {
      await supabaseClient.from('sync_logs').insert({
        client_id: clientIdForLog,
        sync_date: new Date().toISOString().split('T')[0],
        platform: 'sheets',
        status: 'failed',
        records_synced: 0,
        error_message: message,
      });
    }
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});