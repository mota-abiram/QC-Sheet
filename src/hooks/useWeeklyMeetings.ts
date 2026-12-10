import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { getDaysInMonth } from "date-fns";

export interface WeeklyMeeting {
  id: string;
  clientId: string;
  weekNumber: number;
  month: number;
  year: number;
  weekStartDate: string;
  weekEndDate: string;
  // Row 1 - Targets (auto-calculated)
  leadsTarget: number | null;
  siteVisitTarget: number | null;
  costPerSiteVisitTarget: number | null;
  // Row 2 - Actuals (Performance Marketer)
  leadsAchieved: number | null;
  siteVisitsActual: number | null;
  costPerSiteVisitActual: number | null;
  cplActual: number | null;
  // Row 3 - Account Manager
  seoOverview: number | null;
  engagementRate: number | null;
  cpm: number | null;
  // Legacy fields for backward compatibility
  hookRateActual: number | null;
  holdRateActual: number | null;
  ctrActual: number | null;
  qualityPercentActual: number | null;
  positiveLeadsMeta: number | null;
  positiveLeadsGoogle: number | null;
  costPerSiteVisitActualLegacy: number | null;
  weeklySeoRankingsActual: number | null;
  engagementActual: number | null;
  trafficMovementActual: number | null;
  scopeVsDeliverableActual: number | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

interface WeekInfo {
  weekNumber: number;
  startDate: Date;
  endDate: Date;
  label: string;
}

// Helper to format date as YYYY-MM-DD in local timezone
export const formatDateLocal = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const getWeeksInMonth = (month: number, year: number): WeekInfo[] => {
  const weeks: WeekInfo[] = [];
  const daysInMonth = getDaysInMonth(new Date(year, month - 1));
  
  let currentDay = 1;
  let weekNum = 1;
  
  while (currentDay <= daysInMonth) {
    const weekStart = new Date(year, month - 1, currentDay);
    let endDay = currentDay + 6;
    
    // Cap week end at month end
    if (endDay > daysInMonth) {
      endDay = daysInMonth;
    }
    
    const weekEnd = new Date(year, month - 1, endDay);
    
    weeks.push({
      weekNumber: weekNum,
      startDate: weekStart,
      endDate: weekEnd,
      label: `Week ${weekNum} (${weekStart.getDate()}-${weekEnd.getDate()} ${weekStart.toLocaleDateString('en-US', { month: 'short' })})`,
    });
    
    currentDay = endDay + 1;
    weekNum++;
  }
  
  return weeks;
};

// A week's share of a monthly target, split by the days the week actually
// covers. Allocated cumulatively so the weeks always add up to the monthly
// target exactly: a 2-a-month activity gets 0,1,0,1,0 rather than 0 every
// week, and a short final week gets a short-week target.
export const weekShareOfTarget = (monthlyTarget: number, week: WeekInfo, month: number, year: number): number => {
  const daysInMonth = getDaysInMonth(new Date(year, month - 1));
  const upTo = (day: number) => Math.round((monthlyTarget * day) / daysInMonth);
  return upTo(week.endDate.getDate()) - upTo(week.startDate.getDate() - 1);
};

export const calculateWeeklyTarget = (monthlyTarget: number, month: number, year: number): number => {
  const daysInMonth = getDaysInMonth(new Date(year, month - 1));
  const dailyTarget = monthlyTarget / daysInMonth;
  const weeklyTarget = dailyTarget * 7;
  return Math.round(weeklyTarget);
};

const mapDbToMeeting = (data: any): WeeklyMeeting => ({
  id: data.id,
  clientId: data.client_id,
  weekNumber: data.week_number,
  month: data.month,
  year: data.year,
  weekStartDate: data.week_start_date,
  weekEndDate: data.week_end_date,
  // New structured fields
  leadsTarget: data.leads_target,
  siteVisitTarget: data.site_visit_target,
  costPerSiteVisitTarget: data.cost_per_site_visit_target,
  leadsAchieved: data.leads_achieved,
  siteVisitsActual: data.site_visits_actual,
  costPerSiteVisitActual: data.cost_per_site_visit_actual,
  cplActual: data.cpl_actual,
  seoOverview: data.seo_overview,
  engagementRate: data.engagement_rate,
  cpm: data.cpm,
  // Legacy fields
  hookRateActual: data.hook_rate_actual,
  holdRateActual: data.hold_rate_actual,
  ctrActual: data.ctr_actual,
  qualityPercentActual: data.quality_percent_actual,
  positiveLeadsMeta: data.positive_leads_meta ?? null,
  positiveLeadsGoogle: data.positive_leads_google ?? null,
  costPerSiteVisitActualLegacy: data.cost_per_site_visit_actual,
  weeklySeoRankingsActual: data.weekly_seo_rankings_actual,
  engagementActual: data.engagement_actual,
  trafficMovementActual: data.traffic_movement_actual,
  scopeVsDeliverableActual: data.scope_vs_deliverable_actual,
  notes: data.notes,
  createdAt: data.created_at,
  updatedAt: data.updated_at,
});

export const useWeeklyMeetings = (clientId: string | undefined, month: number, year: number) => {
  const [meetings, setMeetings] = useState<WeeklyMeeting[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchMeetings = useCallback(async () => {
    if (!clientId) {
      setMeetings([]);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const { data, error } = await supabase
        .from("weekly_meetings")
        .select("*")
        .eq("client_id", clientId)
        .eq("month", month)
        .eq("year", year)
        .order("week_number");

      if (error) throw error;
      setMeetings((data || []).map(mapDbToMeeting));
    } catch (error: any) {
      toast.error("Failed to fetch weekly meetings: " + error.message);
    } finally {
      setLoading(false);
    }
  }, [clientId, month, year]);

  const upsertMeeting = async (weekInfo: WeekInfo, updates: Partial<WeeklyMeeting>) => {
    if (!clientId) return;

    try {
      const { data, error } = await supabase
        .from("weekly_meetings")
        .upsert({
          client_id: clientId,
          week_number: weekInfo.weekNumber,
          month,
          year,
          week_start_date: weekInfo.startDate.toISOString().split('T')[0],
          week_end_date: weekInfo.endDate.toISOString().split('T')[0],
          // New structured fields
          leads_target: updates.leadsTarget ?? null,
          site_visit_target: updates.siteVisitTarget ?? null,
          cost_per_site_visit_target: updates.costPerSiteVisitTarget ?? null,
          leads_achieved: updates.leadsAchieved ?? null,
          site_visits_actual: updates.siteVisitsActual ?? null,
          cost_per_site_visit_actual: updates.costPerSiteVisitActual ?? null,
          cpl_actual: updates.cplActual ?? null,
          seo_overview: updates.seoOverview ?? null,
          engagement_rate: updates.engagementRate ?? null,
          cpm: updates.cpm ?? null,
          // Legacy fields
          hook_rate_actual: updates.hookRateActual ?? null,
          hold_rate_actual: updates.holdRateActual ?? null,
          ctr_actual: updates.ctrActual ?? null,
          quality_percent_actual: updates.qualityPercentActual ?? null,
          positive_leads_meta: updates.positiveLeadsMeta ?? null,
          positive_leads_google: updates.positiveLeadsGoogle ?? null,
          weekly_seo_rankings_actual: updates.weeklySeoRankingsActual ?? null,
          engagement_actual: updates.engagementActual ?? null,
          traffic_movement_actual: updates.trafficMovementActual ?? null,
          scope_vs_deliverable_actual: updates.scopeVsDeliverableActual ?? null,
          notes: updates.notes ?? null,
        }, {
          onConflict: 'client_id,week_number,month,year'
        })
        .select()
        .single();

      if (error) throw error;
      
      await fetchMeetings();
      toast.success("Weekly meeting data saved");
      return data;
    } catch (error: any) {
      toast.error("Failed to save weekly meeting: " + error.message);
      return null;
    }
  };

  useEffect(() => {
    fetchMeetings();
  }, [fetchMeetings]);

  return {
    meetings,
    loading,
    fetchMeetings,
    upsertMeeting,
    getWeeksInMonth: () => getWeeksInMonth(month, year),
  };
};
