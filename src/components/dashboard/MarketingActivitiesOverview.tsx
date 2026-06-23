import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MarketingActivity, ContentTargets, EnabledActivities } from "@/types/dashboard";

interface MarketingActivitiesOverviewProps {
  activities: Record<string, MarketingActivity>;
  contentTargets: ContentTargets;
  enabledActivities?: EnabledActivities;
}

export const MarketingActivitiesOverview = ({
  activities,
  contentTargets,
  enabledActivities,
}: MarketingActivitiesOverviewProps) => {
  const activityLabels: Record<keyof MarketingActivity, string> = {
    fbInsta: "FB & Instagram",
    linkedinBlogs: "LinkedIn & Blogs",
    whatsappBlast: "WhatsApp Blast",
    emailMarketing: "Email Marketing",
    website: "Website Updates",
    youtube: "YouTube",
    adroll: "Adroll",
  };

  const calculateTotals = () => {
    const totals: Record<string, { actual: number; target: number }> = {};
    
    Object.keys(activityLabels).forEach((key) => {
      const activityKey = key as keyof MarketingActivity;
      if (enabledActivities && !enabledActivities[activityKey]) return;
      
      const actual = Object.values(activities).reduce(
        (sum, day) => sum + (day[activityKey] || 0),
        0
      );
      const target = contentTargets[activityKey] || 0;
      totals[activityKey] = { actual, target };
    });
    
    return totals;
  };

  const totals = calculateTotals();

  const getVariant = (actual: number, target: number) => {
    if (target === 0) return "default";
    const percentage = (actual / target) * 100;
    if (percentage >= 100) return "success";
    if (percentage >= 80) return "warning";
    return "destructive";
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
      {Object.entries(totals).map(([key, { actual, target }]) => {
        const activityKey = key as keyof MarketingActivity;
        const variant = getVariant(actual, target);
        const percentage = target > 0 ? ((actual / target) * 100).toFixed(0) : "0";
        
        return (
          <Card
            key={key}
            className={
              variant === "success"
                ? "border-success/20 bg-success/5"
                : variant === "warning"
                ? "border-warning/20 bg-warning/5"
                : variant === "destructive"
                ? "border-destructive/20 bg-destructive/5"
                : "border-border"
            }
          >
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {activityLabels[activityKey]}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {actual} / {target}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {percentage}% Complete
              </p>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
};
