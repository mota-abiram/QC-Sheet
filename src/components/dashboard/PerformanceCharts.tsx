import { DailyPerformance } from "@/types/dashboard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { chartTooltipStyle, chartLegendStyle } from "./chart-tooltip";
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";

interface PerformanceChartsProps {
  dailyPerformance: DailyPerformance[];
  googleBudget: number;
  metaBudget: number;
  daysInMonth: number;
  selectedMonth: number;
  selectedYear: number;
}

export const PerformanceCharts = ({
  dailyPerformance,
  googleBudget,
  metaBudget,
  daysInMonth,
  selectedMonth,
  selectedYear,
}: PerformanceChartsProps) => {
  // Get today's date to determine cutoff for actual vs predicted
  const today = new Date();
  const isCurrentMonth = today.getMonth() + 1 === selectedMonth && today.getFullYear() === selectedYear;
  const currentDay = isCurrentMonth ? today.getDate() : daysInMonth;
  
  // Calculate average daily values from actual data
  const daysElapsed = dailyPerformance.length;
  const totalGoogleSpend = dailyPerformance.reduce((sum, day) => sum + day.googleSpend, 0);
  const totalMetaSpend = dailyPerformance.reduce((sum, day) => sum + day.metaSpend, 0);
  const totalGoogleLeads = dailyPerformance.reduce((sum, day) => sum + day.googleLeads, 0);
  const totalMetaLeads = dailyPerformance.reduce((sum, day) => sum + day.metaLeads, 0);
  
  const avgGoogleSpend = daysElapsed > 0 ? totalGoogleSpend / daysElapsed : 0;
  const avgMetaSpend = daysElapsed > 0 ? totalMetaSpend / daysElapsed : 0;
  const avgGoogleLeads = daysElapsed > 0 ? totalGoogleLeads / daysElapsed : 0;
  const avgMetaLeads = daysElapsed > 0 ? totalMetaLeads / daysElapsed : 0;

  // Create a map of existing performance data by date
  const performanceMap = new Map(
    dailyPerformance.map((day) => [day.date, day])
  );

  // Generate chart data only up to current day (actual) + predicted for rest
  const chartData = [];
  
  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const displayDate = new Date(selectedYear, selectedMonth - 1, day).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
    
    const existingData = performanceMap.get(dateStr);
    const isActual = day <= currentDay && existingData;
    const isPredicted = day > currentDay;
    
    if (isActual) {
      // Actual data
      chartData.push({
        date: displayDate,
        day,
        googleSpend: existingData.googleSpend,
        metaSpend: existingData.metaSpend,
        googleLeads: existingData.googleLeads,
        metaLeads: existingData.metaLeads,
        totalSpend: existingData.googleSpend + existingData.metaSpend,
        isActual: true,
        isPredicted: false,
        // For predicted line continuity, add predicted values on last actual day
        predictedGoogleSpend: day === currentDay ? existingData.googleSpend : undefined,
        predictedMetaSpend: day === currentDay ? existingData.metaSpend : undefined,
        predictedGoogleLeads: day === currentDay ? existingData.googleLeads : undefined,
        predictedMetaLeads: day === currentDay ? existingData.metaLeads : undefined,
      });
    } else if (isPredicted) {
      // Predicted data (future days)
      chartData.push({
        date: displayDate,
        day,
        googleSpend: undefined,
        metaSpend: undefined,
        googleLeads: undefined,
        metaLeads: undefined,
        totalSpend: undefined,
        isActual: false,
        isPredicted: true,
        predictedGoogleSpend: avgGoogleSpend,
        predictedMetaSpend: avgMetaSpend,
        predictedGoogleLeads: Math.round(avgGoogleLeads),
        predictedMetaLeads: Math.round(avgMetaLeads),
      });
    }
  }

  const budgetData = [
    { name: "Google Ads", value: googleBudget, color: "hsl(var(--chart-1))" },
    { name: "Meta Ads", value: metaBudget, color: "hsl(var(--chart-2))" },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <Card className="transition-shadow duration-200 hover:shadow-md">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            Daily Spend Trend
            <span className="text-xs font-normal text-muted-foreground">
              (Solid: Actual, Dotted: Predicted)
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
              <XAxis dataKey="date" className="text-xs" />
              <YAxis className="text-xs" />
              <Tooltip
                contentStyle={chartTooltipStyle}
                formatter={(value: number, name: string) => {
                  if (value === undefined) return ['-', name];
                  return [`₹${value.toLocaleString()}`, name];
                }}
              />
              <Legend wrapperStyle={chartLegendStyle} />
              {/* Actual spend lines */}
              <Line
                type="monotone"
                dataKey="googleSpend"
                stroke="hsl(var(--chart-1))"
                name="Google Spend"
                strokeWidth={2}
                dot={{ r: 3 }}
                connectNulls={false}
              />
              <Line
                type="monotone"
                dataKey="metaSpend"
                stroke="hsl(var(--chart-2))"
                name="Meta Spend"
                strokeWidth={2}
                dot={{ r: 3 }}
                connectNulls={false}
              />
              {/* Predicted spend lines (dotted) */}
              <Line
                type="monotone"
                dataKey="predictedGoogleSpend"
                stroke="hsl(var(--chart-1))"
                name="Google (Predicted)"
                strokeWidth={2}
                strokeDasharray="5 5"
                dot={false}
                connectNulls={true}
              />
              <Line
                type="monotone"
                dataKey="predictedMetaSpend"
                stroke="hsl(var(--chart-2))"
                name="Meta (Predicted)"
                strokeWidth={2}
                strokeDasharray="5 5"
                dot={false}
                connectNulls={true}
              />
            </LineChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Card className="transition-shadow duration-200 hover:shadow-md">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            Leads Per Day
            <span className="text-xs font-normal text-muted-foreground">
              (Solid: Actual, Faded: Predicted)
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
              <XAxis dataKey="date" className="text-xs" />
              <YAxis className="text-xs" />
              <Tooltip
                contentStyle={chartTooltipStyle}
                formatter={(value: number, name: string) => [
                  value !== undefined ? `${value} leads` : "—",
                  name,
                ]}
              />
              <Legend wrapperStyle={chartLegendStyle} />
              {/* Actual leads */}
              <Bar dataKey="googleLeads" fill="hsl(var(--chart-1))" name="Google Leads" radius={[4, 4, 0, 0]} />
              <Bar dataKey="metaLeads" fill="hsl(var(--chart-2))" name="Meta Leads" radius={[4, 4, 0, 0]} />
              {/* Predicted leads (with opacity) */}
              <Bar dataKey="predictedGoogleLeads" fill="hsl(var(--chart-1) / 0.4)" name="Google (Predicted)" radius={[4, 4, 0, 0]} />
              <Bar dataKey="predictedMetaLeads" fill="hsl(var(--chart-2) / 0.4)" name="Meta (Predicted)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Card className="lg:col-span-2 transition-shadow duration-200 hover:shadow-md">
        <CardHeader>
          <CardTitle>Budget Allocation</CardTitle>
        </CardHeader>
        <CardContent className="flex justify-center">
          <ResponsiveContainer width="100%" height={300}>
            <PieChart>
              <Pie
                data={budgetData}
                cx="50%"
                cy="50%"
                labelLine={false}
                label={({ name, percent }) =>
                  `${name}: ${typeof percent === "number" && !isNaN(percent) ? (percent * 100).toFixed(0) : 0}%`
                }
                outerRadius={100}
                fill="hsl(var(--muted))"
                dataKey="value"
              >
                {budgetData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={chartTooltipStyle}
                formatter={(value: number, name: string) => [
                  `₹${Number(value).toLocaleString("en-IN")}`,
                  name,
                ]}
              />
              <Legend wrapperStyle={chartLegendStyle} />
            </PieChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
    </div>
  );
};
