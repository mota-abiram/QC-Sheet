import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';

// sync_logs isn't in the generated Database types yet (same as daily_metrics).
const db = supabase as any;

export type SyncPlatform = 'google_ads' | 'meta_ads' | 'ga4' | 'sheets';

export const SYNC_PLATFORM_LABELS: Record<SyncPlatform, string> = {
  google_ads: 'Google Ads',
  meta_ads: 'Meta Ads',
  ga4: 'GA4',
  sheets: 'Sheets',
};

export interface SyncStatusEntry {
  platform: SyncPlatform;
  status: 'success' | 'failed';
  syncedAt: string;
  errorMessage: string | null;
}

export interface SyncStatusConfig {
  hasGoogleAds: boolean;
  hasMeta: boolean;
  hasGa4: boolean;
  hasSheet: boolean;
}

// Surfaces the most recent sync_logs row per data source connected on this
// client, so a silently-broken integration (wrong ad account, revoked GA4
// access, a sheet that stopped exporting) shows up on the dashboard instead
// of only being discoverable by querying the database directly.
export const useSyncStatus = (clientId: string | undefined, config: SyncStatusConfig) => {
  const [entries, setEntries] = useState<SyncStatusEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const platforms = useMemo(() => {
    const list: SyncPlatform[] = [];
    if (config.hasGoogleAds) list.push('google_ads');
    if (config.hasMeta) list.push('meta_ads');
    if (config.hasGa4) list.push('ga4');
    if (config.hasSheet) list.push('sheets');
    return list;
  }, [config.hasGoogleAds, config.hasMeta, config.hasGa4, config.hasSheet]);

  const fetchStatus = useCallback(async () => {
    if (!clientId || platforms.length === 0) {
      setEntries([]);
      setLoading(false);
      return;
    }
    setLoading(true);

    const results = await Promise.all(
      platforms.map(async (platform): Promise<SyncStatusEntry | null> => {
        const { data } = await db
          .from('sync_logs')
          .select('status, created_at, error_message')
          .eq('client_id', clientId)
          .eq('platform', platform)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (!data) return null;
        return {
          platform,
          status: data.status,
          syncedAt: data.created_at,
          errorMessage: data.error_message,
        };
      }),
    );

    setEntries(results.filter((r): r is SyncStatusEntry => r !== null));
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId, config.hasGoogleAds, config.hasMeta, config.hasGa4, config.hasSheet]);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  return { entries, loading, refetch: fetchStatus };
};
