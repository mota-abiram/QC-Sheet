import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { useClientAgentReport } from "@/hooks/useAgentReports";
import { ageLabel, isStale } from "@/utils/agentReports";

const LABEL = { critical: "Needs action", warning: "Watch", ok: "On track" } as const;
const STYLE = { critical: "badge-danger", warning: "badge-warning", ok: "badge-success" } as const;
const DOT = { critical: "bg-danger", warning: "bg-warning", ok: "bg-success" } as const;

/**
 * The reporting agent's latest read on one client's month: what it found, in
 * plain words, and what to do next. Hidden when the agent hasn't covered this
 * month yet, or its last run is old enough that it would mislead.
 */
export const AgentInsightCard = ({ clientId, month, year }: { clientId: string | undefined; month: number; year: number }) => {
  const { data: report } = useClientAgentReport(clientId, month, year);
  if (!report) return null;

  const stale = isStale(report);
  const flags = report.findings.filter((f) => f.severity !== "info");

  return (
    <section className="bg-white rounded-card border border-hairline shadow-level1 p-5" aria-label="AI performance check">
      <header className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-gold-deep" />
          <h3 className="text-sm font-bold font-display text-ink">Performance check</h3>
          {!stale && <span className={cn("text-[10px] px-1.5 py-0.5 rounded-full font-bold", STYLE[report.health])}>{LABEL[report.health]}</span>}
        </div>
        <span className="text-[11px] text-neutralx-secondary">
          {stale ? `Last checked ${ageLabel(report)}, may be out of date` : `Checked ${ageLabel(report)}`}
          {report.source === "claude" ? " · AI-written summary" : ""}
        </span>
      </header>

      {report.summary && <p className="text-sm text-ink leading-relaxed">{report.summary}</p>}

      {flags.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {flags.map((f) => (
            <li key={f.code} className="flex items-start gap-2 text-xs text-neutralx-secondary">
              <span className={cn("mt-1 h-1.5 w-1.5 rounded-full shrink-0", f.severity === "critical" ? DOT.critical : DOT.warning)} />
              <span>
                <span className="font-semibold text-ink">{f.title}.</span> {f.detail}
              </span>
            </li>
          ))}
        </ul>
      )}

      {report.actions.length > 0 && (
        <div className="mt-4 pt-3 border-t border-hairline">
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-neutralx-secondary mb-1.5">Suggested next steps</p>
          <ul className="list-disc pl-4 space-y-1 text-xs text-ink">
            {report.actions.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};
