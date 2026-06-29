import { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { ClientScope, DailyPerformance, MarketingActivity, ContentTargets } from '@/types/dashboard';
import { MOCK_CLIENTS } from '@/utils/mockData';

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

  const fetchMonthlyData = useCallback(async (showLoading = true) => {
    if (!clientId) {
      setLoading(false);
      return;
    }
    
    // Only show loading on initial load, not on realtime updates
    if (showLoading && isInitialLoadRef.current) {
      setLoading(true);
    }

    if (clientId.startsWith('mock-')) {
      const mockClient = MOCK_CLIENTS.find(c => c.id === clientId);
      if (mockClient) {
        setScope({
          totalScope: mockClient.totalScope,
          dailyBudget: mockClient.totalScope / 30,
          googleBudget: mockClient.totalScope * (mockClient.googleBudgetPct / 100),
          googleBudgetPercentage: mockClient.googleBudgetPct,
          googleLeads: Math.round((mockClient.leads || 0) * (mockClient.googleBudgetPct / 100)),
          googleCPL: 0,
          metaBudget: mockClient.totalScope * (mockClient.metaBudgetPct / 100),
          metaBudgetPercentage: mockClient.metaBudgetPct,
          metaLeads: Math.round((mockClient.leads || 0) * (mockClient.metaBudgetPct / 100)),
          metaCPL: 0,
          averageCPL: 0,
          target: mockClient.totalScope,
          clientChurning: 0,
          valueAdd: 0,
          clientRating: 5,
          contentTargets: {},
          siteVisitTarget: 0,
          costPerSiteVisitTarget: 0,
        });

        const gPct = mockClient.googleBudgetPct / 100;
        const mPct = mockClient.metaBudgetPct / 100;
        const totalGSpend = mockClient.spend * gPct;
        const totalMSpend = mockClient.spend * mPct;
        const totalGLeads = Math.round((mockClient.leads || 0) * gPct);
        const totalMLeads = Math.round((mockClient.leads || 0) * mPct);

        const currentDay = new Date().getDate();
        const daysElapsed = currentDay;
        
        const dailyGSpend = totalGSpend / daysElapsed;
        const dailyMSpend = totalMSpend / daysElapsed;
        const dailyGLeads = totalGLeads / daysElapsed;
        const dailyMLeads = totalMLeads / daysElapsed;

        const dailyPerformances = [];
        let runningGSpend = 0;
        let runningMSpend = 0;
        let runningGLeads = 0;
        let runningMLeads = 0;

        // Generate realistic daily variance
        const dailyWeights = Array.from({ length: daysElapsed }, () => 0.7 + Math.random() * 0.6);
        const totalWeight = dailyWeights.reduce((a, b) => a + b, 0);
        let accumulatedWeight = 0;

        for (let i = 0; i < daysElapsed; i++) {
          accumulatedWeight += dailyWeights[i];
          const progress = accumulatedWeight / totalWeight;

          const targetGSpend = progress * totalGSpend;
          const targetMSpend = progress * totalMSpend;
          const targetGLeads = Math.round(progress * totalGLeads);
          const targetMLeads = Math.round(progress * totalMLeads);
          
          const gSpend = targetGSpend - runningGSpend;
          const mSpend = targetMSpend - runningMSpend;
          const gLeadsInt = targetGLeads - runningGLeads;
          const mLeadsInt = targetMLeads - runningMLeads;

          runningGSpend += gSpend;
          runningMSpend += mSpend;
          runningGLeads += gLeadsInt;
          runningMLeads += mLeadsInt;

          // Format date as YYYY-MM-DD
          const d = new Date(year, month - 1, i + 1);
          const dateStr = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

          dailyPerformances.push({
            date: dateStr,
            googleSpend: gSpend,
            googleLeads: gLeadsInt,
            googleCPL: gLeadsInt > 0 ? gSpend / gLeadsInt : 0,
            metaSpend: mSpend,
            metaLeads: mLeadsInt,
            metaCPL: mLeadsInt > 0 ? mSpend / mLeadsInt : 0,
            averageCPL: (gLeadsInt + mLeadsInt) > 0 ? (gSpend + mSpend) / (gLeadsInt + mLeadsInt) : 0,
          });
        }

        setDailyPerformance(dailyPerformances);
        setMarketingActivities({});
        setLoading(false);
      }
      return;
    }

    // Fetch scope for the month
    const { data: scopeData, error: scopeError } = await supabase
      .from('client_scopes')
      .select('*')
      .eq('client_id', clientId)
      .eq('month', month)
      .eq('year', year)
      .maybeSingle();

    if (scopeError) {
      console.error('Error fetching scope:', scopeError);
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
      const { error } = await supabase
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
        })
        .eq('id', existing.id);

      if (error) throw error;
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
