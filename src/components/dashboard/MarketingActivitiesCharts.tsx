import { MarketingActivity, EnabledActivities } from "@/types/dashboard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";

interface MarketingActivitiesChartsProps {
  activities: Record<string, MarketingActivity>;
  enabledActivities?: EnabledActivities;
}

export const MarketingActivitiesCharts = ({
  activities,
  enabledActivities,
}: MarketingActivitiesChartsProps) => {
  const activityLabels: Record<keyof MarketingActivity, string> = {
    fbInsta: "FB & Instagram",
    linkedinBlogs: "LinkedIn & Blogs",
    whatsappBlast: "WhatsApp Blast",
    emailMarketing: "Email Marketing",
    website: "Website",
    youtube: "YouTube",
    adroll: "Adroll",
  };

  const colors = [
    "hsl(var(--chart-1))",
    "hsl(var(--chart-2))",
    "hsl(var(--chart-3))",
    "hsl(var(--chart-4))",
    "hsl(var(--chart-5))",
  ];

  const chartData = Object.entries(activities)
    .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
    .map(([date, activity]) => ({
      date: new Date(date).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      }),
      ...activity,
    }));

  const enabledActivityKeys = Object.keys(activityLabels).filter((key) => {
    const activityKey = key as keyof EnabledActivities;
    return !enabledActivities || enabledActivities[activityKey];
  }) as (keyof MarketingActivity)[];

  // Calculate totals for pie chart data
  const totalsByActivity = enabledActivityKeys.map((key, index) => ({
    name: activityLabels[key],
    value: Object.values(activities).reduce(
      (sum, day) => sum + (day[key] || 0),
      0
    ),
    color: colors[index % colors.length],
  })).filter(item => item.value > 0);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Daily Activities Trend</CardTitle>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={400}>
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
              <XAxis dataKey="date" className="text-xs" />
              <YAxis className="text-xs" />
              <Tooltip
                contentStyle={{
                  backgroundColor: "hsl(var(--card))",
                  border: "1px solid hsl(var(--border))",
                  borderRadius: "var(--radius)",
                }}
              />
              <Legend />
              {enabledActivityKeys.map((key, index) => (
                <Line
                  key={key}
                  type="monotone"
                  dataKey={key}
                  stroke={colors[index % colors.length]}
                  name={activityLabels[key]}
                  strokeWidth={2}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Activities Comparison</CardTitle>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={400}>
            <BarChart data={totalsByActivity}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
              <XAxis dataKey="name" className="text-xs" />
              <YAxis className="text-xs" />
              <Tooltip
                contentStyle={{
                  backgroundColor: "hsl(var(--card))",
                  border: "1px solid hsl(var(--border))",
                  borderRadius: "var(--radius)",
                }}
              />
              <Bar dataKey="value" name="Total Activities">
                {totalsByActivity.map((entry, index) => (
                  <Bar key={`bar-${index}`} dataKey="value" fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
    </div>
  );
};
