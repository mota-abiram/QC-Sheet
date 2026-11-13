import React from "react";
import { BrandLockup, MojoMark } from "./BrandMark";
import { cn } from "@/lib/utils";
import officialLogo from "@/assets/logo.png";

interface LogoProps {
  size?: "sm" | "md" | "lg";
  className?: string;
  variant?: "lockup" | "image" | "mark";
  subtitle?: string;
}

export const Logo = ({
  size = "md",
  className,
  variant = "lockup",
  subtitle = "Quality Check Gateway",
}: LogoProps) => {
  if (variant === "mark") {
    const markSizes = { sm: 20, md: 28, lg: 44 };
    return <MojoMark size={markSizes[size]} className={className} />;
  }

  if (variant === "image") {
    const imageSizes = {
      sm: "h-8 max-w-[140px]",
      md: "h-11 max-w-[180px]",
      lg: "h-16 max-w-[240px]",
    };
    return (
      <div className={cn("flex items-center justify-center", className)}>
        <img
          src={officialLogo}
          alt="Digital Mojo"
          className={cn("object-contain", imageSizes[size])}
        />
      </div>
    );
  }

  return (
    <BrandLockup
      badgeSize={size}
      className={className}
      subtitle={subtitle}
    />
  );
};
