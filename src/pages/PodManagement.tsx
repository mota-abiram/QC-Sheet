import { useState, useEffect } from "react";
import { ListSkeleton } from "@/components/ui/skeleton";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ArrowLeft, Plus, Pencil, Trash2, Users, Building2, X, Calendar, ClipboardList, Shield, EyeOff } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { usePods, Pod, PodUser, PodClient } from "@/hooks/usePods";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Logo } from "@/components/Logo";
import { Navbar } from "@/components/Navbar";
import { WeeklyMeetingSection } from "@/components/pod-management/WeeklyMeetingSection";
import { DailyMeetingSection } from "@/components/pod-management/DailyMeetingSection";
import { MemberClientVisibility } from "@/components/pod-management/MemberClientVisibility";

interface Profile {
  id: string;
  email: string;
  full_name: string | null;
}

interface Client {
  id: string;
  name: string;
  display_name: string;
}

const PodManagement = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { isAdmin, isTeamLead, isPodManager, user, managedPodIds, userRoles } = useAuth();
  
  // Get URL parameters for pre-selection
  const tabParam = searchParams.get("tab");
  const clientIdParam = searchParams.get("clientId");
  const defaultTab = tabParam === "weekly-meetings" ? "meetings" : tabParam === "daily-meetings" ? "daily" : "pods";
  
  const {
    pods,
    loading,
    createPod,
    updatePod,
    deletePod,
    fetchPodUsers,
    addUserToPod,
    removeUserFromPod,
    fetchPodClients,
    addClientToPod,
    removeClientFromPod,
  } = usePods();

  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [editingPod, setEditingPod] = useState<Pod | null>(null);
  const [selectedPod, setSelectedPod] = useState<Pod | null>(null);
  const [podUsers, setPodUsers] = useState<PodUser[]>([]);
  const [podClients, setPodClients] = useState<PodClient[]>([]);
  const [allUsers, setAllUsers] = useState<Profile[]>([]);
  const [allClients, setAllClients] = useState<Client[]>([]);
  const [allPodClientIds, setAllPodClientIds] = useState<string[]>([]);
  const [allPodUserPairs, setAllPodUserPairs] = useState<{ user_id: string; pod_id: string }[]>([]);
  const [newPodName, setNewPodName] = useState("");
  const [newPodDescription, setNewPodDescription] = useState("");
  const [newPodManagerId, setNewPodManagerId] = useState("");
  const [selectedUserId, setSelectedUserId] = useState("");
  const [selectedClientId, setSelectedClientId] = useState("");

  // Shared state for persisting client/pod selection across tabs
  const [sharedPodId, setSharedPodId] = useState("");
  const [sharedClientId, setSharedClientId] = useState(clientIdParam || "");
  const [userPodIds, setUserPodIds] = useState<string[]>([]);

  // Fetch all users and clients for assignment
  const fetchAllData = async () => {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, email, full_name")
      .order("email");
    setAllUsers(profiles || []);

    const { data: clients } = await supabase
      .from("clients")
      .select("id, name, display_name")
      .order("display_name");
    setAllClients(clients || []);

    // Fetch all pod_clients to know which clients are already assigned to any pod
    const { data: allPodClients } = await supabase
      .from("pod_clients")
      .select("client_id");
    setAllPodClientIds((allPodClients || []).map((pc) => pc.client_id));

    // Fetch all pod_users pairs so pod managers can be shown only people who
    // are unassigned or already in one of THEIR pods — never another pod's roster.
    const { data: podUserPairs } = await supabase.from("pod_users").select("user_id, pod_id");
    setAllPodUserPairs(podUserPairs || []);
  };

  useEffect(() => {
    fetchAllData();
  }, []);

  // Fetch user's pod memberships for filtering
  useEffect(() => {
    const fetchUserPods = async () => {
      if (!user) return;
      const { data } = await supabase
        .from("pod_users")
        .select("pod_id")
        .eq("user_id", user.id);
      setUserPodIds((data || []).map(d => d.pod_id));
    };
    fetchUserPods();
  }, [user]);

  // Load pod members when a pod is selected
  useEffect(() => {
    if (selectedPod) {
      const loadPodMembers = async () => {
        const users = await fetchPodUsers(selectedPod.id);
        const clients = await fetchPodClients(selectedPod.id);
        setPodUsers(users);
        setPodClients(clients);
      };
      loadPodMembers();
    }
  }, [selectedPod, fetchPodUsers, fetchPodClients]);

  const handleCreatePod = async () => {
    if (!newPodName.trim()) {
      toast.error("POD name is required");
      return;
    }

    // Admins may assign any manager; POD managers can only ever be the
    // manager of a POD they create (RLS enforces this too).
    const managerToSet = isAdmin() ? newPodManagerId : user?.id;

    const pod = await createPod(newPodName, newPodDescription, managerToSet || undefined);

    if (pod && managerToSet) {
      // Also add manager as pod user if not already
      await addUserToPod(pod.id, managerToSet);
    }

    setNewPodName("");
    setNewPodDescription("");
    setNewPodManagerId("");
    setCreateDialogOpen(false);
  };

  const handleUpdatePod = async () => {
    if (!editingPod || !newPodName.trim()) {
      toast.error("POD name is required");
      return;
    }
    await updatePod(editingPod.id, newPodName, newPodDescription);

    // Only admins may reassign a POD's manager to someone else — RLS also
    // enforces this, but skip the request entirely for POD managers.
    if (isAdmin() && newPodManagerId) {
      await supabase
        .from("pods")
        .update({ manager_user_id: newPodManagerId })
        .eq("id", editingPod.id);
    }
    
    setEditingPod(null);
    setNewPodName("");
    setNewPodDescription("");
    setNewPodManagerId("");
  };

  const handleAddUser = async () => {
    if (!selectedPod || !selectedUserId) return;
    await addUserToPod(selectedPod.id, selectedUserId);
    const users = await fetchPodUsers(selectedPod.id);
    setPodUsers(users);
    setSelectedUserId("");
  };

  const handleRemoveUser = async (userId: string) => {
    if (!selectedPod) return;
    await removeUserFromPod(selectedPod.id, userId);
    const users = await fetchPodUsers(selectedPod.id);
    setPodUsers(users);
  };

  const handleAddClient = async () => {
    if (!selectedPod || !selectedClientId) return;
    await addClientToPod(selectedPod.id, selectedClientId);
    const clients = await fetchPodClients(selectedPod.id);
    setPodClients(clients);
    setSelectedClientId("");
    const { data: allPodClients } = await supabase.from("pod_clients").select("client_id");
    setAllPodClientIds((allPodClients || []).map((pc) => pc.client_id));
  };

  const handleRemoveClient = async (clientId: string) => {
    if (!selectedPod) return;
    await removeClientFromPod(selectedPod.id, clientId);
    const clients = await fetchPodClients(selectedPod.id);
    setPodClients(clients);
    const { data: allPodClients } = await supabase.from("pod_clients").select("client_id");
    setAllPodClientIds((allPodClients || []).map((pc) => pc.client_id));
  };

  const openEditDialog = (pod: Pod) => {
    setEditingPod(pod);
    setNewPodName(pod.name);
    setNewPodDescription(pod.description || "");
    setNewPodManagerId((pod as any).manager_user_id || "");
  };

  // Pod managers must never see another pod's roster: only users unassigned
  // to any pod, or already in one of THEIR OWN pods, are visible to them.
  const visibleUsers = isAdmin()
    ? allUsers
    : allUsers.filter((u) => {
        const memberships = allPodUserPairs.filter((p) => p.user_id === u.id);
        return memberships.length === 0 || memberships.some((m) => managedPodIds.includes(m.pod_id));
      });

  // Filter out users already in the pod, and clients already in ANY pod
  const availableUsers = visibleUsers.filter(
    (u) => !podUsers.some((pu) => pu.user_id === u.id)
  );
  const availableClients = allClients.filter(
    (c) => !allPodClientIds.includes(c.id) && !podClients.some((pc) => pc.client_id === c.id)
  );

  const canManagePods = isAdmin() || isPodManager();
  
  // Pod managers can only see/manage their own pods
  const visiblePods = isAdmin() ? pods : pods.filter((p: any) => managedPodIds.includes(p.id));

  // Pods visible in meeting sections: admins/team leads see all, others see only their pods
  const meetingVisiblePods = (isAdmin() || isTeamLead()) 
    ? pods 
    : pods.filter((p: any) => userPodIds.includes(p.id) || managedPodIds.includes(p.id));

  // Determine if current user is read-only for meetings
  const isReadOnly = !isAdmin() && !isTeamLead() && !isPodManager();

  return (
    <div className="min-h-screen app-bg flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8">
        {/* Editorial Header Banner */}
        <div className="bg-white rounded-card border border-hairline p-6 sm:p-8 shadow-level1 mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-gold" />
              <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-neutralx-secondary">
                Team Alignment & Cadence
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold font-display tracking-tight text-ink">
              POD Operations & Standups
            </h1>
            <p className="text-sm text-neutralx-secondary">
              Organize client portfolios into PODs, conduct daily syncs, and review weekly milestones.
            </p>
          </div>
        </div>

        <Tabs defaultValue={canManagePods ? defaultTab : (defaultTab === "pods" ? "daily" : defaultTab)} className="w-full space-y-6">
          <div className="flex items-center justify-start border-b border-hairline pb-4">
            <TabsList className="h-11">
              {canManagePods && (
                <TabsTrigger value="pods" className="flex items-center gap-2">
                  <Users className="h-3.5 w-3.5 shrink-0" />
                  <span>Manage PODs</span>
                </TabsTrigger>
              )}
              <TabsTrigger value="daily" className="flex items-center gap-2">
                <ClipboardList className="h-3.5 w-3.5 shrink-0" />
                <span>Daily Meetings</span>
              </TabsTrigger>
              <TabsTrigger value="meetings" className="flex items-center gap-2">
                <Calendar className="h-3.5 w-3.5 shrink-0" />
                <span>Weekly Meetings</span>
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="pods">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* POD List */}
          <Card className="lg:col-span-1">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>PODs</CardTitle>
              {(isAdmin() || userRoles.includes('pod_manager')) && (
                <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
                  <DialogTrigger asChild>
                    <Button size="sm">
                      <Plus className="h-4 w-4 mr-2" />
                      Create POD
                    </Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>Create New POD</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                      <div>
                        <Label htmlFor="name">Name</Label>
                        <Input
                          id="name"
                          value={newPodName}
                          onChange={(e) => setNewPodName(e.target.value)}
                          placeholder="Enter POD name"
                        />
                      </div>
                      <div>
                        <Label htmlFor="description">Description</Label>
                        <Textarea
                          id="description"
                          value={newPodDescription}
                          onChange={(e) => setNewPodDescription(e.target.value)}
                          placeholder="Enter POD description (optional)"
                        />
                      </div>
                      {isAdmin() ? (
                        <div>
                          <Label htmlFor="manager">POD Manager</Label>
                          <Select value={newPodManagerId} onValueChange={setNewPodManagerId}>
                            <SelectTrigger>
                              <SelectValue placeholder="Select a POD manager..." />
                            </SelectTrigger>
                            <SelectContent>
                              {allUsers.map((u) => (
                                <SelectItem key={u.id} value={u.id}>
                                  {u.full_name || u.email}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          You'll be set as the manager of this POD.
                        </p>
                      )}
                    </div>
                    <DialogFooter>
                      <Button variant="outline" onClick={() => setCreateDialogOpen(false)}>
                        Cancel
                      </Button>
                      <Button onClick={handleCreatePod}>Create</Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              )}
            </CardHeader>
            <CardContent>
              {loading ? (
                <ListSkeleton count={4} />
              ) : visiblePods.length === 0 ? (
                <EmptyState icon={Users} title="No PODs yet" description="Create your first POD to get started." />
              ) : (
                <ScrollArea className="h-[400px]">
                  <div className="space-y-2">
                    {visiblePods.map((pod) => (
                      <div
                        key={pod.id}
                        className={`p-3 rounded-lg border cursor-pointer transition-colors ${
                          selectedPod?.id === pod.id
                            ? "bg-accent border-primary"
                            : "hover:bg-muted"
                        }`}
                        onClick={() => setSelectedPod(pod)}
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <h3 className="font-medium">{pod.name}</h3>
                            {pod.description && (
                              <p className="text-sm text-muted-foreground line-clamp-1">
                                {pod.description}
                              </p>
                            )}
                            {(pod as any).manager_user_id && (
                              <div className="flex items-center gap-1 mt-1">
                                <Shield className="h-3 w-3 text-primary" />
                                <span className="text-xs text-primary">
                                  Manager: {allUsers.find(u => u.id === (pod as any).manager_user_id)?.full_name || 'Assigned'}
                                </span>
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              onClick={(e) => {
                                e.stopPropagation();
                                openEditDialog(pod);
                              }}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            {(isAdmin() || isPodManager()) && (
                              <AlertDialog>
                                <AlertDialogTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8 text-destructive"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                  <AlertDialogHeader>
                                    <AlertDialogTitle>Delete POD?</AlertDialogTitle>
                                    <AlertDialogDescription>
                                      This will permanently delete "{pod.name}" and remove
                                      all user and client assignments.
                                    </AlertDialogDescription>
                                  </AlertDialogHeader>
                                  <AlertDialogFooter>
                                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                                    <AlertDialogAction
                                      onClick={() => {
                                        deletePod(pod.id);
                                        if (selectedPod?.id === pod.id) {
                                          setSelectedPod(null);
                                        }
                                      }}
                                    >
                                      Delete
                                    </AlertDialogAction>
                                  </AlertDialogFooter>
                                </AlertDialogContent>
                              </AlertDialog>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              )}
            </CardContent>
          </Card>

          {/* POD Details */}
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>
                {selectedPod ? selectedPod.name : "Select a POD"}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {!selectedPod ? (
                <p className="text-muted-foreground text-center py-8">
                  Select a POD from the list to manage its members.
                </p>
              ) : (
                <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Users Section */}
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-lg font-semibold flex items-center gap-2">
                        <Users className="h-5 w-5" />
                        Members ({podUsers.length})
                      </h3>
                    </div>
                    {(isAdmin() || isPodManager()) && (
                      <div className="flex gap-2 mb-3">
                        <Select value={selectedUserId} onValueChange={setSelectedUserId}>
                          <SelectTrigger className="flex-1">
                            <SelectValue placeholder="Select user to add..." />
                          </SelectTrigger>
                          <SelectContent>
                            {availableUsers.map((u) => (
                              <SelectItem key={u.id} value={u.id}>
                                {u.full_name || u.email}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Button size="sm" onClick={handleAddUser} disabled={!selectedUserId}>
                          <Plus className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                    <ScrollArea className="h-[200px]">
                      <div className="space-y-2">
                        {podUsers.length === 0 ? (
                          <p className="text-sm text-muted-foreground text-center py-4">No members yet</p>
                        ) : (
                          podUsers.map((pu) => (
                            <div key={pu.id} className="flex items-center justify-between p-2 rounded border">
                              <span className="text-sm">{pu.user?.full_name || pu.user?.email || pu.user_id}</span>
                              {(isAdmin() || isPodManager()) && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-destructive"
                                  onClick={() => handleRemoveUser(pu.user_id)}
                                >
                                  <X className="h-4 w-4" />
                                </Button>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    </ScrollArea>
                  </div>

                  {/* Clients Section */}
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-lg font-semibold flex items-center gap-2">
                        <Building2 className="h-5 w-5" />
                        Clients ({podClients.length})
                      </h3>
                    </div>
                    {(isAdmin() || isPodManager()) && (
                      <div className="flex gap-2 mb-3">
                        <Select value={selectedClientId} onValueChange={setSelectedClientId}>
                          <SelectTrigger className="flex-1">
                            <SelectValue placeholder="Select client to add..." />
                          </SelectTrigger>
                          <SelectContent>
                            {availableClients.map((c) => (
                              <SelectItem key={c.id} value={c.id}>
                                {c.display_name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Button size="sm" onClick={handleAddClient} disabled={!selectedClientId}>
                          <Plus className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                    <ScrollArea className="h-[200px]">
                      <div className="space-y-2">
                        {podClients.length === 0 ? (
                          <p className="text-sm text-muted-foreground text-center py-4">No clients yet</p>
                        ) : (
                          podClients.map((pc) => (
                            <div key={pc.id} className="flex items-center justify-between p-2 rounded border">
                              <span className="text-sm">{pc.client?.display_name || pc.client?.name || pc.client_id}</span>
                              {(isAdmin() || isPodManager()) && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-destructive"
                                  onClick={() => handleRemoveClient(pc.client_id)}
                                >
                                  <X className="h-4 w-4" />
                                </Button>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    </ScrollArea>
                  </div>
                </div>

                {/* Member-Client Visibility */}
                {(isAdmin() || (isPodManager() && (selectedPod as any)?.manager_user_id === user?.id)) && (
                  <div className="mt-6">
                    <MemberClientVisibility
                      podId={selectedPod.id}
                      podUsers={podUsers}
                      podClients={podClients}
                      managerUserId={(selectedPod as any)?.manager_user_id}
                    />
                  </div>
                )}
                </>
              )}
            </CardContent>
          </Card>
        </div>
          </TabsContent>

          <TabsContent value="daily">
            <DailyMeetingSection 
              clients={allClients}
              pods={meetingVisiblePods}
              podClients={podClients}
              fetchPodClients={fetchPodClients}
              isReadOnly={isReadOnly}
              preselectedClientId={sharedClientId || clientIdParam || undefined}
              onClientChange={(clientId) => setSharedClientId(clientId)}
              onPodChange={(podId) => setSharedPodId(podId)}
              sharedPodId={sharedPodId}
              sharedClientId={sharedClientId}
            />
          </TabsContent>

          <TabsContent value="meetings">
            <WeeklyMeetingSection 
              clients={allClients}
              pods={meetingVisiblePods}
              podClients={podClients}
              fetchPodClients={fetchPodClients}
              preSelectedClientId={sharedClientId || clientIdParam || undefined}
              readOnly={isReadOnly}
              onClientChange={(clientId) => setSharedClientId(clientId)}
              onPodChange={(podId) => setSharedPodId(podId)}
              sharedPodId={sharedPodId}
              sharedClientId={sharedClientId}
            />
          </TabsContent>
        </Tabs>

        {/* Edit POD Dialog */}
        <Dialog open={!!editingPod} onOpenChange={() => setEditingPod(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Edit POD</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div>
                <Label htmlFor="edit-name">Name</Label>
                <Input
                  id="edit-name"
                  value={newPodName}
                  onChange={(e) => setNewPodName(e.target.value)}
                  placeholder="Enter POD name"
                />
              </div>
              <div>
                <Label htmlFor="edit-description">Description</Label>
                <Textarea
                  id="edit-description"
                  value={newPodDescription}
                  onChange={(e) => setNewPodDescription(e.target.value)}
                  placeholder="Enter POD description (optional)"
                />
              </div>
              {isAdmin() && (
                <div>
                  <Label htmlFor="edit-manager">POD Manager</Label>
                  <Select value={newPodManagerId} onValueChange={setNewPodManagerId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select a POD manager..." />
                    </SelectTrigger>
                    <SelectContent>
                      {allUsers.map((u) => (
                        <SelectItem key={u.id} value={u.id}>
                          {u.full_name || u.email}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditingPod(null)}>
                Cancel
              </Button>
              <Button onClick={handleUpdatePod}>Save</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </main>
    </div>
  );
};

export default PodManagement;
