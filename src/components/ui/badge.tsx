import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-badge font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-gold focus:ring-offset-2 select-none",
  {
    variants: {
      variant: {
        default: "border-transparent bg-gold text-[#111013] font-bold dark:text-[#111013]",
        secondary: "border-hairline bg-hover text-ink dark:border-[#2D2B35] dark:bg-[#222028] dark:text-[#F5F4F0]",
        destructive: "border-danger/20 bg-danger-tint text-danger dark:bg-rose-500/15 dark:text-rose-400 dark:border-rose-500/30",
        success: "border-success/20 bg-success-tint text-success dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30",
        warning: "border-warning/20 bg-warning-tint text-warning dark:bg-amber-500/15 dark:text-amber-400 dark:border-amber-500/30",
        info: "border-hairline bg-info-tint text-ink dark:border-[#2D2B35] dark:bg-[#222028] dark:text-[#F5F4F0]",
        gold: "border-gold/30 bg-gold-tint text-gold-deep dark:bg-gold/15 dark:text-[#FEEA59] dark:border-gold/35",
        outline: "border-hairline bg-white text-neutralx-secondary dark:border-[#2D2B35] dark:bg-[#17161D] dark:text-[#9E9CA7]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
