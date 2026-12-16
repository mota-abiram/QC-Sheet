import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { currentPeriod, latestPerClient, toAgentReport, type AgentReport, type AgentReportRow } from "@/utils/agentReports";

// agent_reports isn't in the generated Database types yet (same as sync_logs);
// regenerate them after the migration is applied and this cast can go.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

const COLUMNS = "client_id, month, year, run_date, health, summary, actions, analysis, source, created_at";

/** Reports the agent wrote in the last two weeks cover the weekly run plus a missed one. */
const RECENT_DAYS = 14;

/**
 * The newest report for every client the user can see, keyed by client id.
 * Row-level security limits the rows, so this never needs a client filter.
 * A failed read (e.g. the migration isn't applied yet) just means no reports:
 * the dashboard must work exactly as before without the agent.
 */
export const useLatestAgentReports = () =>
  useQuery({
    queryKey: ["agent-reports", "latest"],
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: async (): Promise<Map<string, AgentReport>> => {
      const since = new Date(Date.now() - RECENT_DAYS * 86_400_000).toISOString().slice(0, 10);
      const { month, year } = currentPeriod();
      const { data, error } = await db
        .from("agent_reports")
        .select(COLUMNS)
        .eq("month", month)
        .eq("year", year)
        .gte("run_date", since)
        .order("run_date", { ascending: false });
      if (error) return new Map();
      return latestPerClient((data as AgentReportRow[]).map(toAgentReport));
    },
  });

/** The newest report for one client and month. */
export const useClientAgentReport = (clientId: string | undefined, month: number, year: number) =>
  useQuery({
    queryKey: ["agent-reports", "client", clientId, month, year],
    enabled: !!clientId,
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: async (): Promise<AgentReport | null> => {
      const { data, error } = await db
        .from("agent_reports")
        .select(COLUMNS)
        .eq("client_id", clientId)
        .eq("month", month)
        .eq("year", year)
        .order("run_date", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error || !data) return null;
      return toAgentReport(data as AgentReportRow);
    },
  });
