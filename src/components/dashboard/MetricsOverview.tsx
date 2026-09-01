import { Client, CalculatedMetrics, ClientScope } from "@/types/dashboard";
import { MetricCard } from "./MetricCard";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Pencil, Check, X } from "lucide-react";
import { formatCurrency } from "@/utils/calculations";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

interface MetricsOverviewProps {
  client: Client;
  metrics: CalculatedMetrics;
  selectedMonth: number;
  selectedYear: number;
  onUpdateScope?: (updates: Partial<ClientScope>) => Promise<void>;
}

type Variant = "default" | "success" | "warning" | "destructive";

export const MetricsOverview = ({ client, metrics, selectedMonth, selectedYear, onUpdateScope }: MetricsOverviewProps) => {
  // Site visits have no API source, so we fall back to summing weekly-meeting
  // entries, but a manually entered monthly total (client.scope.manualSiteVisits)
  // always takes priority once someone sets it.
  const [weeklyTotalSiteVisits, setWeeklyTotalSiteVisits] = useState<number | null>(null);
  const [isEditingSiteVisits, setIsEditingSiteVisits] = useState(false);
  const [siteVisitsInput, setSiteVisitsInput] = useState("");
  const [savingSiteVisits, setSavingSiteVisits] = useState(false);

  // Positive % has no API source either — the team enters it from the client's
  // own feedback on lead quality.
  const [isEditingPositive, setIsEditingPositive] = useState(false);
  const [positiveInput, setPositiveInput] = useState("");
  const [savingPositive, setSavingPositive] = useState(false);

  useEffect(() => {
    const fetchSiteVisits = async () => {
      if (!client.id) return;
      const { data } = await supabase
        .from("weekly_meetings")
        .select("site_visits_actual")
        .eq("client_id", client.id)
        .eq("month", selectedMonth)
        .eq("year", selectedYear);

      if (data) {
        setWeeklyTotalSiteVisits(data.reduce((sum, row) => sum + (row.site_visits_actual || 0), 0));
      }
    };
    fetchSiteVisits();
  }, [client.id, selectedMonth, selectedYear]);

  const totalSiteVisits = client.scope.manualSiteVisits ?? weeklyTotalSiteVisits;
  const totalCostPerSiteVisit =
    totalSiteVisits !== null && totalSiteVisits > 0
      ? metrics.amountSpent / totalSiteVisits
      : null;

  const startEditingSiteVisits = () => {
    setSiteVisitsInput(totalSiteVisits !== null ? String(totalSiteVisits) : "");
    setIsEditingSiteVisits(true);
  };

  const saveSiteVisits = async () => {
    if (!onUpdateScope) return;
    const parsed = siteVisitsInput.trim() === "" ? undefined : Number(siteVisitsInput);
    if (parsed !== undefined && (isNaN(parsed) || parsed < 0)) return;

    setSavingSiteVisits(true);
    try {
      await onUpdateScope({ ...client.scope, manualSiteVisits: parsed });
      setIsEditingSiteVisits(false);
    } finally {
      setSavingSiteVisits(false);
    }
  };

  const positivePercentage = client.scope.positivePercentage ?? null;

  const startEditingPositive = () => {
    setPositiveInput(positivePercentage !== null ? String(positivePercentage) : "");
    setIsEditingPositive(true);
  };

  const savePositive = async () => {
    if (!onUpdateScope) return;
    const parsed = positiveInput.trim() === "" ? undefined : Number(positiveInput);
    if (parsed !== undefined && (isNaN(parsed) || parsed < 0 || parsed > 100)) return;

    setSavingPositive(true);
    try {
      await onUpdateScope({ ...client.scope, positivePercentage: parsed });
      setIsEditingPositive(false);
    } finally {
      setSavingPositive(false);
    }
  };

  // "Days till yesterday" = calendar days elapsed in the selected month, not
  // counting today (today's spend/leads are usually still incomplete).
  const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
  const today = new Date();
  const isFutureMonth = new Date(selectedYear, selectedMonth - 1, 1) > today;
  const isCurrentMonth = selectedYear === today.getFullYear() && selectedMonth === today.getMonth() + 1;
  const daysTillYesterday = isFutureMonth
    ? 0
    : isCurrentMonth
      ? Math.max(0, today.getDate() - 1)
      : daysInMonth;

  // MTD Target = each full-month target prorated to "days till yesterday."
  // Cumulative metrics (Budget, Lead, Site Visits) scale down with days
  // elapsed; rate metrics (CPL, CPSV) are already a per-unit target and don't
  // change with time, so their MTD Target equals the full Target.
  const budgetMTDTarget = client.scope.dailyBudget * daysTillYesterday;
  const leadMTDTarget = daysInMonth > 0 ? (metrics.targetLeads / daysInMonth) * daysTillYesterday : 0;

  // CPL Target = blended Budget Target ÷ Lead Target (no separate "target CPL"
  // field exists on scope — this is the natural derived figure).
  const cplTarget = client.scope.totalScope > 0 && metrics.targetLeads > 0
    ? client.scope.totalScope / metrics.targetLeads
    : null;
  const cplMTDTarget = cplTarget;
  const cplMTD = metrics.totalLeads > 0 ? metrics.totalCPL : null;

  const svTarget = client.scope.siteVisitTarget > 0 ? client.scope.siteVisitTarget : null;
  const svMTDTarget = svTarget !== null && daysInMonth > 0 ? (svTarget / daysInMonth) * daysTillYesterday : null;

  const cpsvTarget = client.scope.costPerSiteVisitTarget > 0 ? client.scope.costPerSiteVisitTarget : null;
  const cpsvMTDTarget = cpsvTarget;

  // Budget Over/Under = MTD Target − Amount Spent.
  // Positive = expected spend was more than actual → Underspent (red).
  // Negative = expected spend was less than actual → Overspent (orange).
  const budgetDifference = budgetMTDTarget - metrics.amountSpent;
  const budgetDiffVariant: Variant = budgetDifference > 0 ? "destructive" : budgetDifference < 0 ? "warning" : "default";
  const budgetDiffLabel = budgetDifference > 0 ? "Underspent" : budgetDifference < 0 ? "Overspent" : "On track";

  // Lead Over/Under = Actual-to-date − MTD Target. Use the same actual figure
  // the "Lead MTD" card shows — metrics.avgDailyLeads is leads ÷ *days with
  // data*, so rescaling it by calendar days elapsed inflates the actual
  // whenever some days have no entries yet.
  const leadDifference = metrics.totalLeads - leadMTDTarget;
  const leadDiffVariant: Variant = leadDifference < 0 ? "destructive" : leadDifference > 0 ? "success" : "default";
  const leadDiffLabel = leadDifference < 0 ? "Under Target" : leadDifference > 0 ? "Over Target" : "On track";

  // CPL MTD is judged directly against CPL MTD Target: at or under target is
  // good (green), over target is bad (red). Lower CPL = cheaper leads.
  const cplMTDVariant: Variant =
    cplMTDTarget === null || cplMTD === null ? "default" : cplMTD <= cplMTDTarget ? "success" : "destructive";
  const cplMTDLabel =
    cplMTDTarget === null || cplMTD === null
      ? "Spend ÷ Leads"
      : cplMTD <= cplMTDTarget
        ? "At or under target"
        : "Over target";

  // Site Visits Over/Under = Actual − MTD Target. More visits than target is good.
  const svDiff = svMTDTarget !== null && totalSiteVisits !== null ? totalSiteVisits - svMTDTarget : null;
  const svDiffVariant: Variant = svDiff === null ? "default" : svDiff > 0 ? "success" : svDiff < 0 ? "destructive" : "default";
  const svDiffLabel = svDiff === null ? "—" : svDiff > 0 ? "Over Target" : svDiff < 0 ? "Under Target" : "On track";

  // CPSV Over/Under = MTD actual CPSV vs MTD Target CPSV. Lower is good (cheaper visits).
  const cpsvDiff = cpsvMTDTarget !== null && totalCostPerSiteVisit !== null ? totalCostPerSiteVisit - cpsvMTDTarget : null;
  const cpsvDiffVariant: Variant = cpsvDiff === null ? "default" : cpsvDiff > 0 ? "destructive" : cpsvDiff < 0 ? "success" : "default";
  const cpsvDiffLabel = cpsvDiff === null ? "—" : cpsvDiff > 0 ? "Over Target" : cpsvDiff < 0 ? "Under Target" : "On track";

  const siteVisitsMTDCard = (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground flex items-center justify-between">
          Site Visits MTD
          {onUpdateScope && !isEditingSiteVisits && (
            <button
              type="button"
              onClick={startEditingSiteVisits}
              className="text-muted-foreground hover:text-foreground"
              aria-label="Edit site visits"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {isEditingSiteVisits ? (
          <div className="flex items-center gap-2">
            <Input
              type="number"
              min={0}
              autoFocus
              value={siteVisitsInput}
              onChange={(e) => setSiteVisitsInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") saveSiteVisits();
                if (e.key === "Escape") setIsEditingSiteVisits(false);
              }}
              className="h-9"
              disabled={savingSiteVisits}
            />
            <Button size="icon" variant="ghost" className="h-9 w-9 shrink-0" onClick={saveSiteVisits} disabled={savingSiteVisits}>
              <Check className="h-4 w-4" />
            </Button>
            <Button size="icon" variant="ghost" className="h-9 w-9 shrink-0" onClick={() => setIsEditingSiteVisits(false)} disabled={savingSiteVisits}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <>
            <div className="text-2xl font-bold text-foreground">{totalSiteVisits ?? "—"}</div>
            <p className="text-xs text-muted-foreground mt-1">
              {client.scope.manualSiteVisits !== undefined ? "Manually entered" : "From weekly meetings"}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );

  const positivePercentageCard = (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground flex items-center justify-between">
          Positive %
          {onUpdateScope && !isEditingPositive && (
            <button
              type="button"
              onClick={startEditingPositive}
              className="text-muted-foreground hover:text-foreground"
              aria-label="Edit positive percentage"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {isEditingPositive ? (
          <div className="flex items-center gap-2">
            <Input
              type="number"
              min={0}
              max={100}
              autoFocus
              value={positiveInput}
              onChange={(e) => setPositiveInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") savePositive();
                if (e.key === "Escape") setIsEditingPositive(false);
              }}
              className="h-9"
              disabled={savingPositive}
            />
            <Button size="icon" variant="ghost" className="h-9 w-9 shrink-0" onClick={savePositive} disabled={savingPositive}>
              <Check className="h-4 w-4" />
            </Button>
            <Button size="icon" variant="ghost" className="h-9 w-9 shrink-0" onClick={() => setIsEditingPositive(false)} disabled={savingPositive}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <>
            <div className="text-2xl font-bold text-foreground">
              {positivePercentage !== null ? `${positivePercentage}%` : "—"}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {positivePercentage !== null ? "Manually entered" : "Not entered yet"}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
      {/* Row 1 — Target */}
      <MetricCard title="Budget Target" value={formatCurrency(client.scope.totalScope)} subtitle="Campaign Budget" />
      <MetricCard
        title="Lead Target"
        value={metrics.targetLeads > 0 ? metrics.targetLeads.toLocaleString() : "—"}
        subtitle={metrics.targetLeads > 0 ? "Google + Meta target" : "No target set"}
      />
      <MetricCard
        title="CPL Target"
        value={cplTarget !== null ? formatCurrency(cplTarget) : "—"}
        subtitle="Budget ÷ Lead Target"
      />
      <MetricCard title="Site Visits Target" value={svTarget ?? "—"} subtitle="Monthly target" />
      <MetricCard
        title="CPSV Target"
        value={cpsvTarget !== null ? formatCurrency(cpsvTarget) : "—"}
        subtitle="Cost per Site Visit target"
      />

      {/* Row 2 — MTD Target (full target prorated to days elapsed) */}
      <MetricCard
        title="Budget MTD Target"
        value={formatCurrency(budgetMTDTarget)}
        subtitle={`${daysTillYesterday} days elapsed`}
      />
      <MetricCard
        title="Lead MTD Target"
        value={metrics.targetLeads > 0 ? Math.round(leadMTDTarget) : "—"}
        subtitle={metrics.targetLeads > 0 ? `${daysTillYesterday} days elapsed` : "No target set"}
      />
      <MetricCard
        title="CPL MTD Target"
        value={cplMTDTarget !== null ? formatCurrency(cplMTDTarget) : "—"}
        subtitle="Same as CPL Target"
      />
      <MetricCard
        title="Site Visits MTD Target"
        value={svMTDTarget !== null ? Math.round(svMTDTarget) : "—"}
        subtitle={svMTDTarget !== null ? `${daysTillYesterday} days elapsed` : "No target set"}
      />
      <MetricCard
        title="CPSV MTD Target"
        value={cpsvMTDTarget !== null ? formatCurrency(cpsvMTDTarget) : "—"}
        subtitle="Same as CPSV Target"
      />

      {/* Row 3 — MTD (actual) */}
      <MetricCard title="Budget MTD" value={formatCurrency(metrics.amountSpent)} subtitle="Amount Spent" />
      <MetricCard title="Lead MTD" value={metrics.totalLeads.toLocaleString()} subtitle="Leads generated" />
      <MetricCard
        title="CPL MTD"
        value={cplMTD !== null ? formatCurrency(cplMTD) : "—"}
        subtitle={cplMTDLabel}
        variant={cplMTDVariant}
      />
      {siteVisitsMTDCard}
      <MetricCard
        title="CPSV MTD"
        value={totalCostPerSiteVisit !== null ? formatCurrency(totalCostPerSiteVisit) : "—"}
        subtitle="Spend ÷ Site Visits"
      />

      {/* Row 4 — Over / Under */}
      <MetricCard
        title="Budget Over / Under"
        value={formatCurrency(Math.abs(budgetDifference))}
        subtitle={`${budgetDiffLabel} · ${daysTillYesterday} days elapsed`}
        variant={budgetDiffVariant}
      />
      <MetricCard
        title="Lead Over / Under"
        value={metrics.targetLeads > 0 ? Math.round(Math.abs(leadDifference)) : "—"}
        subtitle={metrics.targetLeads > 0 ? `${leadDiffLabel} · ${daysTillYesterday} days elapsed` : "No target set"}
        variant={metrics.targetLeads > 0 ? leadDiffVariant : undefined}
      />
      {positivePercentageCard}
      <MetricCard
        title="Site Visits Over / Under"
        value={svDiff !== null ? Math.round(Math.abs(svDiff)) : "—"}
        subtitle={svDiff !== null ? svDiffLabel : "No target set"}
        variant={svDiff !== null ? svDiffVariant : undefined}
      />
      <MetricCard
        title="CPSV Over / Under"
        value={cpsvDiff !== null ? formatCurrency(Math.abs(cpsvDiff)) : "—"}
        subtitle={cpsvDiff !== null ? cpsvDiffLabel : "No target set"}
        variant={cpsvDiff !== null ? cpsvDiffVariant : undefined}
      />
    </div>
  );
};
