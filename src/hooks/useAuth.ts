import { useState, useEffect, useCallback } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';

export type UserRole = 'admin' | 'team_lead' | 'performance_team' | 'account_manager' | 'pod_manager';

interface UserRoleData {
  role: UserRole;
}

export const useAuth = () => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [userRoles, setUserRoles] = useState<UserRole[]>([]);
  const [managedPodIds, setManagedPodIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Set up auth state listener
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        setSession(session);
        setUser(session?.user ?? null);
        
        if (session?.user) {
          setTimeout(() => {
            fetchUserData(session.user.id);
          }, 0);
        } else {
          setUserRoles([]);
          setManagedPodIds([]);
        }
      }
    );

    // Check for existing session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      
      if (session?.user) {
        fetchUserData(session.user.id);
      } else {
        setLoading(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const fetchUserData = async (userId: string) => {
    try {
      // Fetch roles and managed pods in parallel
      const [rolesResult, podsResult] = await Promise.all([
        supabase.from('user_roles').select('role').eq('user_id', userId),
        supabase.from('pods').select('id').eq('manager_user_id', userId),
      ]);

      if (rolesResult.error) throw rolesResult.error;
      setUserRoles(rolesResult.data?.map((r: UserRoleData) => r.role) || []);
      setManagedPodIds(podsResult.data?.map((p) => p.id) || []);
    } catch (error) {
      console.error('Error fetching user data:', error);
      setUserRoles([]);
      setManagedPodIds([]);
    } finally {
      setLoading(false);
    }
  };
  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    return { error };
  };

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (!error) {
      setUser(null);
      setSession(null);
      setUserRoles([]);
    }
    return { error };
  };

  const isAdmin = useCallback(() => userRoles.includes('admin'), [userRoles]);
  const isTeamLead = useCallback(() => userRoles.includes('team_lead'), [userRoles]);
  const isPerformanceTeam = useCallback(() => userRoles.includes('performance_team'), [userRoles]);
  const isAccountManager = useCallback(() => userRoles.includes('account_manager'), [userRoles]);
  const isPodManager = useCallback(() => managedPodIds.length > 0, [managedPodIds]);

  return {
    user,
    session,
    userRoles,
    managedPodIds,
    loading,
    signIn,
    signOut,
    isAdmin,
    isTeamLead,
    isPerformanceTeam,
    isAccountManager,
    isPodManager,
  };
};
