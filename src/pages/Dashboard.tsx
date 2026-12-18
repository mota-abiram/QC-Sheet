import { useState, useEffect, useRef, useCallback } from "react";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { MetricCardSkeletonGrid } from "@/components/dashboard/MetricCardSkeleton";
import { useParams, useNavigate } from "react-router-dom";
import { useClientData } from "@/hooks/useClientData";
import { useMonthlyData } from "@/hooks/useMonthlyData";
import { useAuth } from "@/hooks/useAuth";
import { useClientActivityTypes } from "@/hooks/useActivityTypes";
import { useMarketingEntries } from "@/hooks/useMarketingEntries";
import { calculateMetrics } from "@/utils/calculations";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ClientHeader } from "@/components/dashboard/ClientHeader";
import { MetricsOverview } from "@/components/dashboard/MetricsOverview";
import { ClientHero } from "@/components/dashboard/ClientHero";
import { PerformanceTable } from "@/components/dashboard/PerformanceTable";
import { PlatformBreakdown } from "@/components/dashboard/PlatformBreakdown";
import { DynamicMarketingActivities } from "@/components/dashboard/DynamicMarketingActivities";
import { MarketingActivitiesOverview } from "@/components/dashboard/MarketingActivitiesOverview";
import { MarketingActivitiesCharts } from "@/components/dashboard/MarketingActivitiesCharts";
import { PerformanceCharts } from "@/components/dashboard/PerformanceCharts";
import { MonthSelector } from "@/components/dashboard/MonthSelector";
import { EditScopeDialog } from "@/components/dashboard/EditScopeDialog";
import { DownloadReportButton } from "@/components/dashboard/DownloadReportButton";
import { Logo } from "@/components/Logo";
import { AdFundsCard } from "@/components/dashboard/AdFundsCard";
import { AddFundsDialog } from "@/components/dashboard/AddFundsDialog";
import { syncClientMonth } from "@/utils/syncClientMonth";
import { groupOf } from "@/utils/clientGroups";
import { ClientFormDialog } from "@/components/client-management/ClientFormDialog";
import { SeoAnalyticsTab } from "@/components/dashboard/SeoAnalyticsTab";
import { LocalSeoTab } from "@/components/dashboard/LocalSeoTab";
import { ReachCard } from "@/components/dashboard/ReachCard";
import { SyncStatusBar } from "@/components/dashboard/SyncStatusBar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Calendar, ClipboardList, Settings, Wallet, RefreshCw, Layers } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";

const Dashboard = () => {
  const { clientId } = useParams();
  const navigate = useNavigate();
  const { isAdmin, isAccountManager, isTeamLead, isPodManager } = useAuth();
  const { getClient, clients, loading: clientsLoading, updateClient, setClientActive, refetch: refetchClients } = useClientData();
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("performance");
  
  const currentDate = new Date();
  const [selectedMonth, setSelectedMonth] = useState(currentDate.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(currentDate.getFullYear());
  
  const client = clientId ? getClient(clientId) : clients[0];
  
  const { scope, dailyPerformance, marketingActivities, loading: monthlyLoading, updateScope, updateMarketingActivity, refetch } = useMonthlyData(
    client?.id,
    selectedMonth,
    selectedYear
  );

  // Dynamic marketing activities
  const { clientActivityTypes, loading: activityTypesLoading } = useClientActivityTypes(client?.id);
  const { entries, updateMonthlyEntry, getActivityTotals, loading: entriesLoading } = useMarketingEntries(
    client?.id,
    selectedMonth,
    selectedYear,
    clientActivityTypes
  );

  // Live "creatives posted this month" count from the connected Meta ad
  // account — replaces manual entry for the "Social Media Creatives"
  // activity type when a client has a Meta account connected. Fetched fresh
  // (not stored) whenever the client or selected month changes.
  const [metaCreativesCount, setMetaCreativesCount] = useState<number | null>(null);

  useEffect(() => {
    if (!client?.id || !client?.metaAdAccountId) {
      setMetaCreativesCount(null);
      return;
    }
    let cancelled = false;
    supabase.functions
      .invoke('fetch-meta-creatives', {
        body: { clientId: client.id, month: selectedMonth, year: selectedYear },
      })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error || !data?.success) {
          console.error('Failed to fetch Meta creatives count:', error || data?.error);
          setMetaCreativesCount(null);
          return;
        }
        setMetaCreativesCount(data.count);
      });
    return () => { cancelled = true; };
  }, [client?.id, client?.metaAdAccountId, selectedMonth, selectedYear]);

  // Live "posts published this month" from the client's Facebook Page / Instagram account
  // (what Meta Business Suite lists). Feeds the "Social Media Posts" activity when linked.
  const [metaPostsCount, setMetaPostsCount] = useState<number | null>(null);
  // If Meta can't be reached the row falls back to manual entry instead of loading forever.
  const [metaPostsFailed, setMetaPostsFailed] = useState(false);

  useEffect(() => {
    if (!client?.id || (!client?.facebookPageId && !client?.instagramAccountId && !client?.instagramUsername)) {
      setMetaPostsCount(null);
      setMetaPostsFailed(false);
      return;
    }
    let cancelled = false;
    setMetaPostsCount(null);
    setMetaPostsFailed(false);
    supabase.functions
      .invoke('fetch-meta-posts', {
        body: { clientId: client.id, month: selectedMonth, year: selectedYear },
      })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error || !data?.success) {
          console.error('Failed to fetch Meta posts count:', error || data?.error);
          // Meta is unreachable: show the count the daily sync last saved for this month, if any.
          supabase
            .from('meta_post_counts')
            .select('total_count')
            .eq('client_id', client.id)
            .eq('year', selectedYear)
            .eq('month', selectedMonth)
            .maybeSingle()
            .then(({ data: saved }) => {
              if (cancelled) return;
              if (saved) setMetaPostsCount(saved.total_count);
              else setMetaPostsFailed(true);
            });
          return;
        }
        setMetaPostsCount(data.count);
      });
    return () => { cancelled = true; };
  }, [client?.id, client?.facebookPageId, client?.instagramAccountId, client?.instagramUsername, selectedMonth, selectedYear]);

  // Store refetch in a ref to avoid dependency issues
  const refetchRef = useRef(refetch);
  refetchRef.current = refetch;

  const [isSyncing, setIsSyncing] = useState(false);

  // Sync the ENTIRE selected month (day 1 → today, or the full month for past
  // months) into daily_performance. Source per platform: the connected ad
  // account (Google Ads / Meta) when one is selected, else the client's sheet
  // fills in only that platform's columns via writeGoogle/writeMeta.
  // Shared by the on-load auto-sync and the manual Sync button.
  const syncMonthData = useCallback(async (manual = false) => {
    if (!client?.id) return;

    if (manual) setIsSyncing(true);
    try {
      const failures = await syncClientMonth(client, selectedMonth, selectedYear);
      if (failures === null) {
        if (manual) toast.error('No data source connected — select a Google/Meta ad account or add a sheet in Client Management.');
        return;
      }

      await refetchRef.current();

      if (manual) {
        if (failures.length === 0) toast.success('Month synced successfully');
        else toast.error(`Sync finished with errors: ${failures.join(', ')} failed`);
      }
    } catch (error) {
      console.error('Error syncing paid data:', error);
      if (manual) toast.error('Sync failed — check the console for details.');
    } finally {
      if (manual) setIsSyncing(false);
    }
  }, [client?.id, client?.googleAdsCustomerId, client?.metaAdAccountId, client?.googleSheetsUrl, selectedMonth, selectedYear]);

  // Auto-sync on load / month change only (no polling, to prevent flickering).
  useEffect(() => {
    if (client?.clientType === 'social_media') return; // Skip paid sync for social-only clients
    syncMonthData(false);
  }, [client?.clientType, syncMonthData]);

  // Early returns after all hooks
  if (clientsLoading) {
    return (
      <div className="min-h-screen app-bg flex items-center justify-center">
        <LoadingSpinner text="Loading client data..." size="lg" />
      </div>
    );
  }
  
  if (!client) {
    return (
      <div className="min-h-screen app-bg flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold mb-4">Client Not Found</h1>
          <p className="text-muted-foreground mb-4">The requested client could not be found.</p>
          <button onClick={() => navigate("/")} className="underline">Go to Home</button>
        </div>
      </div>
    );
  }

  // Calculate days in month first
  const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();

  const clientWithMonthlyData = {
    ...client,
    scope: scope || {
      totalScope: 0,
      dailyBudget: 0,
      googleBudget: 0,
      googleBudgetPercentage: 0,
      googleLeads: 0,
      googleCPL: 0,
      metaBudget: 0,
      metaBudgetPercentage: 0,
      metaLeads: 0,
      metaCPL: 0,
      averageCPL: 0,
      target: 0,
      clientChurning: 0,
      valueAdd: 0,
      clientRating: 0,
      contentTargets: {},
      siteVisitTarget: 0,
      costPerSiteVisitTarget: 0,
    },
    dailyPerformance,
    marketingActivities,
  };
  
  const metrics = calculateMetrics(clientWithMonthlyData, daysInMonth);

  // client_type is a manually-set label and can drift out of sync with
  // reality (e.g. a "social_media" client later gets a Google/Meta ad account
  // connected). Show the Performance tables whenever there's an actual paid
  // data source, regardless of what the type flag says, so spend/leads data
  // is never silently hidden just because someone forgot to update it.
  const hasPaidDataSource = !!client?.googleAdsCustomerId || !!client?.metaAdAccountId || dailyPerformance.length > 0;

  const handleClientChange = (newClientId: string) => {
    navigate(`/dashboard/${newClientId}`);
  };

  const handleMonthChange = (month: number, year: number) => {
    setSelectedMonth(month);
    setSelectedYear(year);
  };

  const handleUpdateRating = async (rating: number) => {
    // Fall back to the default (zeroed) scope so the rating can be set even
    // when no scope row exists yet for the selected month. updateClientScope
    // will insert a new row in that case.
    const updatedScope = {
      ...clientWithMonthlyData.scope,
      clientRating: rating,
    };

    await updateScope(updatedScope);
  };

  const handleSaveClient = async (clientData: any) => {
    try {
      await updateClient(client.id, clientData);
      refetchClients();
      toast.success("Client updated successfully");
    } catch (error) {
      toast.error("Failed to update client");
    }
  };

  return (
    <div className="min-h-screen app-bg">
      <ClientHeader
        client={client}
        allClients={clients}
        onClientChange={handleClientChange}
        currentScope={scope}
        onUpdateRating={handleUpdateRating}
        onEditClient={() => setEditDialogOpen(true)}
        onToggleActive={(isActive) => setClientActive(client.id, isActive)}
      />
      
      <ClientFormDialog
        open={editDialogOpen}
        onOpenChange={setEditDialogOpen}
        client={client}
        onSave={handleSaveClient}
      />
      
      <div className="container mx-auto py-6 space-y-6 px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-5">
            <Logo size="sm" />
            <div className="border-l border-foreground/10 pl-5">
            <h1 className="text-3xl font-extrabold mb-2">{client.displayName}</h1>
            <p className="text-muted-foreground">Quality Check</p>
            <div className="mt-2">
              <SyncStatusBar
                clientId={client.id}
                config={{
                  hasGoogleAds: !!client.googleAdsCustomerId,
                  hasMeta: !!client.metaAdAccountId,
                  hasGa4: !!client.gaPropertyId,
                  hasSheet: !!client.googleSheetsUrl,
                }}
              />
            </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {groupOf(client.displayName) && (
              <Button variant="outline" onClick={() => navigate(`/group/${groupOf(client.displayName)!.slug}`)}>
                <Layers className="h-4 w-4 mr-2" />
                {groupOf(client.displayName)!.name} combined
              </Button>
            )}
            <AddFundsDialog client={client} />
            <Button
              variant="outline"
              onClick={() => navigate(`/pod-management?tab=daily-meetings&clientId=${client.id}`)}
            >
              <ClipboardList className="h-4 w-4 mr-2" />
              Daily Meetings
            </Button>
            <Button
              variant="outline"
              onClick={() => navigate(`/pod-management?tab=weekly-meetings&clientId=${client.id}`)}
            >
              <Calendar className="h-4 w-4 mr-2" />
              Weekly Meetings
            </Button>
            {(isAdmin() || isPodManager()) && (
              <Button
                variant="outline"
                onClick={() => setEditDialogOpen(true)}
              >
                <Settings className="h-4 w-4 mr-2" />
                Edit Client
              </Button>
            )}
            <EditScopeDialog
              scope={scope}
              month={selectedMonth}
              year={selectedYear}
              onSave={updateScope}
              enabledActivities={client.enabledActivities}
            />
          </div>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <TabsList>
            <TabsTrigger value="performance">Performance</TabsTrigger>
            <TabsTrigger value="marketing">Marketing</TabsTrigger>
            <TabsTrigger value="seo">SEO / GA4</TabsTrigger>
            <TabsTrigger value="local-seo">Local SEO</TabsTrigger>
          </TabsList>

          <TabsContent value="performance" className="space-y-6">
        {(client.clientType !== 'social_media' || hasPaidDataSource) && (
          <AdFundsCard
            client={client}
            // QC's own spend fills gaps in SpendFlow's sync, but only for the
            // current month: the funds card always shows today's position.
            qcSpend={
              scope && selectedMonth === new Date().getMonth() + 1 && selectedYear === new Date().getFullYear()
                ? { rows: dailyPerformance, googleBudget: scope.googleBudget, metaBudget: scope.metaBudget, month: selectedMonth, year: selectedYear }
                : undefined
            }
          />
        )}

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <MonthSelector
            month={selectedMonth}
            year={selectedYear}
            onMonthChange={handleMonthChange}
          />
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => syncMonthData(true)} disabled={isSyncing}>
              <RefreshCw className={`h-4 w-4 mr-2 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Syncing…' : 'Sync Data'}
            </Button>
            {scope && (
              <DownloadReportButton
                clientId={client.id}
                clientName={client.displayName}
                month={selectedMonth}
                year={selectedYear}
              />
            )}
          </div>
        </div>

        {client.clientType !== 'social_media' && (
          <ReachCard
            clientId={client.id}
            hasMeta={!!client.metaAdAccountId}
            hasGoogle={!!client.googleAdsCustomerId}
            month={selectedMonth}
            year={selectedYear}
          />
        )}

        {monthlyLoading ? (
          <MetricCardSkeletonGrid />
        ) : !scope ? (
          <div className="bg-card rounded-lg border">
            <EmptyState
              icon={Wallet}
              title="No budget configured for this month"
              description="Set a monthly budget and targets to start tracking performance."
              action={
                <EditScopeDialog
                  scope={null}
                  month={selectedMonth}
                  year={selectedYear}
                  onSave={updateScope}
                  enabledActivities={client.enabledActivities}
                />
              }
            />
          </div>
        ) : (
          <>
            {(client.clientType !== 'social_media' || hasPaidDataSource) && (
              <>
                <MetricsOverview client={clientWithMonthlyData} metrics={metrics} selectedMonth={selectedMonth} selectedYear={selectedYear} onUpdateScope={updateScope} />

                <ClientHero
                  client={client}
                  dailyPerformance={dailyPerformance}
                  dailyBudget={scope.dailyBudget}
                  amountSpent={metrics.amountSpent}
                  selectedMonth={selectedMonth}
                  selectedYear={selectedYear}
                />

                <PlatformBreakdown client={clientWithMonthlyData} metrics={metrics} />

                <PerformanceCharts
                  dailyPerformance={dailyPerformance}
                  googleBudget={scope.googleBudget}
                  metaBudget={scope.metaBudget}
                  daysInMonth={daysInMonth}
                  selectedMonth={selectedMonth}
                  selectedYear={selectedYear}
                />

                <PerformanceTable dailyPerformance={dailyPerformance} scope={scope} />
              </>
            )}

            
          </>
        )}
          </TabsContent>
          <TabsContent value="marketing" className="space-y-6">
            <MonthSelector
              month={selectedMonth}
              year={selectedYear}
              onMonthChange={handleMonthChange}
            />
            <DynamicMarketingActivities
              clientActivityTypes={clientActivityTypes}
              entries={entries}
              onUpdateMonthly={updateMonthlyEntry}
              canEdit={isAdmin() || isAccountManager() || isTeamLead() || isPodManager()}
              selectedMonth={selectedMonth}
              selectedYear={selectedYear}
              metaCreativesCount={metaCreativesCount}
              hasMetaAccount={!!client.metaAdAccountId}
              metaPostsCount={metaPostsCount}
              hasMetaPosts={(!!client.facebookPageId || !!client.instagramAccountId || !!client.instagramUsername) && !metaPostsFailed}
            />
          </TabsContent>
          <TabsContent value="seo">
            <SeoAnalyticsTab
              clientId={client.id}
              clientName={client.displayName}
              gaPropertyId={client.gaPropertyId}
              canManage={isAdmin() || isPodManager()}
            />
          </TabsContent>
          <TabsContent value="local-seo" className="space-y-6">
            <MonthSelector
              month={selectedMonth}
              year={selectedYear}
              onMonthChange={handleMonthChange}
            />
            <LocalSeoTab
              clientId={client.id}
              clientName={client.displayName}
              locationLinked={!!(client.gbpAccountId && client.gbpLocationId)}
              canLink={isAdmin() || isPodManager()}
              onLinked={refetchClients}
              month={selectedMonth}
              year={selectedYear}
            />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
};

export default Dashboard;
