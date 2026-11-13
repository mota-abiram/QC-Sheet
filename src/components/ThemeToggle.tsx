import React from "react";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTheme } from "next-themes";
import { cn } from "@/lib/utils";

interface ThemeToggleProps {
  className?: string;
}

export const ThemeToggle = ({ className }: ThemeToggleProps) => {
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      className={cn(
        "h-9 w-9 p-0 rounded-full border border-hairline text-neutralx-secondary hover:text-ink hover:bg-hover transition-colors shrink-0",
        className
      )}
      title={isDark ? "Switch to Day Mode" : "Switch to Night Mode"}
    >
      {isDark ? (
        <Sun className="h-4 w-4 text-gold transition-transform rotate-0 scale-100" />
      ) : (
        <Moon className="h-4 w-4 text-neutralx-secondary transition-transform rotate-0 scale-100" />
      )}
      <span className="sr-only">Toggle night mode</span>
    </Button>
  );
};
