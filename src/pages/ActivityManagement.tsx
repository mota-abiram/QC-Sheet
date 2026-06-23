import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ArrowLeft, Search, Plus, Trash2, Edit, Check, X, Users, LayoutGrid, List, ChevronDown, ChevronRight } from "lucide-react";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { toast } from "sonner";
import { useActivityTypes, useClientActivityTypes, ActivityType } from "@/hooks/useActivityTypes";
import { useClientData } from "@/hooks/useClientData";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { supabase } from "@/integrations/supabase/client";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const ActivityManagement = () => {
  const navigate = useNavigate();
  const { user, loading: authLoading, isAdmin, isPodManager, managedPodIds } = useAuth();
  const { activityTypes, addActivityType, updateActivityType, deleteActivityType, loading: loadingTypes } = useActivityTypes();
  const { clients, loading: loadingClients } = useClientData();
  
  const [searchQuery, setSearchQuery] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  
  // Assignment dialog
  const [assignDialogOpen, setAssignDialogOpen] = useState(false);
  const [pendingActivityId, setPendingActivityId] = useState<string | null>(null);
  const [selectedClients, setSelectedClients] = useState<string[]>([]);
  const [clientSearch, setClientSearch] = useState("");
  
  // Overview data
  const [overviewData, setOverviewData] = useState<any[]>([]);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [viewMode, setViewMode] = useState<"grid" | "table">("table");
  
  // Inline target editing
  const [editingTargetId, setEditingTargetId] = useState<string | null>(null);
  const [editingTargetValue, setEditingTargetValue] = useState<number>(0);
  
  // Expanded clients state
  const [expandedClients, setExpandedClients] = useState<Set<string>>(new Set());

  // Pod manager's client IDs
  const [podManagerClientIds, setPodManagerClientIds] = useState<string[]>([]);

  const canManageActivities = isAdmin() || isPodManager();

  useEffect(() => {
    if (!authLoading) {
      if (!user) {
        navigate("/login");
      } else if (!canManageActivities) {
        toast.error("Access denied.");
        navigate("/");
      }
    }
  }, [user, authLoading, canManageActivities, navigate]);

  // Fetch pod manager's client IDs
  useEffect(() => {
    const fetchPodClients = async () => {
      if (isPodManager() && !isAdmin() && managedPodIds.length > 0) {
        const { data } = await supabase
          .from("pod_clients")
          .select("client_id")
          .in("pod_id", managedPodIds);
        setPodManagerClientIds(data?.map((pc) => pc.client_id) || []);
      }
    };
    fetchPodClients();
  }, [managedPodIds, isAdmin]);

  // Filter clients for pod managers
  const visibleClients = isAdmin() ? clients : clients.filter(c => podManagerClientIds.includes(c.id));

  // Fetch overview data
  const fetchOverviewData = async () => {
    if (loadingTypes || loadingClients || !activityTypes.length) {
      setLoadingOverview(false);
      return;
    }

    setLoadingOverview(true);
    try {
      const { data: assignments, error } = await supabase
        .from("client_activity_types")
        .select("*");

      if (error) throw error;

      const grouped = activityTypes.map((activity) => {
        const clientAssignments = assignments
          ?.filter((a) => a.activity_type_id === activity.id)
          .map((a) => {
            const client = clients.find((c) => c.id === a.client_id);
            return {
              clientId: a.client_id,
              clientName: client?.displayName || "Unknown",
              assignmentId: a.id,
              targetCount: a.target_count,
            };
          }) || [];

        return {
          activityTypeId: activity.id,
          activityName: activity.displayName,
          clients: clientAssignments,
        };
      });

      setOverviewData(grouped);
    } catch (error) {
      console.error("Error fetching overview:", error);
    } finally {
      setLoadingOverview(false);
    }
  };

  useEffect(() => {
    if (!loadingTypes && !loadingClients) {
      fetchOverviewData();
    }
  }, [activityTypes, clients, loadingTypes, loadingClients]);

  // Real-time subscription
  useEffect(() => {
    const channel = supabase
      .channel('activity-management-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'activity_types' }, () => {
        fetchOverviewData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'client_activity_types' }, () => {
        fetchOverviewData();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadingTypes, loadingClients]);

  const filteredClients = visibleClients.filter(client =>
    client.displayName.toLowerCase().includes(clientSearch.toLowerCase())
  );

  const filteredActivities = activityTypes.filter((a) =>
    a.displayName.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredOverview = overviewData.filter((a) =>
    a.activityName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    a.clients.some((c: any) => c.clientName.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  const handleSelectAll = () => {
    if (selectedClients.length === filteredClients.length) {
      setSelectedClients([]);
    } else {
      setSelectedClients(filteredClients.map(c => c.id));
    }
  };

  const toggleClient = (clientId: string) => {
    setSelectedClients(prev =>
      prev.includes(clientId) ? prev.filter(id => id !== clientId) : [...prev, clientId]
    );
  };

  const handleAssignToClients = async () => {
    if (!pendingActivityId || selectedClients.length === 0) return;

    try {
      const { data: existing } = await supabase
        .from('client_activity_types')
        .select('client_id')
        .eq('activity_type_id', pendingActivityId)
        .in('client_id', selectedClients);

      const existingIds = new Set(existing?.map(a => a.client_id) || []);
      const newAssignments = selectedClients
        .filter(id => !existingIds.has(id))
        .map(clientId => ({
          client_id: clientId,
          activity_type_id: pendingActivityId,
          target_count: 0,
        }));

      if (newAssignments.length > 0) {
        const { error } = await supabase.from('client_activity_types').insert(newAssignments);
        if (error) throw error;
      }

      toast.success(`Assigned to ${newAssignments.length} client(s)`);
    } catch (error) {
      toast.error("Failed to assign activity");
    }

    setAssignDialogOpen(false);
    setPendingActivityId(null);
    setSelectedClients([]);
    setClientSearch("");
  };

  const handleAdd = async () => {
    if (!newName.trim()) {
      toast.error("Please enter an activity name");
      return;
    }

    try {
      const result = await addActivityType({
        name: newName.toLowerCase().replace(/\s+/g, '_'),
        displayName: newName.trim(),
      });
      setNewName("");
      setIsAdding(false);
      toast.success("Activity added");

      if (result?.id) {
        setPendingActivityId(result.id);
        setAssignDialogOpen(true);
      }
    } catch (error: any) {
      toast.error(error.message || "Failed to add activity");
    }
  };

  const handleUpdate = async (id: string) => {
    if (!editingName.trim()) return;
    try {
      await updateActivityType(id, { displayName: editingName.trim() });
      setEditingId(null);
      setEditingName("");
      toast.success("Updated");
    } catch (error: any) {
      toast.error(error.message || "Failed to update");
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Delete "${name}"? This removes all related data.`)) return;
    try {
      await deleteActivityType(id);
      toast.success("Deleted");
    } catch (error: any) {
      toast.error(error.message || "Failed to delete");
    }
  };

  const handleUpdateTarget = async (assignmentId: string, newTarget: number) => {
    try {
      await supabase.from("client_activity_types").update({ target_count: newTarget }).eq("id", assignmentId);
      toast.success("Target updated");
    } catch {
      toast.error("Failed to update target");
    }
  };

  const handleRemoveAssignment = async (assignmentId: string) => {
    try {
      await supabase.from("client_activity_types").delete().eq("id", assignmentId);
      toast.success("Assignment removed");
    } catch {
      toast.error("Failed to remove");
    }
  };

  const totalAssignments = overviewData.reduce((sum, a) => sum + a.clients.length, 0);

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <LoadingSpinner text="Checking permissions..." size="lg" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto py-6 px-4 max-w-7xl">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" onClick={() => navigate("/")}>
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div>
              <h1 className="text-2xl font-bold">Marketing Activities</h1>
              <p className="text-sm text-muted-foreground">
                {activityTypes.length} activities • {totalAssignments} assignments
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 w-64"
              />
            </div>
          </div>
        </div>

        <Tabs defaultValue="overview" className="space-y-4">
          <TabsList className={`grid w-full max-w-lg ${isAdmin() ? 'grid-cols-3' : 'grid-cols-2'}`}>
            <TabsTrigger value="overview">By Activity</TabsTrigger>
            <TabsTrigger value="clients">By Client</TabsTrigger>
            {isAdmin() && <TabsTrigger value="activities">Manage</TabsTrigger>}
          </TabsList>

          {/* Overview Tab */}
          <TabsContent value="overview" className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Activity Assignments</h2>
              <div className="flex items-center gap-1 border rounded-md p-1">
                <Button
                  variant={viewMode === "table" ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => setViewMode("table")}
                >
                  <List className="h-4 w-4" />
                </Button>
                <Button
                  variant={viewMode === "grid" ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => setViewMode("grid")}
                >
                  <LayoutGrid className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {loadingOverview || loadingTypes || loadingClients ? (
              <LoadingSpinner text="Loading activities..." size="md" />
            ) : filteredOverview.length === 0 ? (
              <Card>
                <CardContent className="py-12 text-center text-muted-foreground">
                  No activities found. Create one in the "Manage Activities" tab.
                </CardContent>
              </Card>
            ) : viewMode === "table" ? (
              <Card>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[200px]">Activity</TableHead>
                      <TableHead>Assigned Clients</TableHead>
                      <TableHead className="w-[100px] text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredOverview.map((activity) => (
                      <TableRow key={activity.activityTypeId}>
                        <TableCell className="font-medium">
                          <div className="flex items-center gap-2">
                            {activity.activityName}
                            <Badge variant="outline" className="text-xs">
                              {activity.clients.length}
                            </Badge>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {activity.clients.length === 0 ? (
                              <span className="text-muted-foreground text-sm">No clients assigned</span>
                            ) : (
                              activity.clients.slice(0, 5).map((c: any) => (
                                <Badge key={c.assignmentId} variant="secondary" className="text-xs">
                                  {c.clientName}
                                  <span className="ml-1 opacity-60">({c.targetCount})</span>
                                </Badge>
                              ))
                            )}
                            {activity.clients.length > 5 && (
                              <Badge variant="outline" className="text-xs">
                                +{activity.clients.length - 5} more
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setPendingActivityId(activity.activityTypeId);
                              setAssignDialogOpen(true);
                            }}
                          >
                            <Users className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filteredOverview.map((activity) => (
                  <Card key={activity.activityTypeId}>
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-base">{activity.activityName}</CardTitle>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setPendingActivityId(activity.activityTypeId);
                            setAssignDialogOpen(true);
                          }}
                        >
                          <Users className="h-4 w-4" />
                        </Button>
                      </div>
                    </CardHeader>
                    <CardContent>
                      {activity.clients.length === 0 ? (
                        <p className="text-sm text-muted-foreground">No clients assigned</p>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {activity.clients.map((c: any) => (
                            <Badge key={c.assignmentId} variant="secondary" className="text-xs">
                              {c.clientName} ({c.targetCount})
                            </Badge>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          {/* By Client Tab */}
          <TabsContent value="clients" className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Activities by Client</h2>
            </div>

            {loadingOverview || loadingClients ? (
              <LoadingSpinner text="Loading clients..." size="md" />
            ) : visibleClients.filter(c => c.displayName.toLowerCase().includes(searchQuery.toLowerCase())).length === 0 ? (
              <Card>
                <CardContent className="py-12 text-center text-muted-foreground">
                  No clients found.
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-2">
                {visibleClients
                  .filter(c => c.displayName.toLowerCase().includes(searchQuery.toLowerCase()))
                  .map((client) => {
                    const clientActivities = overviewData.flatMap((activity) =>
                      activity.clients
                        .filter((c: any) => c.clientId === client.id)
                        .map((c: any) => ({
                          activityName: activity.activityName,
                          activityTypeId: activity.activityTypeId,
                          assignmentId: c.assignmentId,
                          targetCount: c.targetCount,
                        }))
                    );

                    const isExpanded = expandedClients.has(client.id);

                    return (
                      <Collapsible
                        key={client.id}
                        open={isExpanded}
                        onOpenChange={(open) => {
                          setExpandedClients((prev) => {
                            const next = new Set(prev);
                            if (open) {
                              next.add(client.id);
                            } else {
                              next.delete(client.id);
                            }
                            return next;
                          });
                        }}
                      >
                        <Card>
                          <CollapsibleTrigger asChild>
                            <CardHeader className="py-3 cursor-pointer hover:bg-muted/50 transition-colors">
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                  {isExpanded ? (
                                    <ChevronDown className="h-4 w-4 text-muted-foreground" />
                                  ) : (
                                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                                  )}
                                  <CardTitle className="text-base">{client.displayName}</CardTitle>
                                  <Badge variant="outline" className="text-xs">
                                    {clientActivities.length} activities
                                  </Badge>
                                </div>
                              </div>
                            </CardHeader>
                          </CollapsibleTrigger>
                          <CollapsibleContent>
                            <CardContent className="pt-0 pb-4">
                              {clientActivities.length === 0 ? (
                                <p className="text-sm text-muted-foreground">No activities assigned</p>
                              ) : (
                                <div className="space-y-2">
                                  {clientActivities.map((activity) => (
                                    <div
                                      key={activity.assignmentId}
                                      className="flex items-center justify-between p-3 bg-muted/50 rounded-lg"
                                    >
                                      <span className="font-medium text-sm">{activity.activityName}</span>
                                      <div className="flex items-center gap-2">
                                        <span className="text-xs text-muted-foreground">Target:</span>
                                        {editingTargetId === activity.assignmentId ? (
                                          <>
                                            <Input
                                              type="number"
                                              min="0"
                                              value={editingTargetValue}
                                              onChange={(e) => setEditingTargetValue(parseInt(e.target.value) || 0)}
                                              className="w-16 h-7 text-sm"
                                              autoFocus
                                              onKeyDown={(e) => {
                                                if (e.key === "Enter") {
                                                  handleUpdateTarget(activity.assignmentId, editingTargetValue);
                                                  setEditingTargetId(null);
                                                }
                                                if (e.key === "Escape") {
                                                  setEditingTargetId(null);
                                                }
                                              }}
                                            />
                                            <Button
                                              variant="ghost"
                                              size="sm"
                                              className="h-7 w-7 p-0"
                                              onClick={() => {
                                                handleUpdateTarget(activity.assignmentId, editingTargetValue);
                                                setEditingTargetId(null);
                                              }}
                                            >
                                              <Check className="h-3 w-3" />
                                            </Button>
                                            <Button
                                              variant="ghost"
                                              size="sm"
                                              className="h-7 w-7 p-0"
                                              onClick={() => setEditingTargetId(null)}
                                            >
                                              <X className="h-3 w-3" />
                                            </Button>
                                          </>
                                        ) : (
                                          <>
                                            <Badge variant="secondary" className="text-xs">
                                              {activity.targetCount}
                                            </Badge>
                                            <Button
                                              variant="ghost"
                                              size="sm"
                                              className="h-7 w-7 p-0"
                                              onClick={() => {
                                                setEditingTargetId(activity.assignmentId);
                                                setEditingTargetValue(activity.targetCount);
                                              }}
                                            >
                                              <Edit className="h-3 w-3" />
                                            </Button>
                                          </>
                                        )}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </CardContent>
                          </CollapsibleContent>
                        </Card>
                      </Collapsible>
                    );
                  })}
              </div>
            )}
          </TabsContent>

          {/* Manage Activities Tab */}
          <TabsContent value="activities" className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Activity Types</h2>
              {!isAdding && (
                <Button onClick={() => setIsAdding(true)} size="sm">
                  <Plus className="h-4 w-4 mr-2" />
                  Add Activity
                </Button>
              )}
            </div>

            {isAdding && (
              <Card>
                <CardContent className="py-4">
                  <div className="flex items-center gap-2">
                    <Input
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Activity name (e.g., Facebook Posts)"
                      className="flex-1"
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleAdd();
                        if (e.key === "Escape") {
                          setIsAdding(false);
                          setNewName("");
                        }
                      }}
                    />
                    <Button onClick={handleAdd} size="sm">
                      <Check className="h-4 w-4" />
                    </Button>
                    <Button onClick={() => { setIsAdding(false); setNewName(""); }} size="sm" variant="ghost">
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}

            {loadingTypes ? (
              <LoadingSpinner text="Loading..." size="sm" />
            ) : filteredActivities.length === 0 ? (
              <Card>
                <CardContent className="py-12 text-center text-muted-foreground">
                  No activity types found.
                </CardContent>
              </Card>
            ) : (
              <Card>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Activity Name</TableHead>
                      <TableHead className="w-[120px] text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredActivities.map((activity) => (
                      <TableRow key={activity.id}>
                        <TableCell>
                          {editingId === activity.id ? (
                            <div className="flex items-center gap-2">
                              <Input
                                value={editingName}
                                onChange={(e) => setEditingName(e.target.value)}
                                className="h-8"
                                autoFocus
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") handleUpdate(activity.id);
                                  if (e.key === "Escape") {
                                    setEditingId(null);
                                    setEditingName("");
                                  }
                                }}
                              />
                              <Button onClick={() => handleUpdate(activity.id)} size="sm" variant="ghost">
                                <Check className="h-4 w-4" />
                              </Button>
                              <Button onClick={() => { setEditingId(null); setEditingName(""); }} size="sm" variant="ghost">
                                <X className="h-4 w-4" />
                              </Button>
                            </div>
                          ) : (
                            <span className="font-medium">{activity.displayName}</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          {editingId !== activity.id && (
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setEditingId(activity.id);
                                  setEditingName(activity.displayName);
                                }}
                              >
                                <Edit className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleDelete(activity.id, activity.displayName)}
                                className="text-destructive hover:text-destructive"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            )}
          </TabsContent>
        </Tabs>
      </div>

      {/* Assignment Dialog */}
      <Dialog open={assignDialogOpen} onOpenChange={setAssignDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Assign to Clients</DialogTitle>
            <DialogDescription>
              Select clients to assign this activity
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={clientSearch}
                onChange={(e) => setClientSearch(e.target.value)}
                placeholder="Search clients..."
                className="pl-9"
              />
            </div>

            <div className="flex items-center gap-2">
              <Checkbox
                id="select-all"
                checked={filteredClients.length > 0 && selectedClients.length === filteredClients.length}
                onCheckedChange={handleSelectAll}
              />
              <label htmlFor="select-all" className="text-sm font-medium cursor-pointer">
                Select All ({filteredClients.length})
              </label>
            </div>

            <ScrollArea className="h-[200px] border rounded-lg p-2">
              {filteredClients.length === 0 ? (
                <p className="text-muted-foreground text-center py-4 text-sm">No clients found</p>
              ) : (
                <div className="space-y-1">
                  {filteredClients.map((client) => (
                    <div
                      key={client.id}
                      className="flex items-center gap-2 p-2 hover:bg-muted rounded-md cursor-pointer"
                      onClick={() => toggleClient(client.id)}
                    >
                      <Checkbox checked={selectedClients.includes(client.id)} />
                      <span className="text-sm">{client.displayName}</span>
                    </div>
                  ))}
                </div>
              )}
            </ScrollArea>

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => {
                setAssignDialogOpen(false);
                setPendingActivityId(null);
                setSelectedClients([]);
                setClientSearch("");
              }}>
                Cancel
              </Button>
              <Button onClick={handleAssignToClients} disabled={selectedClients.length === 0}>
                Assign ({selectedClients.length})
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default ActivityManagement;