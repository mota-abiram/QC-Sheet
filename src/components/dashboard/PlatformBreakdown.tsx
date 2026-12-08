import type { ReactNode } from "react";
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

const TONE_TEXT: Record<Tone, string> = {
  default: "text-foreground",
  success: "text-success",
  warning: "text-warning",
  destructive: "text-destructive",
};

const pct = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);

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

  // One card per platform plus a blended total: spend vs budget as the
  // headline, then the lead and CPL figures underneath.
  const renderCard = (
    key: string,
    label: ReactNode,
    r: { budget: number; spent: number; leads: number; targetCpl: number },
    isTotal = false,
  ) => {
    const cpl = r.leads > 0 ? r.spent / r.leads : 0;
    const status = cplTone(cpl, r.targetCpl);
    const used = pct(r.spent, r.budget);
    const leadShare = !isTotal && total.leads > 0 ? Math.round(pct(r.leads, total.leads)) : null;
    return (
      <article
        key={key}
        className={cn(
          "flex min-w-0 flex-col rounded-2xl border p-4",
          isTotal ? "bg-foreground/[0.03]" : "bg-card/80",
          status.tone === "destructive" && "border-destructive/30",
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-sm font-semibold">{label}</h3>
          <span className={cn("inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold", TONE_PILL[status.tone])}>
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
            {status.label}
          </span>
        </div>

        <p className="mt-3 text-xs text-muted-foreground">Spent MTD</p>
        <p className="font-display text-2xl font-bold tabular-nums">{formatCurrency(r.spent)}</p>
        <div className="mt-2" title={`${Math.round(used)}% of monthly budget used`}>
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">of {r.budget > 0 ? formatCurrency(r.budget) : "no budget set"}</span>
            {r.budget > 0 && <span className={cn("font-semibold tabular-nums", used > 100 ? "text-destructive" : "text-foreground")}>{Math.round(used)}% used</span>}
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-foreground/10" aria-hidden="true">
            <div className={cn("h-full rounded-full", used > 100 ? "bg-destructive" : "bg-primary")} style={{ width: `${Math.min(100, used)}%` }} />
          </div>
        </div>

        <dl className="mt-4 grid grid-cols-3 gap-2 border-t pt-3 text-xs tabular-nums">
          <div className="min-w-0">
            <dt className="text-muted-foreground">Leads</dt>
            <dd className="mt-0.5 truncate text-sm font-medium">
              {r.leads.toLocaleString("en-IN")}
              {leadShare !== null && <span className="ml-1 text-xs font-normal text-muted-foreground">{leadShare}%</span>}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-muted-foreground">Target CPL</dt>
            <dd className="mt-0.5 truncate text-sm font-medium">{r.targetCpl ? formatCurrency(r.targetCpl) : "—"}</dd>
          </div>
          <div className="min-w-0 text-right">
            <dt className="text-muted-foreground">Actual CPL</dt>
            <dd className={cn("mt-0.5 truncate text-sm font-semibold", status.tone !== "default" && TONE_TEXT[status.tone])}>{cpl ? formatCurrency(cpl) : "—"}</dd>
          </div>
        </dl>
      </article>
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

      <div className={cn("grid grid-cols-1 gap-3 sm:grid-cols-2", rows.length > 1 && "xl:grid-cols-3")}>
        {rows.map((r) =>
          renderCard(
            r.key,
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className={cn("h-2 w-2 rounded-full", PLATFORM_DOT[r.key])} />
              {PLATFORM_LABEL[r.key]}
            </span>,
            r,
          ),
        )}
        {rows.length > 1 && renderCard("total", "Total · blended", { ...total, targetCpl: totalTargetCpl }, true)}
      </div>
    </section>
  );
};
