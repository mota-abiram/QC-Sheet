import { Client, CalculatedMetrics } from "@/types/dashboard";
import { MetricCard } from "./MetricCard";
import { formatCurrency, formatPercent } from "@/utils/calculations";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

interface MetricsOverviewProps {
  client: Client;
  metrics: CalculatedMetrics;
  selectedMonth: number;
  selectedYear: number;
}

export const MetricsOverview = ({ client, metrics, selectedMonth, selectedYear }: MetricsOverviewProps) => {
  const [totalSiteVisits, setTotalSiteVisits] = useState<number | null>(null);
  const [totalCostPerSiteVisit, setTotalCostPerSiteVisit] = useState<number | null>(null);

  useEffect(() => {
    const fetchSiteVisits = async () => {
      if (!client.id) return;
      const { data } = await supabase
        .from("weekly_meetings")
        .select("site_visits_actual, cost_per_site_visit_actual")
        .eq("client_id", client.id)
        .eq("month", selectedMonth)
        .eq("year", selectedYear);

      if (data) {
        const totalSV = data.reduce((sum, row) => sum + (row.site_visits_actual || 0), 0);
        setTotalSiteVisits(totalSV);

        // Calculate cost per site visit: total spend / total site visits
        const totalSpend = metrics.amountSpent;
        if (totalSV > 0 && totalSpend > 0) {
          setTotalCostPerSiteVisit(totalSpend / totalSV);
        } else {
          setTotalCostPerSiteVisit(null);
        }
      }
    };
    fetchSiteVisits();
  }, [client.id, selectedMonth, selectedYear, metrics.amountSpent]);

  // Positive = OVER budget (bad, red), Negative = UNDER budget (yellow now, not green)
  const getOverUnderVariant = (value: number) => {
    if (value > client.scope.dailyBudget * 2) return "destructive";
    if (value > 0) return "destructive"; // Over budget = red
    return "warning"; // Under budget = yellow
  };

  // % Spent: < 90% under (yellow), 90-105% on target (green), > 105% over (red)
  const getSpendVariant = (percent: number) => {
    if (percent < 90) return "warning";
    if (percent <= 105) return "success";
    return "destructive";
  };

  const isPerfOnly = client.clientType === 'performance';

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
      <MetricCard
        title="Total Scope"
        value={formatCurrency(client.scope.totalScope)}
        subtitle="Campaign Budget"
      />
      <MetricCard
        title="Daily Budget"
        value={formatCurrency(client.scope.dailyBudget)}
        subtitle="Per Day Target"
      />
      <MetricCard
        title="Amount Spent (MTD)"
        value={formatCurrency(metrics.amountSpent)}
        subtitle={`${Math.min(client.dailyPerformance.length, new Date().getDate())} days`}
        progress={metrics.percentSpent}
        variant={getSpendVariant(metrics.percentSpent)}
      />
      <MetricCard
        title="Amount Left"
        value={formatCurrency(metrics.amountLeft)}
        subtitle={formatPercent(metrics.percentLeft) + " remaining"}
      />
      <MetricCard
        title="% Spent MTD"
        value={formatPercent(metrics.percentSpent)}
        subtitle="of total scope"
        variant={getSpendVariant(metrics.percentSpent)}
      />
      <MetricCard
        title="Over / Under Spent"
        value={formatCurrency(Math.abs(metrics.overUnderSpent))}
        subtitle={metrics.overUnderSpent > 0 ? "Over budget" : "Under budget"}
        variant={getOverUnderVariant(metrics.overUnderSpent)}
      />
      {!isPerfOnly && (
        <>
          <MetricCard
            title="Total Site Visits (MTD)"
            value={totalSiteVisits !== null ? totalSiteVisits.toLocaleString() : "—"}
            subtitle={client.scope.siteVisitTarget > 0 ? `Target: ${client.scope.siteVisitTarget}` : "No target set"}
          />
          <MetricCard
            title="Cost per Site Visit"
            value={totalCostPerSiteVisit !== null ? formatCurrency(totalCostPerSiteVisit) : "—"}
            subtitle={client.scope.costPerSiteVisitTarget > 0 ? `Target: ${formatCurrency(client.scope.costPerSiteVisitTarget)}` : "Spend ÷ Site Visits"}
          />
        </>
      )}
      <MetricCard
        title="Projected Spend"
        value={formatCurrency(metrics.projectedSpend)}
        subtitle={`${metrics.projectedLeads} projected leads`}
      />
      <MetricCard
        title="Projected % Month End"
        value={formatPercent(metrics.projectedPercentMonthEnd)}
        subtitle="Based on current trend"
        variant={getSpendVariant(metrics.projectedPercentMonthEnd)}
      />
    </div>
  );
};

