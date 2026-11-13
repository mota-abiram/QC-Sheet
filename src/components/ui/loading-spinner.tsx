import React from "react";
import animatedMojoMark from "@/assets/mojo-mark-animated.svg";
import { cn } from "@/lib/utils";

interface LoadingSpinnerProps {
  text?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

export const LoadingSpinner = ({
  text = "Loading telemetry...",
  size = "md",
  className,
}: LoadingSpinnerProps) => {
  const containerSizes = {
    sm: "w-12 h-12 rounded-[16px]",
    md: "w-16 h-16 rounded-[20px]",
    lg: "w-20 h-20 rounded-[24px]",
  };

  const markSizes = {
    sm: "w-6 h-6",
    md: "w-9 h-9",
    lg: "w-11 h-11",
  };

  return (
    <div className={cn("flex flex-col items-center justify-center gap-4 py-8 select-none", className)}>
      <div className="relative flex items-center justify-center">
        {/* Pulsing halo */}
        <div className="absolute inset-0 rounded-[24px] bg-gold/20 blur-xl animate-pulse" />
        
        {/* Ink container */}
        <div
          className={cn(
            "relative bg-ink flex items-center justify-center shadow-level3 border border-hairline/20",
            containerSizes[size]
          )}
        >
          <img
            src={animatedMojoMark}
            alt="Loading..."
            className={cn("object-contain", markSizes[size])}
          />
        </div>
      </div>
      {text && (
        <p className="text-xs font-semibold tracking-wider uppercase text-neutralx-secondary animate-pulse">
          {text}
        </p>
      )}
    </div>
  );
};
