// Shapes and helpers for the reporting agent's saved output (agent_reports).
// The report-agent Edge Function writes the rows; the dashboard only reads them.

export type AgentHealth = "critical" | "warning" | "ok";

export interface AgentFinding {
  code: string;
  severity: "critical" | "warning" | "info";
  title: string;
  detail: string;
}

export interface AgentReport {
  clientId: string;
  month: number;
  year: number;
  runDate: string; // YYYY-MM-DD
  health: AgentHealth;
  summary: string;
  actions: string[];
  findings: AgentFinding[];
  /** "claude" when the commentary was AI-written, "template" for the rules-only fallback. */
  source: "claude" | "template";
  createdAt: string;
}

/** The raw agent_reports row as Supabase returns it. */
export interface AgentReportRow {
  client_id: string;
  month: number;
  year: number;
  run_date: string;
  health: string;
  summary: string | null;
  actions: unknown;
  analysis: { findings?: unknown } | null;
  source: string | null;
  created_at: string;
}

const HEALTHS: AgentHealth[] = ["critical", "warning", "ok"];

const asStrings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

const asFindings = (v: unknown): AgentFinding[] =>
  Array.isArray(v)
    ? v.filter(
        (f): f is AgentFinding =>
          !!f && typeof f.title === "string" && typeof f.detail === "string" && ["critical", "warning", "info"].includes(f.severity),
      )
    : [];

/** Rows come from our own function, but a bad row should never break the client list. */
export function toAgentReport(row: AgentReportRow): AgentReport {
  return {
    clientId: row.client_id,
    month: row.month,
    year: row.year,
    runDate: row.run_date,
    health: HEALTHS.includes(row.health as AgentHealth) ? (row.health as AgentHealth) : "ok",
    summary: row.summary ?? "",
    actions: asStrings(row.actions),
    findings: asFindings(row.analysis?.findings),
    source: row.source === "claude" ? "claude" : "template",
    createdAt: row.created_at,
  };
}

/** The month the team is in now (IST). Current badges must not come from a re-run of a past month. */
export function currentPeriod(now: Date = new Date()): { month: number; year: number } {
  const ist = new Date(now.getTime() + 5.5 * 3600 * 1000);
  return { month: ist.getUTCMonth() + 1, year: ist.getUTCFullYear() };
}

/** Keeps the newest report per client (newest run date, then newest creation time). */
export function latestPerClient(reports: AgentReport[]): Map<string, AgentReport> {
  const out = new Map<string, AgentReport>();
  for (const r of reports) {
    const cur = out.get(r.clientId);
    if (!cur || r.runDate > cur.runDate || (r.runDate === cur.runDate && r.createdAt > cur.createdAt)) out.set(r.clientId, r);
  }
  return out;
}

const RANK: Record<AgentHealth, number> = { critical: 0, warning: 1, ok: 2 };

/** Clients that need a human, worst first. Healthy clients are left out. */
export function needingAttention(reports: Map<string, AgentReport>): AgentReport[] {
  return [...reports.values()]
    .filter((r) => r.health !== "ok")
    .sort((a, b) => RANK[a.health] - RANK[b.health] || b.findings.length - a.findings.length);
}

/** The agent runs weekly; anything older than 9 days means it has stopped, so don't present it as current. */
export const STALE_AFTER_DAYS = 9;

export function isStale(report: AgentReport, now: Date = new Date()): boolean {
  const run = new Date(`${report.runDate}T00:00:00`);
  return (now.getTime() - run.getTime()) / 86_400_000 > STALE_AFTER_DAYS;
}

export function ageLabel(report: AgentReport, now: Date = new Date()): string {
  const days = Math.floor((now.getTime() - new Date(`${report.runDate}T00:00:00`).getTime()) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return `${days} days ago`;
}
