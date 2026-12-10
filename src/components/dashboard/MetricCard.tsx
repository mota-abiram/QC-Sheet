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
    default: "",
    success: "border-success/40",
    warning: "border-warning/40",
    destructive: "border-destructive/40",
    "brand-green": "border-brand-green/40",
    "brand-blue": "border-brand-blue/40",
    "brand-orange": "border-brand-orange/40",
    "brand-purple": "border-brand-purple/40",
  };

  // Glowing status dot (replaces the old colored left stripe)
  const dotClasses = {
    default: "bg-foreground/20",
    success: "bg-success shadow-[0_0_10px_hsl(var(--success))]",
    warning: "bg-warning shadow-[0_0_10px_hsl(var(--warning))]",
    destructive: "bg-destructive shadow-[0_0_10px_hsl(var(--destructive))]",
    "brand-green": "bg-brand-green shadow-[0_0_10px_hsl(var(--brand-green))]",
    "brand-blue": "bg-brand-blue shadow-[0_0_10px_hsl(var(--brand-blue))]",
    "brand-orange": "bg-brand-orange shadow-[0_0_10px_hsl(var(--brand-orange))]",
    "brand-purple": "bg-brand-purple shadow-[0_0_10px_hsl(var(--brand-purple))]",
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
    // .tile-3d wrapper = steady hover target; the Card inside tilts and lifts.
    <div className="tile-3d h-full">
    <Card
      className={cn(
        "h-full bg-gradient-to-b from-card to-[hsl(45_40%_97%)] shadow-md",
        variantClasses[variant],
        className
      )}
    >
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {title}
          </CardTitle>
          <span aria-hidden="true" className={cn("h-2.5 w-2.5 shrink-0 rounded-full", dotClasses[variant])} />
        </div>
      </CardHeader>
      <CardContent>
        <div className={cn("font-display text-2xl font-bold tracking-tight tabular-nums", valueClasses[variant])}>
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
    </div>
  );
};
