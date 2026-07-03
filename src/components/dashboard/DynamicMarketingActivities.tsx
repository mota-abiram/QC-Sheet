import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ClientActivityType } from "@/hooks/useActivityTypes";

interface DynamicMarketingActivitiesProps {
  clientActivityTypes: ClientActivityType[];
  entries: Record<string, Record<string, number>>;
  dates: string[];
  onUpdate?: (date: string, activityTypeId: string, count: number) => void;
  canEdit?: boolean;
}

export const DynamicMarketingActivities = ({
  clientActivityTypes,
  entries,
  dates,
  onUpdate,
  canEdit = true,
}: DynamicMarketingActivitiesProps) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Filter dates to only show up to today
  const filteredDates = dates.filter(dateStr => {
    const date = new Date(dateStr);
    date.setHours(0, 0, 0, 0);
    return date <= today;
  });

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  };

  const handleChange = (date: string, activityTypeId: string, value: string) => {
    if (!onUpdate) return;
    onUpdate(date, activityTypeId, parseInt(value) || 0);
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
                {filteredDates.map((date) => (
                  <th
                    key={date}
                    className="text-center py-2 px-4 font-medium text-muted-foreground min-w-[100px]"
                  >
                    {formatDate(date)}
                  </th>
                ))}
                <th className="text-center py-2 px-4 font-medium text-muted-foreground min-w-[80px]">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {clientActivityTypes.map((cat) => {
                const total = filteredDates.reduce((sum, date) => {
                  return sum + (entries[date]?.[cat.activityTypeId] || 0);
                }, 0);

                return (
                  <tr key={cat.id} className="border-b hover:bg-muted/50">
                    <td className="py-3 px-4 font-medium">
                      {cat.activityType?.displayName || "Unknown"}
                    </td>
                    <td className="text-center py-3 px-4 text-muted-foreground">
                      {cat.targetCount}
                    </td>
                    {filteredDates.map((date) => {
                      const count = entries[date]?.[cat.activityTypeId] || 0;
                      return (
                        <td key={date} className="text-center py-3 px-4">
                          <Input
                            type="number"
                            min="0"
                            value={count}
                            onChange={(e) =>
                              handleChange(date, cat.activityTypeId, e.target.value)
                            }
                            onWheel={(e) => e.currentTarget.blur()}
                            className="w-16 mx-auto text-center"
                            disabled={!canEdit}
                          />
                        </td>
                      );
                    })}
                    <td className="text-center py-3 px-4 font-bold">
                      <span
                        className={
                          total >= cat.targetCount
                            ? "text-green-500"
                            : total >= cat.targetCount * 0.7
                              ? "text-amber-500"
                              : "text-red-500"
                        }
                      >
                        {total}
                      </span>
                      <span className="text-muted-foreground">/{cat.targetCount}</span>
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
