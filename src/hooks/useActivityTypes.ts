import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';

export interface ActivityType {
  id: string;
  name: string;
  displayName: string;
  description?: string;
  icon?: string;
  createdAt: string;
}

export interface ClientActivityType {
  id: string;
  clientId: string;
  activityTypeId: string;
  targetCount: number;
  activityType?: ActivityType;
}

export const useActivityTypes = () => {
  const [activityTypes, setActivityTypes] = useState<ActivityType[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchActivityTypes = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('activity_types')
      .select('*')
      .order('display_name', { ascending: true });

    if (error) {
      console.error('Error fetching activity types:', error);
    } else {
      setActivityTypes(
        data.map((at) => ({
          id: at.id,
          name: at.name,
          displayName: at.display_name,
          description: at.description || undefined,
          icon: at.icon || undefined,
          createdAt: at.created_at,
        }))
      );
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchActivityTypes();
  }, [fetchActivityTypes]);

  // Real-time subscription for activity types
  useEffect(() => {
    const channel = supabase
      .channel('activity-types-changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'activity_types',
        },
        () => {
          fetchActivityTypes();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchActivityTypes]);

  const addActivityType = async (activityType: Omit<ActivityType, 'id' | 'createdAt'>) => {
    const { data, error } = await supabase
      .from('activity_types')
      .insert({
        name: activityType.name.toLowerCase().replace(/\s+/g, '_'),
        display_name: activityType.displayName,
        description: activityType.description,
        icon: activityType.icon,
      })
      .select()
      .single();

    if (error) throw error;
    await fetchActivityTypes();
    return data;
  };

  const updateActivityType = async (id: string, updates: Partial<Omit<ActivityType, 'id' | 'createdAt'>>) => {
    const { error } = await supabase
      .from('activity_types')
      .update({
        display_name: updates.displayName,
        description: updates.description,
        icon: updates.icon,
      })
      .eq('id', id);

    if (error) throw error;
    await fetchActivityTypes();
  };

  const deleteActivityType = async (id: string) => {
    const { error } = await supabase
      .from('activity_types')
      .delete()
      .eq('id', id);

    if (error) throw error;
    await fetchActivityTypes();
  };

  return {
    activityTypes,
    loading,
    addActivityType,
    updateActivityType,
    deleteActivityType,
    refetch: fetchActivityTypes,
  };
};

export const useClientActivityTypes = (clientId: string | undefined) => {
  const [clientActivityTypes, setClientActivityTypes] = useState<ClientActivityType[]>([]);
  const [loading, setLoading] = useState(true);
  const clientIdRef = useRef(clientId);
  
  // Keep ref updated
  clientIdRef.current = clientId;

  const fetchClientActivityTypes = useCallback(async (showLoading = true) => {
    const currentClientId = clientIdRef.current;
    if (!currentClientId) {
      setClientActivityTypes([]);
      setLoading(false);
      return;
    }

    if (currentClientId.startsWith('mock-')) {
      setClientActivityTypes([]);
      setLoading(false);
      return;
    }

    if (showLoading) {
      setLoading(true);
    }
    
    const { data, error } = await supabase
      .from('client_activity_types')
      .select(`
        *,
        activity_types (*)
      `)
      .eq('client_id', currentClientId);

    if (error) {
      console.error('Error fetching client activity types:', error);
    } else {
      setClientActivityTypes(
        data.map((cat: any) => ({
          id: cat.id,
          clientId: cat.client_id,
          activityTypeId: cat.activity_type_id,
          targetCount: cat.target_count,
          activityType: cat.activity_types ? {
            id: cat.activity_types.id,
            name: cat.activity_types.name,
            displayName: cat.activity_types.display_name,
            description: cat.activity_types.description || undefined,
            icon: cat.activity_types.icon || undefined,
            createdAt: cat.activity_types.created_at,
          } : undefined,
        }))
      );
    }
    setLoading(false);
  }, []);

  // Initial fetch
  useEffect(() => {
    fetchClientActivityTypes(true);
  }, [clientId, fetchClientActivityTypes]);

  // Real-time subscription - separate stable effect
  useEffect(() => {
    if (!clientId) return;

    const channel = supabase
      .channel(`client-activities-${clientId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'client_activity_types',
          filter: `client_id=eq.${clientId}`,
        },
        () => {
          fetchClientActivityTypes(false);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [clientId, fetchClientActivityTypes]);

  const addClientActivityType = async (activityTypeId: string, targetCount: number = 0) => {
    if (!clientId) return;

    const { error } = await supabase
      .from('client_activity_types')
      .insert({
        client_id: clientId,
        activity_type_id: activityTypeId,
        target_count: targetCount,
      });

    if (error) throw error;
    await fetchClientActivityTypes();
  };

  const updateClientActivityType = async (id: string, targetCount: number) => {
    const { error } = await supabase
      .from('client_activity_types')
      .update({ target_count: targetCount })
      .eq('id', id);

    if (error) throw error;
    await fetchClientActivityTypes();
  };

  const removeClientActivityType = async (id: string) => {
    const { error } = await supabase
      .from('client_activity_types')
      .delete()
      .eq('id', id);

    if (error) throw error;
    await fetchClientActivityTypes();
  };

  return {
    clientActivityTypes,
    loading,
    addClientActivityType,
    updateClientActivityType,
    removeClientActivityType,
    refetch: fetchClientActivityTypes,
  };
};
