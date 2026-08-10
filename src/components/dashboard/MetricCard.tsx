import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

interface MetricCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  progress?: number;
  variant?: "default" | "success" | "warning" | "destructive" | "brand-green" | "brand-blue" | "brand-orange" | "brand-purple";
  className?: string;
}

export const MetricCard = ({
  title,
  value,
  subtitle,
  progress,
  variant = "default",
  className,
}: MetricCardProps) => {
  const variantClasses = {
    default: "border-l-border bg-card",
    success: "border-l-success bg-success/5",
    warning: "border-l-warning bg-warning/5",
    destructive: "border-l-destructive bg-destructive/5",
    "brand-green": "border-l-brand-green bg-brand-green/5",
    "brand-blue": "border-l-brand-blue bg-brand-blue/5",
    "brand-orange": "border-l-brand-orange bg-brand-orange/5",
    "brand-purple": "border-l-brand-purple bg-brand-purple/5",
  };

  const valueClasses = {
    default: "text-foreground",
    success: "text-success",
    warning: "text-warning",
    destructive: "text-destructive",
    "brand-green": "text-brand-green",
    "brand-blue": "text-brand-blue",
    "brand-orange": "text-brand-orange",
    "brand-purple": "text-brand-purple",
  };

  return (
    <Card
      className={cn(
        "border-l-4 transition-all duration-200 hover:shadow-md hover:-translate-y-0.5",
        variantClasses[variant],
        className
      )}
    >
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className={cn("text-2xl font-bold tracking-tight", valueClasses[variant])}>
          {value}
        </div>
        {subtitle && (
          <p className="text-xs text-muted-foreground mt-1">{subtitle}</p>
        )}
        {progress !== undefined && (
          <Progress value={progress} className="mt-3" />
        )}
      </CardContent>
    </Card>
  );
};
