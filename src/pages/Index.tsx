import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ClientCardSkeletonGrid } from "@/components/ui/skeleton";
import { useClientData, ClientStatus, getCachedClientStatuses } from "@/hooks/useClientData";
import {
  Plus,
  Star,
  Filter,
  UserCog,
  LayoutGrid,
  List,
  ArrowUpDown,
  Pin,
  PinOff,
  Megaphone,
  Users,
  Building2,
  SearchX,
  TrendingUp,
  TrendingDown,
  CheckCircle2,
  ExternalLink,
} from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { useEffect, useState, useRef, useCallback, useMemo } from "react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { Navbar } from "@/components/Navbar";
import { Layers } from "lucide-react";
import { CLIENT_GROUPS, projectName } from "@/utils/clientGroups";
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
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";

const Index = () => {
  const navigate = useNavigate();
  const { isAdmin, isPodManager, userRoles } = useAuth();
  const { clients, fetchClientStatuses, setClientActive } = useClientData();
  const cached = getCachedClientStatuses();
  const [clientStatuses, setClientStatuses] = useState<ClientStatus[]>(() => cached || []);
  const [isLoading, setIsLoading] = useState<boolean>(() => !cached || cached.length === 0);
  const [pods, setPods] = useState<{ id: string; name: string }[]>([]);
  const canCreateClient = isAdmin() || isPodManager() || userRoles.includes("pod_manager");

  // Filter states
  const [filterBudget, setFilterBudget] = useState<string[]>([]);
  const [filterLead, setFilterLead] = useState<string[]>([]);
  const [filterRating, setFilterRating] = useState<number[]>([]);
  const [filterPod, setFilterPod] = useState<string[]>([]);
  const [filterActive, setFilterActive] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [sortBy, setSortBy] = useState<string>("name");
  const [pinnedClients, setPinnedClients] = useState<string[]>(() => {
    const saved = localStorage.getItem("pinnedClients");
    return saved ? JSON.parse(saved) : [];
  });

  useEffect(() => {
    localStorage.setItem("pinnedClients", JSON.stringify(pinnedClients));
  }, [pinnedClients]);

  const togglePin = (clientId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setPinnedClients((prev) =>
      prev.includes(clientId) ? prev.filter((id) => id !== clientId) : [...prev, clientId]
    );
  };

  // Flip a client's Active/Inactive status straight from its card. The card
  // updates immediately; if saving fails it is put back, and the toast offers
  // an Undo so a stray click is easy to reverse.
  const changeActive = async (client: ClientStatus, isActive: boolean, silent = false) => {
    const apply = (value: boolean) =>
      setClientStatuses((prev) => prev.map((c) => (c.id === client.id ? { ...c, isActive: value } : c)));

    apply(isActive);
    try {
      await setClientActive(client.id, isActive);
      if (!silent) {
        toast.success(`${client.displayName} marked ${isActive ? "Active" : "Inactive"}`, {
          action: { label: "Undo", onClick: () => changeActive(client, !isActive, true) },
        });
      }
    } catch {
      apply(!isActive);
      toast.error(`Couldn't update ${client.displayName}. Please try again.`);
    }
  };

  useEffect(() => {
    let isMounted = true;
    const loadData = async () => {
      try {
        const { data: podsData } = await supabase.from("pods").select("id, name").order("name");
        if (isMounted) setPods(podsData || []);

        const statuses = await fetchClientStatuses();
        if (isMounted) {
          const sortedStatuses = statuses.sort((a, b) =>
            (a?.displayName || a?.name || "").localeCompare(b?.displayName || b?.name || "")
          );
          setClientStatuses(sortedStatuses);
          setIsLoading(false);
        }
      } catch (err) {
        console.error("Failed to load client intelligence:", err);
        if (isMounted) setIsLoading(false);
      }
    };
    loadData();
    return () => {
      isMounted = false;
    };
  }, []);

  const filteredClients = useMemo(() => {
    return clientStatuses
      .filter((status) => {
        if (filterBudget.length > 0 && !filterBudget.includes(status.budgetStatus)) return false;
        if (filterLead.length > 0 && !filterLead.includes(status.leadStatus)) return false;
        if (filterRating.length > 0 && !filterRating.includes(status.rating)) return false;
        if (filterActive.length > 0 && !filterActive.includes(status.isActive ? "active" : "inactive")) return false;
        if (filterPod.length > 0) {
          if (filterPod.includes("none") && !status.podName) return true;
          if (!status.podId || !filterPod.includes(status.podId)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Pinned clients always float to top
        const aPinned = pinnedClients.includes(a.id);
        const bPinned = pinnedClients.includes(b.id);
        if (aPinned && !bPinned) return -1;
        if (!aPinned && bPinned) return 1;

        if (sortBy === "name") {
          return (a?.displayName || a?.name || "").localeCompare(b?.displayName || b?.name || "");
        }
        if (sortBy === "budget") return b.totalScope - a.totalScope;
        if (sortBy === "rating") return b.rating - a.rating;
        if (sortBy === "scaleUp") {
          const aScale = a.budgetStatus === "Scale Up" || a.leadStatus === "Scale Up" ? 1 : 0;
          const bScale = b.budgetStatus === "Scale Up" || b.leadStatus === "Scale Up" ? 1 : 0;
          return bScale - aScale;
        }
        if (sortBy === "scaleDown") {
          const aScale = a.budgetStatus === "Scale Down" || a.leadStatus === "Scale Down" ? 1 : 0;
          const bScale = b.budgetStatus === "Scale Down" || b.leadStatus === "Scale Down" ? 1 : 0;
          return bScale - aScale;
        }
        return 0;
      });
  }, [clientStatuses, filterBudget, filterLead, filterRating, filterPod, filterActive, sortBy, pinnedClients]);

  const toggleBudgetFilter = (value: string) => {
    setFilterBudget((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]));
  };

  const toggleLeadFilter = (value: string) => {
    setFilterLead((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]));
  };

  const toggleRatingFilter = (value: number) => {
    setFilterRating((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]));
  };

  const toggleActiveFilter = (value: string) => {
    setFilterActive((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]));
  };

  const togglePodFilter = (value: string) => {
    setFilterPod((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]));
  };

  const clearFilters = () => {
    setFilterBudget([]);
    setFilterLead([]);
    setFilterRating([]);
    setFilterPod([]);
    setFilterActive([]);
  };

  const hasActiveFilters =
    filterBudget.length > 0 || filterLead.length > 0 || filterRating.length > 0 || filterPod.length > 0 || filterActive.length > 0;

  const totalClientsCount = clientStatuses.length;
  const activeCount = clientStatuses.filter((c) => c.isActive).length;
  const inactiveCount = totalClientsCount - activeCount;
  const scaleUpCount = clientStatuses.filter(
    (c) => c.budgetStatus === "Scale Up" || c.leadStatus === "Scale Up"
  ).length;
  const stableCount = clientStatuses.filter(
    (c) => c.budgetStatus === "Stable" && c.leadStatus === "Stable"
  ).length;

  return (
    <div className="min-h-screen app-bg flex flex-col">
      <Navbar onAddClient={() => navigate("/client-management")} />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8">
        {/* Editorial Hero Header */}
        <div className="bg-white rounded-card border border-hairline p-6 sm:p-8 shadow-level1 mb-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-gold" />
              <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-neutralx-secondary">
                Quality Check Intelligence
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold font-display tracking-tight text-ink">
              Client Performance Dashboards
            </h1>
            <p className="text-sm text-neutralx-secondary max-w-2xl">
              Track live attribution, daily ad spends, leads pacing, and content deliverables across all managed clients.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              {CLIENT_GROUPS.filter((g) => clientStatuses.some((c) => projectName(g, c.displayName))).map((g) => (
                <Button key={g.slug} variant="outline" size="sm" onClick={() => navigate(`/group/${g.slug}`)}>
                  <Layers className="h-4 w-4 mr-1.5" />
                  {g.name} combined dashboard
                </Button>
              ))}
            </div>

            {/* Micro Stats Pills */}
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <span className="badge-info">
                {isLoading ? "..." : totalClientsCount} Total Clients
              </span>
              <span className="badge-success">
                {isLoading ? "..." : activeCount} Active
              </span>
              <span className="badge-brand bg-hover text-neutralx-secondary border-hairline">
                {isLoading ? "..." : inactiveCount} Inactive
              </span>
              <span className="badge-success">
                {isLoading ? "..." : scaleUpCount} Scale Up
              </span>
              <span className="badge-gold">
                {isLoading ? "..." : stableCount} Stable
              </span>
            </div>
          </div>

          {/* Quick Action Buttons */}
          {isAdmin() && (
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate("/client-management")}
                className="font-semibold"
              >
                <Building2 className="h-4 w-4 mr-1.5 text-neutralx-secondary" />
                Clients
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate("/pod-management")}
                className="font-semibold"
              >
                <Users className="h-4 w-4 mr-1.5 text-neutralx-secondary" />
                PODs
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate("/activity-management")}
                className="font-semibold"
              >
                <Megaphone className="h-4 w-4 mr-1.5 text-neutralx-secondary" />
                Activities
              </Button>
              <Button
                size="sm"
                onClick={() => navigate("/client-management")}
                className="bg-gold text-ink hover:bg-gold-bright font-semibold shadow-level1"
              >
                <Plus className="h-4 w-4 mr-1.5" />
                New Client
              </Button>
            </div>
          )}
        </div>

        {/* Toolbar & Filters */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold font-display text-ink">All Portfolios</h2>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-hover text-neutralx-secondary tnum">
              {isLoading ? "..." : filteredClients.length}
            </span>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap self-stretch sm:self-auto justify-end">
            {/* View Mode Toggle */}
            <div className="flex items-center bg-white dark:bg-[#17161D] border border-hairline dark:border-[#2D2B35] rounded-full p-0.5 shadow-level1">
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                className={cn(
                  "p-1.5 rounded-full transition-colors",
                  viewMode === "grid"
                    ? "bg-ink text-white dark:bg-gold dark:text-[#111013]"
                    : "text-neutralx-secondary hover:text-ink dark:hover:text-[#F5F4F0]"
                )}
                title="Grid View"
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={cn(
                  "p-1.5 rounded-full transition-colors",
                  viewMode === "list"
                    ? "bg-ink text-white dark:bg-gold dark:text-[#111013]"
                    : "text-neutralx-secondary hover:text-ink dark:hover:text-[#F5F4F0]"
                )}
                title="List View"
              >
                <List className="h-4 w-4" />
              </button>
            </div>

            {/* Sort Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="h-9 px-3.5 rounded-full font-semibold">
                  <ArrowUpDown className="h-3.5 w-3.5 mr-1.5 text-neutralx-secondary" />
                  <span>Sort</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52 rounded-panel border-hairline shadow-level2">
                <DropdownMenuLabel className="text-xs uppercase tracking-wider text-neutralx-secondary">
                  Sort Clients By
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuRadioGroup value={sortBy} onValueChange={setSortBy}>
                  <DropdownMenuRadioItem value="name">Name (A-Z)</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="budget">Budget (High to Low)</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="rating">Rating (High to Low)</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="scaleUp">Scale Up First</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="scaleDown">Scale Down First</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Filter Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className={cn(
                    "h-9 px-3.5 rounded-full font-semibold",
                    hasActiveFilters && "border-gold bg-gold/10 text-ink"
                  )}
                >
                  <Filter className="h-3.5 w-3.5 mr-1.5 text-neutralx-secondary" />
                  <span>Filter</span>
                  {hasActiveFilters && (
                    <span className="ml-1.5 w-4 h-4 rounded-full bg-gold text-ink text-[10px] font-extrabold flex items-center justify-center">
                      {filterBudget.length + filterLead.length + filterRating.length + filterPod.length + filterActive.length}
                    </span>
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-72 rounded-panel border-hairline shadow-level2">
                <ScrollArea className="h-[360px]">
                  <div className="p-2 space-y-3">
                    <div>
                      <DropdownMenuLabel className="text-xs uppercase tracking-wider text-neutralx-secondary">
                        Client Status
                      </DropdownMenuLabel>
                      <div className="space-y-1 mt-1">
                        {[
                          { value: "active", label: "Active" },
                          { value: "inactive", label: "Inactive" },
                        ].map((o) => (
                          <DropdownMenuCheckboxItem
                            key={o.value}
                            checked={filterActive.includes(o.value)}
                            onCheckedChange={() => toggleActiveFilter(o.value)}
                          >
                            {o.label}
                          </DropdownMenuCheckboxItem>
                        ))}
                      </div>
                    </div>

                    <DropdownMenuSeparator />

                    <div>
                      <DropdownMenuLabel className="text-xs uppercase tracking-wider text-neutralx-secondary">
                        Budget Status
                      </DropdownMenuLabel>
                      <div className="space-y-1 mt-1">
                        {["Scale Up", "Scale Down", "Stable"].map((b) => (
                          <DropdownMenuCheckboxItem
                            key={b}
                            checked={filterBudget.includes(b)}
                            onCheckedChange={() => toggleBudgetFilter(b)}
                          >
                            {b}
                          </DropdownMenuCheckboxItem>
                        ))}
                      </div>
                    </div>

                    <DropdownMenuSeparator />

                    <div>
                      <DropdownMenuLabel className="text-xs uppercase tracking-wider text-neutralx-secondary">
                        Lead Status
                      </DropdownMenuLabel>
                      <div className="space-y-1 mt-1">
                        {["Scale Up", "Scale Down", "Stable"].map((l) => (
                          <DropdownMenuCheckboxItem
                            key={l}
                            checked={filterLead.includes(l)}
                            onCheckedChange={() => toggleLeadFilter(l)}
                          >
                            {l}
                          </DropdownMenuCheckboxItem>
                        ))}
                      </div>
                    </div>

                    <DropdownMenuSeparator />

                    <div>
                      <DropdownMenuLabel className="text-xs uppercase tracking-wider text-neutralx-secondary">
                        Rating
                      </DropdownMenuLabel>
                      <div className="grid grid-cols-2 gap-1 mt-1">
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((rating) => (
                          <DropdownMenuCheckboxItem
                            key={rating}
                            checked={filterRating.includes(rating)}
                            onCheckedChange={() => toggleRatingFilter(rating)}
                          >
                            {rating} {rating === 1 ? "Star" : "Stars"}
                          </DropdownMenuCheckboxItem>
                        ))}
                      </div>
                    </div>

                    {pods.length > 0 && (
                      <>
                        <DropdownMenuSeparator />
                        <div>
                          <DropdownMenuLabel className="text-xs uppercase tracking-wider text-neutralx-secondary">
                            POD
                          </DropdownMenuLabel>
                          <div className="space-y-1 mt-1">
                            <DropdownMenuCheckboxItem
                              checked={filterPod.includes("none")}
                              onCheckedChange={() => togglePodFilter("none")}
                            >
                              No POD Assigned
                            </DropdownMenuCheckboxItem>
                            {pods.map((pod) => (
                              <DropdownMenuCheckboxItem
                                key={pod.id}
                                checked={filterPod.includes(pod.id)}
                                onCheckedChange={() => togglePodFilter(pod.id)}
                              >
                                {pod.name}
                              </DropdownMenuCheckboxItem>
                            ))}
                          </div>
                        </div>
                      </>
                    )}

                    {hasActiveFilters && (
                      <>
                        <DropdownMenuSeparator />
                        <div className="pt-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="w-full text-xs font-semibold text-danger hover:bg-danger-tint"
                            onClick={clearFilters}
                          >
                            Clear All Filters
                          </Button>
                        </div>
                      </>
                    )}
                  </div>
                </ScrollArea>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Content Listing */}
        {isLoading ? (
          <ClientCardSkeletonGrid count={8} />
        ) : clientStatuses.length === 0 ? (
          <Card className="rounded-card border-hairline shadow-level1 p-12">
            <EmptyState
              icon={Building2}
              title="No clients found"
              description="Add your first client to start monitoring performance and attribution."
              action={
                canCreateClient && (
                  <Button
                    onClick={() => navigate("/client-management")}
                    className="bg-gold text-ink hover:bg-gold-bright font-semibold"
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    Add First Client
                  </Button>
                )
              }
            />
          </Card>
        ) : filteredClients.length === 0 ? (
          <Card className="rounded-card border-hairline shadow-level1 p-12">
            <EmptyState
              icon={SearchX}
              title="No clients match the active filters"
              description="Try adjusting your status or rating filters to see more results."
              action={
                <Button variant="outline" onClick={clearFilters}>
                  Clear Filters
                </Button>
              }
            />
          </Card>
        ) : viewMode === "grid" ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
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
                if (Math.abs(diff) < 100) return { text: "₹0", color: "text-neutralx-secondary", badge: "badge-info" };
                if (diff > 0) return { text: `+${formatCurrency(diff)}`, color: "text-danger", badge: "badge-danger" };
                return { text: `-${formatCurrency(diff)}`, color: "text-success", badge: "badge-success" };
              };

              const getLeadDisplay = () => {
                const diff = status.leadDifference;
                if (Math.abs(diff) < 1) return { text: "0", color: "text-neutralx-secondary", badge: "badge-info" };
                if (diff > 0) return { text: `+${Math.round(diff)}`, color: "text-success", badge: "badge-success" };
                return { text: `${Math.round(diff)}`, color: "text-danger", badge: "badge-danger" };
              };

              const budgetDisplay = getBudgetDisplay();
              const leadDisplay = getLeadDisplay();
              const isPinned = pinnedClients.includes(status.id);

              return (
                <div
                  key={status.id}
                  onClick={() => navigate(`/dashboard/${status.id}`)}
                  className={cn(
                    "group relative bg-white rounded-card border border-hairline p-5 shadow-level1 transition-all duration-200 hover:shadow-level2 hover:-translate-y-1 cursor-pointer flex flex-col justify-between",
                    !status.isActive && "bg-hover/40 opacity-70 hover:opacity-100"
                  )}
                >
                  {/* Top Bar inside Card */}
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="min-w-0">
                        <h3 className="font-display font-bold text-base text-ink truncate group-hover:text-gold-deep transition-colors">
                          {status.displayName}
                        </h3>
                        {status.podName && (
                          <span className="inline-block text-[11px] font-semibold text-neutralx-secondary mt-0.5">
                            {status.podName}
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={(e) => togglePin(status.id, e)}
                        className={cn(
                          "w-7 h-7 rounded-full flex items-center justify-center transition-colors shrink-0",
                          isPinned
                            ? "bg-gold text-ink"
                            : "text-neutralx-secondary hover:bg-hover hover:text-ink"
                        )}
                        title={isPinned ? "Unpin client" : "Pin client"}
                      >
                        {isPinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                      </button>
                    </div>

                    {/* Active / Inactive status */}
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 text-[10px] px-2 py-0.5 rounded-full font-bold border",
                          status.isActive
                            ? "badge-success"
                            : "bg-hover text-neutralx-secondary border-hairline"
                        )}
                      >
                        <span
                          className={cn(
                            "w-1.5 h-1.5 rounded-full",
                            status.isActive ? "bg-success" : "bg-neutralx-secondary/50"
                          )}
                        />
                        {status.isActive ? "Active" : "Inactive"}
                      </span>
                      <Switch
                        checked={status.isActive}
                        onClick={(e) => e.stopPropagation()}
                        onCheckedChange={(checked) => changeActive(status, checked)}
                        aria-label={`${status.displayName} active status`}
                        title={status.isActive ? "Mark inactive" : "Mark active"}
                        className="h-5 w-9 [&>span]:h-4 [&>span]:w-4 [&>span]:data-[state=checked]:translate-x-4"
                      />
                    </div>

                    {/* Rating Stars */}
                    <div className="flex items-center gap-1 mb-4">
                      {[...Array(10)].map((_, index) => (
                        <Star
                          key={index}
                          className={cn(
                            "h-3 w-3",
                            index < status.rating
                              ? "fill-gold text-gold"
                              : "text-neutralx-secondary/20"
                          )}
                        />
                      ))}
                      <span className="text-[11px] font-bold text-neutralx-secondary ml-1 tnum">
                        {status.rating}/10
                      </span>
                    </div>

                    {/* Metric Blocks */}
                    <div className="space-y-2 mb-4">
                      <div className="flex items-center justify-between p-2.5 rounded-field bg-hover/70 border border-hairline/60">
                        <span className="text-xs font-medium text-neutralx-secondary">Budget</span>
                        <div className="flex items-center gap-1.5">
                          <span className={cn("text-xs font-bold tnum", budgetDisplay.color)}>
                            {budgetDisplay.text}
                          </span>
                          <span className={cn("text-[10px] px-1.5 py-0.5 rounded-full font-bold", budgetDisplay.badge)}>
                            {status.budgetStatus}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between p-2.5 rounded-field bg-hover/70 border border-hairline/60">
                        <span className="text-xs font-medium text-neutralx-secondary">Leads</span>
                        <div className="flex items-center gap-1.5">
                          <span className={cn("text-xs font-bold tnum", leadDisplay.color)}>
                            {leadDisplay.text}
                          </span>
                          <span className={cn("text-[10px] px-1.5 py-0.5 rounded-full font-bold", leadDisplay.badge)}>
                            {status.leadStatus}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between p-2.5 rounded-field bg-hover/70 border border-hairline/60">
                        <span className="text-xs font-medium text-neutralx-secondary">Content</span>
                        <span className="text-xs font-bold text-ink tnum">
                          {status.marketingProduced}/{status.marketingTarget} ({status.marketingPerformance.toFixed(0)}%)
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Card Footer CTA */}
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full h-9 rounded-full font-semibold group-hover:bg-gold group-hover:text-ink group-hover:border-gold transition-colors text-xs"
                  >
                    <span>View Dashboard</span>
                    <ExternalLink className="h-3 w-3 ml-1.5 opacity-60" />
                  </Button>
                </div>
              );
            })}
          </div>
        ) : (
          /* List View */
          <div className="bg-white rounded-card border border-hairline shadow-level1 overflow-hidden">
            <div className="overflow-x-auto scroll-x">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-hairline bg-white">
                    <th className="th-brand w-10"></th>
                    <th className="th-brand">Client Name</th>
                    <th className="th-brand">Status</th>
                    <th className="th-brand">POD</th>
                    <th className="th-brand">Rating</th>
                    <th className="th-brand text-right">Budget Delta</th>
                    <th className="th-brand text-right">Lead Delta</th>
                    <th className="th-brand text-center">Content</th>
                    <th className="th-brand text-right w-28">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredClients.map((status) => {
                    const formatCurrency = (value: number) => {
                      return new Intl.NumberFormat("en-IN", {
                        style: "currency",
                        currency: "INR",
                        maximumFractionDigits: 0,
                      }).format(Math.abs(value));
                    };

                    const diff = status.budgetDifference;
                    const isPinned = pinnedClients.includes(status.id);

                    return (
                      <tr
                        key={status.id}
                        onClick={() => navigate(`/dashboard/${status.id}`)}
                        className={cn("row-brand cursor-pointer", !status.isActive && "opacity-60 hover:opacity-100")}
                      >
                        <td className="td-brand text-center" onClick={(e) => togglePin(status.id, e)}>
                          <button
                            type="button"
                            className={cn(
                              "w-6 h-6 rounded-full flex items-center justify-center transition-colors",
                              isPinned ? "text-gold" : "text-neutralx-secondary/40 hover:text-ink"
                            )}
                          >
                            {isPinned ? <Pin className="h-3.5 w-3.5 fill-gold" /> : <Pin className="h-3.5 w-3.5" />}
                          </button>
                        </td>
                        <td className="td-brand font-bold text-ink">
                          {status.displayName}
                        </td>
                        <td className="td-brand">
                          <span
                            className={cn(
                              "inline-flex items-center text-[10px] px-2 py-0.5 rounded-full font-bold border",
                              status.isActive
                                ? "badge-success"
                                : "bg-hover text-neutralx-secondary border-hairline"
                            )}
                          >
                            {status.isActive ? "Active" : "Inactive"}
                          </span>
                          <Switch
                            checked={status.isActive}
                            onClick={(e) => e.stopPropagation()}
                            onCheckedChange={(checked) => changeActive(status, checked)}
                            aria-label={`${status.displayName} active status`}
                            title={status.isActive ? "Mark inactive" : "Mark active"}
                            className="ml-2 h-5 w-9 align-middle [&>span]:h-4 [&>span]:w-4 [&>span]:data-[state=checked]:translate-x-4"
                          />
                        </td>
                        <td className="td-brand text-xs font-medium text-neutralx-secondary">
                          {status.podName || "—"}
                        </td>
                        <td className="td-brand">
                          <div className="flex items-center gap-1">
                            <Star className="h-3.5 w-3.5 fill-gold text-gold" />
                            <span className="font-bold text-xs tnum">{status.rating}/10</span>
                          </div>
                        </td>
                        <td className="td-brand text-right">
                          <span
                            className={cn(
                              "font-bold text-xs",
                              diff > 0 ? "text-danger" : diff < 0 ? "text-success" : "text-neutralx-secondary"
                            )}
                          >
                            {diff > 0 ? `+${formatCurrency(diff)}` : diff < 0 ? `-${formatCurrency(diff)}` : "₹0"}
                          </span>
                        </td>
                        <td className="td-brand text-right">
                          <span
                            className={cn(
                              "font-bold text-xs",
                              status.leadDifference > 0 ? "text-success" : status.leadDifference < 0 ? "text-danger" : "text-neutralx-secondary"
                            )}
                          >
                            {status.leadDifference > 0
                              ? `+${Math.round(status.leadDifference)}`
                              : `${Math.round(status.leadDifference)}`}
                          </span>
                        </td>
                        <td className="td-brand text-center text-xs font-semibold text-neutralx-secondary">
                          {status.marketingProduced}/{status.marketingTarget}
                        </td>
                        <td className="td-brand text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 px-3 rounded-full text-xs font-semibold hover:bg-gold hover:text-ink"
                          >
                            Open
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default Index;
