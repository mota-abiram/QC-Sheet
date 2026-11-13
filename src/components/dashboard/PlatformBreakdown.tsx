import React from "react";
import { Client, CalculatedMetrics } from "@/types/dashboard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency, formatPercent } from "@/utils/calculations";
import { Progress } from "@/components/ui/progress";

interface PlatformBreakdownProps {
  client: Client;
  metrics: CalculatedMetrics;
}

export const PlatformBreakdown = ({ client, metrics }: PlatformBreakdownProps) => {
  const googleSpent = client.dailyPerformance.reduce(
    (sum, day) => sum + day.googleSpend,
    0
  );
  const metaSpent = client.dailyPerformance.reduce(
    (sum, day) => sum + day.metaSpend,
    0
  );

  const googleLeads = client.dailyPerformance.reduce(
    (sum, day) => sum + day.googleLeads,
    0
  );
  const metaLeads = client.dailyPerformance.reduce(
    (sum, day) => sum + day.metaLeads,
    0
  );

  const googlePercentSpent = client.scope.googleBudget > 0
    ? (googleSpent / client.scope.googleBudget) * 100
    : 0;
  const metaPercentSpent = client.scope.metaBudget > 0
    ? (metaSpent / client.scope.metaBudget) * 100
    : 0;

  const actualGoogleCPL = googleLeads > 0 ? googleSpent / googleLeads : 0;
  const actualMetaCPL = metaLeads > 0 ? metaSpent / metaLeads : 0;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      {/* Google Ads Breakdown Card */}
      <Card className="rounded-card border border-hairline bg-white shadow-level1 transition-all duration-200 hover:shadow-level2">
        <CardHeader className="p-6 pb-4 border-b border-hairline/60">
          <CardTitle className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
              <span className="font-display font-bold text-lg text-ink">Google Ads</span>
            </div>
            <span className="badge-info text-xs">
              {client.scope.googleBudgetPercentage}% of Budget
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-6 space-y-5">
          <div>
            <div className="flex justify-between text-xs font-semibold text-neutralx-secondary mb-1.5 uppercase tracking-wider">
              <span>Budget Pacing</span>
              <span className="tnum font-bold text-ink">
                {formatCurrency(googleSpent)} / {formatCurrency(client.scope.googleBudget)}
              </span>
            </div>
            <Progress value={Math.min(googlePercentSpent, 100)} className="h-2 bg-hover" />
            <div className="flex justify-between items-center text-xs text-neutralx-secondary mt-1.5 font-medium">
              <span>{formatPercent(googlePercentSpent)} allocated</span>
              <span className="tnum font-semibold text-ink">
                {googlePercentSpent > 100 ? "Over budget" : `${(100 - googlePercentSpent).toFixed(1)}% remaining`}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 pt-4 border-t border-hairline/60">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-neutralx-secondary">Leads</p>
              <p className="text-xl font-extrabold font-display text-ink mt-0.5 tnum">{googleLeads}</p>
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-neutralx-secondary">Target CPL</p>
              <p className="text-base font-bold font-display text-neutralx-secondary mt-0.5 tnum">
                {formatCurrency(client.scope.googleCPL)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-neutralx-secondary">Actual CPL</p>
              <p className="text-base font-bold font-display text-gold-deep dark:text-[#FEEA59] mt-0.5 tnum">
                {formatCurrency(actualGoogleCPL)}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Meta Ads Breakdown Card */}
      <Card className="rounded-card border border-hairline bg-white shadow-level1 transition-all duration-200 hover:shadow-level2 dark:bg-[#17161D] dark:border-[#2D2B35]">
        <CardHeader className="p-6 pb-4 border-b border-hairline/60 dark:border-[#2D2B35]/60">
          <CardTitle className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#0866FF]" />
              <span className="font-display font-bold text-lg text-ink dark:text-[#F5F4F0]">Meta Ads</span>
            </div>
            <span className="badge-info text-xs">
              {client.scope.metaBudgetPercentage}% of Budget
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-6 space-y-5">
          <div>
            <div className="flex justify-between text-xs font-semibold text-neutralx-secondary dark:text-[#9E9CA7] mb-1.5 uppercase tracking-wider">
              <span>Budget Pacing</span>
              <span className="tnum font-bold text-ink dark:text-[#F5F4F0]">
                {formatCurrency(metaSpent)} / {formatCurrency(client.scope.metaBudget)}
              </span>
            </div>
            <Progress value={Math.min(metaPercentSpent, 100)} className="h-2 bg-hover dark:bg-[#222028]" />
            <div className="flex justify-between items-center text-xs text-neutralx-secondary dark:text-[#9E9CA7] mt-1.5 font-medium">
              <span>{formatPercent(metaPercentSpent)} allocated</span>
              <span className="tnum font-semibold text-ink dark:text-[#F5F4F0]">
                {metaPercentSpent > 100 ? "Over budget" : `${(100 - metaPercentSpent).toFixed(1)}% remaining`}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 pt-4 border-t border-hairline/60 dark:border-[#2D2B35]/60">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-neutralx-secondary dark:text-[#9E9CA7]">Leads</p>
              <p className="text-xl font-extrabold font-display text-ink dark:text-[#F5F4F0] mt-0.5 tnum">{metaLeads}</p>
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-neutralx-secondary dark:text-[#9E9CA7]">Target CPL</p>
              <p className="text-base font-bold font-display text-neutralx-secondary dark:text-[#9E9CA7] mt-0.5 tnum">
                {formatCurrency(client.scope.metaCPL)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-neutralx-secondary dark:text-[#9E9CA7]">Actual CPL</p>
              <p className="text-base font-bold font-display text-gold-deep dark:text-[#FEEA59] mt-0.5 tnum">
                {formatCurrency(actualMetaCPL)}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
