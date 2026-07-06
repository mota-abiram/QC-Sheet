import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.76.1';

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
}

// Parse date based on format - auto-detects separator (/ or -) and auto-corrects yyyy-first
function parseDate(dateStr: string, format: string): Date | null {
  const trimmed = dateStr.trim();

  try {
    let day: number, month: number, year: number;

    const separator = trimmed.includes('/') ? '/' : trimmed.includes('-') ? '-' : null;
    if (!separator) {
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

    // Validate ranges — reject obviously bad parses (day>31, month>11, etc.)
    if (
      isNaN(month) || isNaN(day) || isNaN(year) ||
      month < 0 || month > 11 ||
      day < 1 || day > 31 ||
      year < 1970 || year > 2100
    ) {
      console.log(`Rejected date "${trimmed}" with format "${format}" → y=${year} m=${month + 1} d=${day}`);
      return null;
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

// Merge sheet-derived values with whatever's already in daily_performance,
// honoring writeGoogle/writeMeta so this function never clobbers a side that's
// owned by sync-google-ads / sync-meta-ads. Mirrors the preserve-the-other-side
// logic in those two functions.
function buildDailyRow(
  existing: { google_spend?: number; google_leads?: number; meta_spend?: number; meta_leads?: number } | null,
  sheetValues: { googleSpend: number; googleLeads: number; metaSpend: number; metaLeads: number },
  writeGoogle: boolean,
  writeMeta: boolean,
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

  const row: Record<string, number> = { average_cpl: averageCPL };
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

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const {
      clientId,
      writeGoogle = true,
      writeMeta = true,
    }: { clientId: string; writeGoogle?: boolean; writeMeta?: boolean } = await req.json();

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

    const { data: client, error: clientError } = await supabaseClient
      .from('clients')
      .select('google_sheets_url, google_sheets_api_key, sheet_column_mappings')
      .eq('id', clientId)
      .single();

    if (clientError || !client) {
      throw new Error('Client not found');
    }

    if (!client.google_sheets_url) {
      return new Response(
        JSON.stringify({ success: false, message: 'No Google Sheets URL configured' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const mappings = client.sheet_column_mappings as SheetColumnMappings;
    
    if (!mappings || !mappings.dateColumn) {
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

    let syncedCount = 0;
    let skippedCount = 0;
    let dataRowNumber = 0; // Track which data row we're on (after headers)

    // For public sheets, use CSV export
    if (!client.google_sheets_api_key) {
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

          const googleSpend = googleSpendValue === '' || googleSpendValue === undefined ? 0 : parseFloat(googleSpendValue) || 0;
          const googleLeads = googleLeadsValue === '' || googleLeadsValue === undefined ? 0 : parseInt(googleLeadsValue) || 0;
          const metaSpend = metaSpendValue === '' || metaSpendValue === undefined ? 0 : parseFloat(metaSpendValue) || 0;
          const metaLeads = metaLeadsValue === '' || metaLeadsValue === undefined ? 0 : parseInt(metaLeadsValue) || 0;

          // Skip future dates - only sync up to today
          if (date > today) {
            console.log(`Line ${lineNum}: Skipping future date ${parsedDate}`);
            skippedCount++;
            return;
          }

          const month = date.getMonth() + 1;
          const year = date.getFullYear();

          const { data: existing } = await supabaseClient
            .from('daily_performance')
            .select('id, google_spend, google_leads, meta_spend, meta_leads')
            .eq('client_id', clientId)
            .eq('date', parsedDate)
            .eq('month', month)
            .eq('year', year)
            .maybeSingle();

          const row = buildDailyRow(
            existing,
            { googleSpend, googleLeads, metaSpend, metaLeads },
            writeGoogle,
            writeMeta,
          );

          if (existing) {
            await supabaseClient
              .from('daily_performance')
              .update(row)
              .eq('id', existing.id);
          } else {
            await supabaseClient
              .from('daily_performance')
              .insert({ client_id: clientId, date: parsedDate, month, year, ...row });
          }
          syncedCount++;
        } catch (error) {
          console.error(`Error processing line ${lineNum}:`, error);
          skippedCount++;
        }
      }
    } else {
      // API key path
      console.log('Using API key');
      const range = 'Sheet1!A3:Z100'; // Skip first two header rows, limit rows
      const sheetsUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}?key=${client.google_sheets_api_key}`;

      const response = await fetch(sheetsUrl);
      if (!response.ok) throw new Error('Failed to fetch from Sheets API');

      const data = await response.json();
      const rows = data.values || [];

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

        const googleSpend = googleSpendValue === '' || googleSpendValue === undefined ? 0 : parseFloat(googleSpendValue) || 0;
        const googleLeads = googleLeadsValue === '' || googleLeadsValue === undefined ? 0 : parseInt(googleLeadsValue) || 0;
        const metaSpend = metaSpendValue === '' || metaSpendValue === undefined ? 0 : parseFloat(metaSpendValue) || 0;
        const metaLeads = metaLeadsValue === '' || metaLeadsValue === undefined ? 0 : parseInt(metaLeadsValue) || 0;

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
          .eq('month', month)
          .eq('year', year)
          .maybeSingle();

        const row = buildDailyRow(
          existing,
          { googleSpend, googleLeads, metaSpend, metaLeads },
          writeGoogle,
          writeMeta,
        );

        if (existing) {
          await supabaseClient
            .from('daily_performance')
            .update(row)
            .eq('id', existing.id);
        } else {
          await supabaseClient
            .from('daily_performance')
            .insert({ client_id: clientId, date: parsedDate, month, year, ...row });
        }
        syncedCount++;
      }
    }

    console.log(`Sync complete: ${syncedCount} synced, ${skippedCount} skipped`);

    return new Response(
      JSON.stringify({ 
        success: true, 
        message: `Synced ${syncedCount} records, skipped ${skippedCount}`,
        syncedCount,
        skippedCount
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Error in sync:', error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});