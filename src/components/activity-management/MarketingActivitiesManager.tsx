import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Check, Edit2, Search, ChevronDown, ChevronRight } from "lucide-react";
import { useActivityTypes } from "@/hooks/useActivityTypes";
import { useClientData } from "@/hooks/useClientData";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Badge } from "@/components/ui/badge";
import { LoadingSpinner } from "@/components/ui/loading-spinner";

interface ActivityClientData {
  activityTypeId: string;
  activityName: string;
  clients: {
    clientId: string;
    clientName: string;
    assignmentId: string;
    targetCount: number;
  }[];
}

export const MarketingActivitiesManager = () => {
  const { activityTypes, loading: loadingTypes } = useActivityTypes();
  const { clients, loading: loadingClients } = useClientData();
  const [activityData, setActivityData] = useState<ActivityClientData[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [editingTarget, setEditingTarget] = useState<{ assignmentId: string; value: number } | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  const fetchActivityData = async () => {
    if (!activityTypes.length || !clients.length) return;

    setLoading(true);
    try {
      const { data: assignments, error } = await supabase
        .from("client_activity_types")
        .select("*");

      if (error) throw error;

      const groupedData: ActivityClientData[] = activityTypes.map((activity) => {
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

      setActivityData(groupedData);
    } catch (error) {
      console.error("Error fetching activity data:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!loadingTypes && !loadingClients) {
      fetchActivityData();
    }
  }, [activityTypes, clients, loadingTypes, loadingClients]);

  // Real-time subscription for client_activity_types and activity_types changes
  useEffect(() => {
    const channel = supabase
      .channel('activity-management-changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'client_activity_types',
        },
        () => {
          // Refetch data when assignments change
          if (!loadingTypes && !loadingClients) {
            fetchActivityData();
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'activity_types',
        },
        () => {
          // Refetch data when activity types change
          if (!loadingTypes && !loadingClients) {
            fetchActivityData();
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadingTypes, loadingClients]);

  const handleUpdateTarget = async (assignmentId: string, newTarget: number) => {
    try {
      const { error } = await supabase
        .from("client_activity_types")
        .update({ target_count: newTarget })
        .eq("id", assignmentId);

      if (error) throw error;

      setActivityData((prev) =>
        prev.map((activity) => ({
          ...activity,
          clients: activity.clients.map((client) =>
            client.assignmentId === assignmentId
              ? { ...client, targetCount: newTarget }
              : client
          ),
        }))
      );

      setEditingTarget(null);
      toast.success("Target updated");
    } catch (error) {
      toast.error("Failed to update target");
    }
  };

  const filteredActivities = activityData.filter(
    (activity) =>
      activity.activityName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      activity.clients.some((c) =>
        c.clientName.toLowerCase().includes(searchQuery.toLowerCase())
      )
  );

  const totalAssignments = activityData.reduce((sum, a) => sum + a.clients.length, 0);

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
                <CardTitle className="text-base font-medium">Marketing Activities Overview</CardTitle>
              </div>
              <Badge variant="secondary">
                {loadingTypes || loadingClients || loading ? "..." : `${activityData.length} activities, ${totalAssignments} assignments`}
              </Badge>
            </div>
          </CardHeader>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <CardContent className="pt-0">
            {loadingTypes || loadingClients || loading ? (
              <LoadingSpinner text="Crunching the numbers..." size="md" />
            ) : (
              <>
                <div className="relative mb-4">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search activities or clients..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-10"
                  />
                </div>
                {filteredActivities.length === 0 ? (
                  <p className="text-muted-foreground text-center py-4">
                    No activities found. Create activity types above first.
                  </p>
                ) : (
                  <div className="space-y-6">
                    {filteredActivities.map((activity) => (
                      <div key={activity.activityTypeId} className="border rounded-lg overflow-hidden">
                        <div className="bg-muted px-4 py-3">
                          <h3 className="font-semibold">{activity.activityName}</h3>
                          <p className="text-sm text-muted-foreground">
                            {activity.clients.length} client{activity.clients.length !== 1 ? "s" : ""} assigned
                          </p>
                        </div>
                        {activity.clients.length > 0 ? (
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead>Client</TableHead>
                                <TableHead className="text-right">Target</TableHead>
                                <TableHead className="w-16"></TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {activity.clients.map((client) => (
                                <TableRow key={client.assignmentId}>
                                  <TableCell className="font-medium">{client.clientName}</TableCell>
                                  <TableCell className="text-right">
                                    {editingTarget?.assignmentId === client.assignmentId ? (
                                      <Input
                                        type="number"
                                        min="0"
                                        value={editingTarget.value}
                                        onChange={(e) =>
                                          setEditingTarget({
                                            ...editingTarget,
                                            value: parseInt(e.target.value) || 0,
                                          })
                                        }
                                        className="w-20 ml-auto"
                                        autoFocus
                                      />
                                    ) : (
                                      <span>{client.targetCount}</span>
                                    )}
                                  </TableCell>
                                  <TableCell>
                                    {editingTarget?.assignmentId === client.assignmentId ? (
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() =>
                                          handleUpdateTarget(client.assignmentId, editingTarget.value)
                                        }
                                      >
                                        <Check className="h-4 w-4" />
                                      </Button>
                                    ) : (
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() =>
                                          setEditingTarget({
                                            assignmentId: client.assignmentId,
                                            value: client.targetCount,
                                          })
                                        }
                                      >
                                        <Edit2 className="h-4 w-4" />
                                      </Button>
                                    )}
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        ) : (
                          <div className="px-4 py-3 text-sm text-muted-foreground">
                            No clients assigned to this activity yet.
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
};
