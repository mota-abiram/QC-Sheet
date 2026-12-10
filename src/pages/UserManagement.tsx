import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth, UserRole } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { ArrowLeft, Loader2, Trash2, Users, Edit, Search, UserPlus, Shield } from 'lucide-react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { PageHeaderSkeleton, TableSkeleton, Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from '@/components/ui/empty-state';
import { Navbar } from '@/components/Navbar';

interface UserWithRole {
  id: string;
  email: string;
  full_name: string | null;
  role: UserRole;
}

const UserManagement = () => {
  const navigate = useNavigate();
  const { user, isAdmin, isPodManager, managedPodIds, userRoles, loading: authLoading } = useAuth();
  const [users, setUsers] = useState<UserWithRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<UserRole>('team_lead');
  const [podId, setPodId] = useState('');
  const [managedPods, setManagedPods] = useState<{ id: string; name: string }[]>([]);
  const [isCreating, setIsCreating] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserWithRole | null>(null);
  const [editRole, setEditRole] = useState<UserRole>('team_lead');
  const [editPassword, setEditPassword] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const userIsAdmin = isAdmin();
  const userIsPodManager = isPodManager() || userRoles.includes("pod_manager");

  useEffect(() => {
    if (!authLoading) {
      if (!user) {
        navigate('/login');
      } else if (!userIsAdmin && !userIsPodManager) {
        toast.error('Access denied.');
        navigate('/');
      } else {
        fetchUsers();
        if (!userIsAdmin) fetchManagedPods();
      }
    }
  }, [user, authLoading, userIsAdmin, userIsPodManager, navigate]);

  const fetchManagedPods = async () => {
    const { data } = await supabase.from('pods').select('id, name').in('id', managedPodIds);
    setManagedPods(data || []);
    if (data && data.length === 1) setPodId(data[0].id);
  };

  const fetchUsers = async () => {
    try {
      // POD managers only ever see members of the POD(s) they manage — never
      // another POD's roster.
      let scopedUserIds: string[] | null = null;
      if (!isAdmin()) {
        const { data: memberships, error: membershipsError } = await supabase
          .from('pod_users')
          .select('user_id')
          .in('pod_id', managedPodIds);
        if (membershipsError) throw membershipsError;
        scopedUserIds = [...new Set((memberships || []).map((m) => m.user_id))];
        if (scopedUserIds.length === 0) {
          setUsers([]);
          setLoading(false);
          return;
        }
      }

      let profilesQuery = supabase.from('profiles').select('id, email, full_name');
      if (scopedUserIds) profilesQuery = profilesQuery.in('id', scopedUserIds);
      const { data: profilesData, error: profilesError } = await profilesQuery;

      if (profilesError) throw profilesError;

      let rolesQuery = supabase.from('user_roles').select('user_id, role');
      if (scopedUserIds) rolesQuery = rolesQuery.in('user_id', scopedUserIds);
      const { data: rolesData, error: rolesError } = await rolesQuery;

      if (rolesError) throw rolesError;

      const usersWithRoles = profilesData.map((profile) => {
        const userRole = rolesData.find((r) => r.user_id === profile.id);
        return {
          ...profile,
          role: userRole?.role || 'team_lead',
        };
      });

      setUsers(usersWithRoles);
    } catch (error: any) {
      toast.error('Failed to fetch users');
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const filteredUsers = useMemo(() => {
    if (!searchQuery.trim()) return users;
    return users.filter((u) =>
      u.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (u.full_name && u.full_name.toLowerCase().includes(searchQuery.toLowerCase()))
    );
  }, [users, searchQuery]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin() && !podId) {
      toast.error('Select a POD for this user');
      return;
    }
    setIsCreating(true);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        throw new Error('No active session');
      }

      const { data, error } = await supabase.functions.invoke('manage-users', {
        body: {
          action: 'create',
          userData: {
            email,
            password,
            full_name: fullName,
            role,
            podId: isAdmin() ? (podId || undefined) : podId,
          },
        },
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      if (error) throw error;

      toast.success('User created successfully');
      setEmail('');
      setPassword('');
      setFullName('');
      setRole('team_lead');
      if (managedPods.length > 1) setPodId('');
      fetchUsers();
    } catch (error: any) {
      toast.error(error.message || 'Failed to create user');
      console.error(error);
    } finally {
      setIsCreating(false);
    }
  };

  const handleEditUser = (user: UserWithRole) => {
    setEditingUser(user);
    setEditRole(user.role);
    setEditPassword('');
    setEditDialogOpen(true);
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;

    setIsUpdating(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        throw new Error('No active session');
      }

      const { data, error } = await supabase.functions.invoke('manage-users', {
        body: {
          action: 'update',
          userData: {
            userId: editingUser.id,
            role: editRole,
            password: editPassword || undefined,
          },
        },
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      if (error) throw error;

      toast.success('User updated successfully');
      setEditDialogOpen(false);
      setEditingUser(null);
      setEditPassword('');
      fetchUsers();
    } catch (error: any) {
      toast.error(error.message || 'Failed to update user');
      console.error(error);
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDeleteUser = async (userId: string) => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        throw new Error('No active session');
      }

      const { data, error } = await supabase.functions.invoke('manage-users', {
        body: {
          action: 'delete',
          userData: {
            userId,
          },
        },
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      if (error) throw error;

      toast.success('User deleted successfully');
      fetchUsers();
    } catch (error: any) {
      toast.error(error.message || 'Failed to delete user');
      console.error(error);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen app-bg flex flex-col">
        <Navbar />
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 space-y-8">
          <PageHeaderSkeleton />
          <div className="bg-white dark:bg-[#17161D] rounded-card border border-hairline dark:border-[#2D2B35] p-6 sm:p-8 shadow-level1 space-y-4 animate-pulse">
            <Skeleton className="h-6 w-48 rounded" />
            <Skeleton className="h-4 w-72 rounded" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <Skeleton className="h-11 rounded-field" />
              <Skeleton className="h-11 rounded-field" />
            </div>
            <Skeleton className="h-10 w-32 rounded-full" />
          </div>
          <TableSkeleton rows={5} cols={5} />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen app-bg flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Editorial Header Banner */}
        <div className="bg-white rounded-card border border-hairline p-6 sm:p-8 shadow-level1 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-gold" />
              <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-neutralx-secondary">
                Access & Team
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold font-display tracking-tight text-ink">
              User & Role Management
            </h1>
            <p className="text-sm text-neutralx-secondary">
              Provision member access, assign POD responsibilities, and manage system roles.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="badge-info text-xs">
              {users.length} Active Accounts
            </span>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Create New User</CardTitle>
            <CardDescription>Add a new team member to the system</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateUser} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    disabled={isCreating}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    disabled={isCreating}
                    minLength={6}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="fullName">Full Name</Label>
                  <Input
                    id="fullName"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    disabled={isCreating}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="role">Role</Label>
                  <Select value={role} onValueChange={(value) => setRole(value as UserRole)} disabled={isCreating}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {/* Only admins may grant admin; manage-users rejects it from POD managers. */}
                      {isAdmin() && <SelectItem value="admin">Admin</SelectItem>}
                      <SelectItem value="team_lead">Team Lead</SelectItem>
                      <SelectItem value="performance_team">Performance Team</SelectItem>
                      <SelectItem value="account_manager">Account Manager</SelectItem>
                      <SelectItem value="pod_manager">POD Manager</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {!isAdmin() && managedPods.length > 1 && (
                  <div className="space-y-2">
                    <Label htmlFor="pod">POD</Label>
                    <Select value={podId} onValueChange={setPodId} disabled={isCreating}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select a POD..." />
                      </SelectTrigger>
                      <SelectContent>
                        {managedPods.map((p) => (
                          <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
              {!isAdmin() && managedPods.length === 1 && (
                <p className="text-xs text-muted-foreground">
                  This user will be added to your POD: {managedPods[0].name}
                </p>
              )}
              <Button type="submit" disabled={isCreating}>
                {isCreating ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Creating...
                  </>
                ) : (
                  'Create User'
                )}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>Existing Users</CardTitle>
                <CardDescription>Manage team members</CardDescription>
              </div>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search users..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 w-[250px]"
                />
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {filteredUsers.length === 0 && searchQuery && (
                <EmptyState icon={Search} title="No users match your search" />
              )}
              {filteredUsers.map((u) => (
                <div key={u.id} className="flex items-center justify-between p-4 border rounded-lg transition-colors hover:bg-muted/50">
                  <div className="flex-1">
                    <p className="font-medium">{u.full_name || 'No name'}</p>
                    <p className="text-sm text-muted-foreground">{u.email}</p>
                    <p className="text-xs text-muted-foreground mt-1 capitalize">
                      {u.role.replace('_', ' ')}
                    </p>
                  </div>
                  {u.id !== user?.id && (
                    <div className="flex gap-2">
                      <Button variant="outline" size="icon" onClick={() => handleEditUser(u)}>
                        <Edit className="h-4 w-4" />
                      </Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="destructive" size="icon">
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Delete User</AlertDialogTitle>
                            <AlertDialogDescription>
                              Are you sure you want to delete {u.email}? This action cannot be undone.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction onClick={() => handleDeleteUser(u.id)}>
                              Delete
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  )}
                </div>
              ))}
              {filteredUsers.length === 0 && !searchQuery && (
                <EmptyState icon={Users} title="No users found" />
              )}
            </div>
          </CardContent>
        </Card>

        <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Edit User</DialogTitle>
              <DialogDescription>Update user role and optionally reset password</DialogDescription>
            </DialogHeader>
            <form onSubmit={handleUpdateUser} className="space-y-4">
              <div className="space-y-2">
                <Label>Email</Label>
                <Input value={editingUser?.email || ''} disabled />
              </div>
              <div className="space-y-2">
                <Label>Full Name</Label>
                <Input value={editingUser?.full_name || 'No name'} disabled />
              </div>
              <div className="space-y-2">
                <Label htmlFor="editRole">Role</Label>
                <Select value={editRole} onValueChange={(value) => setEditRole(value as UserRole)} disabled={isUpdating}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {isAdmin() && <SelectItem value="admin">Admin</SelectItem>}
                    <SelectItem value="team_lead">Team Lead</SelectItem>
                     <SelectItem value="performance_team">Performance Team</SelectItem>
                     <SelectItem value="account_manager">Account Manager</SelectItem>
                     <SelectItem value="pod_manager">POD Manager</SelectItem>
                   </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="editPassword">New Password (optional)</Label>
                <Input
                  id="editPassword"
                  type="password"
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  disabled={isUpdating}
                  minLength={6}
                  placeholder="Leave blank to keep current password"
                />
                <p className="text-xs text-muted-foreground">
                  Minimum 6 characters. Leave blank to keep current password.
                </p>
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setEditDialogOpen(false)} disabled={isUpdating}>
                  Cancel
                </Button>
                <Button type="submit" disabled={isUpdating}>
                  {isUpdating ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Updating...
                    </>
                  ) : (
                    'Update User'
                  )}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </main>
    </div>
  );
};

export default UserManagement;
