import { useState, useEffect, useCallback } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { EyeOff } from "lucide-react";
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

  const header = (
    <div className="mb-4">
      <h3 className="flex items-center gap-2 text-lg font-semibold">
        <EyeOff className="h-4 w-4 text-muted-foreground" />
        Member-client visibility
      </h3>
      <p className="text-sm text-muted-foreground">
        Every member sees every POD client by default. Untick a box to hide that client from that member. The manager always sees everything.
      </p>
    </div>
  );

  if (members.length === 0 || podClients.length === 0) {
    return (
      <section className="glass rounded-3xl p-5 sm:p-6" aria-label="Member-client visibility">
        {header}
        <p className="rounded-2xl border border-dashed py-6 text-center text-sm text-muted-foreground">
          Add members and clients to this POD to manage visibility.
        </p>
      </section>
    );
  }

  const hiddenTotal = exclusions.length;

  return (
    <section className="glass rounded-3xl p-5 sm:p-6" aria-label="Member-client visibility">
      <div className="flex flex-wrap items-start justify-between gap-3">
        {header}
        <span className="rounded-full bg-foreground/5 px-2.5 py-1 text-xs font-semibold text-muted-foreground">
          {hiddenTotal === 0 ? "Nothing hidden" : `${hiddenTotal} hidden`}
        </span>
      </div>
      <div className="max-h-[440px] overflow-auto rounded-2xl border bg-card/60">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10 bg-card shadow-[0_1px_0_hsl(var(--border))]">
            <tr>
              <th scope="col" className="sticky left-0 z-20 bg-card px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Member
              </th>
              {podClients.map((pc) => (
                <th key={pc.client_id} scope="col" className="min-w-[96px] px-2 py-2.5 text-center text-xs font-medium">
                  {pc.client?.display_name || "Unknown"}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {members.map((pu) => {
              const hidden = exclusions.filter((ex) => ex.user_id === pu.user_id).length;
              const name = pu.user?.full_name || pu.user?.email || "Unknown";
              return (
                <tr key={pu.user_id} className="border-t border-border/60 hover:bg-foreground/[0.025]">
                  <th scope="row" className="sticky left-0 bg-card px-3 py-2.5 text-left font-medium whitespace-nowrap">
                    {name}
                    <span className="ml-2 text-xs font-normal text-muted-foreground tabular-nums">
                      {hidden > 0 ? `${podClients.length - hidden}/${podClients.length} visible` : "sees all"}
                    </span>
                  </th>
                  {podClients.map((pc) => {
                    const excluded = isExcluded(pu.user_id, pc.client_id);
                    return (
                      <td key={pc.client_id} className={excluded ? "bg-foreground/[0.04] px-2 py-2.5" : "px-2 py-2.5"}>
                        <div className="flex justify-center">
                          <Checkbox
                            checked={!excluded}
                            onCheckedChange={() => toggleVisibility(pu.user_id, pc.client_id)}
                            disabled={loading}
                            aria-label={`${excluded ? "Show" : "Hide"} ${pc.client?.display_name} for ${name}`}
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
    </section>
  );
};
