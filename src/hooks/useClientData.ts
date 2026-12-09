import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Client, ClientScope, DailyPerformance, MarketingActivity } from '@/types/dashboard';

export interface ClientStatus {
  id: string;
  name: string;
  displayName: string;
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

    const clientsWithData = await Promise.all(
      (clientsData || []).map(async (client) => {
        // Fetch assignments for this client
        const { data: assignments } = await supabase
          .from('client_assignments')
          .select('user_id')
          .eq('client_id', client.id);

        const assignedUserIds = assignments?.map(a => a.user_id) || [];

        // Fetch user roles to determine who is account manager vs performance marketer
        let accountManagerId: string | undefined;
        let performanceMarketerId: string | undefined;

        if (assignedUserIds.length > 0) {
          const { data: userRoles } = await supabase
            .from('user_roles')
            .select('user_id, role')
            .in('user_id', assignedUserIds);

          userRoles?.forEach(ur => {
            if (ur.role === 'account_manager') {
              accountManagerId = ur.user_id;
            } else if (ur.role === 'performance_team') {
              performanceMarketerId = ur.user_id;
            }
          });
        }

        return {
          id: client.id,
          name: client.name,
          displayName: client.display_name,
          accountManagerId,
          performanceMarketerId,
          googleSheetsUrl: client.google_sheets_url || undefined,
          googleAdsCustomerId: (client as any).google_ads_customer_id || undefined,
          googleAdsLoginCustomerId: (client as any).google_ads_login_customer_id || undefined,
          metaAdAccountId: (client as any).meta_ad_account_id || undefined,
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
      })
    );

    setClients(clientsWithData);
    setLoading(false);
  };

  const fetchClientStatuses = async (): Promise<ClientStatus[]> => {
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

    const { data: clientsData, error } = await supabase
      .from('clients')
      .select('*')
      .order('created_at', { ascending: true });

    if (error || !clientsData) {
      console.error('Error fetching clients:', error);
      return [];
    }

    // Fetch all pod_clients for POD info
    const { data: podClientsData } = await supabase
      .from('pod_clients')
      .select('client_id, pod_id');

    // Fetch all pods for names
    const { data: podsData } = await supabase
      .from('pods')
      .select('id, name');

    const podMap = new Map(podsData?.map(p => [p.id, p.name]) || []);
    const clientPodMap = new Map(podClientsData?.map(pc => [pc.client_id, pc.pod_id]) || []);

    const statuses = await Promise.all(
      clientsData.map(async (client) => {
        // Get POD info for this client
        const podId = clientPodMap.get(client.id) || null;
        const podName = podId ? podMap.get(podId) || null : null;

        // Fetch assignments for this client
        const { data: assignments } = await supabase
          .from('client_assignments')
          .select('user_id')
          .eq('client_id', client.id);

        const assignedUserIds = assignments?.map(a => a.user_id) || [];

        // Fetch user roles and profiles to get names
        let accountManagerNames: string[] = [];
        let performanceTeamNames: string[] = [];

        if (assignedUserIds.length > 0) {
          const { data: userRoles } = await supabase
            .from('user_roles')
            .select('user_id, role')
            .in('user_id', assignedUserIds);

          const accountManagerIds = userRoles?.filter(ur => ur.role === 'account_manager').map(ur => ur.user_id) || [];
          const performanceTeamIds = userRoles?.filter(ur => ur.role === 'performance_team').map(ur => ur.user_id) || [];

          // Fetch profile names for account managers
          if (accountManagerIds.length > 0) {
            const { data: profiles } = await supabase
              .from('profiles')
              .select('full_name')
              .in('id', accountManagerIds);
            accountManagerNames = profiles?.map(p => p.full_name).filter(Boolean) || [];
          }

          // Fetch profile names for performance team
          if (performanceTeamIds.length > 0) {
            const { data: profiles } = await supabase
              .from('profiles')
              .select('full_name')
              .in('id', performanceTeamIds);
            performanceTeamNames = profiles?.map(p => p.full_name).filter(Boolean) || [];
          }
        }

        // Fetch scope data for current month
        const { data: scopeData } = await supabase
          .from('client_scopes')
          .select('*')
          .eq('client_id', client.id)
          .eq('month', currentMonth)
          .eq('year', currentYear)
          .single();

        // Fetch daily performance for current month
        const { data: performanceData } = await supabase
          .from('daily_performance')
          .select('*')
          .eq('client_id', client.id)
          .eq('month', currentMonth)
          .eq('year', currentYear)
          .order('date', { ascending: false });

        // Fetch dynamic marketing activity entries for current month
        const { data: activityEntries } = await supabase
          .from('marketing_activity_entries')
          .select('count')
          .eq('client_id', client.id)
          .eq('month', currentMonth)
          .eq('year', currentYear);

        // Fetch client activity types with targets
        const { data: clientActivityTypes } = await supabase
          .from('client_activity_types')
          .select('target_count')
          .eq('client_id', client.id);

        const rating = scopeData?.client_rating || 0;
        const totalScope = scopeData?.total_scope || 0;
        const dailyBudget = scopeData?.daily_budget || 0;
        const targetLeads = (scopeData?.google_leads || 0) + (scopeData?.meta_leads || 0);

        // Only consider days with actual data (any spend or leads > 0)
        const daysWithData = (performanceData || []).filter(
          day => (day.google_spend || 0) > 0 || (day.meta_spend || 0) > 0 ||
            (day.google_leads || 0) > 0 || (day.meta_leads || 0) > 0
        );

        // Calculate totals from days with actual data only
        const daysElapsed = daysWithData.length || 1;
        const totalSpend = daysWithData.reduce(
          (sum, day) => sum + (day.google_spend || 0) + (day.meta_spend || 0),
          0
        );
        const totalLeads = daysWithData.reduce(
          (sum, day) => sum + (day.google_leads || 0) + (day.meta_leads || 0),
          0
        );

        // Budget Status Calculation
        const avgDailySpend = totalSpend / daysElapsed;
        const projectedSpend = avgDailySpend * daysInMonth;
        let budgetStatus: 'Scale Up' | 'Scale Down' | 'Stable' = 'Stable';
        if (projectedSpend > totalScope) {
          budgetStatus = 'Scale Down';
        } else if (projectedSpend < totalScope) {
          budgetStatus = 'Scale Up';
        }

        // Lead Status Calculation
        const avgDailyLeads = totalLeads / daysElapsed;
        const projectedLeads = avgDailyLeads * daysInMonth;
        let leadStatus: 'Scale Up' | 'Scale Down' | 'Stable' = 'Stable';
        if (projectedLeads > targetLeads) {
          leadStatus = 'Scale Down';
        } else if (projectedLeads < targetLeads) {
          leadStatus = 'Scale Up';
        }

        // Marketing Performance Calculation using dynamic activities
        const totalTargetContent = (clientActivityTypes || []).reduce(
          (sum, cat) => sum + (cat.target_count || 0), 0
        );
        const totalProducedContent = (activityEntries || []).reduce(
          (sum, entry) => sum + (entry.count || 0), 0
        );
        const marketingPerformance = totalTargetContent > 0 ? (totalProducedContent / totalTargetContent) * 100 : 0;

        // Over/Under Spent = Amount Spent - (Daily Budget × Days Elapsed)
        // Positive = OVER budget, Negative = UNDER budget
        const expectedSpend = dailyBudget * daysElapsed;
        const budgetDifference = totalSpend - expectedSpend;
        const leadDifference = totalLeads - targetLeads;

        return {
          id: client.id,
          name: client.name,
          displayName: client.display_name,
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
      })
    );

    return statuses;
  };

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
        spendflow_name: client.spendflowName?.trim() || null,
        location: client.location?.trim() || null,
        configuration: client.configuration?.trim() || null,
        meta_token_index: client.metaTokenIndex ?? null,
        ga_property_id: client.gaPropertyId || null,
        // Only sent when set: the columns come from the Google Business Profile migration,
        // and sending them as null would fail every save where it isn't applied yet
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
      spendflow_name: client.spendflowName?.trim() || null,
      location: client.location?.trim() || null,
      configuration: client.configuration?.trim() || null,
      meta_token_index: client.metaTokenIndex ?? null,
      ga_property_id: client.gaPropertyId || null,
      // Only sent when set (see createClient): avoids failing every save before the GBP migration is applied
      ...(client.gbpAccountId ? { gbp_account_id: client.gbpAccountId } : {}),
      ...(client.gbpLocationId ? { gbp_location_id: client.gbpLocationId } : {}),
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

  const getClient = (clientId: string) => {
    return clients.find(c => c.id === clientId);
  };

  return {
    clients,
    loading,
    addClient,
    updateClient,
    deleteClient,
    getClient,
    refetch: fetchClients,
    fetchClientStatuses,
  };
};
