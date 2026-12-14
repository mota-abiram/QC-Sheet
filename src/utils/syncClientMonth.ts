import { supabase } from "@/integrations/supabase/client";
import { Client } from "@/types/dashboard";

/**
 * Syncs one client's whole month (day 1 to today, or the full month for past
 * months) into daily_performance. Each platform comes from the connected ad
 * account, else from the client's sheet. Resolves to the sources that failed,
 * or null when the client has no data source at all.
 */
export async function syncClientMonth(client: Client, month: number, year: number): Promise<string[] | null> {
  const hasGoogleAds = !!client.googleAdsCustomerId;
  const hasMeta = !!client.metaAdAccountId;
  const hasSheet = !!client.googleSheetsUrl;
  if (!hasGoogleAds && !hasMeta && !hasSheet) return null;

  const startDate = new Date(Date.UTC(year, month - 1, 1)).toISOString().split("T")[0];
  // Past months sync through their own last day, not through "today".
  const monthEnd = new Date(Date.UTC(year, month, 0));
  const today = new Date();
  const endDate = (monthEnd.getTime() < today.getTime() ? monthEnd : today).toISOString().split("T")[0];

  const failures: string[] = [];
  // These functions return HTTP 200 with success:false for expected failures
  const run = async (name: string, fn: string, body: object) => {
    const { data, error } = await supabase.functions.invoke(fn, { body });
    if (error || data?.success === false) {
      console.error(`${name} sync error:`, error || data);
      failures.push(name);
    }
  };

  const range = { clientId: client.id, startDate, endDate };
  if (hasGoogleAds) await run("Google Ads", "sync-google-ads", range);
  if (hasMeta) await run("Meta Ads", "sync-meta-ads", range);
  // The sheet fills in whichever side has no ad account
  if (hasSheet && (!hasGoogleAds || !hasMeta)) {
    await run("Sheet", "sync-sheet-data", { clientId: client.id, writeGoogle: !hasGoogleAds, writeMeta: !hasMeta });
  }
  // Lead quality (Positive ratings) from the client's lead tabs, when configured
  if (hasSheet) await run("Lead quality", "sync-lead-quality", range);
  return failures;
}
