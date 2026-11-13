import React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

interface MetricCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  progress?: number;
  variant?: "default" | "success" | "warning" | "destructive" | "gold" | "brand-green" | "brand-blue" | "brand-orange" | "brand-purple";
  className?: string;
  icon?: React.ReactNode;
}

export const MetricCard = ({
  title,
  value,
  subtitle,
  progress,
  variant = "default",
  className,
  icon,
}: MetricCardProps) => {
  const badgeClasses = {
    default: "bg-hover text-neutralx-secondary border-hairline dark:bg-[#222028] dark:text-[#9E9CA7] dark:border-[#2D2B35]",
    success: "bg-success-tint text-success border-success/20 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30",
    warning: "bg-warning-tint text-warning border-warning/20 dark:bg-amber-500/15 dark:text-amber-400 dark:border-amber-500/30",
    destructive: "bg-danger-tint text-danger border-danger/20 dark:bg-rose-500/15 dark:text-rose-400 dark:border-rose-500/30",
    gold: "bg-gold-tint text-gold-deep border-gold/30 dark:bg-gold/15 dark:text-[#FEEA59] dark:border-gold/35",
    "brand-green": "bg-success-tint text-success border-success/20 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30",
    "brand-blue": "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/40",
    "brand-orange": "bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800/40",
    "brand-purple": "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800/40",
  };

  const valueClasses = {
    default: "text-ink dark:text-[#F5F4F0]",
    success: "text-success dark:text-emerald-400",
    warning: "text-warning dark:text-amber-400",
    destructive: "text-danger dark:text-rose-400",
    gold: "text-gold-deep dark:text-[#FEEA59]",
    "brand-green": "text-success dark:text-emerald-400",
    "brand-blue": "text-blue-700 dark:text-blue-400",
    "brand-orange": "text-orange-700 dark:text-orange-400",
    "brand-purple": "text-purple-700 dark:text-purple-400",
  };

  return (
    <Card
      className={cn(
        "rounded-card border border-hairline bg-white shadow-level1 transition-all duration-200 hover:shadow-level2 hover:-translate-y-0.5 dark:bg-[#17161D] dark:border-[#2D2B35]",
        className
      )}
    >
      <CardContent className="p-5 flex flex-col justify-between h-full">
        <div>
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-neutralx-secondary dark:text-[#9E9CA7]">
              {title}
            </span>
            {icon && (
              <div className="w-7 h-7 rounded-full bg-hover dark:bg-[#222028] flex items-center justify-center text-ink dark:text-gold shrink-0">
                {icon}
              </div>
            )}
          </div>
          <div className={cn("text-2xl sm:text-3xl font-extrabold tracking-tight font-display tnum", valueClasses[variant])}>
            {value}
          </div>
        </div>

        {(subtitle || progress !== undefined) && (
          <div className="mt-3 pt-2.5 border-t border-hairline/60 dark:border-[#2D2B35]/60">
            {subtitle && (
              <p className="text-xs text-neutralx-secondary dark:text-[#9E9CA7] font-medium leading-relaxed">
                {subtitle}
              </p>
            )}
            {progress !== undefined && (
              <div className="mt-2.5">
                <Progress value={progress} className="h-1.5 bg-hover dark:bg-[#222028]" />
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
};
