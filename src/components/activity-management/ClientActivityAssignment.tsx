import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Plus, Trash2, Check, ChevronDown, ChevronRight } from "lucide-react";
import { useActivityTypes, useClientActivityTypes } from "@/hooks/useActivityTypes";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Badge } from "@/components/ui/badge";
import { LoadingSpinner } from "@/components/ui/loading-spinner";

interface ClientActivityAssignmentProps {
  clientId: string;
  clientName: string;
}

export const ClientActivityAssignment = ({ clientId, clientName }: ClientActivityAssignmentProps) => {
  const { activityTypes, loading: loadingTypes } = useActivityTypes();
  const { 
    clientActivityTypes, 
    addClientActivityType, 
    updateClientActivityType, 
    removeClientActivityType,
    loading: loadingClient 
  } = useClientActivityTypes(clientId);

  const [isAdding, setIsAdding] = useState(false);
  const [selectedActivityId, setSelectedActivityId] = useState<string>("");
  const [targetCount, setTargetCount] = useState<number>(0);
  const [editingTargets, setEditingTargets] = useState<Record<string, number>>({});
  const [isOpen, setIsOpen] = useState(false);

  // Filter out already assigned activity types
  const availableActivityTypes = activityTypes.filter(
    (at) => !clientActivityTypes.some((cat) => cat.activityTypeId === at.id)
  );

  const handleAdd = async () => {
    if (!selectedActivityId) {
      toast.error("Please select an activity type");
      return;
    }

    try {
      await addClientActivityType(selectedActivityId, targetCount);
      setSelectedActivityId("");
      setTargetCount(0);
      setIsAdding(false);
      toast.success("Activity added to client");
    } catch (error: any) {
      toast.error(error.message || "Failed to add activity");
    }
  };

  const handleUpdateTarget = async (id: string) => {
    const newTarget = editingTargets[id];
    if (newTarget === undefined) return;

    try {
      await updateClientActivityType(id, newTarget);
      setEditingTargets((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      toast.success("Target updated");
    } catch (error: any) {
      toast.error(error.message || "Failed to update target");
    }
  };

  const handleRemove = async (id: string, name: string) => {
    if (!confirm(`Remove "${name}" from this client?`)) return;

    try {
      await removeClientActivityType(id);
      toast.success("Activity removed");
    } catch (error: any) {
      toast.error(error.message || "Failed to remove activity");
    }
  };

  const loading = loadingTypes || loadingClient;

  return (
    <Card className="overflow-hidden">
      <Collapsible open={isOpen} onOpenChange={setIsOpen}>
        <CollapsibleTrigger asChild>
          <CardHeader className="cursor-pointer hover:bg-muted/50 transition-colors py-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {isOpen ? (
                  <ChevronDown className="h-4 w-4 text-muted-foreground" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                )}
                <CardTitle className="text-base font-medium">{clientName}</CardTitle>
              </div>
              <Badge variant="secondary" className="ml-2">
                {clientActivityTypes.length} activities
              </Badge>
            </div>
          </CardHeader>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <CardContent className="pt-0">
        {isAdding && (
          <div className="flex items-center gap-2 mb-4 p-3 bg-muted rounded-lg flex-wrap">
            <Select value={selectedActivityId} onValueChange={setSelectedActivityId}>
              <SelectTrigger className="w-[200px]">
                <SelectValue placeholder="Select activity" />
              </SelectTrigger>
              <SelectContent className="bg-background border z-50">
                {availableActivityTypes.map((at) => (
                  <SelectItem key={at.id} value={at.id}>
                    {at.displayName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="flex items-center gap-1">
              <span className="text-sm text-muted-foreground">Target:</span>
              <Input
                type="number"
                min="0"
                value={targetCount}
                onChange={(e) => setTargetCount(parseInt(e.target.value) || 0)}
                className="w-20"
              />
            </div>
            <Button onClick={handleAdd} size="sm">
              Add
            </Button>
            <Button
              onClick={() => {
                setIsAdding(false);
                setSelectedActivityId("");
                setTargetCount(0);
              }}
              size="sm"
              variant="ghost"
            >
              Cancel
            </Button>
          </div>
        )}

        {loading ? (
          <LoadingSpinner text="Loading activities..." size="sm" />
        ) : clientActivityTypes.length === 0 ? (
          <p className="text-muted-foreground text-center py-4">
            No activities assigned to this client yet.
          </p>
        ) : (
          <div className="space-y-2">
            {clientActivityTypes.map((cat) => (
              <div
                key={cat.id}
                className="flex items-center justify-between p-3 bg-muted/50 rounded-lg"
              >
                <span className="font-medium">{cat.activityType?.displayName || "Unknown"}</span>
                <div className="flex items-center gap-2">
                  <span className="text-sm text-muted-foreground">Target:</span>
                  <Input
                    type="number"
                    min="0"
                    value={editingTargets[cat.id] ?? cat.targetCount}
                    onChange={(e) =>
                      setEditingTargets((prev) => ({
                        ...prev,
                        [cat.id]: parseInt(e.target.value) || 0,
                      }))
                    }
                    onBlur={() => {
                      if (editingTargets[cat.id] !== undefined && editingTargets[cat.id] !== cat.targetCount) {
                        handleUpdateTarget(cat.id);
                      }
                    }}
                    className="w-20"
                  />
                  {editingTargets[cat.id] !== undefined && editingTargets[cat.id] !== cat.targetCount && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleUpdateTarget(cat.id)}
                    >
                      <Check className="h-4 w-4" />
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRemove(cat.id, cat.activityType?.displayName || "this activity")}
                    className="text-destructive hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

            {!loading && availableActivityTypes.length === 0 && activityTypes.length > 0 && clientActivityTypes.length > 0 && (
              <p className="text-sm text-muted-foreground mt-4 text-center">
                All available activities have been assigned to this client.
              </p>
            )}

            {!isAdding && availableActivityTypes.length > 0 && (
              <div className="mt-4">
                <Button onClick={() => setIsAdding(true)} size="sm" variant="outline" className="w-full">
                  <Plus className="h-4 w-4 mr-2" />
                  Add Activity
                </Button>
              </div>
            )}
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
};
