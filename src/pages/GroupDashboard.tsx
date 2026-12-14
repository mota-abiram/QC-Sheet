import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, RefreshCw, Target } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { AdFundsCard } from "@/components/dashboard/AdFundsCard";
import { AddFundsDialog } from "@/components/dashboard/AddFundsDialog";
import { ClientHero } from "@/components/dashboard/ClientHero";
import { EditScopeDialog } from "@/components/dashboard/EditScopeDialog";
import { MetricsOverview } from "@/components/dashboard/MetricsOverview";
import { MonthSelector } from "@/components/dashboard/MonthSelector";
import { PerformanceCharts } from "@/components/dashboard/PerformanceCharts";
import { PerformanceTable } from "@/components/dashboard/PerformanceTable";
import { PlatformBreakdown } from "@/components/dashboard/PlatformBreakdown";
import { useClientData } from "@/hooks/useClientData";
import { useMonthlyData } from "@/hooks/useMonthlyData";
import { Client, ClientScope, DailyPerformance } from "@/types/dashboard";
import { calculateMetrics } from "@/utils/calculations";
import { CLIENT_GROUPS, combineDays, combineScopes, projectName } from "@/utils/clientGroups";
import { syncClientMonth } from "@/utils/syncClientMonth";

interface ProjectData {
  scope: ClientScope | null;
  rows: DailyPerformance[];
  save: (scope: ClientScope) => Promise<void>;
}

interface LoaderProps {
  client: Client;
  month: number;
  year: number;
  syncRun: number;
  onData: (id: string, data: ProjectData | null) => void;
  onSynced: (name: string, failures: string[]) => void;
}

/** Loads and syncs one project's month. Draws nothing: the page shows the sum. */
const ProjectLoader = ({ client, month, year, syncRun, onData, onSynced }: LoaderProps) => {
  const { scope, dailyPerformance, loading, updateScope, refetch } = useMonthlyData(client.id, month, year);
  const latest = useRef({ client, updateScope, refetch });
  latest.current = { client, updateScope, refetch };

  useEffect(() => {
    syncClientMonth(latest.current.client, month, year)
      .then(async (failures) => {
        await latest.current.refetch(false);
        if (syncRun) onSynced(latest.current.client.displayName, failures ?? []);
      })
      .catch((e) => console.error(`Sync failed for ${latest.current.client.displayName}:`, e));
  }, [client.id, month, year, syncRun, onSynced]);

  useEffect(() => {
    onData(client.id, loading ? null : { scope, rows: dailyPerformance, save: (s) => latest.current.updateScope(s) });
  }, [client.id, loading, scope, dailyPerformance, onData]);

  return null;
};

const GroupDashboard = () => {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { clients, loading } = useClientData();
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [syncRun, setSyncRun] = useState(0);
  const [data, setData] = useState<Record<string, ProjectData | null>>({});

  const onData = useCallback((id: string, d: ProjectData | null) => setData((all) => ({ ...all, [id]: d })), []);
  const onSynced = useCallback((name: string, failures: string[]) => {
    if (failures.length) toast.error(`${name}: ${failures.join(", ")} failed to sync`);
    else toast.success(`${name} synced`);
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen app-bg flex items-center justify-center">
        <LoadingSpinner text="Loading client data..." size="lg" />
      </div>
    );
  }

  const group = CLIENT_GROUPS.find((g) => g.slug === slug);
  const projects = group ? clients.filter((c) => projectName(group, c.displayName)) : [];

  if (!group || !projects.length) {
    return (
      <div className="min-h-screen app-bg flex flex-col items-center justify-center gap-4">
        <p className="text-muted-foreground">No projects to show. You may not have access to them.</p>
        <Button variant="outline" onClick={() => navigate("/")}>Back to dashboards</Button>
      </div>
    );
  }

  // The whole group as one client, so the usual dashboard pieces work unchanged
  const whole: Client = {
    ...projects[0],
    id: `group-${group.slug}`,
    name: group.name,
    displayName: group.name,
    googleAdsCustomerId: undefined,
    metaAdAccountId: undefined,
  };
  const loaded = projects.map((p) => data[p.id]).filter((d): d is ProjectData => !!d);
  const ready = loaded.length === projects.length;
  const rows = ready ? combineDays(loaded.map((d) => d.rows)) : [];
  const scope = ready ? combineScopes(loaded.map((d) => d.scope)) : null;
  const daysInMonth = new Date(year, month, 0).getDate();
  const combined = scope ? { ...whole, scope, dailyPerformance: rows } : null;
  const metrics = combined ? calculateMetrics(combined, daysInMonth) : null;
  const isCurrentMonth = month === now.getMonth() + 1 && year === now.getFullYear();
  const withoutBudget = ready ? projects.filter((p) => !data[p.id]?.scope) : [];

  return (
    <div className="min-h-screen app-bg">
      {projects.map((p) => (
        <ProjectLoader key={`${p.id}-${year}-${month}`} client={p} month={month} year={year} syncRun={syncRun} onData={onData} onSynced={onSynced} />
      ))}

      <div className="container mx-auto py-6 px-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Button variant="outline" size="icon" onClick={() => navigate("/")} aria-label="Back to dashboards">
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div>
              <h1 className="text-3xl font-extrabold">{group.name}</h1>
              <p className="text-sm text-muted-foreground">{projects.map((p) => projectName(group, p.displayName)).join(" + ")}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <AddFundsDialog client={whole} projects={projects} />
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="outline" disabled={!ready}>
                  <Target className="h-4 w-4 mr-2" />
                  Edit Monthly Budget
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-sm">
                <DialogHeader>
                  <DialogTitle>Edit monthly budget</DialogTitle>
                  <DialogDescription>Choose the project. The {group.name} total is added up from these.</DialogDescription>
                </DialogHeader>
                <div className="flex flex-col gap-2">
                  {ready && projects.map((p) => (
                    <EditScopeDialog
                      key={p.id}
                      label={projectName(group, p.displayName)!}
                      scope={data[p.id]!.scope}
                      month={month}
                      year={year}
                      onSave={data[p.id]!.save}
                      enabledActivities={p.enabledActivities}
                    />
                  ))}
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        <AdFundsCard
          client={whole}
          projects={projects}
          qcSpend={scope && isCurrentMonth ? { rows, googleBudget: scope.googleBudget, metaBudget: scope.metaBudget, month, year } : undefined}
        />

        <div className="flex flex-wrap items-center justify-between gap-4">
          <MonthSelector month={month} year={year} onMonthChange={(m, y) => { setMonth(m); setYear(y); setData({}); setSyncRun(0); }} />
          <Button variant="outline" onClick={() => setSyncRun((n) => n + 1)}>
            <RefreshCw className="h-4 w-4 mr-2" />
            Sync Data
          </Button>
        </div>

        {!ready ? (
          <LoadingSpinner text="Adding up the projects..." />
        ) : !combined || !metrics ? (
          <p className="rounded-2xl border bg-card px-4 py-10 text-center text-muted-foreground">
            No budget set for this month. Use Edit Monthly Budget to add one.
          </p>
        ) : (
          <>
            {withoutBudget.length > 0 && (
              <p className="text-sm text-warning">
                No budget set for {withoutBudget.map((p) => projectName(group, p.displayName)).join(", ")} this month, so the budget total leaves it out.
              </p>
            )}
            <MetricsOverview client={combined} metrics={metrics} selectedMonth={month} selectedYear={year} />
            <ClientHero client={whole} dailyPerformance={rows} dailyBudget={scope!.dailyBudget} amountSpent={metrics.amountSpent} selectedMonth={month} selectedYear={year} />
            <PlatformBreakdown client={combined} metrics={metrics} />
            <PerformanceCharts dailyPerformance={rows} googleBudget={scope!.googleBudget} metaBudget={scope!.metaBudget} daysInMonth={daysInMonth} selectedMonth={month} selectedYear={year} />
            <PerformanceTable dailyPerformance={rows} scope={scope} />
          </>
        )}
      </div>
    </div>
  );
};

export default GroupDashboard;
