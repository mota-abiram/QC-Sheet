import { useState, useEffect, useRef } from "react";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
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
import { ClientFormDialog } from "@/components/client-management/ClientFormDialog";
import { SeoAnalyticsTab } from "@/components/dashboard/SeoAnalyticsTab";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Calendar, ClipboardList, Settings } from "lucide-react";

const Dashboard = () => {
  const { clientId } = useParams();
  const navigate = useNavigate();
  const { isAdmin, isPerformanceTeam, isAccountManager, isTeamLead, isPodManager } = useAuth();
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
  const { entries, updateEntry, getActivityTotals, loading: entriesLoading } = useMarketingEntries(
    client?.id,
    selectedMonth,
    selectedYear,
    clientActivityTypes
  );

  // Store refetch in a ref to avoid dependency issues
  const refetchRef = useRef(refetch);
  refetchRef.current = refetch;

  // Auto-sync paid data on load only (removed polling to prevent flickering).
  // Source of truth per client: use Google Ads when an account is selected,
  // otherwise fall back to the client's Google Sheet.
  useEffect(() => {
    if (!client?.id) return;
    if (client?.clientType === 'social_media') return; // Skip paid sync for social-only clients

    const hasGoogleAds = !!client.googleAdsCustomerId;
    const hasMeta = !!client.metaAdAccountId;
    const hasSheet = !!client.googleSheetsUrl;
    if (!hasGoogleAds && !hasMeta && !hasSheet) return;

    // Backfill the selected month so the dashboard reflects current data.
    const startDate = new Date(selectedYear, selectedMonth - 1, 1)
      .toISOString().split('T')[0];
    const endDate = new Date().toISOString().split('T')[0];

    const runSync = async () => {
      try {
        if (hasGoogleAds) {
          const { data, error } = await supabase.functions.invoke('sync-google-ads', {
            body: { clientId: client.id, startDate, endDate }
          });
          if (error) console.error('Google Ads sync error:', error);
          else console.log('Google Ads data synced:', data);
        }

        if (hasMeta) {
          const { data, error } = await supabase.functions.invoke('sync-meta-ads', {
            body: { clientId: client.id, startDate, endDate }
          });
          if (error) console.error('Meta Ads sync error:', error);
          else console.log('Meta Ads data synced:', data);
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
          if (error) console.error('Sheet sync error:', error);
          else console.log('Sheet data synced:', data?.message);
        }

        setTimeout(() => refetchRef.current(), 2000);
      } catch (error) {
        console.error('Error syncing paid data:', error);
      }
    };

    // Only sync once on mount / month change
    runSync();
  }, [client?.id, client?.googleAdsCustomerId, client?.metaAdAccountId, client?.googleSheetsUrl, client?.clientType, selectedMonth, selectedYear]);

  // Early returns after all hooks
  if (clientsLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <LoadingSpinner text="Loading client data..." size="lg" />
      </div>
    );
  }
  
  if (!client) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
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

  // Generate all dates for the selected month, even if no data exists yet
  const allDates = Array.from({ length: daysInMonth }, (_, i) => {
    const day = i + 1;
    const date = new Date(selectedYear, selectedMonth - 1, day);
    return date.toISOString().split('T')[0];
  });

  const dates = allDates;

  return (
    <div className="min-h-screen bg-background">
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
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold mb-2">{client.displayName}</h1>
            <p className="text-muted-foreground">Quality Check</p>
          </div>
          <div className="flex items-center gap-4">
            <div className="w-[120px]">
              <Logo />
            </div>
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
              canEdit={isAdmin() || isPerformanceTeam() || isTeamLead() || isPodManager()}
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
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <MonthSelector
            month={selectedMonth}
            year={selectedYear}
            onMonthChange={handleMonthChange}
          />
          {scope && (
            <DownloadReportButton
              clientId={client.id}
              clientName={client.displayName}
              month={selectedMonth}
              year={selectedYear}
            />
          )}
        </div>

        {monthlyLoading ? (
          <div className="text-center py-12">
            <p className="text-muted-foreground">Loading monthly data...</p>
          </div>
        ) : !scope ? (
          <div className="text-center py-12 bg-card rounded-lg border">
            <p className="text-muted-foreground mb-4">No budget configured for this month</p>
            <EditScopeDialog
              scope={null}
              month={selectedMonth}
              year={selectedYear}
              onSave={updateScope}
              enabledActivities={client.enabledActivities}
              canEdit={isAdmin() || isPerformanceTeam() || isTeamLead() || isPodManager()}
            />
          </div>
        ) : (
          <>
            {client.clientType !== 'social_media' && (
              <>
                <MetricsOverview client={clientWithMonthlyData} metrics={metrics} selectedMonth={selectedMonth} selectedYear={selectedYear} />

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
            {client.clientType !== 'performance' && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-2xl font-bold mb-4">Marketing Activities</h2>
                  {clientActivityTypes.length > 0 ? (
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                      {clientActivityTypes.map((cat) => {
                        const totals = getActivityTotals();
                        const produced = totals[cat.activityTypeId] || 0;
                        const target = cat.targetCount;
                        const percentage = target > 0 ? (produced / target) * 100 : 0;
                        return (
                          <div key={cat.id} className="bg-card rounded-lg p-4 border">
                            <p className="text-sm text-muted-foreground">{cat.activityType?.displayName}</p>
                            <p className="text-2xl font-bold">
                              <span className={percentage >= 100 ? "text-green-500" : percentage >= 70 ? "text-amber-500" : "text-red-500"}>
                                {produced}
                              </span>
                              <span className="text-muted-foreground">/{target}</span>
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
    dates={dates}
    onUpdate={updateEntry}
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
