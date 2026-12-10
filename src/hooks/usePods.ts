import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export interface Pod {
  id: string;
  name: string;
  description: string | null;
  manager_user_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface PodUser {
  id: string;
  pod_id: string;
  user_id: string;
  created_at: string;
  user?: {
    id: string;
    email: string;
    full_name: string | null;
  };
}

export interface PodClient {
  id: string;
  pod_id: string;
  client_id: string;
  created_at: string;
  client?: {
    id: string;
    name: string;
    display_name: string;
  };
}

export const usePods = () => {
  const [pods, setPods] = useState<Pod[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchPods = useCallback(async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from("pods")
        .select("*")
        .order("name");

      if (error) throw error;
      setPods(data || []);
    } catch (error: any) {
      toast.error("Failed to fetch PODs: " + error.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const createPod = async (name: string, description?: string, managerUserId?: string) => {
    try {
      // Set manager_user_id directly in the INSERT rather than a follow-up
      // UPDATE. The UPDATE's RLS policy checks manager_user_id against the
      // row's *current* value, which is still NULL right after insert, so a
      // non-admin's self-assign silently matched zero rows and never applied.
      const { data, error } = await supabase
        .from("pods")
        .insert({ name, description, manager_user_id: managerUserId ?? null })
        .select()
        .single();

      if (error) throw error;
      toast.success("POD created successfully");
      await fetchPods();
      return data;
    } catch (error: any) {
      toast.error("Failed to create POD: " + error.message);
      return null;
    }
  };

  const updatePod = async (id: string, name: string, description?: string) => {
    try {
      const { error } = await supabase
        .from("pods")
        .update({ name, description })
        .eq("id", id);

      if (error) throw error;
      toast.success("POD updated successfully");
      await fetchPods();
    } catch (error: any) {
      toast.error("Failed to update POD: " + error.message);
    }
  };

  const deletePod = async (id: string) => {
    try {
      const { error } = await supabase.from("pods").delete().eq("id", id);

      if (error) throw error;
      toast.success("POD deleted successfully");
      await fetchPods();
    } catch (error: any) {
      toast.error("Failed to delete POD: " + error.message);
    }
  };

  const fetchPodUsers = useCallback(async (podId: string): Promise<PodUser[]> => {
    try {
      const { data, error } = await supabase
        .from("pod_users")
        .select("*")
        .eq("pod_id", podId);

      if (error) throw error;

      // Fetch user profiles for each pod user
      const userIds = data?.map((pu) => pu.user_id) || [];
      if (userIds.length === 0) return [];

      const { data: profiles, error: profilesError } = await supabase
        .from("profiles")
        .select("id, email, full_name")
        .in("id", userIds);

      if (profilesError) throw profilesError;

      return (data || []).map((pu) => ({
        ...pu,
        user: profiles?.find((p) => p.id === pu.user_id),
      }));
    } catch (error: any) {
      toast.error("Failed to fetch POD users: " + error.message);
      return [];
    }
  }, []);

  const addUserToPod = async (podId: string, userId: string) => {
    try {
      const { error } = await supabase
        .from("pod_users")
        .insert({ pod_id: podId, user_id: userId });

      if (error) throw error;
      toast.success("User added to POD");
    } catch (error: any) {
      toast.error("Failed to add user to POD: " + error.message);
    }
  };

  const removeUserFromPod = async (podId: string, userId: string) => {
    try {
      const { error } = await supabase
        .from("pod_users")
        .delete()
        .eq("pod_id", podId)
        .eq("user_id", userId);

      if (error) throw error;
      toast.success("User removed from POD");
    } catch (error: any) {
      toast.error("Failed to remove user from POD: " + error.message);
    }
  };

  const fetchPodClients = useCallback(async (podId: string): Promise<PodClient[]> => {
    try {
      const { data, error } = await supabase
        .from("pod_clients")
        .select("*")
        .eq("pod_id", podId);

      if (error) throw error;

      // Fetch client details for each pod client
      const clientIds = data?.map((pc) => pc.client_id) || [];
      if (clientIds.length === 0) return [];

      const { data: clients, error: clientsError } = await supabase
        .from("clients")
        .select("id, name, display_name")
        .in("id", clientIds);

      if (clientsError) throw clientsError;

      return (data || []).map((pc) => ({
        ...pc,
        client: clients?.find((c) => c.id === pc.client_id),
      }));
    } catch (error: any) {
      toast.error("Failed to fetch POD clients: " + error.message);
      return [];
    }
  }, []);

  const addClientToPod = async (podId: string, clientId: string) => {
    try {
      const { error } = await supabase
        .from("pod_clients")
        .insert({ pod_id: podId, client_id: clientId });

      if (error) throw error;
      toast.success("Client added to POD");
    } catch (error: any) {
      toast.error("Failed to add client to POD: " + error.message);
    }
  };

  const removeClientFromPod = async (podId: string, clientId: string) => {
    try {
      const { error } = await supabase
        .from("pod_clients")
        .delete()
        .eq("pod_id", podId)
        .eq("client_id", clientId);

      if (error) throw error;
      toast.success("Client removed from POD");
    } catch (error: any) {
      toast.error("Failed to remove client from POD: " + error.message);
    }
  };

  useEffect(() => {
    fetchPods();
  }, [fetchPods]);

  return {
    pods,
    loading,
    fetchPods,
    createPod,
    updatePod,
    deletePod,
    fetchPodUsers,
    addUserToPod,
    removeUserFromPod,
    fetchPodClients,
    addClientToPod,
    removeClientFromPod,
  };
};
