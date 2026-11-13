import React, { useState, useMemo } from "react";
import { Client, ClientScope } from "@/types/dashboard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Calendar, Plus, ChevronLeft, Star, ChevronDown, Edit, Search } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { ThemeToggle } from "@/components/ThemeToggle";

interface ClientHeaderProps {
  client: Client;
  allClients: Client[];
  onClientChange: (clientId: string) => void;
  currentScope: ClientScope | null;
  onUpdateRating: (rating: number) => Promise<void>;
  onEditClient?: () => void;
}

export const ClientHeader = ({
  client,
  allClients,
  onClientChange,
  currentScope,
  onUpdateRating,
  onEditClient,
}: ClientHeaderProps) => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { isAdmin, isPerformanceTeam, isTeamLead, isPodManager } = useAuth();
  const canAddDailyData = isAdmin() || isPerformanceTeam() || isTeamLead() || isPodManager();
  const [isEditingRating, setIsEditingRating] = useState(false);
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

  const ratingValue = currentScope?.clientRating || 0;

  return (
    <div className="sticky top-0 z-30 bg-white/95 dark:bg-[#17161D]/95 backdrop-blur-md border-b border-hairline dark:border-[#2D2B35] py-3 shadow-level1">
      <div className="w-full px-4 sm:px-8 flex flex-wrap items-center justify-between gap-6">
        {/* Left Section: Back, Client Switcher, Rating */}
        <div className="flex items-center gap-4">
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate("/")}
            className="w-9 h-9 p-0 rounded-full"
            title="Back to Clients"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>

          <Popover open={clientSelectorOpen} onOpenChange={setClientSelectorOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                className="h-9 px-4 rounded-full justify-between font-semibold text-ink gap-2"
              >
                <span className="truncate max-w-[180px] sm:max-w-[240px]">{client.displayName}</span>
                <ChevronDown className="h-3.5 w-3.5 opacity-60 shrink-0" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[280px] p-2 rounded-panel border-hairline dark:border-[#2D2B35] dark:bg-[#1A1922] shadow-level2" align="start">
              <div className="flex items-center gap-2 mb-2 px-1">
                <Search className="h-4 w-4 text-neutralx-secondary shrink-0" />
                <Input
                  placeholder="Search clients..."
                  value={clientSearch}
                  onChange={(e) => setClientSearch(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="max-h-[220px] overflow-y-auto space-y-1 pr-1">
                {filteredClients.map((c) => (
                  <button
                    key={c.id}
                    className={cn(
                      "w-full text-left px-3 py-2 text-xs font-semibold rounded-lg transition-colors flex items-center justify-between",
                      c.id === client.id
                        ? "bg-ink text-white dark:bg-gold dark:text-[#111013] dark:font-bold"
                        : "hover:bg-hover dark:hover:bg-[#222028] text-ink dark:text-[#F5F4F0]"
                    )}
                    onClick={() => {
                      onClientChange(c.id);
                      setClientSelectorOpen(false);
                      setClientSearch("");
                    }}
                  >
                    <span className="truncate">{c.displayName}</span>
                    {c.id === client.id && <span className="w-1.5 h-1.5 rounded-full bg-gold shrink-0" />}
                  </button>
                ))}
                {filteredClients.length === 0 && (
                  <p className="text-xs text-neutralx-secondary text-center py-3">No clients found</p>
                )}
              </div>
            </PopoverContent>
          </Popover>

          {onEditClient && (isAdmin() || isPodManager()) && (
            <Button
              variant="outline"
              size="sm"
              onClick={onEditClient}
              className="w-9 h-9 p-0 rounded-full"
              title="Edit Client Settings"
            >
              <Edit className="h-3.5 w-3.5" />
            </Button>
          )}

          {/* Rating Stars Widget */}
          <div className="hidden md:flex items-center gap-2 pl-3 border-l border-hairline">
            <span className="text-xs font-semibold text-neutralx-secondary uppercase tracking-wider">
              Rating
            </span>
            <div
              className="flex items-center gap-0.5 p-1 rounded-full bg-hover cursor-pointer"
              onClick={() => setIsEditingRating(!isEditingRating)}
              title="Click to change rating"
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
                    className="focus:outline-none p-0.5 hover:scale-125 transition-transform"
                  >
                    <Star
                      className={cn(
                        "h-3.5 w-3.5 transition-colors",
                        star <= ratingValue
                          ? "fill-gold text-gold"
                          : "text-neutralx-secondary/40 hover:text-gold"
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
                        "h-3.5 w-3.5",
                        i < ratingValue
                          ? "fill-gold text-gold"
                          : "text-neutralx-secondary/30"
                      )}
                    />
                  ))}
                </>
              )}
            </div>
            <span className="text-xs font-bold text-ink tnum">
              {ratingValue}/10
            </span>
          </div>
        </div>

        {/* Right Section: Add Daily Data, Month Display, ThemeToggle */}
        <div className="flex items-center gap-2.5">
          <ThemeToggle />

          {canAddDailyData && (
            <Button
              size="sm"
              onClick={() => navigate(`/daily-data/${client.id}`)}
              className="bg-gold text-ink hover:bg-gold-bright font-semibold shadow-level1"
            >
              <Plus className="h-3.5 w-3.5 mr-1.5" />
              <span>Add Daily Data</span>
            </Button>
          )}

          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-hover border border-hairline text-neutralx-secondary text-xs font-medium">
            <Calendar className="h-3.5 w-3.5 text-neutralx-secondary" />
            <span className="text-ink font-semibold">{currentMonth}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
