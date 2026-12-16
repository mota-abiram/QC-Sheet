// ============================================================
// report-agent Edge Function
// ============================================================
// The performance reporting agent. For each performance client it reads the
// month's daily numbers and scope, works out pacing and flags problems with
// fixed rules (_shared/report-agent-analysis.ts), then has Claude write a short
// commentary from those figures (_shared/report-agent-narrative.ts). Results
// are saved to agent_reports so the team (and later the dashboard) can read them.
//
// Request body (all optional):
//   { "clientId": "<uuid>",   one client; omit for every performance client (cron only)
//     "month": 11, "year": 2026,   defaults to the current month (IST)
//     "narrate": true,        cron only: false skips the Claude call
//     "save": true }          cron only: false returns the result without storing it
//
// An all-clients run starts one invocation per client and returns straight away.
// In a month's first week it also writes a closing report for the month before.
//
// Auth:
//   - Cron: `Authorization: Bearer <SYNC_SECRET>`; may run every client.
//   - A logged-in user: must pass clientId, and the client is read with their
//     JWT, so row-level security decides whether they may see it. They get a
//     rules-only preview: nothing is saved and Claude is not called.
//
// Secrets: ANTHROPIC_API_KEY (optional; without it commentary uses a template).
// ============================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { analyze, canJudge, healthOf, periodsToRun, targetCplOf, type DayRow, type ScopeInput } from "../_shared/report-agent-analysis.ts";
import { narrate } from "../_shared/report-agent-narrative.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Today" in IST as a local-time Date, so day boundaries match the team's day. */
function todayIst(): Date {
  const ist = new Date(Date.now() + 5.5 * 3600 * 1000);
  return new Date(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate());
}

const isoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "Authentication required" }, 401);

  const body = await req.json().catch(() => ({}));
  const today = todayIst();
  const month = Number(body.month ?? today.getMonth() + 1);
  const year = Number(body.year ?? today.getFullYear());
  const clientId: string | undefined = body.clientId;
  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2020 || year > 2100)
    return json({ error: "month (1-12) and year are invalid" }, 400);

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const syncSecret = Deno.env.get("SYNC_SECRET");
  const isCron = !!syncSecret && authHeader === `Bearer ${syncSecret}`;
  // Saving replaces what everyone sees and narrating costs money, so only the scheduled run does either.
  const wantNarrative = isCron && body.narrate !== false;
  const save = isCron && body.save !== false;

  if (!isCron) {
    if (!clientId) return json({ error: "clientId is required" }, 400);
    const userClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json({ error: "Invalid session" }, 401);
    // Read through RLS: a user who can't see this client gets nothing.
    const { data: visible } = await userClient.from("clients").select("id").eq("id", clientId).maybeSingle();
    if (!visible) return json({ error: "Client not found" }, 404);
  }

  let q = admin
    .from("clients")
    .select("id, display_name, client_type, google_ads_customer_id, meta_ad_account_id")
    .in("client_type", ["performance", "both"]);
  if (clientId) q = q.eq("id", clientId);
  const { data: clients, error: clientsError } = await q;
  if (clientsError) return json({ error: clientsError.message }, 500);

  // Every client at once would outlast the function's time limit, so each gets its own invocation,
  // started a second apart (the same pattern as sync-sheet-data).
  if (!clientId) {
    const periods = body.month || body.year ? [{ month, year }] : periodsToRun(today);
    const jobs = (clients ?? []).flatMap((c) => periods.map((p) => ({ clientId: c.id, ...p, save, narrate: wantNarrative })));
    const runAll = async () => {
      const running: Promise<void>[] = [];
      for (const job of jobs) {
        running.push((async () => {
          try {
            const res = await fetch(`${supabaseUrl}/functions/v1/report-agent`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${syncSecret}` },
              body: JSON.stringify(job),
            });
            const out = await res.json().catch(() => null);
            const failed = out?.results?.find((r: { error?: string }) => r.error);
            if (!res.ok || failed) console.error("report-agent: client", job.clientId, failed?.error ?? `returned ${res.status}`);
          } catch (err) {
            console.error("report-agent: client", job.clientId, (err as Error).message);
          }
        })());
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      await Promise.allSettled(running);
    };
    // deno-lint-ignore no-explicit-any
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const runtime = (globalThis as any).EdgeRuntime;
    if (runtime?.waitUntil) runtime.waitUntil(runAll());
    else await runAll();
    return json({ dispatched: jobs.length, periods });
  }

  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  const period = `${MONTHS[month - 1]} ${year}`;
  const runDate = isoDate(today);

  // deno-lint-ignore no-explicit-any
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const reportFor = async (c: Record<string, any>) => {
    const { data: scope, error: scopeError } = await admin
      .from("client_scopes").select("daily_budget, target, average_cpl, total_scope, google_budget, meta_budget")
      .eq("client_id", c.id).eq("month", month).eq("year", year).maybeSingle();
    if (scopeError) return { clientId: c.id, client: c.display_name, error: scopeError.message };
    if (!scope) return { clientId: c.id, client: c.display_name, skipped: "No scope set for this month" };

    const { data: perf, error } = await admin
      .from("daily_performance").select("date, google_spend, google_leads, meta_spend, meta_leads")
      .eq("client_id", c.id).eq("month", month).eq("year", year);
    if (error) return { clientId: c.id, client: c.display_name, error: error.message };

    const rows: DayRow[] = (perf ?? []).map((r) => ({
      date: r.date,
      googleSpend: Number(r.google_spend) || 0,
      googleLeads: Number(r.google_leads) || 0,
      metaSpend: Number(r.meta_spend) || 0,
      metaLeads: Number(r.meta_leads) || 0,
    }));

    // A platform counts as connected if it has an account, or has ever recorded data
    // (sheet-fed clients have no API account but still have real numbers).
    const input: ScopeInput = {
      dailyBudget: Number(scope.daily_budget) || 0,
      leadTarget: Number(scope.target) || 0,
      targetCpl: targetCplOf(Number(scope.average_cpl) || 0, Number(scope.total_scope) || 0, Number(scope.target) || 0),
      googleConnected: !!c.google_ads_customer_id || rows.some((r) => r.googleSpend > 0),
      metaConnected: !!c.meta_ad_account_id || rows.some((r) => r.metaSpend > 0),
      googleBudget: Number(scope.google_budget) || 0,
      metaBudget: Number(scope.meta_budget) || 0,
    };
    const analysis = analyze({ rows, scope: input, month, year, today });
    const health = healthOf(analysis.findings);
    // Saving "ok" without having checked anything would show as "On track".
    if (health === "ok" && !canJudge(analysis, input))
      return { clientId: c.id, client: c.display_name, skipped: "Too early in the month, or no budget or lead target to check against" };

    const narrative = wantNarrative
      ? await narrate(c.display_name, period, analysis, apiKey)
      : { summary: "", actions: [], source: "template" as const };

    if (save) {
      const { error: saveError } = await admin.from("agent_reports").upsert({
        client_id: c.id, month, year, run_date: runDate, health,
        analysis, summary: narrative.summary, actions: narrative.actions, source: narrative.source,
      }, { onConflict: "client_id,month,year,run_date" });
      if (saveError) return { clientId: c.id, client: c.display_name, error: saveError.message };
    }
    return { clientId: c.id, client: c.display_name, health, findings: analysis.findings, summary: narrative.summary, actions: narrative.actions, source: narrative.source, note: narrative.note };
  };

  // Small batches keep the Claude calls and database reads well inside the function's time limit.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const results: Record<string, any>[] = [];
  const list = clients ?? [];
  for (let i = 0; i < list.length; i += 5) {
    const batch = await Promise.all(list.slice(i, i + 5).map((c) => reportFor(c).catch((e) => ({ clientId: c.id, client: c.display_name, error: (e as Error).message }))));
    results.push(...batch);
  }

  const rank: Record<string, number> = { critical: 0, warning: 1, ok: 2 };
  results.sort((a, b) => (rank[a.health] ?? 3) - (rank[b.health] ?? 3));
  return json({
    period, runDate,
    counts: {
      clients: results.length,
      critical: results.filter((r) => r.health === "critical").length,
      warning: results.filter((r) => r.health === "warning").length,
      ok: results.filter((r) => r.health === "ok").length,
      skipped: results.filter((r) => r.skipped).length,
      failed: results.filter((r) => r.error).length,
    },
    results,
  });
});
