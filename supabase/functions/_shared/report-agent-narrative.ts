// ============================================================
// Reporting agent: the writing half.
//
// Turns an Analysis (all figures already computed) into a short client-ready
// commentary. The model is told to use only the figures it is given, and to
// frame causes as things to check, not facts. If no API key is set or the call
// fails, a plain template is used so the report still goes out.
// ============================================================

import type { Analysis } from "./report-agent-analysis.ts";

export interface Narrative {
  summary: string;
  actions: string[];
  source: "claude" | "template";
  /** Why the template was used instead of Claude. Never contains the API key. */
  note?: string;
}

const MODEL = "claude-sonnet-5-5";

const inr = (v: number | null | undefined) => (v == null ? "n/a" : `₹${Math.round(v).toLocaleString("en-IN")}`);

/** Compact, number-only view of the analysis for the prompt. */
export function factsFor(clientName: string, period: string, a: Analysis) {
  const r = (v: number | null) => (v == null ? null : Math.round(v * 100) / 100);
  return {
    client: clientName,
    period,
    daysCounted: a.daysElapsed,
    daysInMonth: a.daysInMonth,
    spend: r(a.spend),
    plannedSpendToDate: r(a.budgetToDate),
    leads: Math.round(a.leads),
    expectedLeadsToDate: Math.round(a.leadsToDate),
    costPerLead: r(a.cpl),
    projectedMonthEndSpend: r(a.projectedSpend),
    projectedMonthEndLeads: a.projectedLeads == null ? null : Math.round(a.projectedLeads),
    google: { spend: r(a.google.spend), leads: Math.round(a.google.leads), costPerLead: r(a.google.cpl) },
    meta: { spend: r(a.meta.spend), leads: Math.round(a.meta.leads), costPerLead: r(a.meta.cpl) },
    last7Days: { spend: r(a.last7.spend), leads: Math.round(a.last7.leads), costPerLead: r(a.last7.cpl) },
    previous7Days: { spend: r(a.prev7.spend), leads: Math.round(a.prev7.leads), costPerLead: r(a.prev7.cpl) },
    flags: a.findings.map((f) => ({ severity: f.severity, title: f.title, detail: f.detail })),
  };
}

const NEXT_STEP: Record<string, string> = {
  stale_data: "Check the sync status and re-run it.",
  overspend: "Review daily budgets and confirm the pace with the client.",
  underspend: "Check bids, audiences and ad approvals.",
  leads_behind: "Review targeting, creatives and the lead form.",
  cpl_high: "Pause or rework the costliest campaigns.",
  cpl_spike: "Compare this week's campaigns and creatives with last week's.",
  lead_drop: "Check the landing page, lead form and tracking.",
  google_no_leads: "Test Google conversion tracking today.",
  meta_no_leads: "Test the Meta lead form and tracking today.",
  google_not_spending: "Check Google for paused campaigns or billing problems.",
  meta_not_spending: "Check Meta for paused campaigns or billing problems.",
};

export function templateNarrative(clientName: string, a: Analysis, note?: string): Narrative {
  const lines: string[] = [];
  if (a.leads > 0)
    lines.push(`${clientName}: ${Math.round(a.leads)} leads from ${inr(a.spend)} spend (${inr(a.cpl)} per lead) over ${a.daysElapsed} days.`);
  else lines.push(`${clientName}: ${inr(a.spend)} spent over ${a.daysElapsed} days with no leads recorded.`);
  if (a.projectedLeads != null && a.daysElapsed < a.daysInMonth)
    lines.push(`At this pace the month ends near ${Math.round(a.projectedLeads)} leads and ${inr(a.projectedSpend)} spend.`);
  if (!a.findings.length) lines.push("Nothing needs attention right now.");
  return {
    summary: lines.join(" "),
    // The findings are listed next to these, so give the step rather than repeat them.
    actions: a.findings.map((f) => NEXT_STEP[f.code]).filter(Boolean).slice(0, 3),
    source: "template",
    ...(note ? { note } : {}),
  };
}

const SYSTEM = `You write short performance updates for an Indian digital marketing agency's account managers.
Rules:
- Use ONLY the figures in the JSON. Never invent, estimate or round to different numbers. Amounts are in Indian rupees; write them like ₹1,23,456.
- "flags" were produced by rules and are correct. Lead with the most severe ones.
- Do not state causes as facts. Say what to check ("check whether...", "likely worth reviewing...").
- No greetings, no filler, no markdown headings, no emoji.
Reply with JSON only: {"summary": "<=90 words, plain prose", "actions": ["<=3 imperative next steps, each under 25 words"]}`;

/** Short, key-free description of a failed Claude call, e.g. "Claude API 401: invalid x-api-key". */
async function describeFailure(res: Response): Promise<string> {
  let detail = "";
  try {
    const body = await res.json();
    detail = String(body?.error?.message ?? body?.error?.type ?? "").slice(0, 160);
  } catch { /* no JSON body */ }
  return `Claude API ${res.status}${detail ? `: ${detail}` : ""}`;
}

export async function narrate(
  clientName: string,
  period: string,
  a: Analysis,
  apiKey: string | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<Narrative> {
  if (!apiKey?.trim()) return templateNarrative(clientName, a, "ANTHROPIC_API_KEY is not set");
  try {
    const res = await fetchImpl("https://api.anthropic.com/v1/messages", {
      method: "POST",
      // trim(): a key pasted with a trailing space or newline is the most common reason it is rejected.
      headers: { "content-type": "application/json", "x-api-key": apiKey.trim(), "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 1200,
        system: SYSTEM,
        messages: [{ role: "user", content: JSON.stringify(factsFor(clientName, period, a)) }],
      }),
      // A hung call must not hold up the report; the template is used instead.
      signal: AbortSignal.timeout(45_000),
    });
    if (!res.ok) {
      const why = await describeFailure(res);
      console.error(`report-agent: ${why}`);
      return templateNarrative(clientName, a, why);
    }
    const body = await res.json();
    const text: string = body?.content?.find((c: { type: string }) => c.type === "text")?.text ?? "";
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start < 0 || end <= start) {
      // Say what came back: "stopped at max_tokens" and "answered in prose" need different fixes.
      const seen = text.replace(/\s+/g, " ").trim().slice(0, 160);
      throw new Error(`no JSON in Claude's reply (stop_reason: ${body?.stop_reason ?? "unknown"}, ${text ? `reply began: "${seen}"` : "reply had no text"})`);
    }
    const json = JSON.parse(text.slice(start, end + 1));
    if (typeof json.summary !== "string" || !Array.isArray(json.actions)) throw new Error("Claude's reply was not in the expected shape");
    return { summary: json.summary.trim(), actions: json.actions.slice(0, 3).map(String), source: "claude" };
  } catch (e) {
    const why = `Claude call failed: ${(e as Error).message}`.slice(0, 200);
    console.error(`report-agent: ${why}`);
    return templateNarrative(clientName, a, why);
  }
}
