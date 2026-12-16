import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, ChevronDown, ChevronUp, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useLatestAgentReports } from "@/hooks/useAgentReports";
import { isStale, needingAttention } from "@/utils/agentReports";

const VISIBLE = 5;

/**
 * "Needs attention" list on the client list page, built from the reporting
 * agent's latest weekly check. Shows nothing until the agent has run, so the
 * page is unchanged without it.
 */
export const AgentAttentionPanel = ({ names }: { names: Record<string, string> }) => {
  const navigate = useNavigate();
  const { data: reports } = useLatestAgentReports();
  const [expanded, setExpanded] = useState(false);

  if (!reports || reports.size === 0) return null;

  // Only reports for clients still on this page (RLS already hides ones the user can't see).
  const current = new Map([...reports].filter(([id, r]) => !isStale(r) && id in names));
  if (current.size === 0) return null;

  const flagged = needingAttention(current);
  const critical = flagged.filter((r) => r.health === "critical").length;
  const shown = expanded ? flagged : flagged.slice(0, VISIBLE);

  return (
    <section className="bg-white rounded-card border border-hairline shadow-level1 mb-8 overflow-hidden" aria-label="Clients needing attention">
      <header className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-hairline">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="h-4 w-4 text-gold-deep shrink-0" />
          <h2 className="text-sm font-bold font-display text-ink">Needs attention</h2>
          <span className="text-xs text-neutralx-secondary truncate">
            {flagged.length === 0
              ? `All ${current.size} checked clients are on track`
              : `${flagged.length} of ${current.size} checked clients${critical ? `, ${critical} urgent` : ""}`}
          </span>
        </div>
      </header>

      {flagged.length > 0 && (
        <ul className="divide-y divide-hairline">
          {shown.map((r) => {
            const top = r.findings.find((f) => f.severity !== "info");
            return (
              <li key={r.clientId}>
                <button
                  type="button"
                  onClick={() => navigate(`/dashboard/${r.clientId}`)}
                  className="w-full text-left px-5 py-3 flex items-start gap-3 hover:bg-hover transition-colors"
                >
                  <AlertTriangle
                    className={cn("h-4 w-4 mt-0.5 shrink-0", r.health === "critical" ? "text-danger" : "text-warning")}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="font-bold text-sm text-ink truncate">{names[r.clientId]}</span>
                      <span className={cn("text-[10px] px-1.5 py-0.5 rounded-full font-bold", r.health === "critical" ? "badge-danger" : "badge-warning")}>
                        {r.health === "critical" ? "Urgent" : "Watch"}
                      </span>
                    </span>
                    <span className="block text-xs text-neutralx-secondary mt-0.5 line-clamp-2">
                      {top ? `${top.title}: ${top.detail}` : r.summary}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {flagged.length > VISIBLE && (
        <div className="px-5 py-2 border-t border-hairline">
          <Button variant="ghost" size="sm" className="text-xs font-semibold" onClick={() => setExpanded((v) => !v)}>
            {expanded ? <ChevronUp className="h-3.5 w-3.5 mr-1" /> : <ChevronDown className="h-3.5 w-3.5 mr-1" />}
            {expanded ? "Show fewer" : `Show all ${flagged.length}`}
          </Button>
        </div>
      )}
    </section>
  );
};
