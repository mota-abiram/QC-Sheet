import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { ClientActivityType } from './useActivityTypes';

export interface MarketingActivityEntry {
  id: string;
  clientId: string;
  activityTypeId: string;
  date: string;
  month: number;
  year: number;
  count: number;
}

export const useMarketingEntries = (
  clientId: string | undefined,
  month: number,
  year: number,
  clientActivityTypes: ClientActivityType[]
) => {
  const [entries, setEntries] = useState<Record<string, Record<string, number>>>({});
  const [loading, setLoading] = useState(true);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchEntries = useCallback(async (showLoading = true) => {
    if (!clientId) {
      setEntries({});
      setLoading(false);
      return;
    }

    if (clientId.startsWith('mock-')) {
      setEntries({});
      setLoading(false);
      return;
    }

    if (showLoading) {
      setLoading(true);
    }

    const { data, error } = await supabase
      .from('marketing_activity_entries')
      .select('*')
      .eq('client_id', clientId)
      .eq('month', month)
      .eq('year', year);

    if (error) {
      console.error('Error fetching marketing entries:', error);
    } else {
      // Transform to { date: { activityTypeId: count } }
      const entriesMap: Record<string, Record<string, number>> = {};
      data.forEach((entry) => {
        if (!entriesMap[entry.date]) {
          entriesMap[entry.date] = {};
        }
        entriesMap[entry.date][entry.activity_type_id] = entry.count;
      });
      setEntries(entriesMap);
    }
    setLoading(false);
  }, [clientId, month, year]);

  useEffect(() => {
    fetchEntries(true);
  }, [fetchEntries]);

  // Real-time subscription
  useEffect(() => {
    if (!clientId) return;

    const debouncedRefetch = () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
      debounceRef.current = setTimeout(() => {
        fetchEntries(false);
      }, 1000);
    };

    const channel = supabase
      .channel(`marketing-entries-${clientId}-${month}-${year}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'marketing_activity_entries',
          filter: `client_id=eq.${clientId}`,
        },
        debouncedRefetch
      )
      .subscribe();

    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
      supabase.removeChannel(channel);
    };
  }, [clientId, month, year, fetchEntries]);

  const updateEntry = async (date: string, activityTypeId: string, count: number) => {
    if (!clientId) return;

    // Optimistic update
    setEntries((prev) => ({
      ...prev,
      [date]: {
        ...(prev[date] || {}),
        [activityTypeId]: count,
      },
    }));

    const { data: existing } = await supabase
      .from('marketing_activity_entries')
      .select('id')
      .eq('client_id', clientId)
      .eq('activity_type_id', activityTypeId)
      .eq('date', date)
      .maybeSingle();

    if (existing) {
      const { error } = await supabase
        .from('marketing_activity_entries')
        .update({ count })
        .eq('id', existing.id);

      if (error) {
        console.error('Error updating entry:', error);
        await fetchEntries(false);
      }
    } else {
      const dateObj = new Date(date);
      const { error } = await supabase
        .from('marketing_activity_entries')
        .insert({
          client_id: clientId,
          activity_type_id: activityTypeId,
          date,
          month: dateObj.getMonth() + 1,
          year: dateObj.getFullYear(),
          count,
        });

      if (error) {
        console.error('Error inserting entry:', error);
        await fetchEntries(false);
      }
    }
  };

  // Calculate totals for each activity type
  const getActivityTotals = (): Record<string, number> => {
    const totals: Record<string, number> = {};
    Object.values(entries).forEach((dateEntries) => {
      Object.entries(dateEntries).forEach(([activityTypeId, count]) => {
        totals[activityTypeId] = (totals[activityTypeId] || 0) + count;
      });
    });
    return totals;
  };

  return {
    entries,
    loading,
    updateEntry,
    getActivityTotals,
    refetch: fetchEntries,
  };
};
