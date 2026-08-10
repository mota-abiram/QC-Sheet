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

  const googlePercentSpent = (googleSpent / client.scope.googleBudget) * 100;
  const metaPercentSpent = (metaSpent / client.scope.metaBudget) * 100;

  const actualGoogleCPL = googleLeads > 0 ? googleSpent / googleLeads : 0;
  const actualMetaCPL = metaLeads > 0 ? metaSpent / metaLeads : 0;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <Card className="border-l-4 border-l-brand-blue transition-shadow duration-200 hover:shadow-md">
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <span>Google Ads</span>
            <span className="text-sm font-normal text-muted-foreground">
              {client.scope.googleBudgetPercentage}% of budget
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <div className="flex justify-between text-sm mb-2">
              <span className="text-muted-foreground">Budget</span>
              <span className="font-semibold">
                {formatCurrency(client.scope.googleBudget)}
              </span>
            </div>
            <div className="flex justify-between text-sm mb-2">
              <span className="text-muted-foreground">Spent</span>
              <span className="font-semibold">
                {formatCurrency(googleSpent)}
              </span>
            </div>
            <Progress value={googlePercentSpent} className="h-2" />
            <p className="text-xs text-muted-foreground mt-1">
              {formatPercent(googlePercentSpent)} used
            </p>
          </div>
          <div className="grid grid-cols-3 gap-4 pt-2 border-t">
            <div>
              <p className="text-xs text-muted-foreground">Leads</p>
              <p className="text-xl font-bold">{googleLeads}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Target CPL</p>
              <p className="text-lg font-semibold">
                {formatCurrency(client.scope.googleCPL)}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Actual CPL</p>
              <p className="text-lg font-semibold">
                {formatCurrency(actualGoogleCPL)}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="border-l-4 border-l-brand-purple transition-shadow duration-200 hover:shadow-md">
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <span>Meta Ads</span>
            <span className="text-sm font-normal text-muted-foreground">
              {client.scope.metaBudgetPercentage}% of budget
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <div className="flex justify-between text-sm mb-2">
              <span className="text-muted-foreground">Budget</span>
              <span className="font-semibold">
                {formatCurrency(client.scope.metaBudget)}
              </span>
            </div>
            <div className="flex justify-between text-sm mb-2">
              <span className="text-muted-foreground">Spent</span>
              <span className="font-semibold">
                {formatCurrency(metaSpent)}
              </span>
            </div>
            <Progress value={metaPercentSpent} className="h-2" />
            <p className="text-xs text-muted-foreground mt-1">
              {formatPercent(metaPercentSpent)} used
            </p>
          </div>
          <div className="grid grid-cols-3 gap-4 pt-2 border-t">
            <div>
              <p className="text-xs text-muted-foreground">Leads</p>
              <p className="text-xl font-bold">{metaLeads}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Target CPL</p>
              <p className="text-lg font-semibold">
                {formatCurrency(client.scope.metaCPL)}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Actual CPL</p>
              <p className="text-lg font-semibold">
                {formatCurrency(actualMetaCPL)}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
