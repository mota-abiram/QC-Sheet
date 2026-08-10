import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ClientActivityType } from "@/hooks/useActivityTypes";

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
    Object.values(entries).reduce((sum, byActivity) => sum + (byActivity[activityTypeId] || 0), 0);

  const handleChange = (activityTypeId: string, value: string) => {
    if (!onUpdateMonthly) return;
    onUpdateMonthly(activityTypeId, parseInt(value) || 0);
  };

  if (clientActivityTypes.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Marketing Activities</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground text-center py-8">
            No marketing activities assigned to this client yet.
            <br />
            <span className="text-sm">Go to Client Management to assign activities.</span>
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Marketing Activities</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b">
                <th className="text-left py-2 px-4 font-medium text-muted-foreground min-w-[150px]">
                  Activity
                </th>
                <th className="text-center py-2 px-4 font-medium text-muted-foreground min-w-[80px]">
                  Target
                </th>
                <th className="text-center py-2 px-4 font-medium text-muted-foreground min-w-[120px]">
                  This Month
                </th>
              </tr>
            </thead>
            <tbody>
              {clientActivityTypes.map((cat) => {
                const total = getMonthlyTotal(cat.activityTypeId);
                return (
                  <tr key={cat.id} className="border-b hover:bg-muted/50">
                    <td className="py-3 px-4 font-medium">
                      {cat.activityType?.displayName || "Unknown"}
                    </td>
                    <td className="text-center py-3 px-4 text-muted-foreground">
                      {cat.targetCount}
                    </td>
                    <td className="text-center py-3 px-4">
                      <div className="flex items-center justify-center gap-2">
                        <Input
                          type="number"
                          min="0"
                          value={total}
                          onChange={(e) => handleChange(cat.activityTypeId, e.target.value)}
                          onWheel={(e) => e.currentTarget.blur()}
                          className="w-20 text-center"
                          disabled={!canEdit}
                        />
                        <span
                          className={
                            total >= cat.targetCount
                              ? "text-green-500"
                              : total >= cat.targetCount * 0.7
                                ? "text-amber-500"
                                : "text-red-500"
                          }
                        >
                          /{cat.targetCount}
                        </span>
                      </div>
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
