import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Plus, Trash2, Edit, Check, X, Search } from "lucide-react";
import { useActivityTypes, ActivityType } from "@/hooks/useActivityTypes";
import { useClientData } from "@/hooks/useClientData";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { supabase } from "@/integrations/supabase/client";
import { LoadingSpinner } from "@/components/ui/loading-spinner";

export const ActivityTypeManager = () => {
  const { activityTypes, addActivityType, updateActivityType, deleteActivityType, loading } = useActivityTypes();
  const { clients } = useClientData();
  const [isAdding, setIsAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  
  // Client assignment dialog state
  const [assignDialogOpen, setAssignDialogOpen] = useState(false);
  const [pendingActivityId, setPendingActivityId] = useState<string | null>(null);
  const [selectedClients, setSelectedClients] = useState<string[]>([]);
  const [clientSearch, setClientSearch] = useState("");

  const filteredClients = clients.filter(client => 
    client.displayName.toLowerCase().includes(clientSearch.toLowerCase()) ||
    client.name.toLowerCase().includes(clientSearch.toLowerCase())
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
      prev.includes(clientId) 
        ? prev.filter(id => id !== clientId)
        : [...prev, clientId]
    );
  };

  const handleAssignToClients = async () => {
    if (!pendingActivityId || selectedClients.length === 0) return;

    try {
      // Get existing assignments in one query
      const { data: existingAssignments } = await supabase
        .from('client_activity_types')
        .select('client_id')
        .eq('activity_type_id', pendingActivityId)
        .in('client_id', selectedClients);

      const existingClientIds = new Set(existingAssignments?.map(a => a.client_id) || []);
      
      // Filter out clients that already have the assignment
      const newAssignments = selectedClients
        .filter(clientId => !existingClientIds.has(clientId))
        .map(clientId => ({
          client_id: clientId,
          activity_type_id: pendingActivityId,
          target_count: 0,
        }));

      if (newAssignments.length > 0) {
        const { error } = await supabase
          .from('client_activity_types')
          .insert(newAssignments);

        if (error) throw error;
      }

      toast.success(`Activity assigned to ${newAssignments.length} client(s)`);
    } catch (error: any) {
      toast.error("Failed to assign activity to clients");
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
      toast.success("Activity type added successfully");
      
      // Open assignment dialog
      if (result?.id) {
        setPendingActivityId(result.id);
        setAssignDialogOpen(true);
      }
    } catch (error: any) {
      toast.error(error.message || "Failed to add activity type");
    }
  };

  const handleUpdate = async (id: string) => {
    if (!editingName.trim()) {
      toast.error("Please enter an activity name");
      return;
    }

    try {
      await updateActivityType(id, { displayName: editingName.trim() });
      setEditingId(null);
      setEditingName("");
      toast.success("Activity type updated");
    } catch (error: any) {
      toast.error(error.message || "Failed to update activity type");
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to delete "${name}"? This will also remove all related data.`)) {
      return;
    }

    try {
      await deleteActivityType(id);
      toast.success("Activity type deleted");
    } catch (error: any) {
      toast.error(error.message || "Failed to delete activity type");
    }
  };

  const startEdit = (activity: ActivityType) => {
    setEditingId(activity.id);
    setEditingName(activity.displayName);
  };

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Marketing Activity Types</CardTitle>
            {!isAdding && (
              <Button onClick={() => setIsAdding(true)} size="sm">
                <Plus className="h-4 w-4 mr-2" />
                Add Activity
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {isAdding && (
            <div className="flex items-center gap-2 mb-4 p-3 bg-muted rounded-lg">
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
              <Button onClick={handleAdd} size="sm" variant="default">
                <Check className="h-4 w-4" />
              </Button>
              <Button
                onClick={() => {
                  setIsAdding(false);
                  setNewName("");
                }}
                size="sm"
                variant="ghost"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          )}

          {loading ? (
            <LoadingSpinner text="Loading activity types..." size="sm" />
          ) : activityTypes.length === 0 ? (
            <p className="text-muted-foreground text-center py-4">
              No activity types created yet. Add one to get started.
            </p>
          ) : (
            <div className="space-y-2">
              {activityTypes.map((activity) => (
                <div
                  key={activity.id}
                  className="flex items-center justify-between p-3 bg-muted/50 rounded-lg hover:bg-muted transition-colors"
                >
                  {editingId === activity.id ? (
                    <div className="flex items-center gap-2 flex-1">
                      <Input
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        className="flex-1"
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleUpdate(activity.id);
                          if (e.key === "Escape") {
                            setEditingId(null);
                            setEditingName("");
                          }
                        }}
                      />
                      <Button onClick={() => handleUpdate(activity.id)} size="sm" variant="default">
                        <Check className="h-4 w-4" />
                      </Button>
                      <Button
                        onClick={() => {
                          setEditingId(null);
                          setEditingName("");
                        }}
                        size="sm"
                        variant="ghost"
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ) : (
                    <>
                      <span className="font-medium">{activity.displayName}</span>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => startEdit(activity)}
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
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Client Assignment Dialog */}
      <Dialog open={assignDialogOpen} onOpenChange={setAssignDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Assign to Clients</DialogTitle>
            <DialogDescription>
              Select which clients should have this activity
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
                <div className="space-y-2">
                  {filteredClients.map((client) => (
                    <div
                      key={client.id}
                      className="flex items-center gap-2 p-2 hover:bg-muted rounded-md cursor-pointer"
                      onClick={() => toggleClient(client.id)}
                    >
                      <Checkbox
                        checked={selectedClients.includes(client.id)}
                        onCheckedChange={() => toggleClient(client.id)}
                      />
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
                Skip
              </Button>
              <Button onClick={handleAssignToClients} disabled={selectedClients.length === 0}>
                Assign to {selectedClients.length} Client(s)
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};
