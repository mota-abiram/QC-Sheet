import { Client, ClientScope } from "@/types/dashboard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Calendar, Plus, Home, Star, ChevronDown, Edit, Search, Bell, AlertTriangle } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useState, useMemo } from "react";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { useFundsRunway, PlatformFunds } from "@/hooks/useFundsRunway";

// SpendFlow (the funds tracker). Override with VITE_FUNDS_TRACKER_URL to point
// at a local SpendFlow (e.g. http://localhost:3000/) while developing.
const BUDGET_TRACKER_URL = import.meta.env.VITE_FUNDS_TRACKER_URL || "https://spendflow.digitalmojo.in/";

/**
 * Deep link to this client's page (and platform tab) in the budget tracker.
 * The tracker's /open route matches on these IDs/names behind its own sign-in
 * and redirects to /clients/<slug>; trackr never learns the tracker's slug.
 */
export const budgetTrackerClientUrl = (client: Client, tab: "google" | "meta"): string => {
  const url = new URL("open", BUDGET_TRACKER_URL);
  if (client.googleAdsCustomerId) url.searchParams.set("google", client.googleAdsCustomerId);
  if (client.metaAdAccountId) url.searchParams.set("meta", client.metaAdAccountId);
  for (const name of new Set([client.spendflowName, client.name, client.displayName].filter(Boolean))) {
    url.searchParams.append("name", name);
  }
  url.searchParams.set("tab", tab);
  return url.toString();
};

// Neutral unless that platform is genuinely low: an unmatched client, an
// unreachable feed or a platform the client doesn't run all leave the button
// quiet rather than showing a misleading all-clear.
const FundsAlertButton = ({
  label,
  funds,
  href,
}: {
  label: string;
  funds: PlatformFunds | null | undefined;
  href: string;
}) => {
  const isLow = funds?.isLow ?? false;
  const days = funds?.daysRemaining;

  return (
    <Button
      variant={isLow ? "destructive" : "outline"}
      size="sm"
      className={cn(isLow && "animate-pulse")}
      title={
        isLow
          ? `${label}: ${days} day${days === 1 ? "" : "s"} of funds remaining`
          : `${label} funds — open this client in the budget tracker`
      }
      onClick={() => window.open(href, "_blank", "noopener,noreferrer")}
    >
      {isLow ? (
        <AlertTriangle className="h-4 w-4 mr-2" />
      ) : (
        <Bell className="h-4 w-4 mr-2" />
      )}
      {isLow ? `${label} ${days}d` : label}
    </Button>
  );
};

interface ClientHeaderProps {
  client: Client;
  allClients: Client[];
  onClientChange: (clientId: string) => void;
  currentScope: ClientScope | null;
  onUpdateRating: (rating: number) => Promise<void>;
  onEditClient?: () => void;
  onToggleActive?: (isActive: boolean) => Promise<void>;
}

export const ClientHeader = ({
  client,
  allClients,
  onClientChange,
  currentScope,
  onUpdateRating,
  onEditClient,
  onToggleActive,
}: ClientHeaderProps) => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { isAdmin, isPerformanceTeam, isTeamLead, isPodManager } = useAuth();
  // Matches the daily_performance RLS policy (admin, performance_team,
  // team_lead, or the client's pod manager) — account managers and other
  // roles with client access can view but can't write performance data.
  const canAddDailyData = isAdmin() || isPerformanceTeam() || isTeamLead() || isPodManager();
  const runway = useFundsRunway(
    client.googleAdsCustomerId,
    client.metaAdAccountId,
    client.name,
    client.displayName,
    client.spendflowName
  );
  const [isEditingRating, setIsEditingRating] = useState(false);
  const [isSavingStatus, setIsSavingStatus] = useState(false);
  const [clientSearch, setClientSearch] = useState("");
  const [clientSelectorOpen, setClientSelectorOpen] = useState(false);
  const currentMonth = new Date().toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });

  const filteredClients = useMemo(() => {
    if (!clientSearch.trim()) return allClients;
    return allClients.filter((c) =>
      c.displayName.toLowerCase().includes(clientSearch.toLowerCase()) ||
      c.name.toLowerCase().includes(clientSearch.toLowerCase())
    );
  }, [allClients, clientSearch]);

  const handleRatingClick = async (rating: number) => {
    try {
      await onUpdateRating(rating);
      setIsEditingRating(false);
      toast({
        title: "Rating Updated",
        description: `Client rating updated to ${rating}/10`,
      });
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to update rating. Please try again.",
        variant: "destructive",
      });
    }
  };

  const handleStatusChange = async (isActive: boolean) => {
    if (!onToggleActive) return;
    setIsSavingStatus(true);
    try {
      await onToggleActive(isActive);
      toast({
        title: isActive ? "Client marked Active" : "Client marked Inactive",
        description: `${client.displayName} will show as ${isActive ? "Active" : "Inactive"} on the main dashboard.`,
      });
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to update client status. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsSavingStatus(false);
    }
  };

  return (
    <div className="sticky top-0 z-10 bg-background border-b border-border py-4 px-6 flex items-center justify-between">
      <div className="flex items-center gap-4">
        <Button variant="outline" size="sm" onClick={() => navigate("/")}>
          <Home className="h-4 w-4" />
        </Button>
        <Popover open={clientSelectorOpen} onOpenChange={setClientSelectorOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" className="w-[200px] justify-between">
              {client.displayName}
              <ChevronDown className="h-4 w-4 opacity-50" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[250px] p-2" align="start">
            <div className="flex items-center gap-2 mb-2">
              <Search className="h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search clients..."
                value={clientSearch}
                onChange={(e) => setClientSearch(e.target.value)}
                className="h-8"
              />
            </div>
            <div className="max-h-[200px] overflow-y-auto space-y-1">
              {filteredClients.map((c) => (
                <button
                  key={c.id}
                  className={cn(
                    "w-full text-left px-2 py-1.5 text-sm rounded hover:bg-accent",
                    c.id === client.id && "bg-accent"
                  )}
                  onClick={() => {
                    onClientChange(c.id);
                    setClientSelectorOpen(false);
                    setClientSearch("");
                  }}
                >
                  {c.displayName}
                </button>
              ))}
              {filteredClients.length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-2">No clients found</p>
              )}
            </div>
          </PopoverContent>
        </Popover>
        {/* If you can view this client's dashboard, has_client_access already
            grants you edit rights on the client record (RLS-enforced). */}
        {onEditClient && (
          <Button
            variant="outline"
            size="sm"
            onClick={onEditClient}
          >
            <Edit className="h-4 w-4" />
          </Button>
        )}
        {onToggleActive && (
          <div
            className={cn(
              "flex items-center gap-2 rounded-full border px-3 py-1.5",
              client.isActive ? "border-success/30 bg-success-tint" : "border-border bg-muted"
            )}
            title={client.isActive ? "Client is active — switch off to mark inactive" : "Client is inactive — switch on to mark active"}
          >
            <Switch
              checked={client.isActive}
              onCheckedChange={handleStatusChange}
              disabled={isSavingStatus}
              aria-label="Client active status"
            />
            <span className={cn("text-sm font-semibold", client.isActive ? "text-success" : "text-muted-foreground")}>
              {client.isActive ? "Active" : "Inactive"}
            </span>
          </div>
        )}
        <div className="flex items-center gap-2 ml-4">
          <span className="text-sm text-muted-foreground">Rating:</span>
          <div 
            className="flex gap-1 cursor-pointer p-1 rounded hover:bg-accent"
            onClick={() => setIsEditingRating(!isEditingRating)}
          >
            {isEditingRating ? (
              [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRatingClick(star);
                  }}
                  className="focus:outline-none"
                >
                  <Star
                    className={cn(
                      "h-4 w-4 transition-colors",
                      star <= (currentScope?.clientRating || 0)
                        ? "fill-yellow-400 text-yellow-400"
                        : "text-muted-foreground hover:text-yellow-400"
                    )}
                  />
                </button>
              ))
            ) : (
              <>
                {[...Array(10)].map((_, i) => (
                  <Star
                    key={i}
                    className={cn(
                      "h-4 w-4",
                      i < (currentScope?.clientRating || 0)
                        ? "fill-yellow-400 text-yellow-400"
                        : "text-muted-foreground"
                    )}
                  />
                ))}
              </>
            )}
          </div>
          <span className="text-xs text-muted-foreground">
            {currentScope?.clientRating || 0}/10
          </span>
        </div>
      </div>
      <div className="flex items-center gap-2">
        {/* One button per ad platform, each turning red when that platform's
            funds are nearly out, so the low balance is visible without opening
            the budget tracker. */}
        <FundsAlertButton label="Google" funds={runway?.google} href={budgetTrackerClientUrl(client, "google")} />
        <FundsAlertButton label="Meta" funds={runway?.meta} href={budgetTrackerClientUrl(client, "meta")} />
        {canAddDailyData && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate(`/daily-data/${client.id}`)}
          >
            <Plus className="h-4 w-4 mr-2" />
            Add Daily Data
          </Button>
        )}
        <div className="flex items-center gap-2 ml-4">
          <Calendar className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-medium">{currentMonth}</span>
        </div>
      </div>
    </div>
  );
};
