import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Roles a pod manager is allowed to hand out. Never 'admin' — that would let
// a pod manager mint themselves/others org-wide access.
const POD_MANAGER_ASSIGNABLE_ROLES = ['team_lead', 'performance_team', 'account_manager', 'pod_manager'];

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    // Get the authorization header
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      throw new Error('No authorization header');
    }

    // Verify the caller is authenticated
    const token = authHeader.replace('Bearer ', '');
    const { data: { user: caller }, error: callerError } = await supabaseClient.auth.getUser(token);

    if (callerError || !caller) {
      throw new Error('Unauthorized');
    }

    // Determine the caller's access level: full admin, or pod manager scoped
    // to whichever pod(s) they manage.
    const { data: callerRoles } = await supabaseClient
      .from('user_roles')
      .select('role')
      .eq('user_id', caller.id);
    const callerIsAdmin = (callerRoles ?? []).some((r) => r.role === 'admin');

    const { data: managedPods } = await supabaseClient
      .from('pods')
      .select('id')
      .eq('manager_user_id', caller.id);
    const managedPodIds = (managedPods ?? []).map((p) => p.id);
    const callerIsPodManager = managedPodIds.length > 0;

    if (!callerIsAdmin && !callerIsPodManager) {
      throw new Error('Forbidden: Admin or POD manager access required');
    }

    // Only admins can hand out the admin role.
    const assertAssignableRole = (role: string) => {
      if (callerIsAdmin) return;
      if (role === 'admin' || !POD_MANAGER_ASSIGNABLE_ROLES.includes(role)) {
        throw new Error('Forbidden: POD managers cannot assign that role');
      }
    };

    // A pod manager may only act on users who are members of a pod they
    // manage. Admins are unrestricted.
    const assertTargetInScope = async (userId: string) => {
      if (callerIsAdmin) return;
      const { data: membership } = await supabaseClient
        .from('pod_users')
        .select('pod_id')
        .eq('user_id', userId)
        .in('pod_id', managedPodIds)
        .maybeSingle();
      if (!membership) {
        throw new Error('Forbidden: that user is not in a POD you manage');
      }
    };

    const { action, userData } = await req.json();

    if (action === 'create') {
      // Create new user
      const { email, password, full_name, role, podId } = userData;

      assertAssignableRole(role);

      // Pod managers must say which of their own pods the new user joins —
      // and it must actually be one of their pods.
      let targetPodId: string | undefined;
      if (!callerIsAdmin) {
        if (!podId || !managedPodIds.includes(podId)) {
          throw new Error('Forbidden: select one of your own PODs for this user');
        }
        targetPodId = podId;
      } else if (podId) {
        targetPodId = podId;
      }

      console.log('Creating user:', { email, full_name, role, targetPodId });

      const { data: newUser, error: createError } = await supabaseClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name,
        },
      });

      if (createError) {
        console.error('Error creating user:', createError);
        throw createError;
      }

      console.log('User created:', newUser.user.id);

      // Assign role
      const { error: roleInsertError } = await supabaseClient
        .from('user_roles')
        .insert({ user_id: newUser.user.id, role });

      if (roleInsertError) {
        console.error('Error assigning role:', roleInsertError);
        throw roleInsertError;
      }

      // Add to the selected POD so the creator (and RLS) can see/manage them.
      if (targetPodId) {
        const { error: podInsertError } = await supabaseClient
          .from('pod_users')
          .insert({ pod_id: targetPodId, user_id: newUser.user.id });
        if (podInsertError) {
          console.error('Error adding user to POD:', podInsertError);
          throw podInsertError;
        }
      }

      console.log('Role assigned successfully');

      return new Response(
        JSON.stringify({ success: true, user: newUser.user }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );

    } else if (action === 'update') {
      // Update user
      const { userId, role, password } = userData;

      await assertTargetInScope(userId);
      if (role) assertAssignableRole(role);

      console.log('Updating user:', userId, { role, hasPassword: !!password });

      // Update password if provided
      if (password) {
        const { error: passwordError } = await supabaseClient.auth.admin.updateUserById(
          userId,
          { password }
        );

        if (passwordError) {
          console.error('Error updating password:', passwordError);
          throw passwordError;
        }

        console.log('Password updated successfully');
      }

      // Update role
      if (role) {
        const { error: roleUpdateError } = await supabaseClient
          .from('user_roles')
          .update({ role })
          .eq('user_id', userId);

        if (roleUpdateError) {
          console.error('Error updating role:', roleUpdateError);
          throw roleUpdateError;
        }
      }

      console.log('Role updated successfully');

      return new Response(
        JSON.stringify({ success: true }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );

    } else if (action === 'delete') {
      // Delete user
      const { userId } = userData;

      await assertTargetInScope(userId);

      console.log('Deleting user:', userId);

      const { error: deleteError } = await supabaseClient.auth.admin.deleteUser(userId);

      if (deleteError) {
        console.error('Error deleting user:', deleteError);
        throw deleteError;
      }

      console.log('User deleted successfully');

      return new Response(
        JSON.stringify({ success: true }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );

    } else {
      throw new Error('Invalid action');
    }

  } catch (error) {
    console.error('Error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    const isAuthError = errorMessage.includes('Unauthorized') || errorMessage.includes('Forbidden');

    return new Response(
      JSON.stringify({ error: errorMessage }),
      {
        status: isAuthError ? 403 : 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    );
  }
});
