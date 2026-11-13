import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ClientActivityType } from "@/hooks/useActivityTypes";
import { cn } from "@/lib/utils";

interface DynamicMarketingActivitiesProps {
  clientActivityTypes: ClientActivityType[];
  entries: Record<string, Record<string, number>>;
  onUpdateMonthly?: (activityTypeId: string, count: number) => void;
  canEdit?: boolean;
}

export const DynamicMarketingActivities = ({
  clientActivityTypes,
  entries,
  onUpdateMonthly,
  canEdit = true,
}: DynamicMarketingActivitiesProps) => {
  const getMonthlyTotal = (activityTypeId: string) =>
    Object.values(entries || {}).reduce((sum, byActivity) => sum + ((byActivity && byActivity[activityTypeId]) || 0), 0);

  const handleChange = (activityTypeId: string, value: string) => {
    if (!onUpdateMonthly) return;
    onUpdateMonthly(activityTypeId, parseInt(value) || 0);
  };

  if (clientActivityTypes.length === 0) {
    return (
      <Card className="rounded-card border border-hairline bg-white shadow-level1">
        <CardHeader className="p-6 pb-2">
          <CardTitle className="text-base font-bold font-display text-ink">Marketing Activities</CardTitle>
        </CardHeader>
        <CardContent className="p-6">
          <p className="text-neutralx-secondary text-center py-8 text-sm">
            No marketing activities assigned to this client yet.
            <br />
            <span className="text-xs text-neutralx-muted">Go to Client Management or Activities to assign deliverables.</span>
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="rounded-card border border-hairline bg-white shadow-level1 overflow-hidden">
      <CardHeader className="p-6 pb-4 border-b border-hairline/60">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-gold" />
          <CardTitle className="text-base font-bold font-display text-ink">Marketing Deliverables Scope</CardTitle>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto scroll-x">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-hairline bg-white">
                <th className="th-brand min-w-[180px]">Activity Type</th>
                <th className="th-brand text-center min-w-[90px]">Target</th>
                <th className="th-brand text-center min-w-[140px]">Production (This Month)</th>
                <th className="th-brand text-right min-w-[100px]">Status</th>
              </tr>
            </thead>
            <tbody>
              {clientActivityTypes.map((cat) => {
                const total = getMonthlyTotal(cat.activityTypeId);
                const pct = cat.targetCount > 0 ? (total / cat.targetCount) * 100 : 0;
                const statusBadge =
                  pct >= 100
                    ? "badge-success"
                    : pct >= 70
                    ? "badge-gold"
                    : "badge-danger";
                const statusLabel =
                  pct >= 100
                    ? "Completed"
                    : pct >= 70
                    ? "In Progress"
                    : "Behind";

                return (
                  <tr key={cat.id} className="row-brand">
                    <td className="td-brand font-semibold text-ink">
                      {cat.activityType?.displayName || "Unknown"}
                    </td>
                    <td className="td-brand text-center text-neutralx-secondary font-bold">
                      {cat.targetCount}
                    </td>
                    <td className="td-brand text-center">
                      <div className="flex items-center justify-center gap-2">
                        <Input
                          type="number"
                          min="0"
                          value={total}
                          onChange={(e) => handleChange(cat.activityTypeId, e.target.value)}
                          onWheel={(e) => e.currentTarget.blur()}
                          className="w-18 h-8 text-center text-xs font-bold rounded-lg"
                          disabled={!canEdit}
                        />
                        <span className="text-xs text-neutralx-secondary font-medium">
                          / {cat.targetCount}
                        </span>
                      </div>
                    </td>
                    <td className="td-brand text-right">
                      <span className={cn("text-[11px] font-bold", statusBadge)}>
                        {statusLabel} ({pct.toFixed(0)}%)
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
};
