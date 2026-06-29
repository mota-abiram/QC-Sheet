import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useClientData, ClientStatus } from "@/hooks/useClientData";
import {
  Settings,
  Plus,
  Star,
  Filter,
  LogOut,
  UserCog,
  LayoutGrid,
  List,
  ArrowUpDown,
  Pin,
  PinOff,
  Megaphone,
  Users,
} from "lucide-react";
import { useEffect, useState, useRef, useCallback } from "react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import { Logo } from "@/components/Logo";
import { supabase } from "@/integrations/supabase/client";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuCheckboxItem,
  DropdownMenuTrigger,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";

const Index = () => {
  const navigate = useNavigate();
  const { signOut, isAdmin, isPodManager, user } = useAuth();
  const { clients, fetchClientStatuses } = useClientData();
  const [clientStatuses, setClientStatuses] = useState<ClientStatus[]>([]);
  const [pods, setPods] = useState<{ id: string; name: string }[]>([]);

  // Filter states
  const [filterBudget, setFilterBudget] = useState<string[]>([]);
  const [filterLead, setFilterLead] = useState<string[]>([]);
  const [filterRating, setFilterRating] = useState<number[]>([]);
  const [filterPod, setFilterPod] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [sortBy, setSortBy] = useState<string>("name");
  const [pinnedClients, setPinnedClients] = useState<string[]>(() => {
    const saved = localStorage.getItem("pinnedClients");
    return saved ? JSON.parse(saved) : [];
  });

  // Save pinned clients to localStorage
  useEffect(() => {
    localStorage.setItem("pinnedClients", JSON.stringify(pinnedClients));
  }, [pinnedClients]);

  const togglePin = (clientId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setPinnedClients((prev) => (prev.includes(clientId) ? prev.filter((id) => id !== clientId) : [...prev, clientId]));
  };

  useEffect(() => {
    const loadData = async () => {
      // Fetch pods
      const { data: podsData } = await supabase.from("pods").select("id, name").order("name");
      setPods(podsData || []);

      // Fetch client statuses
      const statuses = await fetchClientStatuses();
      const sortedStatuses = statuses.sort((a, b) => a.displayName.localeCompare(b.displayName));
      setClientStatuses(sortedStatuses);
    };
    loadData();
  }, []);

  // Filter clients based on selected filters
  const filteredClients = clientStatuses
    .filter((status) => {
      // Budget status filter
      if (filterBudget.length > 0 && !filterBudget.includes(status.budgetStatus)) {
        return false;
      }
      // Lead status filter
      if (filterLead.length > 0 && !filterLead.includes(status.leadStatus)) {
        return false;
      }
      // Rating filter
      if (filterRating.length > 0 && !filterRating.includes(status.rating)) {
        return false;
      }
      // POD filter
      if (filterPod.length > 0) {
        if (filterPod.includes("none") && status.podId === null) {
          // Keep clients with no POD when "No POD" filter is selected
        } else if (status.podId && filterPod.includes(status.podId)) {
          // Keep clients matching selected PODs
        } else if (!filterPod.includes("none") || status.podId !== null) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => {
      // Pinned clients always first
      const aPinned = pinnedClients.includes(a.id);
      const bPinned = pinnedClients.includes(b.id);
      if (aPinned && !bPinned) return -1;
      if (!aPinned && bPinned) return 1;

      // Then apply selected sort
      switch (sortBy) {
        case "budget":
          return b.totalScope - a.totalScope;
        case "rating":
          return b.rating - a.rating;
        case "scaleUp":
          const scaleUpOrder = { "Scale Up": 0, Stable: 1, "Scale Down": 2 };
          return (
            (scaleUpOrder[a.budgetStatus as keyof typeof scaleUpOrder] ?? 1) -
            (scaleUpOrder[b.budgetStatus as keyof typeof scaleUpOrder] ?? 1)
          );
        case "scaleDown":
          const scaleDownOrder = { "Scale Down": 0, Stable: 1, "Scale Up": 2 };
          return (
            (scaleDownOrder[a.budgetStatus as keyof typeof scaleDownOrder] ?? 1) -
            (scaleDownOrder[b.budgetStatus as keyof typeof scaleDownOrder] ?? 1)
          );
        case "name":
        default:
          return a.displayName.localeCompare(b.displayName);
      }
    });

  const toggleBudgetFilter = (value: string) => {
    setFilterBudget((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]));
  };

  const toggleLeadFilter = (value: string) => {
    setFilterLead((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]));
  };

  const toggleRatingFilter = (value: number) => {
    setFilterRating((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]));
  };

  const togglePodFilter = (value: string) => {
    setFilterPod((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]));
  };

  const clearFilters = () => {
    setFilterBudget([]);
    setFilterLead([]);
    setFilterRating([]);
    setFilterPod([]);
  };

  const hasActiveFilters =
    filterBudget.length > 0 || filterLead.length > 0 || filterRating.length > 0 || filterPod.length > 0;

  const handleLogout = async () => {
    const { error } = await signOut();
    if (error) {
      toast.error("Failed to sign out");
    } else {
      toast.success("Signed out successfully");
      navigate("/login");
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto py-12 px-6">
        <div className="flex justify-end gap-2 mb-6">
          {isAdmin() && (
            <Button onClick={() => navigate("/user-management")} variant="outline" size="sm">
              <UserCog className="h-4 w-4 mr-2" />
              Manage Users
            </Button>
          )}
          {isPodManager() && !isAdmin() && (
            <>
              <Button onClick={() => navigate("/pod-management")} variant="outline" size="sm">
                <Users className="h-4 w-4 mr-2" />
                My POD
              </Button>
              <Button onClick={() => navigate("/activity-management")} variant="outline" size="sm">
                <Megaphone className="h-4 w-4 mr-2" />
                Manage Activities
              </Button>
            </>
          )}
          <Button onClick={handleLogout} variant="outline" size="sm">
            <LogOut className="h-4 w-4 mr-2" />
            Logout
          </Button>
        </div>

        <div className="text-center mb-8">
          <Logo />
          <h1 className="text-4xl font-bold mb-4 mt-6">Quality Check</h1>
        </div>

        {isAdmin() && (
          <div className="flex justify-center gap-3 mb-12 flex-wrap">
            <Button onClick={() => navigate("/client-management")} size="lg">
              <Settings className="h-4 w-4 mr-2" />
              Manage Clients
            </Button>
            <Button onClick={() => navigate("/activity-management")} size="lg" variant="secondary">
              <Megaphone className="h-4 w-4 mr-2" />
              Manage Activities
            </Button>
            <Button onClick={() => navigate("/pod-management")} size="lg" variant="secondary">
              <Users className="h-4 w-4 mr-2" />
              Manage PODs
            </Button>
            <Button onClick={() => navigate("/client-management")} variant="outline" size="lg">
              <Plus className="h-4 w-4 mr-2" />
              Add New Client
            </Button>
          </div>
        )}


        <div className="max-w-6xl mx-auto">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-bold">Client Dashboards</h2>
            <div className="flex items-center gap-2">
              <div className="flex items-center border rounded-lg overflow-hidden">
                <Button
                  variant={viewMode === "grid" ? "default" : "ghost"}
                  size="sm"
                  onClick={() => setViewMode("grid")}
                  className="rounded-none"
                >
                  <LayoutGrid className="h-4 w-4" />
                </Button>
                <Button
                  variant={viewMode === "list" ? "default" : "ghost"}
                  size="sm"
                  onClick={() => setViewMode("list")}
                  className="rounded-none"
                >
                  <List className="h-4 w-4" />
                </Button>
              </div>
              {/* Sort Dropdown */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm">
                    <ArrowUpDown className="h-4 w-4 mr-2" />
                    Sort
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48 bg-background border">
                  <DropdownMenuLabel>Sort By</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuRadioGroup value={sortBy} onValueChange={setSortBy}>
                    <DropdownMenuRadioItem value="name">Name (A-Z)</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="budget">Budget (High-Low)</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="rating">Rating (High-Low)</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="scaleUp">Scale Up First</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="scaleDown">Scale Down First</DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>

              {/* Filter Dropdown */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm">
                    <Filter className="h-4 w-4 mr-2" />
                    Filter
                    {hasActiveFilters && (
                      <span className="ml-2 px-1.5 py-0.5 text-xs bg-primary text-primary-foreground rounded-full">
                        {filterBudget.length + filterLead.length + filterRating.length + filterPod.length}
                      </span>
                    )}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-72 bg-background border">
                  <ScrollArea className="h-[400px]">
                    <div className="p-2">
                      <DropdownMenuLabel className="text-base">Budget Status</DropdownMenuLabel>
                      <div className="space-y-1 mt-1">
                        <DropdownMenuCheckboxItem
                          checked={filterBudget.includes("Scale Up")}
                          onCheckedChange={() => toggleBudgetFilter("Scale Up")}
                          className="cursor-pointer"
                        >
                          Scale Up
                        </DropdownMenuCheckboxItem>
                        <DropdownMenuCheckboxItem
                          checked={filterBudget.includes("Scale Down")}
                          onCheckedChange={() => toggleBudgetFilter("Scale Down")}
                          className="cursor-pointer"
                        >
                          Scale Down
                        </DropdownMenuCheckboxItem>
                        <DropdownMenuCheckboxItem
                          checked={filterBudget.includes("Stable")}
                          onCheckedChange={() => toggleBudgetFilter("Stable")}
                          className="cursor-pointer"
                        >
                          Stable
                        </DropdownMenuCheckboxItem>
                      </div>
                    </div>

                    <DropdownMenuSeparator />

                    <div className="p-2">
                      <DropdownMenuLabel className="text-base">Lead Status</DropdownMenuLabel>
                      <div className="space-y-1 mt-1">
                        <DropdownMenuCheckboxItem
                          checked={filterLead.includes("Scale Up")}
                          onCheckedChange={() => toggleLeadFilter("Scale Up")}
                          className="cursor-pointer"
                        >
                          Scale Up
                        </DropdownMenuCheckboxItem>
                        <DropdownMenuCheckboxItem
                          checked={filterLead.includes("Scale Down")}
                          onCheckedChange={() => toggleLeadFilter("Scale Down")}
                          className="cursor-pointer"
                        >
                          Scale Down
                        </DropdownMenuCheckboxItem>
                        <DropdownMenuCheckboxItem
                          checked={filterLead.includes("Stable")}
                          onCheckedChange={() => toggleLeadFilter("Stable")}
                          className="cursor-pointer"
                        >
                          Stable
                        </DropdownMenuCheckboxItem>
                      </div>
                    </div>

                    <DropdownMenuSeparator />

                    <div className="p-2">
                      <DropdownMenuLabel className="text-base">Rating</DropdownMenuLabel>
                      <div className="grid grid-cols-2 gap-1 mt-1">
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((rating) => (
                          <DropdownMenuCheckboxItem
                            key={rating}
                            checked={filterRating.includes(rating)}
                            onCheckedChange={() => toggleRatingFilter(rating)}
                            className="cursor-pointer"
                          >
                            {rating} {rating !== 1 ? "Stars" : "Star"}
                          </DropdownMenuCheckboxItem>
                        ))}
                      </div>
                    </div>

                    <DropdownMenuSeparator />

                    <div className="p-2">
                      <DropdownMenuLabel className="text-base">POD</DropdownMenuLabel>
                      <div className="space-y-1 mt-1">
                        <DropdownMenuCheckboxItem
                          checked={filterPod.includes("none")}
                          onCheckedChange={() => togglePodFilter("none")}
                          className="cursor-pointer"
                        >
                          No POD
                        </DropdownMenuCheckboxItem>
                        {pods.map((pod) => (
                          <DropdownMenuCheckboxItem
                            key={pod.id}
                            checked={filterPod.includes(pod.id)}
                            onCheckedChange={() => togglePodFilter(pod.id)}
                            className="cursor-pointer"
                          >
                            {pod.name}
                          </DropdownMenuCheckboxItem>
                        ))}
                      </div>
                    </div>

                    {hasActiveFilters && (
                      <>
                        <DropdownMenuSeparator />
                        <div className="p-2">
                          <Button variant="ghost" size="sm" className="w-full" onClick={clearFilters}>
                            Clear All Filters
                          </Button>
                        </div>
                      </>
                    )}
                  </ScrollArea>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
          {clients.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center">
                <p className="text-muted-foreground mb-4">No clients yet. Add your first client to get started.</p>
                <Button onClick={() => navigate("/client-management")}>
                  <Plus className="h-4 w-4 mr-2" />
                  Add First Client
                </Button>
              </CardContent>
            </Card>
          ) : filteredClients.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center">
                <p className="text-muted-foreground mb-4">No clients match the selected filters.</p>
                <Button variant="outline" onClick={clearFilters}>
                  Clear Filters
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div
              className={cn(
                "gap-4",
                viewMode === "grid" ? "grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4" : "flex flex-col",
              )}
            >
              {filteredClients.map((status) => {
                const formatCurrency = (value: number) => {
                  return new Intl.NumberFormat("en-IN", {
                    style: "currency",
                    currency: "INR",
                    maximumFractionDigits: 0,
                  }).format(Math.abs(value));
                };

                const getBudgetDisplay = () => {
                  const diff = status.budgetDifference;
                  if (Math.abs(diff) < 100) return { text: "₹0", color: "text-success" };
                  // Positive = over budget (bad), Negative = under budget (good)
                  if (diff > 0) return { text: `+${formatCurrency(diff)}`, color: "text-destructive" };
                  return { text: `-${formatCurrency(diff)}`, color: "text-warning" };
                };

                const getLeadDisplay = () => {
                  const diff = status.leadDifference;
                  if (Math.abs(diff) < 1) return { text: "0", color: "text-success" };
                  // Positive = over target (good), Negative = under target (bad)
                  if (diff > 0) return { text: `+${Math.round(diff)}`, color: "text-success" };
                  return { text: `${Math.round(diff)}`, color: "text-destructive" };
                };

                const budgetDisplay = getBudgetDisplay();
                const leadDisplay = getLeadDisplay();

                const ClientCard = () => {
                  const [popoverOpen, setPopoverOpen] = useState(false);
                  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
                  const touchMoved = useRef(false);

                  const handleTouchStart = useCallback(() => {
                    touchMoved.current = false;
                    longPressTimer.current = setTimeout(() => {
                      if (!touchMoved.current) {
                        setPopoverOpen(true);
                      }
                    }, 500);
                  }, []);

                  const handleTouchMove = useCallback(() => {
                    touchMoved.current = true;
                    if (longPressTimer.current) {
                      clearTimeout(longPressTimer.current);
                      longPressTimer.current = null;
                    }
                  }, []);

                  const handleTouchEnd = useCallback(() => {
                    if (longPressTimer.current) {
                      clearTimeout(longPressTimer.current);
                      longPressTimer.current = null;
                    }
                  }, []);

                  return (
                    <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
                      <PopoverTrigger asChild>
                        <Card
                          className={cn(
                            "relative transition-all duration-300 cursor-pointer rounded-xl bg-card border-border hover:scale-[1.02] hover:shadow-2xl hover:z-50 hover:bg-highlight/20",
                            viewMode === "list" && "flex flex-row items-center",
                          )}
                          onClick={() => {
                            if (!popoverOpen) navigate(`/dashboard/${status.id}`);
                          }}
                          onMouseEnter={() => {
                            if (!('ontouchstart' in window)) setPopoverOpen(true);
                          }}
                          onMouseLeave={() => {
                            if (!('ontouchstart' in window)) setPopoverOpen(false);
                          }}
                          onTouchStart={handleTouchStart}
                          onTouchMove={handleTouchMove}
                          onTouchEnd={handleTouchEnd}
                        >
                          {viewMode === "grid" ? (
                            <>
                              <CardHeader className="pb-3">
                                <div className="flex items-start justify-between">
                                  <CardTitle className="text-lg font-bold text-card-foreground">
                                    {status.displayName}
                                  </CardTitle>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-6 w-6 -mt-1 -mr-2"
                                    onClick={(e) => togglePin(status.id, e)}
                                  >
                                    {pinnedClients.includes(status.id) ? (
                                      <PinOff className="h-4 w-4 text-brand-blue" />
                                    ) : (
                                      <Pin className="h-4 w-4 text-muted-foreground hover:text-brand-blue" />
                                    )}
                                  </Button>
                                </div>
                                <CardDescription className="space-y-1">
                                  {status.podName && (
                                    <div className="text-sm">
                                      <span className="font-medium text-brand-blue">POD:</span>{" "}
                                      <span className="text-muted-foreground">{status.podName}</span>
                                    </div>
                                  )}
                                  {status.accountManagerNames.length > 0 && (
                                    <div className="text-sm">
                                      <span className="font-medium text-brand-blue">AM:</span>{" "}
                                      <span className="text-muted-foreground">
                                        {status.accountManagerNames.join(", ")}
                                      </span>
                                    </div>
                                  )}
                                  {status.performanceTeamNames.length > 0 && (
                                    <div className="text-sm">
                                      <span className="font-medium text-brand-blue">PM:</span>{" "}
                                      <span className="text-muted-foreground">
                                        {status.performanceTeamNames.join(", ")}
                                      </span>
                                    </div>
                                  )}
                                </CardDescription>

                                <div className="flex items-center gap-1 pt-2">
                                  {[...Array(10)].map((_, index) => (
                                    <Star
                                      key={index}
                                      className={cn(
                                        "h-3.5 w-3.5",
                                        index < status.rating
                                          ? "fill-brand-yellow text-brand-yellow"
                                          : "fill-muted text-muted",
                                      )}
                                    />
                                  ))}
                                </div>
                              </CardHeader>
                              <CardContent className="pt-0">
                                <div className="space-y-3">
                                  <div className="flex items-center justify-between p-2 rounded-lg bg-muted">
                                    <span className="text-sm font-medium text-muted-foreground">Budget</span>
                                    <span className={cn("text-sm font-bold", budgetDisplay.color)}>
                                      {budgetDisplay.text}
                                    </span>
                                  </div>

                                  {(status.impressions || 0) > 0 ? (
                                    <div className="flex items-center justify-between p-2 rounded-lg bg-muted">
                                      <span className="text-sm font-medium text-muted-foreground">Impressions</span>
                                      <span className="text-sm font-bold text-warning">
                                        {new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(status.impressions || 0)}
                                      </span>
                                    </div>
                                  ) : (
                                    <div className="flex items-center justify-between p-2 rounded-lg bg-muted">
                                      <span className="text-sm font-medium text-muted-foreground">Leads</span>
                                      <span className={cn("text-sm font-bold", leadDisplay.color)}>
                                        {leadDisplay.text}
                                      </span>
                                    </div>
                                  )}

                                  <div className="flex items-center justify-between p-2 rounded-lg bg-muted">
                                    <span className="text-sm font-medium text-muted-foreground">Content</span>
                                    <span className="text-sm font-bold text-primary">
                                      {status.marketingProduced}/{status.marketingTarget} (
                                      {status.marketingPerformance.toFixed(0)}%)
                                    </span>
                                  </div>
                                </div>

                                <Button variant="default" size="sm" className="w-full mt-4 font-semibold">
                                  View Dashboard
                                </Button>
                              </CardContent>
                            </>
                          ) : (
                            <div className="flex items-center w-full p-4 gap-6">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-6 w-6 flex-shrink-0"
                                onClick={(e) => togglePin(status.id, e)}
                              >
                                {pinnedClients.includes(status.id) ? (
                                  <PinOff className="h-4 w-4 text-brand-blue" />
                                ) : (
                                  <Pin className="h-4 w-4 text-muted-foreground hover:text-brand-blue" />
                                )}
                              </Button>
                              <div className="flex-1 min-w-0">
                                <h3 className="text-lg font-bold text-card-foreground truncate">
                                  {status.displayName}
                                </h3>
                                <div className="flex items-center gap-1 mt-1">
                                  {[...Array(10)].map((_, index) => (
                                    <Star
                                      key={index}
                                      className={cn(
                                        "h-3 w-3",
                                        index < status.rating
                                          ? "fill-brand-yellow text-brand-yellow"
                                          : "fill-muted text-muted",
                                      )}
                                    />
                                  ))}
                                </div>
                              </div>

                              <div className="flex items-center gap-6">
                                {status.podName && (
                                  <div className="text-center">
                                    <span className="text-xs text-muted-foreground block">POD</span>
                                    <span className="text-sm font-bold text-brand-blue">{status.podName}</span>
                                  </div>
                                )}

                                <div className="text-center">
                                  <span className="text-xs text-muted-foreground block">Budget</span>
                                  <span className={cn("text-sm font-bold", budgetDisplay.color)}>
                                    {budgetDisplay.text}
                                  </span>
                                </div>

                                <div className="text-center">
                                  <span className="text-xs text-muted-foreground block">Leads</span>
                                  <span className={cn("text-sm font-bold", leadDisplay.color)}>{leadDisplay.text}</span>
                                </div>

                                <div className="text-center">
                                  <span className="text-xs text-muted-foreground block">Content</span>
                                  <span className="text-sm font-bold text-primary">
                                    {status.marketingProduced}/{status.marketingTarget}
                                  </span>
                                </div>

                                <Button variant="default" size="sm" className="font-semibold">
                                  View
                                </Button>
                              </div>
                            </div>
                          )}
                        </Card>
                      </PopoverTrigger>
                      <PopoverContent
                        side="top"
                        className="bg-popover border-border text-popover-foreground p-4 max-w-xs z-[60]"
                        onOpenAutoFocus={(e) => e.preventDefault()}
                      >
                        <div className="space-y-2">
                          <p className="font-bold text-brand-blue">{status.displayName}</p>
                          <div className="border-t border-border pt-2">
                            <p className="text-sm">
                              <span className="text-muted-foreground">Budget Status:</span>{" "}
                              <strong
                                className={
                                  status.budgetStatus === "Scale Up"
                                    ? "text-brand-orange"
                                    : status.budgetStatus === "Scale Down"
                                      ? "text-brand-yellow"
                                      : "text-primary"
                                }
                              >
                                {status.budgetStatus}
                              </strong>
                            </p>
                            <p className="text-sm text-muted-foreground">
                              Projected: {formatCurrency(status.projectedSpend)} / Target:{" "}
                              {formatCurrency(status.totalScope)}
                            </p>
                          </div>
                          <div className="border-t border-border pt-2">
                            <p className="text-sm">
                              <span className="text-muted-foreground">Lead Status:</span>{" "}
                              <strong
                                className={
                                  status.leadStatus === "Scale Up"
                                    ? "text-brand-orange"
                                    : status.leadStatus === "Scale Down"
                                      ? "text-brand-yellow"
                                      : "text-primary"
                                }
                              >
                                {status.leadStatus}
                              </strong>
                            </p>
                            <p className="text-sm text-muted-foreground">
                              Projected: {Math.round(status.projectedLeads)} / Target: {Math.round(status.targetLeads)}
                            </p>
                          </div>
                        </div>
                      </PopoverContent>
                    </Popover>
                  );
                };

                return <ClientCard key={status.id} />;
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Index;
