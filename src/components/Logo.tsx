import { useTheme } from "next-themes";
import logoYellow from "@/assets/dmdark1.png";
import logoWhite from "@/assets/dmlight1.png";
import { cn } from "@/lib/utils";

interface LogoProps {
  size?: "sm" | "md" | "lg";
  className?: string;
}

const sizeClasses = {
  sm: "w-[120px] h-[54px]",
  md: "w-[220px] h-[100px]",
  lg: "w-[300px] h-[136px]",
};

export const Logo = ({ size = "md", className }: LogoProps) => {
  // resolvedTheme (not theme) so a "system" preference still resolves to an
  // actual light/dark value instead of leaving isDark ambiguous.
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  return (
    <div className={cn("flex items-center justify-center", className)}>
      <div className={cn("relative overflow-hidden transition-transform duration-200", sizeClasses[size])}>
        <img
          src={logoYellow}
          alt="Digital Mojo"
          className={cn(
            "absolute inset-0 w-full h-full object-contain transition-opacity duration-300 ease-in-out",
            isDark ? "opacity-0" : "opacity-100"
          )}
        />
        <img
          src={logoWhite}
          alt="Digital Mojo"
          className={cn(
            "absolute inset-0 w-full h-full object-contain transition-opacity duration-300 ease-in-out",
            isDark ? "opacity-100" : "opacity-0"
          )}
        />
      </div>
    </div>
  );
};
