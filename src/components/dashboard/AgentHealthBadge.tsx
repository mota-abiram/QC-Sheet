import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ageLabel, isStale, type AgentReport } from "@/utils/agentReports";

const LABEL = { critical: "Needs action", warning: "Watch", ok: "On track" } as const;
const STYLE = { critical: "badge-danger", warning: "badge-warning", ok: "badge-success" } as const;

/** Small health pill from the reporting agent. Renders nothing when there is no current report. */
export const AgentHealthBadge = ({ report, className }: { report: AgentReport | undefined; className?: string }) => {
  if (!report || isStale(report)) return null;
  const top = report.findings.find((f) => f.severity !== "info");
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={cn("text-[10px] px-1.5 py-0.5 rounded-full font-bold whitespace-nowrap", STYLE[report.health], className)}>
          {LABEL[report.health]}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs text-xs">
        {top ? `${top.title}: ${top.detail}` : "No issues found in the latest check."}
        <span className="block opacity-70 mt-1">Checked {ageLabel(report)}</span>
      </TooltipContent>
    </Tooltip>
  );
};
