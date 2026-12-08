import { useState, useEffect } from "react";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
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
import { ScrollArea } from "@/components/ui/scroll-area";
import { ArrowLeft, Plus, Pencil, Trash2, Users, Building2, X, Calendar, ClipboardList, Shield, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/ui/empty-state";
import { usePods, Pod, PodUser, PodClient } from "@/hooks/usePods";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Logo } from "@/components/Logo";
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
  const [allPodClientPairs, setAllPodClientPairs] = useState<{ client_id: string; pod_id: string }[]>([]);
  const [podSearch, setPodSearch] = useState("");
  // Roles load after the first render, so the default tab is worked out on
  // every render until the user picks one (defaultValue would lock in "daily").
  const [tab, setTab] = useState<string | null>(null);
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
      .select("client_id, pod_id");
    setAllPodClientIds((allPodClients || []).map((pc) => pc.client_id));
    setAllPodClientPairs(allPodClients || []);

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
  // Keyed on the POD id only: fetchPodUsers / fetchPodClients are new functions
  // every render, and listing them here re-ran this effect after every fetch,
  // re-querying the database in an endless loop while a POD was open.
  const selectedPodId = selectedPod?.id;
  useEffect(() => {
    if (!selectedPodId) return;
    let cancelled = false;
    const loadPodMembers = async () => {
      const [users, clients] = await Promise.all([fetchPodUsers(selectedPodId), fetchPodClients(selectedPodId)]);
      if (cancelled) return;
      setPodUsers(users);
      setPodClients(clients);
    };
    loadPodMembers();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPodId]);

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

  const refreshUserPairs = async () => {
    const { data } = await supabase.from("pod_users").select("user_id, pod_id");
    setAllPodUserPairs(data || []);
  };

  const handleAddUser = async () => {
    if (!selectedPod || !selectedUserId) return;
    await addUserToPod(selectedPod.id, selectedUserId);
    const users = await fetchPodUsers(selectedPod.id);
    setPodUsers(users);
    setSelectedUserId("");
    await refreshUserPairs();
  };

  const handleRemoveUser = async (userId: string) => {
    if (!selectedPod) return;
    await removeUserFromPod(selectedPod.id, userId);
    const users = await fetchPodUsers(selectedPod.id);
    setPodUsers(users);
    await refreshUserPairs();
  };

  const handleAddClient = async () => {
    if (!selectedPod || !selectedClientId) return;
    await addClientToPod(selectedPod.id, selectedClientId);
    const clients = await fetchPodClients(selectedPod.id);
    setPodClients(clients);
    setSelectedClientId("");
    const { data: allPodClients } = await supabase.from("pod_clients").select("client_id, pod_id");
    setAllPodClientIds((allPodClients || []).map((pc) => pc.client_id));
    setAllPodClientPairs(allPodClients || []);
  };

  const handleRemoveClient = async (clientId: string) => {
    if (!selectedPod) return;
    await removeClientFromPod(selectedPod.id, clientId);
    const clients = await fetchPodClients(selectedPod.id);
    setPodClients(clients);
    const { data: allPodClients } = await supabase.from("pod_clients").select("client_id, pod_id");
    setAllPodClientIds((allPodClients || []).map((pc) => pc.client_id));
    setAllPodClientPairs(allPodClients || []);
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

  const activeTab = tab ?? (canManagePods ? defaultTab : defaultTab === "pods" ? "daily" : defaultTab);

  const userName = (id: string | null | undefined) => {
    const u = allUsers.find((x) => x.id === id);
    return u ? u.full_name || u.email : null;
  };
  const initials = (name: string) =>
    name
      .split(/[\s@._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join("");
  const Avatar = ({ name, tone = "member" }: { name: string; tone?: "member" | "client" | "manager" }) => (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
        tone === "manager" ? "bg-primary/15 text-foreground" : tone === "client" ? "bg-foreground/5 text-muted-foreground" : "bg-[#1a73e8]/10 text-[#1a73e8]",
      )}
    >
      {tone === "client" ? <Building2 className="h-4 w-4" /> : initials(name) || "?"}
    </span>
  );

  const membersOf = (podId: string) => allPodUserPairs.filter((p) => p.pod_id === podId).length;
  const clientsOf = (podId: string) => allPodClientPairs.filter((p) => p.pod_id === podId).length;
  const filteredPods = visiblePods.filter(
    (p) =>
      !podSearch ||
      p.name.toLowerCase().includes(podSearch.toLowerCase()) ||
      (p.description ?? "").toLowerCase().includes(podSearch.toLowerCase()),
  );
  const visibleIds = new Set(visiblePods.map((p) => p.id));
  const assignedClients = new Set(allPodClientPairs.filter((p) => visibleIds.has(p.pod_id)).map((p) => p.client_id)).size;
  const assignedMembers = new Set(allPodUserPairs.filter((p) => visibleIds.has(p.pod_id)).map((p) => p.user_id)).size;
  const unassignedClients = allClients.filter((c) => !allPodClientIds.includes(c.id)).length;
  const withoutManager = visiblePods.filter((p) => !p.manager_user_id).length;
  const canEditMembers = isAdmin() || isPodManager();
  const labelCls = "text-[11px] font-semibold uppercase tracking-wider text-muted-foreground";

  return (
    <div className="min-h-screen app-bg">
      <div className="container mx-auto space-y-6 px-4 py-8 sm:px-6">
        {/* Page header */}
        <header className="flex flex-wrap items-center gap-3">
          <Button variant="outline" size="icon" onClick={() => navigate("/")} aria-label="Back to home">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <Logo size="sm" />
          <span aria-hidden="true" className="h-8 w-px bg-border" />
          <div>
            <h1 className="text-2xl font-bold tracking-tight">POD management</h1>
            <p className="text-sm text-muted-foreground">Teams, their clients, and the daily and weekly meetings that run them</p>
          </div>
        </header>

        <Tabs value={activeTab} onValueChange={setTab} className="w-full space-y-6">
          <TabsList className="h-auto flex-wrap">
            {canManagePods && (
              <TabsTrigger value="pods" className="gap-2">
                <Users className="h-4 w-4 shrink-0" />
                PODs
              </TabsTrigger>
            )}
            <TabsTrigger value="daily" className="gap-2">
              <ClipboardList className="h-4 w-4 shrink-0" />
              Daily meetings
            </TabsTrigger>
            <TabsTrigger value="meetings" className="gap-2">
              <Calendar className="h-4 w-4 shrink-0" />
              Weekly meetings
            </TabsTrigger>
          </TabsList>

          <TabsContent value="pods" className="mt-0 space-y-6">
            {/* At a glance */}
            <section className="glass grid grid-cols-2 gap-4 rounded-3xl p-5 sm:p-6 lg:grid-cols-4" aria-label="POD overview">
              {[
                { label: "PODs", value: visiblePods.length, hint: withoutManager ? `${withoutManager} without a manager` : "All have a manager", warn: withoutManager > 0 },
                { label: "Members assigned", value: assignedMembers, hint: `of ${allUsers.length} people` },
                { label: "Clients covered", value: assignedClients, hint: `of ${allClients.length} clients` },
                { label: "Clients without a POD", value: unassignedClients, hint: unassignedClients ? "Assign them to a POD" : "Every client is covered", warn: unassignedClients > 0 },
              ].map((k) => (
                <div key={k.label}>
                  <p className={labelCls}>{k.label}</p>
                  <p className="mt-1 font-display text-2xl font-bold tabular-nums">{k.value}</p>
                  <p className={cn("text-xs", k.warn ? "text-warning" : "text-muted-foreground")}>{k.hint}</p>
                </div>
              ))}
            </section>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
              {/* POD list */}
              <section className="glass flex flex-col rounded-3xl p-5" aria-label="PODs">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold">PODs</h2>
                  {(isAdmin() || userRoles.includes("pod_manager")) && (
                    <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
                      <DialogTrigger asChild>
                        <Button size="sm" className="gap-1.5">
                          <Plus className="h-4 w-4" />
                          New POD
                        </Button>
                      </DialogTrigger>
                      <DialogContent>
                        <DialogHeader>
                          <DialogTitle>Create new POD</DialogTitle>
                        </DialogHeader>
                        <div className="space-y-4 py-4">
                          <div className="space-y-1.5">
                            <Label htmlFor="name">Name</Label>
                            <Input id="name" value={newPodName} onChange={(e) => setNewPodName(e.target.value)} placeholder="e.g. Real Estate POD" />
                          </div>
                          <div className="space-y-1.5">
                            <Label htmlFor="description">Description</Label>
                            <Textarea
                              id="description"
                              value={newPodDescription}
                              onChange={(e) => setNewPodDescription(e.target.value)}
                              placeholder="What this POD looks after (optional)"
                            />
                          </div>
                          {isAdmin() ? (
                            <div className="space-y-1.5">
                              <Label htmlFor="manager">POD manager</Label>
                              <Select value={newPodManagerId} onValueChange={setNewPodManagerId}>
                                <SelectTrigger id="manager">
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
                            <p className="text-sm text-muted-foreground">You&apos;ll be set as the manager of this POD.</p>
                          )}
                        </div>
                        <DialogFooter>
                          <Button variant="outline" onClick={() => setCreateDialogOpen(false)}>
                            Cancel
                          </Button>
                          <Button onClick={handleCreatePod}>Create POD</Button>
                        </DialogFooter>
                      </DialogContent>
                    </Dialog>
                  )}
                </div>

                {visiblePods.length > 4 && (
                  <div className="relative mb-3">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input value={podSearch} onChange={(e) => setPodSearch(e.target.value)} placeholder="Search PODs..." className="h-9 pl-9" aria-label="Search PODs" />
                  </div>
                )}

                {loading ? (
                  <LoadingSpinner text="Loading PODs..." size="md" />
                ) : visiblePods.length === 0 ? (
                  <EmptyState icon={Users} title="No PODs yet" description="Create your first POD to get started." />
                ) : (
                  <ScrollArea className="max-h-[560px]">
                    <ul className="space-y-2 pr-1">
                      {filteredPods.map((pod) => {
                        const active = selectedPod?.id === pod.id;
                        const manager = userName(pod.manager_user_id);
                        return (
                          <li key={pod.id}>
                            <button
                              type="button"
                              onClick={() => setSelectedPod(pod)}
                              aria-pressed={active}
                              className={cn(
                                "w-full rounded-2xl border p-3.5 text-left transition-colors",
                                active ? "border-primary bg-primary/10" : "bg-card/70 hover:bg-card",
                              )}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <p className="font-semibold">{pod.name}</p>
                                {!manager && (
                                  <span className="shrink-0 rounded-full bg-warning/15 px-2 py-0.5 text-[10px] font-semibold text-warning">No manager</span>
                                )}
                              </div>
                              {pod.description && <p className="mt-0.5 line-clamp-1 text-sm text-muted-foreground">{pod.description}</p>}
                              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                {manager && (
                                  <span className="inline-flex items-center gap-1">
                                    <Shield className="h-3 w-3 text-primary" />
                                    {manager}
                                  </span>
                                )}
                                <span className="inline-flex items-center gap-1">
                                  <Users className="h-3 w-3" />
                                  <span className="tabular-nums">{membersOf(pod.id)}</span> {membersOf(pod.id) === 1 ? "member" : "members"}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <Building2 className="h-3 w-3" />
                                  <span className="tabular-nums">{clientsOf(pod.id)}</span> {clientsOf(pod.id) === 1 ? "client" : "clients"}
                                </span>
                              </div>
                            </button>
                          </li>
                        );
                      })}
                      {filteredPods.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">No PODs match “{podSearch}”</li>}
                    </ul>
                  </ScrollArea>
                )}
              </section>

              {/* POD details */}
              <section className="glass rounded-3xl p-5 sm:p-6" aria-label="POD details">
                {!selectedPod ? (
                  <div className="flex h-full min-h-[320px] flex-col items-center justify-center gap-3 text-center">
                    <span className="rounded-2xl bg-primary/10 p-3">
                      <Users className="h-7 w-7 text-primary" />
                    </span>
                    <p className="font-medium">Select a POD</p>
                    <p className="max-w-xs text-sm text-muted-foreground">Pick a POD on the left to manage its members, clients and who can see what.</p>
                  </div>
                ) : (
                  <>
                    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="text-xl font-semibold">{selectedPod.name}</h2>
                        {selectedPod.description && <p className="text-sm text-muted-foreground">{selectedPod.description}</p>}
                        <p className="mt-2 inline-flex items-center gap-1.5 text-sm">
                          <Shield className="h-4 w-4 text-primary" />
                          <span className="text-muted-foreground">Manager</span>
                          <span className="font-medium">{userName(selectedPod.manager_user_id) ?? "Not assigned"}</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button variant="outline" size="sm" onClick={() => openEditDialog(selectedPod)} className="gap-1.5">
                          <Pencil className="h-4 w-4" />
                          Edit
                        </Button>
                        {(isAdmin() || isPodManager()) && (
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button variant="outline" size="sm" className="gap-1.5 text-destructive hover:text-destructive">
                                <Trash2 className="h-4 w-4" />
                                Delete
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Delete POD?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  This will permanently delete &quot;{selectedPod.name}&quot; and remove all user and client assignments.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction
                                  onClick={() => {
                                    deletePod(selectedPod.id);
                                    setSelectedPod(null);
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

                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      {/* Members */}
                      <div className="rounded-2xl border bg-card/60 p-4">
                        <div className="mb-3 flex items-center justify-between">
                          <h3 className="flex items-center gap-2 font-semibold">
                            <Users className="h-4 w-4 text-muted-foreground" />
                            Members
                            <span className="rounded-full bg-foreground/5 px-2 py-0.5 text-xs font-semibold tabular-nums text-muted-foreground">{podUsers.length}</span>
                          </h3>
                        </div>
                        {canEditMembers && (
                          <div className="mb-3 flex gap-2">
                            <Select value={selectedUserId} onValueChange={setSelectedUserId}>
                              <SelectTrigger className="h-9 flex-1" aria-label="Member to add">
                                <SelectValue placeholder={availableUsers.length ? "Add a member..." : "No one left to add"} />
                              </SelectTrigger>
                              <SelectContent>
                                {availableUsers.map((u) => (
                                  <SelectItem key={u.id} value={u.id}>
                                    {u.full_name || u.email}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <Button size="sm" onClick={handleAddUser} disabled={!selectedUserId} className="h-9 gap-1">
                              <Plus className="h-4 w-4" />
                              Add
                            </Button>
                          </div>
                        )}
                        <ScrollArea className="max-h-[280px]">
                          {podUsers.length === 0 ? (
                            <p className="rounded-xl border border-dashed py-6 text-center text-sm text-muted-foreground">No members yet</p>
                          ) : (
                            <ul className="divide-y divide-border/60">
                              {podUsers.map((pu) => {
                                const name = pu.user?.full_name || pu.user?.email || pu.user_id;
                                const isManager = pu.user_id === selectedPod.manager_user_id;
                                return (
                                  <li key={pu.id} className="group flex items-center gap-3 py-2">
                                    <Avatar name={name} tone={isManager ? "manager" : "member"} />
                                    <div className="min-w-0 flex-1">
                                      <p className="truncate text-sm font-medium">{name}</p>
                                      {pu.user?.full_name && pu.user?.email && <p className="truncate text-xs text-muted-foreground">{pu.user.email}</p>}
                                    </div>
                                    {isManager && <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold">Manager</span>}
                                    {canEditMembers && (
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-7 w-7 text-muted-foreground opacity-60 transition-opacity hover:text-destructive group-hover:opacity-100 focus-visible:opacity-100"
                                        onClick={() => handleRemoveUser(pu.user_id)}
                                        aria-label={`Remove ${name}`}
                                      >
                                        <X className="h-4 w-4" />
                                      </Button>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </ScrollArea>
                      </div>

                      {/* Clients */}
                      <div className="rounded-2xl border bg-card/60 p-4">
                        <div className="mb-3 flex items-center justify-between">
                          <h3 className="flex items-center gap-2 font-semibold">
                            <Building2 className="h-4 w-4 text-muted-foreground" />
                            Clients
                            <span className="rounded-full bg-foreground/5 px-2 py-0.5 text-xs font-semibold tabular-nums text-muted-foreground">{podClients.length}</span>
                          </h3>
                        </div>
                        {canEditMembers && (
                          <div className="mb-3 flex gap-2">
                            <Select value={selectedClientId} onValueChange={setSelectedClientId}>
                              <SelectTrigger className="h-9 flex-1" aria-label="Client to add">
                                <SelectValue placeholder={availableClients.length ? "Add a client..." : "All clients are in a POD"} />
                              </SelectTrigger>
                              <SelectContent>
                                {availableClients.map((c) => (
                                  <SelectItem key={c.id} value={c.id}>
                                    {c.display_name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <Button size="sm" onClick={handleAddClient} disabled={!selectedClientId} className="h-9 gap-1">
                              <Plus className="h-4 w-4" />
                              Add
                            </Button>
                          </div>
                        )}
                        <ScrollArea className="max-h-[280px]">
                          {podClients.length === 0 ? (
                            <p className="rounded-xl border border-dashed py-6 text-center text-sm text-muted-foreground">No clients yet</p>
                          ) : (
                            <ul className="divide-y divide-border/60">
                              {podClients.map((pc) => {
                                const name = pc.client?.display_name || pc.client?.name || pc.client_id;
                                return (
                                  <li key={pc.id} className="group flex items-center gap-3 py-2">
                                    <Avatar name={name} tone="client" />
                                    <button
                                      type="button"
                                      onClick={() => navigate(`/dashboard/${pc.client_id}`)}
                                      className="min-w-0 flex-1 truncate text-left text-sm font-medium hover:underline"
                                      title="Open dashboard"
                                    >
                                      {name}
                                    </button>
                                    {canEditMembers && (
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-7 w-7 text-muted-foreground opacity-60 transition-opacity hover:text-destructive group-hover:opacity-100 focus-visible:opacity-100"
                                        onClick={() => handleRemoveClient(pc.client_id)}
                                        aria-label={`Remove ${name}`}
                                      >
                                        <X className="h-4 w-4" />
                                      </Button>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </ScrollArea>
                      </div>
                    </div>
                  </>
                )}
              </section>
            </div>

            {/* Member-client visibility */}
            {selectedPod && (isAdmin() || (isPodManager() && selectedPod.manager_user_id === user?.id)) && (
              <MemberClientVisibility
                podId={selectedPod.id}
                podUsers={podUsers}
                podClients={podClients}
                managerUserId={selectedPod.manager_user_id}
              />
            )}
          </TabsContent>

          <TabsContent value="daily" className="mt-0">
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
            />
          </TabsContent>

          <TabsContent value="meetings" className="mt-0">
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
            />
          </TabsContent>
        </Tabs>

        {/* Edit POD dialog */}
        <Dialog open={!!editingPod} onOpenChange={() => setEditingPod(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Edit POD</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-1.5">
                <Label htmlFor="edit-name">Name</Label>
                <Input id="edit-name" value={newPodName} onChange={(e) => setNewPodName(e.target.value)} placeholder="Enter POD name" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-description">Description</Label>
                <Textarea
                  id="edit-description"
                  value={newPodDescription}
                  onChange={(e) => setNewPodDescription(e.target.value)}
                  placeholder="What this POD looks after (optional)"
                />
              </div>
              {isAdmin() && (
                <div className="space-y-1.5">
                  <Label htmlFor="edit-manager">POD manager</Label>
                  <Select value={newPodManagerId} onValueChange={setNewPodManagerId}>
                    <SelectTrigger id="edit-manager">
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
              <Button onClick={handleUpdatePod}>Save changes</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
};

export default PodManagement;
