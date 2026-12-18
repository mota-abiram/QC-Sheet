import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Client, ClientScope, DailyPerformance, MarketingActivity } from '@/types/dashboard';
import { getPace } from '@/utils/calculations';

export interface ClientStatus {
  id: string;
  name: string;
  displayName: string;
  /** false = paused/inactive client. */
  isActive: boolean;
  rating: number;
  budgetStatus: 'Scale Up' | 'Scale Down' | 'Stable';
  leadStatus: 'Scale Up' | 'Scale Down' | 'Stable';
  budgetDifference: number; // positive = over, negative = under
  leadDifference: number; // positive = over, negative = under
  totalScope: number;
  projectedSpend: number;
  targetLeads: number;
  projectedLeads: number;
  marketingPerformance: number; // percentage
  marketingProduced: number;
  marketingTarget: number;
  accountManagerNames: string[];
  performanceTeamNames: string[];
  podId: string | null;
  podName: string | null;
}

// In-memory cache for client statuses to prevent layout flash and redundant queries
let cachedClientStatuses: ClientStatus[] | null = null;
export const getCachedClientStatuses = () => cachedClientStatuses;
export const setCachedClientStatuses = (statuses: ClientStatus[]) => {
  cachedClientStatuses = statuses;
};

export const useClientData = () => {
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchClients = async () => {
    setLoading(true);
    const { data: clientsData, error } = await supabase
      .from('clients')
      .select('*')
      .order('created_at', { ascending: true });

    if (error) {
      console.error('Error fetching clients:', error);
      setLoading(false);
      return;
    }

    const { data: allAssignments } = await supabase
      .from('client_assignments')
      .select('client_id, user_id');

    const clientAssignmentsMap = new Map<string, string[]>();
    const allUserIdsSet = new Set<string>();
    (allAssignments || []).forEach(a => {
      const list = clientAssignmentsMap.get(a.client_id) || [];
      list.push(a.user_id);
      clientAssignmentsMap.set(a.client_id, list);
      allUserIdsSet.add(a.user_id);
    });

    let userRoleMap = new Map<string, string>();
    const allUserIds = Array.from(allUserIdsSet);
    if (allUserIds.length > 0) {
      const { data: userRoles } = await supabase
        .from('user_roles')
        .select('user_id, role')
        .in('user_id', allUserIds);

      userRoles?.forEach(ur => {
        userRoleMap.set(ur.user_id, ur.role);
      });
    }

    const clientsWithData: Client[] = (clientsData || []).map((client) => {
      const assignedUserIds = clientAssignmentsMap.get(client.id) || [];
      let accountManagerId: string | undefined;
      let performanceMarketerId: string | undefined;

      assignedUserIds.forEach(uid => {
        const role = userRoleMap.get(uid);
        if (role === 'account_manager') accountManagerId = uid;
        else if (role === 'performance_team') performanceMarketerId = uid;
      });

      return {
        id: client.id,
        name: client.name,
        displayName: client.display_name,
        isActive: client.is_active ?? true,
        accountManagerId,
        performanceMarketerId,
        googleSheetsUrl: client.google_sheets_url || undefined,
        googleAdsCustomerId: (client as any).google_ads_customer_id || undefined,
        googleAdsLoginCustomerId: (client as any).google_ads_login_customer_id || undefined,
        metaAdAccountId: (client as any).meta_ad_account_id || undefined,
        facebookPageId: client.facebook_page_id || undefined,
        instagramAccountId: client.instagram_account_id || undefined,
        instagramUsername: client.instagram_username || undefined,
        spendflowName: (client as any).spendflow_name || undefined,
        location: client.location || undefined,
        configuration: client.configuration || undefined,
        metaTokenIndex: (client as any).meta_token_index ?? undefined,
        gaPropertyId: (client as any).ga_property_id || undefined,
        gbpAccountId: client.gbp_account_id || undefined,
        gbpLocationId: client.gbp_location_id || undefined,
        whatsappGroupId: (client as any).whatsapp_group_id || undefined,
        clientType: ((client as any).client_type as any) || 'both',
        enabledActivities: (client.enabled_activities as any) || {
          fbInsta: true,
          linkedinBlogs: true,
          whatsappBlast: true,
          emailMarketing: true,
          website: true,
          youtube: true,
          adroll: true,
        },
        defaultContentTargets: (client.default_content_targets as any) || {},
        scope: {} as ClientScope,
        dailyPerformance: [] as DailyPerformance[],
        marketingActivities: {} as Record<string, MarketingActivity>,
      };
    });

    setClients(clientsWithData);
    setLoading(false);
  };

  const fetchClientStatuses = useCallback(async (): Promise<ClientStatus[]> => {
    const now = new Date();
    const currentMonth = now.getMonth() + 1;
    const currentYear = now.getFullYear();
    const daysInMonth = new Date(currentYear, currentMonth, 0).getDate();

    // Make sure every client has this month's budget before reading scopes:
    // budgets carry forward from the previous month unless someone has already
    // changed them. This is idempotent and a no-op once the nightly job (or an
    // earlier visit) has already filled the month in.
    const { error: carryError } = await supabase.rpc('carry_forward_client_scopes', {
      p_month: currentMonth,
      p_year: currentYear,
    });

    if (carryError) {
      console.error('Error carrying budgets forward:', carryError);
    }

    // One row per client per day passes the API's 1000-row cap late in a month, so read in pages
    const fetchMonthPerformance = async () => {
      const pageSize = 1000;
      const rows: any[] = [];
      for (let from = 0; ; from += pageSize) {
        const { data, error: pageError } = await supabase
          .from('daily_performance')
          .select('*')
          .eq('month', currentMonth)
          .eq('year', currentYear)
          .order('date', { ascending: false })
          .order('id')
          .range(from, from + pageSize - 1);
        if (pageError) {
          console.error('Error fetching daily performance:', pageError);
          break;
        }
        rows.push(...(data || []));
        if (!data || data.length < pageSize) break;
      }
      return { data: rows };
    };

    // Fast parallel batch query for all required tables
    const [
      { data: clientsData, error },
      { data: podClientsData },
      { data: podsData },
      { data: allAssignments },
      { data: allScopes },
      { data: allPerformance },
      { data: allActivityEntries },
      { data: allActivityTypes },
    ] = await Promise.all([
      supabase.from('clients').select('*').order('created_at', { ascending: true }),
      supabase.from('pod_clients').select('client_id, pod_id'),
      supabase.from('pods').select('id, name'),
      supabase.from('client_assignments').select('client_id, user_id'),
      supabase.from('client_scopes').select('*').eq('month', currentMonth).eq('year', currentYear),
      fetchMonthPerformance(),
      supabase.from('marketing_activity_entries').select('client_id, count').eq('month', currentMonth).eq('year', currentYear),
      supabase.from('client_activity_types').select('client_id, target_count'),
    ]);

    if (error || !clientsData) {
      console.error('Error fetching clients:', error);
      return [];
    }

    const podMap = new Map(podsData?.map(p => [p.id, p.name]) || []);
    const clientPodMap = new Map(podClientsData?.map(pc => [pc.client_id, pc.pod_id]) || []);

    // Group scopes by client_id
    const scopeMap = new Map((allScopes || []).map(s => [s.client_id, s]));

    // Group daily performance by client_id
    const performanceMap = new Map<string, any[]>();
    (allPerformance || []).forEach(p => {
      const list = performanceMap.get(p.client_id) || [];
      list.push(p);
      performanceMap.set(p.client_id, list);
    });

    // Group marketing entries by client_id
    const activityEntriesMap = new Map<string, any[]>();
    (allActivityEntries || []).forEach(e => {
      const list = activityEntriesMap.get(e.client_id) || [];
      list.push(e);
      activityEntriesMap.set(e.client_id, list);
    });

    // Group client activity types by client_id
    const activityTypesMap = new Map<string, any[]>();
    (allActivityTypes || []).forEach(t => {
      const list = activityTypesMap.get(t.client_id) || [];
      list.push(t);
      activityTypesMap.set(t.client_id, list);
    });

    // Group assignments by client_id and fetch profile/roles in one single batch
    const clientAssignmentsMap = new Map<string, string[]>();
    const allUserIdsSet = new Set<string>();
    (allAssignments || []).forEach(a => {
      const list = clientAssignmentsMap.get(a.client_id) || [];
      list.push(a.user_id);
      clientAssignmentsMap.set(a.client_id, list);
      allUserIdsSet.add(a.user_id);
    });

    const allUserIds = Array.from(allUserIdsSet);
    const userRoleMap = new Map<string, string[]>();
    const profileMap = new Map<string, string>();

    if (allUserIds.length > 0) {
      const [userRolesRes, profilesRes] = await Promise.all([
        supabase.from('user_roles').select('user_id, role').in('user_id', allUserIds),
        supabase.from('profiles').select('id, full_name').in('id', allUserIds),
      ]);

      (userRolesRes.data || []).forEach(ur => {
        const roles = userRoleMap.get(ur.user_id) || [];
        roles.push(ur.role);
        userRoleMap.set(ur.user_id, roles);
      });

      (profilesRes.data || []).forEach(p => {
        if (p.full_name) profileMap.set(p.id, p.full_name);
      });
    }

    const statuses: ClientStatus[] = clientsData.map(client => {
      const podId = clientPodMap.get(client.id) || null;
      const podName = podId ? podMap.get(podId) || null : null;

      const assignedUserIds = clientAssignmentsMap.get(client.id) || [];
      const accountManagerNames: string[] = [];
      const performanceTeamNames: string[] = [];

      assignedUserIds.forEach(uid => {
        const roles = userRoleMap.get(uid) || [];
        const name = profileMap.get(uid);
        if (name) {
          if (roles.includes('account_manager')) accountManagerNames.push(name);
          if (roles.includes('performance_team')) performanceTeamNames.push(name);
        }
      });

      const scopeData = scopeMap.get(client.id);
      const performanceData = performanceMap.get(client.id) || [];
      const activityEntries = activityEntriesMap.get(client.id) || [];
      const clientActivityTypes = activityTypesMap.get(client.id) || [];

      const rating = scopeData?.client_rating || 0;
      const totalScope = scopeData?.total_scope || 0;
      const dailyBudget = scopeData?.daily_budget || 0;
      const targetLeads = (scopeData?.google_leads || 0) + (scopeData?.meta_leads || 0);

      // Only consider days with actual data (any spend or leads > 0)
      const daysWithData = performanceData.filter(
        day => (day.google_spend || 0) > 0 || (day.meta_spend || 0) > 0 ||
          (day.google_leads || 0) > 0 || (day.meta_leads || 0) > 0
      );

      const daysElapsed = daysWithData.length || 1;
      const totalSpend = daysWithData.reduce(
        (sum, day) => sum + (day.google_spend || 0) + (day.meta_spend || 0),
        0
      );
      const totalLeads = daysWithData.reduce(
        (sum, day) => sum + (day.google_leads || 0) + (day.meta_leads || 0),
        0
      );

      // Same targets and over/under as the client dashboard
      const pace = getPace({ spend: totalSpend, leads: totalLeads, dailyBudget, leadTarget: targetLeads, month: currentMonth, year: currentYear });
      const budgetDifference = pace.spendOverUnder;
      const leadDifference = pace.leadOverUnder;

      // The badge follows the figure beside it: behind target scales up, ahead scales down
      const scale = (diff: number, tolerance: number): 'Scale Up' | 'Scale Down' | 'Stable' =>
        Math.abs(diff) < tolerance ? 'Stable' : diff > 0 ? 'Scale Down' : 'Scale Up';
      const budgetStatus = scale(budgetDifference, 100);
      const leadStatus = scale(leadDifference, 1);
      const projectedSpend = (totalSpend / daysElapsed) * daysInMonth;
      const projectedLeads = (totalLeads / daysElapsed) * daysInMonth;

      // Marketing Performance Calculation using dynamic activities
      const totalTargetContent = clientActivityTypes.reduce(
        (sum, cat) => sum + (cat.target_count || 0), 0
      );
      const totalProducedContent = activityEntries.reduce(
        (sum, entry) => sum + (entry.count || 0), 0
      );
      const marketingPerformance = totalTargetContent > 0 ? (totalProducedContent / totalTargetContent) * 100 : 0;

      return {
        id: client.id,
        name: client.name,
        displayName: client.display_name,
        isActive: client.is_active ?? true,
        rating,
        budgetStatus,
        leadStatus,
        budgetDifference,
        leadDifference,
        totalScope,
        projectedSpend,
        targetLeads,
        projectedLeads,
        marketingPerformance,
        marketingProduced: totalProducedContent,
        marketingTarget: totalTargetContent,
        accountManagerNames,
        performanceTeamNames,
        podId,
        podName,
      };
    });

    cachedClientStatuses = statuses;
    return statuses;
  }, []);

  useEffect(() => {
    fetchClients();
  }, []);

  const addClient = async (client: any) => {
    // Generate the id up front instead of relying on `.select().single()`
    // (an INSERT ... RETURNING) to hand it back. A brand-new client has no
    // pod_clients/client_assignments row yet, so the RETURNING step's
    // implicit SELECT-policy check (has_client_access) fails for anyone
    // whose access comes from those links (e.g. pod managers) — even though
    // the INSERT's own WITH CHECK policy allowed the insert. Knowing the id
    // beforehand lets us skip RETURNING and create the access link first.
    const newId = crypto.randomUUID();

    const { error } = await supabase
      .from('clients')
      .insert({
        id: newId,
        name: client.name,
        display_name: client.displayName,
        poc: '',
        whatsapp_group_id: client.whatsappGroupId || null,
        google_sheets_url: client.googleSheetsUrl || null,
        google_ads_customer_id: client.googleAdsCustomerId || null,
        google_ads_login_customer_id: client.googleAdsLoginCustomerId || null,
        meta_ad_account_id: client.metaAdAccountId || null,
        facebook_page_id: client.facebookPageId?.replace(/\D/g, '') || null,
        instagram_account_id: client.instagramAccountId?.replace(/\D/g, '') || null,
        instagram_username: client.instagramUsername || null,
        spendflow_name: client.spendflowName?.trim() || null,
        location: client.location?.trim() || null,
        configuration: client.configuration?.trim() || null,
        meta_token_index: client.metaTokenIndex ?? null,
        ga_property_id: client.gaPropertyId || null,
        // Only sent when set: sending null would fail every save where the GBP columns are missing
        ...(client.gbpAccountId ? { gbp_account_id: client.gbpAccountId } : {}),
        ...(client.gbpLocationId ? { gbp_location_id: client.gbpLocationId } : {}),
        google_sheets_api_key: client.googleSheetsApiKey || null,
        sheet_column_mappings: client.sheetColumnMappings || {},
        enabled_activities: client.enabledActivities as any,
        default_content_targets: client.defaultContentTargets || {},
        logo_url: client.logoUrl || null,
        client_type: client.clientType || 'both',
      } as any);

    if (error) {
      console.error('Error adding client:', error);
      throw error;
    }

    // POD managers only have SELECT/UPDATE access to clients inside a pod they
    // manage, so a client they just created must be linked into their pod
    // immediately, or they'd lose visibility into it right after creating it.
    const { data: { user: creator } } = await supabase.auth.getUser();
    if (creator) {
      const { data: managedPods } = await supabase
        .from('pods')
        .select('id')
        .eq('manager_user_id', creator.id)
        .limit(1);
      if (managedPods && managedPods.length > 0) {
        await supabase.from('pod_clients').insert({ pod_id: managedPods[0].id, client_id: newId });
      } else {
        // A pod_manager who hasn't been assigned a pod yet has no pod to link
        // into — fall back to a direct assignment so they don't lose
        // visibility of the client they just created.
        await supabase.from('client_assignments').insert({ client_id: newId, user_id: creator.id });
      }
    }

    // Add client assignments
    const assignments = [];
    if (client.accountManagerIds && client.accountManagerIds.length > 0) {
      assignments.push(...client.accountManagerIds.map((id: string) => ({
        client_id: newId,
        user_id: id
      })));
    }
    if (client.performanceMarketerIds && client.performanceMarketerIds.length > 0) {
      assignments.push(...client.performanceMarketerIds.map((id: string) => ({
        client_id: newId,
        user_id: id
      })));
    }

    if (assignments.length > 0) {
      await supabase.from('client_assignments').insert(assignments);
    }

    // Handle dynamic marketing activities
    if (client._activities && client._activities.length > 0) {
      await saveClientActivities(newId, client._activities);
    }

    await fetchClients();
    return { id: newId };
  };

  const saveClientActivities = async (clientId: string, activities: Array<{ name: string; target: number }>) => {
    // First, delete existing client activity types
    await supabase.from('client_activity_types').delete().eq('client_id', clientId);

    for (const activity of activities) {
      // Check if activity type exists, create if not
      let { data: existingType } = await supabase
        .from('activity_types')
        .select('id')
        .eq('name', activity.name.toLowerCase().replace(/\s+/g, '_'))
        .maybeSingle();

      let activityTypeId: string;

      if (existingType) {
        activityTypeId = existingType.id;
      } else {
        // Create new activity type
        const { data: newType, error: createError } = await supabase
          .from('activity_types')
          .insert({
            name: activity.name.toLowerCase().replace(/\s+/g, '_'),
            display_name: activity.name,
          })
          .select()
          .single();

        if (createError) {
          console.error('Error creating activity type:', createError);
          continue;
        }
        activityTypeId = newType.id;
      }

      // Link activity type to client
      await supabase.from('client_activity_types').insert({
        client_id: clientId,
        activity_type_id: activityTypeId,
        target_count: activity.target,
      });
    }
  };

  const updateClient = async (clientId: string, client: any) => {
    const updateData: any = {
      name: client.name,
      display_name: client.displayName,
      poc: '',
      whatsapp_group_id: client.whatsappGroupId || null,
      google_sheets_url: client.googleSheetsUrl || null,
      google_ads_customer_id: client.googleAdsCustomerId || null,
      google_ads_login_customer_id: client.googleAdsLoginCustomerId || null,
      meta_ad_account_id: client.metaAdAccountId || null,
      facebook_page_id: client.facebookPageId?.replace(/\D/g, '') || null,
      instagram_account_id: client.instagramAccountId?.replace(/\D/g, '') || null,
      instagram_username: client.instagramUsername || null,
      spendflow_name: client.spendflowName?.trim() || null,
      location: client.location?.trim() || null,
      configuration: client.configuration?.trim() || null,
      meta_token_index: client.metaTokenIndex ?? null,
      ga_property_id: client.gaPropertyId || null,
      gbp_account_id: client.gbpAccountId || null,
      gbp_location_id: client.gbpLocationId || null,
      enabled_activities: client.enabledActivities as any,
      logo_url: client.logoUrl || null,
      client_type: client.clientType || 'both',
    };

    // Only update API key and mappings if they are provided
    if (client.googleSheetsApiKey) {
      updateData.google_sheets_api_key = client.googleSheetsApiKey;
    }
    if (client.sheetColumnMappings) {
      updateData.sheet_column_mappings = client.sheetColumnMappings;
    }
    if (client.defaultContentTargets) {
      updateData.default_content_targets = client.defaultContentTargets;
    }

    const { error } = await supabase
      .from('clients')
      .update(updateData)
      .eq('id', clientId);

    if (error) {
      console.error('Error updating client:', error);
      throw error;
    }

    // Update client assignments
    // First, delete existing assignments
    await supabase.from('client_assignments').delete().eq('client_id', clientId);

    // Then add new assignments
    const assignments = [];
    if (client.accountManagerIds && client.accountManagerIds.length > 0) {
      assignments.push(...client.accountManagerIds.map((id: string) => ({
        client_id: clientId,
        user_id: id
      })));
    }
    if (client.performanceMarketerIds && client.performanceMarketerIds.length > 0) {
      assignments.push(...client.performanceMarketerIds.map((id: string) => ({
        client_id: clientId,
        user_id: id
      })));
    }

    if (assignments.length > 0) {
      await supabase.from('client_assignments').insert(assignments);
    }

    // Handle dynamic marketing activities
    if (client._activities) {
      await saveClientActivities(clientId, client._activities);
    }

    await fetchClients();
  };

  const deleteClient = async (clientId: string) => {
    const { error } = await supabase
      .from('clients')
      .delete()
      .eq('id', clientId);

    if (error) {
      console.error('Error deleting client:', error);
      throw error;
    }

    await fetchClients();
  };

  // Flips only is_active. updateClient rewrites the whole record (and the
  // assignments), so the quick toggle goes through its own single-column update.
  const setClientActive = async (clientId: string, isActive: boolean) => {
    const { error } = await supabase
      .from('clients')
      .update({ is_active: isActive })
      .eq('id', clientId);

    if (error) {
      console.error('Error updating client status:', error);
      throw error;
    }

    setClients(prev => prev.map(c => (c.id === clientId ? { ...c, isActive } : c)));
    // Keep the main dashboard's cached cards in step so it doesn't flash the old status.
    if (cachedClientStatuses) {
      cachedClientStatuses = cachedClientStatuses.map(c => (c.id === clientId ? { ...c, isActive } : c));
    }
  };

  const getClient = useCallback((clientId: string) => {
    return clients.find(c => c.id === clientId);
  }, [clients]);

  return {
    clients,
    loading,
    addClient,
    updateClient,
    setClientActive,
    deleteClient,
    getClient,
    refetch: fetchClients,
    fetchClientStatuses,
  };
};
