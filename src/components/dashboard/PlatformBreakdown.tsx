import { Fragment, type ReactNode } from "react";
import { Client, CalculatedMetrics } from "@/types/dashboard";
import { formatCurrency } from "@/utils/calculations";
import { cn } from "@/lib/utils";
import { AdPlatform, PLATFORM_DOT, PLATFORM_HEX, PLATFORM_LABEL } from "./platform-colors";

interface PlatformBreakdownProps {
  client: Client;
  metrics: CalculatedMetrics;
}

type Tone = "success" | "warning" | "destructive" | "default";

const TONE_PILL: Record<Tone, string> = {
  default: "bg-foreground/5 text-muted-foreground",
  success: "bg-success/10 text-success",
  warning: "bg-warning/15 text-warning",
  destructive: "bg-destructive/10 text-destructive",
};

/** CPL vs target: at or under is good, up to 15% over is a warning. */
const cplTone = (actual: number, target: number): { tone: Tone; label: string } => {
  if (!target || !actual) return { tone: "default", label: "No data" };
  if (actual <= target) return { tone: "success", label: "On target" };
  if (actual <= target * 1.15) return { tone: "warning", label: "Slightly high" };
  return { tone: "destructive", label: "Above target" };
};

const pct = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);

const UsageBar = ({ value }: { value: number }) => (
  <div className="flex items-center justify-end gap-2">
    <div className="h-1.5 w-20 overflow-hidden rounded-full bg-foreground/10" aria-hidden="true">
      <div
        className={cn("h-full rounded-full", value > 100 ? "bg-destructive" : "bg-primary")}
        style={{ width: `${Math.min(100, value)}%` }}
      />
    </div>
    <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">{Math.round(value)}%</span>
  </div>
);

export const PlatformBreakdown = ({ client }: PlatformBreakdownProps) => {
  const { scope, dailyPerformance } = client;
  const sum = (key: "googleSpend" | "metaSpend" | "googleLeads" | "metaLeads") =>
    dailyPerformance.reduce((total, day) => total + (day[key] || 0), 0);

  const rows = ([
    { key: "google", budget: scope.googleBudget, spent: sum("googleSpend"), leads: sum("googleLeads"), targetCpl: scope.googleCPL },
    { key: "meta", budget: scope.metaBudget, spent: sum("metaSpend"), leads: sum("metaLeads"), targetCpl: scope.metaCPL },
  ] as { key: AdPlatform; budget: number; spent: number; leads: number; targetCpl: number }[]).filter(
    (r) => r.budget > 0 || r.spent > 0 || r.leads > 0,
  );

  if (rows.length === 0) return null;

  const total = rows.reduce(
    (t, r) => ({ budget: t.budget + r.budget, spent: t.spent + r.spent, leads: t.leads + r.leads }),
    { budget: 0, spent: 0, leads: 0 },
  );
  // Blended target CPL = total budget ÷ the leads the targets imply.
  const targetLeads = rows.reduce((t, r) => t + (r.targetCpl > 0 ? r.budget / r.targetCpl : 0), 0);
  const totalTargetCpl = targetLeads > 0 ? total.budget / targetLeads : 0;

  const th = "px-3 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground";
  const td = "px-3 py-3 text-right tabular-nums";

  const renderRow = (
    label: ReactNode,
    r: { budget: number; spent: number; leads: number; targetCpl: number },
    isTotal = false,
  ) => {
    const cpl = r.leads > 0 ? r.spent / r.leads : 0;
    const status = cplTone(cpl, r.targetCpl);
    return (
      <tr className={cn("border-t", isTotal && "bg-foreground/[0.03] font-semibold")}>
        <th scope="row" className="px-3 py-3 text-left font-medium">{label}</th>
        <td className={td}>{formatCurrency(r.budget)}</td>
        <td className={td}>{formatCurrency(r.spent)}</td>
        <td className="px-3 py-3"><UsageBar value={pct(r.spent, r.budget)} /></td>
        <td className={td}>
          {r.leads.toLocaleString("en-IN")}
          {!isTotal && total.leads > 0 && (
            <span className="ml-1.5 text-xs font-normal text-muted-foreground">{Math.round(pct(r.leads, total.leads))}%</span>
          )}
        </td>
        <td className={cn(td, "text-muted-foreground")}>{r.targetCpl ? formatCurrency(r.targetCpl) : "—"}</td>
        <td className={td}>{cpl ? formatCurrency(cpl) : "—"}</td>
        <td className="px-3 py-3 text-right">
          <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold", TONE_PILL[status.tone])}>
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
            {status.label}
          </span>
        </td>
      </tr>
    );
  };

  return (
    <section className="glass rounded-3xl p-5 sm:p-6" aria-label="Platform breakdown">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Platform breakdown</h2>
          <p className="text-sm text-muted-foreground">Monthly budget, month-to-date spend and cost per lead · excl. GST</p>
        </div>

        {/* Budget split: replaces the old pie chart */}
        {rows.length > 1 && total.budget > 0 && (
          <div className="w-full sm:w-72">
            <div className="mb-1.5 flex justify-between text-xs text-muted-foreground">
              <span>Budget split</span>
              <span className="tabular-nums">{formatCurrency(total.budget)}</span>
            </div>
            <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={rows.map((r) => `${PLATFORM_LABEL[r.key]} ${Math.round(pct(r.budget, total.budget))}%`).join(", ")}>
              {rows.map((r) => (
                <div key={r.key} className="h-full first:rounded-l-full last:rounded-r-full" style={{ width: `${pct(r.budget, total.budget)}%`, backgroundColor: PLATFORM_HEX[r.key] }} />
              ))}
            </div>
            <div className="mt-1.5 flex justify-between text-xs">
              {rows.map((r) => (
                <span key={r.key} className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className={cn("h-2 w-2 rounded-full", PLATFORM_DOT[r.key])} />
                  <span className="text-muted-foreground">{PLATFORM_LABEL[r.key].replace(" Ads", "")}</span>
                  <span className="font-semibold tabular-nums">{Math.round(pct(r.budget, total.budget))}%</span>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="-mx-1 overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr>
              <th scope="col" className={cn(th, "text-left")}>Platform</th>
              <th scope="col" className={th}>Budget</th>
              <th scope="col" className={th}>Spent MTD</th>
              <th scope="col" className={th}>Utilised</th>
              <th scope="col" className={th}>Leads</th>
              <th scope="col" className={th}>Target CPL</th>
              <th scope="col" className={th}>Actual CPL</th>
              <th scope="col" className={th}>CPL status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <Fragment key={r.key}>
                {renderRow(
                  <span className="inline-flex items-center gap-2">
                    <span aria-hidden="true" className={cn("h-2 w-2 rounded-full", PLATFORM_DOT[r.key])} />
                    {PLATFORM_LABEL[r.key]}
                  </span>,
                  r,
                )}
              </Fragment>
            ))}
            {rows.length > 1 && renderRow("Total", { ...total, targetCpl: totalTargetCpl }, true)}
          </tbody>
        </table>
      </div>
    </section>
  );
};
