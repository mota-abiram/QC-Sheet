import React from "react";
import { cn } from "@/lib/utils";

interface BrandMarkProps {
  className?: string;
  size?: number | string;
  color?: string;
}

export const MojoMark = ({
  className,
  size = 24,
  color = "#FFE95C",
}: BrandMarkProps) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 620 404"
      width={size}
      height={typeof size === "number" ? Math.round((size * 404) / 620) : size}
      fill="none"
      className={cn("shrink-0", className)}
    >
      <g stroke={color} strokeLinecap="round" strokeWidth="186">
        <path d="M190 100 L330 300" />
        <path d="M425 100 L520 300" />
      </g>
      <ellipse cx="97" cy="300" rx="97" ry="92" fill={color} />
    </svg>
  );
};

interface BrandLockupProps {
  className?: string;
  subtitle?: string;
  badgeSize?: "sm" | "md" | "lg";
  markColor?: string;
  onClick?: () => void;
}

export const BrandLockup = ({
  className,
  subtitle = "Performance Gateway",
  badgeSize = "md",
  markColor = "#FFE95C",
  onClick,
}: BrandLockupProps) => {
  const badgeClasses = {
    sm: "w-8 h-8 rounded-[11px]",
    md: "w-10 h-10 rounded-[14px]",
    lg: "w-12 h-12 rounded-[16px]",
  };

  const markSizes = {
    sm: 18,
    md: 22,
    lg: 26,
  };

  return (
    <div
      onClick={onClick}
      className={cn(
        "flex items-center gap-3 select-none",
        onClick && "cursor-pointer",
        className
      )}
    >
      <div
        className={cn(
          "bg-ink dark:bg-[#1C1B22] dark:border dark:border-gold/30 dark:shadow-[0_0_12px_rgba(240,188,0,0.18)] flex items-center justify-center shadow-level1 shrink-0 transition-transform hover:scale-105",
          badgeClasses[badgeSize]
        )}
      >
        <MojoMark size={markSizes[badgeSize]} color={markColor} />
      </div>
      <div className="flex flex-col text-left">
        <span className="font-display font-bold text-[15px] leading-tight tracking-[-0.01em] text-ink dark:text-[#F5F4F0]">
          MOJO <span className="text-gold font-extrabold">QC</span>
        </span>
        {subtitle && (
          <span className="text-[11px] font-medium leading-none text-neutralx-secondary dark:text-[#9E9CA7] mt-1 tracking-wide">
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );
};

