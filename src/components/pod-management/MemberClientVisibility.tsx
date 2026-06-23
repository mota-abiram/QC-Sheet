import { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { EyeOff, Eye } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { PodUser, PodClient } from "@/hooks/usePods";

interface MemberClientVisibilityProps {
  podId: string;
  podUsers: PodUser[];
  podClients: PodClient[];
  managerUserId: string | null;
}

interface Exclusion {
  id: string;
  pod_id: string;
  user_id: string;
  client_id: string;
}

export const MemberClientVisibility = ({
  podId,
  podUsers,
  podClients,
  managerUserId,
}: MemberClientVisibilityProps) => {
  const [exclusions, setExclusions] = useState<Exclusion[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchExclusions = useCallback(async () => {
    const { data, error } = await supabase
      .from("pod_member_client_exclusions")
      .select("*")
      .eq("pod_id", podId);

    if (error) {
      console.error("Error fetching exclusions:", error);
      return;
    }
    setExclusions(data || []);
  }, [podId]);

  useEffect(() => {
    fetchExclusions();
  }, [fetchExclusions]);

  const isExcluded = (userId: string, clientId: string) => {
    return exclusions.some(
      (ex) => ex.user_id === userId && ex.client_id === clientId
    );
  };

  const toggleVisibility = async (userId: string, clientId: string) => {
    setLoading(true);
    try {
      const excluded = isExcluded(userId, clientId);
      if (excluded) {
        // Remove exclusion → member can see client
        const { error } = await supabase
          .from("pod_member_client_exclusions")
          .delete()
          .eq("pod_id", podId)
          .eq("user_id", userId)
          .eq("client_id", clientId);
        if (error) throw error;
        toast.success("Client visibility restored");
      } else {
        // Add exclusion → hide client from member
        const { error } = await supabase
          .from("pod_member_client_exclusions")
          .insert({ pod_id: podId, user_id: userId, client_id: clientId });
        if (error) throw error;
        toast.success("Client hidden from member");
      }
      await fetchExclusions();
    } catch (error: any) {
      toast.error("Failed to update visibility: " + error.message);
    } finally {
      setLoading(false);
    }
  };

  // Filter out the pod manager from the list (they always see everything)
  const members = podUsers.filter((pu) => pu.user_id !== managerUserId);

  if (members.length === 0 || podClients.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <EyeOff className="h-4 w-4" />
            Member-Client Visibility
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Add members and clients to this POD to manage visibility.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <EyeOff className="h-4 w-4" />
          Member-Client Visibility
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Uncheck to hide a client from a specific member. All clients are visible by default.
        </p>
      </CardHeader>
      <CardContent>
        <ScrollArea className="max-h-[400px]">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="text-left p-2 font-medium">Member</th>
                  {podClients.map((pc) => (
                    <th key={pc.client_id} className="text-center p-2 font-medium min-w-[100px]">
                      <span className="text-xs">{pc.client?.display_name || "Unknown"}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {members.map((pu) => {
                  const exclusionCount = exclusions.filter(
                    (ex) => ex.user_id === pu.user_id
                  ).length;
                  return (
                    <tr key={pu.user_id} className="border-b hover:bg-muted/50">
                      <td className="p-2">
                        <div className="flex items-center gap-2">
                          <span className="font-medium">
                            {pu.user?.full_name || pu.user?.email || "Unknown"}
                          </span>
                          {exclusionCount > 0 && (
                            <Badge variant="secondary" className="text-xs">
                              <EyeOff className="h-3 w-3 mr-1" />
                              {exclusionCount} hidden
                            </Badge>
                          )}
                        </div>
                      </td>
                      {podClients.map((pc) => {
                        const excluded = isExcluded(pu.user_id, pc.client_id);
                        return (
                          <td key={pc.client_id} className="text-center p-2">
                            <div className="flex justify-center">
                              <Checkbox
                                checked={!excluded}
                                onCheckedChange={() =>
                                  toggleVisibility(pu.user_id, pc.client_id)
                                }
                                disabled={loading}
                                aria-label={`${excluded ? "Show" : "Hide"} ${pc.client?.display_name} for ${pu.user?.full_name}`}
                              />
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </ScrollArea>
      </CardContent>
    </Card>
  );
};
