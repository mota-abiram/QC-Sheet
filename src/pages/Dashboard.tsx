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
import { ClientFormDialog } from "@/components/client-management/ClientFormDialog";
import { SeoAnalyticsTab } from "@/components/dashboard/SeoAnalyticsTab";
import { SyncStatusBar } from "@/components/dashboard/SyncStatusBar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Calendar, ClipboardList, Settings, Wallet, RefreshCw } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";

const Dashboard = () => {
  const { clientId } = useParams();
  const navigate = useNavigate();
  const { isAdmin, isAccountManager, isTeamLead, isPodManager } = useAuth();
  const { getClient, clients, loading: clientsLoading, updateClient, refetch: refetchClients } = useClientData();
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  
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

    const hasGoogleAds = !!client.googleAdsCustomerId;
    const hasMeta = !!client.metaAdAccountId;
    const hasSheet = !!client.googleSheetsUrl;
    if (!hasGoogleAds && !hasMeta && !hasSheet) {
      if (manual) toast.error('No data source connected — select a Google/Meta ad account or add a sheet in Client Management.');
      return;
    }

    const startDate = new Date(Date.UTC(selectedYear, selectedMonth - 1, 1))
      .toISOString().split('T')[0];
    // Past months sync through their own last day, not through "today".
    const monthEnd = new Date(Date.UTC(selectedYear, selectedMonth, 0));
    const today = new Date();
    const endDate = (monthEnd.getTime() < today.getTime() ? monthEnd : today)
      .toISOString().split('T')[0];

    if (manual) setIsSyncing(true);
    const failures: string[] = [];
    try {
      if (hasGoogleAds) {
        const { data, error } = await supabase.functions.invoke('sync-google-ads', {
          body: { clientId: client.id, startDate, endDate }
        });
        if (error || data?.success === false) {
          console.error('Google Ads sync error:', error || data);
          failures.push('Google Ads');
        }
      }

      if (hasMeta) {
        const { data, error } = await supabase.functions.invoke('sync-meta-ads', {
          body: { clientId: client.id, startDate, endDate }
        });
        if (error || data?.success === false) {
          console.error('Meta Ads sync error:', error || data);
          failures.push('Meta Ads');
        }
      }

      // Sheet fallback: fills in whichever side(s) have no ad account
      // connected. If a client has Google Ads set but no Meta account, only
      // the meta_* columns are written from the sheet (and vice versa).
      const needsGoogleFromSheet = !hasGoogleAds && hasSheet;
      const needsMetaFromSheet = !hasMeta && hasSheet;
      if (needsGoogleFromSheet || needsMetaFromSheet) {
        const { data, error } = await supabase.functions.invoke('sync-sheet-data', {
          body: {
            clientId: client.id,
            writeGoogle: needsGoogleFromSheet,
            writeMeta: needsMetaFromSheet,
          }
        });
        // The function returns HTTP 200 with success:false for expected
        // failures (no sheet URL, no column mappings, rows that failed to
        // write) — checking only the transport-level `error` missed all of
        // these and reported "Month synced successfully" regardless.
        if (error || data?.success === false) {
          console.error('Sheet sync error:', error || data);
          failures.push('Sheet');
        }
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

        <Tabs defaultValue="performance"className="space-y-6">
          <TabsList>
            <TabsTrigger value="performance">Performance</TabsTrigger>
            <TabsTrigger value="marketing">Marketing</TabsTrigger>
            <TabsTrigger value="seo">SEO / GA4</TabsTrigger>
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
            {client.clientType !== 'performance' && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-2xl font-bold mb-4">Marketing Activities</h2>
                  {clientActivityTypes.length > 0 ? (
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                      {clientActivityTypes.map((cat) => {
                        const totals = getActivityTotals();
                        // "Social Media Creatives" is auto-fetched from the connected
                        // Meta ad account instead of manually entered, when one is set.
                        const isAutoCreatives = cat.activityType?.name === 'social_media_creatives'
                          && !!client.metaAdAccountId;
                        const produced = isAutoCreatives
                          ? (metaCreativesCount ?? 0)
                          : (totals[cat.activityTypeId] || 0);
                        const target = cat.targetCount;
                        const percentage = target > 0 ? (produced / target) * 100 : 0;
                        return (
                          <div key={cat.id} className="bg-card rounded-lg p-4 border">
                            <p className="text-sm text-muted-foreground">
                              {cat.activityType?.displayName}
                              {isAutoCreatives && (
                                <span className="ml-1 text-[10px] uppercase tracking-wide text-primary/70">
                                  · from Meta
                                </span>
                              )}
                            </p>
                            <p className="text-2xl font-bold">
                              {isAutoCreatives && metaCreativesCount === null ? (
                                <span className="text-muted-foreground text-base">Loading…</span>
                              ) : (
                                <>
                                  <span className={percentage >= 100 ? "text-green-500" : percentage >= 70 ? "text-amber-500" : "text-red-500"}>
                                    {produced}
                                  </span>
                                  <span className="text-muted-foreground">/{target}</span>
                                </>
                              )}
                            </p>
                            <p className="text-xs text-muted-foreground">{percentage.toFixed(0)}% complete</p>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-muted-foreground mb-4">No activities configured for this client.</p>
                  )}
                </div>

                
              </div>
            )}
            <DynamicMarketingActivities
    clientActivityTypes={clientActivityTypes}
    entries={entries}
    onUpdateMonthly={updateMonthlyEntry}
    canEdit={isAdmin() || isAccountManager() || isTeamLead() || isPodManager()}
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
        </Tabs>
      </div>
    </div>
  );
};

export default Dashboard;
