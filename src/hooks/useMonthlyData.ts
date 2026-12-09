import { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { ClientScope, DailyPerformance, MarketingActivity, ContentTargets } from '@/types/dashboard';

// Budgets carry forward, so a month that has no scope row of its own inherits
// the previous month's budget/targets. Past months are left alone — an empty
// month that has already gone by is history, not a month waiting to be filled.
const isPastMonth = (month: number, year: number) => {
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();
  return year < currentYear || (year === currentYear && month < currentMonth);
};

export const useMonthlyData = (clientId: string | undefined, month: number, year: number) => {
  // All useState hooks first
  const [scope, setScope] = useState<ClientScope | null>(null);
  const [dailyPerformance, setDailyPerformance] = useState<DailyPerformance[]>([]);
  const [marketingActivities, setMarketingActivities] = useState<Record<string, MarketingActivity>>({});
  const [loading, setLoading] = useState(true);
  
  // All useRef hooks next
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isInitialLoadRef = useRef(true);
  const paramsRef = useRef({ clientId, month, year });
  const fetchRef = useRef<((showLoading?: boolean) => Promise<void>) | null>(null);
  // Guards against an in-flight fetch for a previous client/month/year
  // resolving after a newer one has already started (e.g. clicking through
  // clients quickly) and overwriting the current view with stale data.
  const requestIdRef = useRef(0);

  const fetchMonthlyData = useCallback(async (showLoading = true) => {
    if (!clientId) {
      setLoading(false);
      return;
    }

    const requestId = ++requestIdRef.current;
    const isStale = () => requestId !== requestIdRef.current;

    // Only show loading on initial load, not on realtime updates
    if (showLoading && isInitialLoadRef.current) {
      setLoading(true);
    }

    // Fetch scope for the month
    const fetchScopeRow = async () => {
      const { data, error } = await supabase
        .from('client_scopes')
        .select('*')
        .eq('client_id', clientId)
        .eq('month', month)
        .eq('year', year)
        .maybeSingle();

      if (error) {
        console.error('Error fetching scope:', error);
      }

      return data;
    };

    let scopeData = await fetchScopeRow();

    if (isStale()) return;

    // No scope of its own yet: carry the previous month's budget forward. A
    // nightly job does this for every client, but doing it here too means a
    // dashboard opened before that job runs (or a client whose previous month
    // was filled in late) still shows the carried budget right away.
    if (!scopeData && !isPastMonth(month, year)) {
      const { error: carryError } = await supabase.rpc('carry_forward_client_scopes', {
        p_month: month,
        p_year: year,
        p_client_id: clientId,
      });

      if (carryError) {
        console.error('Error carrying budget forward:', carryError);
      } else {
        scopeData = await fetchScopeRow();
      }

      if (isStale()) return;
    }

    if (scopeData) {
      setScope({
        totalScope: Number(scopeData.total_scope),
        dailyBudget: Number(scopeData.daily_budget),
        googleBudget: Number(scopeData.google_budget),
        googleBudgetPercentage: Number(scopeData.google_budget_percentage),
        googleLeads: scopeData.google_leads,
        googleCPL: Number(scopeData.google_cpl),
        metaBudget: Number(scopeData.meta_budget),
        metaBudgetPercentage: Number(scopeData.meta_budget_percentage),
        metaLeads: scopeData.meta_leads,
        metaCPL: Number(scopeData.meta_cpl),
        averageCPL: Number(scopeData.average_cpl),
        target: scopeData.target,
        clientChurning: Number(scopeData.client_churning),
        valueAdd: Number(scopeData.value_add),
        clientRating: Number(scopeData.client_rating),
        contentTargets: (scopeData.content_targets as ContentTargets) || {},
        siteVisitTarget: Number(scopeData.site_visit_target) || 0,
        costPerSiteVisitTarget: Number(scopeData.cost_per_site_visit_target) || 0,
        manualSiteVisits: scopeData.manual_site_visits ?? undefined,
        hotstarSpend: scopeData.hotstar_spend ?? undefined,
        positivePercentage: scopeData.positive_percentage ?? undefined,
        positivePercentageTarget: scopeData.positive_percentage_target ?? undefined,
      });
    } else {
      setScope(null);
    }

    // Fetch daily performance for the month
    const { data: perfData, error: perfError } = await supabase
      .from('daily_performance')
      .select('*')
      .eq('client_id', clientId)
      .eq('month', month)
      .eq('year', year)
      .order('date', { ascending: true });

    if (isStale()) return;

    if (perfError) {
      console.error('Error fetching performance:', perfError);
    }

    if (perfData) {
      setDailyPerformance(
        perfData.map((p) => ({
          date: p.date,
          googleSpend: Number(p.google_spend),
          googleLeads: p.google_leads,
          googleCPL: Number(p.google_cpl),
          metaSpend: Number(p.meta_spend),
          metaLeads: p.meta_leads,
          metaCPL: Number(p.meta_cpl),
          averageCPL: Number(p.average_cpl),
          positiveLeads: p.positive_leads,
          googlePositiveLeads: p.google_positive_leads,
          metaPositiveLeads: p.meta_positive_leads,
        }))
      );
    }

    // Fetch marketing activities for the month
    const { data: activitiesData, error: activitiesError } = await supabase
      .from('marketing_activities')
      .select('*')
      .eq('client_id', clientId)
      .eq('month', month)
      .eq('year', year);

    if (isStale()) return;

    if (activitiesError) {
      console.error('Error fetching activities:', activitiesError);
    }

    if (activitiesData) {
      const activitiesMap: Record<string, MarketingActivity> = {};
      activitiesData.forEach((a) => {
        activitiesMap[a.date] = {
          fbInsta: a.fb_insta as number,
          linkedinBlogs: a.linkedin_blogs as number,
          whatsappBlast: a.whatsapp_blast as number,
          emailMarketing: a.email_marketing as number,
          website: a.website as number,
          youtube: a.youtube as number,
          adroll: a.adroll as number,
        };
      });
      setMarketingActivities(activitiesMap);
    }

    setLoading(false);
    isInitialLoadRef.current = false;
  }, [clientId, month, year]);

  // Update refs when values change - keep refs synced
  useEffect(() => {
    paramsRef.current = { clientId, month, year };
    fetchRef.current = fetchMonthlyData;
  });

  // Reset initial load flag and fetch when client/month/year changes
  useEffect(() => {
    isInitialLoadRef.current = true;
    fetchMonthlyData(true);
  }, [clientId, month, year, fetchMonthlyData]);

  // Set up real-time subscriptions with debouncing to prevent flickering
  useEffect(() => {
    if (!clientId) return;

    const debouncedRefetch = () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
      debounceRef.current = setTimeout(() => {
        if (fetchRef.current) {
          fetchRef.current(false); // Don't show loading for realtime updates
        }
      }, 1000); // 1 second debounce
    };

    const channel = supabase
      .channel(`monthly-data-${clientId}-${month}-${year}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'daily_performance',
          filter: `client_id=eq.${clientId}`,
        },
        debouncedRefetch
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'client_scopes',
          filter: `client_id=eq.${clientId}`,
        },
        debouncedRefetch
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'marketing_activities',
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
  }, [clientId, month, year]);

  const updateScope = async (updates: Partial<ClientScope>) => {
    if (!clientId) return;

    const { data: existing } = await supabase
      .from('client_scopes')
      .select('id')
      .eq('client_id', clientId)
      .eq('month', month)
      .eq('year', year)
      .maybeSingle();

    if (existing) {
      const { data: updatedRows, error } = await supabase
        .from('client_scopes')
        .update({
          total_scope: updates.totalScope,
          daily_budget: updates.dailyBudget,
          google_budget: updates.googleBudget,
          google_budget_percentage: updates.googleBudgetPercentage,
          meta_budget: updates.metaBudget,
          meta_budget_percentage: updates.metaBudgetPercentage,
          google_leads: updates.googleLeads,
          google_cpl: updates.googleCPL,
          meta_leads: updates.metaLeads,
          meta_cpl: updates.metaCPL,
          average_cpl: updates.averageCPL,
          target: updates.target,
          client_churning: updates.clientChurning,
          value_add: updates.valueAdd,
          client_rating: updates.clientRating,
          content_targets: updates.contentTargets as any || {},
          site_visit_target: updates.siteVisitTarget || 0,
          cost_per_site_visit_target: updates.costPerSiteVisitTarget || 0,
          manual_site_visits: updates.manualSiteVisits ?? null,
          hotstar_spend: updates.hotstarSpend ?? null,
          positive_percentage: updates.positivePercentage ?? null,
          positive_percentage_target: updates.positivePercentageTarget,
        })
        .eq('id', existing.id)
        .select('id');

      if (error) throw error;
      // Row-level security silently skips rows the user can't edit; without
      // this check a blocked save looked successful and the value vanished.
      if (!updatedRows || updatedRows.length === 0) {
        throw new Error("You don't have permission to edit this client's monthly scope");
      }
    } else {
      const { error } = await supabase.from('client_scopes').insert([{
        client_id: clientId,
        month,
        year,
        total_scope: updates.totalScope || 0,
        daily_budget: updates.dailyBudget || 0,
        google_budget: updates.googleBudget || 0,
        google_budget_percentage: updates.googleBudgetPercentage || 0,
        meta_budget: updates.metaBudget || 0,
        meta_budget_percentage: updates.metaBudgetPercentage || 0,
        google_leads: updates.googleLeads || 0,
        google_cpl: updates.googleCPL || 0,
        meta_leads: updates.metaLeads || 0,
        meta_cpl: updates.metaCPL || 0,
        average_cpl: updates.averageCPL || 0,
        target: updates.target || 0,
        client_churning: updates.clientChurning || 0,
        value_add: updates.valueAdd || 0,
        client_rating: updates.clientRating || 0,
        content_targets: updates.contentTargets as any || {},
        site_visit_target: updates.siteVisitTarget || 0,
        cost_per_site_visit_target: updates.costPerSiteVisitTarget || 0,
        manual_site_visits: updates.manualSiteVisits ?? null,
        hotstar_spend: updates.hotstarSpend ?? null,
        positive_percentage: updates.positivePercentage ?? null,
        positive_percentage_target: updates.positivePercentageTarget,
      }]);

      if (error) throw error;
    }

    await fetchMonthlyData();
  };

  const updateMarketingActivity = async (date: string, activity: MarketingActivity) => {
    if (!clientId) return;

    // Update local state immediately for real-time UI update
    setMarketingActivities(prev => ({
      ...prev,
      [date]: activity
    }));

    // Check if record exists
    const { data: existing } = await supabase
      .from('marketing_activities')
      .select('id')
      .eq('client_id', clientId)
      .eq('date', date)
      .eq('month', month)
      .eq('year', year)
      .maybeSingle();

    if (existing) {
      // Update existing record
      const { error } = await supabase
        .from('marketing_activities')
        .update({
          fb_insta: activity.fbInsta,
          linkedin_blogs: activity.linkedinBlogs,
          whatsapp_blast: activity.whatsappBlast,
          email_marketing: activity.emailMarketing,
          website: activity.website,
          youtube: activity.youtube,
          adroll: activity.adroll,
        })
        .eq('id', existing.id);

      if (error) {
        console.error('Error updating marketing activity:', error);
        // Revert on error
        await fetchMonthlyData();
      }
    } else {
      // Insert new record
      const { error } = await supabase
        .from('marketing_activities')
        .insert([{
          client_id: clientId,
          date,
          month,
          year,
          fb_insta: activity.fbInsta,
          linkedin_blogs: activity.linkedinBlogs,
          whatsapp_blast: activity.whatsappBlast,
          email_marketing: activity.emailMarketing,
          website: activity.website,
          youtube: activity.youtube,
          adroll: activity.adroll,
        }]);

      if (error) {
        console.error('Error inserting marketing activity:', error);
        // Revert on error
        await fetchMonthlyData();
      }
    }
  };

  return {
    scope,
    dailyPerformance,
    marketingActivities,
    loading,
    updateScope,
    updateMarketingActivity,
    refetch: fetchMonthlyData,
  };
};
