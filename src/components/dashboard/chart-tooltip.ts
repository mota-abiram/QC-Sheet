import type { CSSProperties } from "react";

// Shared Recharts <Tooltip contentStyle={...}> so every chart in the
// dashboard looks consistent and picks up the elevation tokens from
// src/index.css instead of each chart re-declaring its own inline object.
export const chartTooltipStyle: CSSProperties = {
  backgroundColor: "hsl(var(--popover))",
  color: "hsl(var(--popover-foreground))",
  border: "1px solid hsl(var(--border))",
  borderRadius: "var(--radius-md)",
  boxShadow: "var(--shadow-md)",
  fontSize: "0.75rem",
  padding: "0.5rem 0.75rem",
};

export const chartLegendStyle: CSSProperties = {
  fontSize: "0.75rem",
  paddingTop: "0.5rem",
};
