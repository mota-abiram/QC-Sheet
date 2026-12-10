import { Client, CalculatedMetrics, ClientScope } from "@/types/dashboard";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Pencil, Check, X } from "lucide-react";
import { formatCurrency, getDaysTillYesterday, getPace } from "@/utils/calculations";
import { useState, useEffect, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { PLATFORM_DOT } from "./platform-colors";

interface MetricsOverviewProps {
  client: Client;
  metrics: CalculatedMetrics;
  selectedMonth: number;
  selectedYear: number;
  onUpdateScope?: (updates: Partial<ClientScope>) => Promise<void>;
}

type Variant = "default" | "success" | "warning" | "destructive";

const TONE_TEXT: Record<Variant, string> = {
  default: "text-foreground",
  success: "text-success",
  warning: "text-warning",
  destructive: "text-destructive",
};

const TONE_PILL: Record<Variant, string> = {
  default: "bg-foreground/5 text-muted-foreground",
  success: "bg-success/10 text-success",
  warning: "bg-warning/15 text-warning",
  destructive: "bg-destructive/10 text-destructive",
};

const TONE_BAR: Record<Variant, string> = {
  default: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  destructive: "bg-destructive",
};

const StatusPill = ({ tone, children }: { tone: Variant; children: ReactNode }) => (
  <span className={cn("inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold", TONE_PILL[tone])}>
    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
    {children}
  </span>
);

/** Inline number editor for the manually entered figures. */
const InlineEdit = ({
  value,
  onChange,
  onSave,
  onCancel,
  saving,
  max,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  onSave: () => void;
  onCancel: () => void;
  saving: boolean;
  max?: number;
  label: string;
}) => (
  <div className="flex items-center gap-1 font-sans text-sm font-normal">
    <Input
      type="number"
      min={0}
      max={max}
      autoFocus
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") onSave();
        if (e.key === "Escape") onCancel();
      }}
      className="h-8 w-24"
      disabled={saving}
    />
    <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" onClick={onSave} disabled={saving} aria-label="Save">
      <Check className="h-4 w-4" />
    </Button>
    <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" onClick={onCancel} disabled={saving} aria-label="Cancel">
      <X className="h-4 w-4" />
    </Button>
  </div>
);

const EditButton = ({ onClick, label }: { onClick: () => void; label: string }) => (
  <button type="button" onClick={onClick} className="text-muted-foreground hover:text-foreground" aria-label={label}>
    <Pencil className="h-3.5 w-3.5" />
  </button>
);

export const MetricsOverview = ({ client, metrics, selectedMonth, selectedYear, onUpdateScope }: MetricsOverviewProps) => {
  // Site visits have no API source, so we fall back to summing weekly-meeting
  // entries, but a manually entered monthly total (client.scope.manualSiteVisits)
  // always takes priority once someone sets it.
  const [weeklyTotalSiteVisits, setWeeklyTotalSiteVisits] = useState<number | null>(null);
  const [isEditingSiteVisits, setIsEditingSiteVisits] = useState(false);
  const [siteVisitsInput, setSiteVisitsInput] = useState("");
  const [savingSiteVisits, setSavingSiteVisits] = useState(false);

  // Positive % has no API source either: it comes from the weekly meetings, and
  // a month-to-date figure entered here (client.scope.positivePercentage) wins.
  // The target is set in Edit Client.
  const [isEditingPositive, setIsEditingPositive] = useState(false);
  const [positiveInput, setPositiveInput] = useState("");
  const [savingPositive, setSavingPositive] = useState(false);
  const [weeklyQuality, setWeeklyQuality] = useState<number | null>(null);
  const [tab, setTab] = useState<string>("overview");

  useEffect(() => {
    const fetchSiteVisits = async () => {
      if (!client.id) return;
      const { data } = await supabase
        .from("weekly_meetings")
        .select("site_visits_actual, quality_percent_actual, leads_achieved")
        .eq("client_id", client.id)
        .eq("month", selectedMonth)
        .eq("year", selectedYear);

      if (data) {
        setWeeklyTotalSiteVisits(data.reduce((sum, row) => sum + (row.site_visits_actual || 0), 0));
        // Month Positive % = weekly lead-quality %, weighted by each week's
        // leads (plain average when no week has leads recorded).
        const rated = data.filter((r) => r.quality_percent_actual !== null && r.quality_percent_actual !== undefined);
        if (rated.length === 0) {
          setWeeklyQuality(null);
        } else {
          const weight = rated.reduce((t, r) => t + (Number(r.leads_achieved) || 0), 0);
          setWeeklyQuality(
            weight > 0
              ? rated.reduce((t, r) => t + Number(r.quality_percent_actual) * (Number(r.leads_achieved) || 0), 0) / weight
              : rated.reduce((t, r) => t + Number(r.quality_percent_actual), 0) / rated.length,
          );
        }
      }
    };
    fetchSiteVisits();
  }, [client.id, selectedMonth, selectedYear]);

  const totalSiteVisits = client.scope.manualSiteVisits ?? weeklyTotalSiteVisits;
  const totalCostPerSiteVisit =
    totalSiteVisits !== null && totalSiteVisits > 0
      ? metrics.amountSpent / totalSiteVisits
      : null;

  const startEditingSiteVisits = () => {
    setSiteVisitsInput(totalSiteVisits !== null ? String(totalSiteVisits) : "");
    setIsEditingSiteVisits(true);
  };

  const saveSiteVisits = async () => {
    if (!onUpdateScope) return;
    const parsed = siteVisitsInput.trim() === "" ? undefined : Number(siteVisitsInput);
    if (parsed !== undefined && (isNaN(parsed) || parsed < 0)) return;

    setSavingSiteVisits(true);
    try {
      await onUpdateScope({ ...client.scope, manualSiteVisits: parsed });
      setIsEditingSiteVisits(false);
    } finally {
      setSavingSiteVisits(false);
    }
  };

  // A figure entered by hand wins; clearing it returns to the weekly meetings' Lead quality (%).
  const manualPositive = client.scope.positivePercentage ?? null;
  // Positive leads recorded day by day in the client's fallback sheet (when its positive column is mapped)
  // Leads rated Positive per channel (from the lead tabs) come first; a daily total is the other source.
  const has = (v: number | null | undefined): v is number => v !== null && v !== undefined;
  const chDays = client.dailyPerformance.filter((d) => has(d.googlePositiveLeads) || has(d.metaPositiveLeads));
  const chPositive = chDays.reduce((t, d) => t + (d.googlePositiveLeads || 0) + (d.metaPositiveLeads || 0), 0);
  const chLeads = chDays.reduce((t, d) => t + (has(d.googlePositiveLeads) ? d.googleLeads || 0 : 0) + (has(d.metaPositiveLeads) ? d.metaLeads || 0 : 0), 0);
  const sheetDays = client.dailyPerformance.filter((d) => has(d.positiveLeads));
  const sheetLeads = sheetDays.reduce((t, d) => t + (d.googleLeads || 0) + (d.metaLeads || 0), 0);
  const sheetPositive =
    chDays.length > 0 && chLeads > 0
      ? Math.round((chPositive / chLeads) * 1000) / 10
      : sheetDays.length > 0 && sheetLeads > 0
        ? Math.round((sheetDays.reduce((t, d) => t + (d.positiveLeads || 0), 0) / sheetLeads) * 1000) / 10
        : null;
  const positivePercentage =
    manualPositive !== null ? manualPositive : weeklyQuality !== null ? Math.round(weeklyQuality * 10) / 10 : sheetPositive;

  const startEditingPositive = () => {
    setPositiveInput(positivePercentage !== null ? String(positivePercentage) : "");
    setIsEditingPositive(true);
  };

  const savePositive = async () => {
    if (!onUpdateScope) return;
    // Empty clears the manual figure.
    const parsed = positiveInput.trim() === "" ? undefined : Number(positiveInput);
    if (parsed !== undefined && (isNaN(parsed) || parsed < 0 || parsed > 100)) {
      toast.error("Enter a percentage between 0 and 100");
      return;
    }
    setSavingPositive(true);
    try {
      await onUpdateScope({ ...client.scope, positivePercentage: parsed });
      setIsEditingPositive(false);
    } catch (err) {
      console.error("Saving positive % failed:", err);
      toast.error(err instanceof Error ? err.message : "Couldn't save the Positive %");
    } finally {
      setSavingPositive(false);
    }
  };

  // "Days till yesterday" = calendar days elapsed in the selected month, not
  // counting today (today's spend/leads are usually still incomplete).
  const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
  const daysTillYesterday = getDaysTillYesterday(selectedMonth, selectedYear);

  // MTD Target = each full-month target prorated to "days till yesterday."
  // Cumulative metrics (Budget, Lead, Site Visits) scale down with days
  // elapsed; rate metrics (CPL, CPSV) are already a per-unit target and don't
  // change with time, so their MTD Target equals the full Target.
  const pace = getPace({
    spend: metrics.amountSpent,
    leads: metrics.totalLeads,
    dailyBudget: client.scope.dailyBudget,
    leadTarget: metrics.targetLeads,
    month: selectedMonth,
    year: selectedYear,
  });
  const { budgetMTDTarget, leadMTDTarget } = pace;

  // CPL Target = blended Budget Target ÷ Lead Target (no separate "target CPL"
  // field exists on scope — this is the natural derived figure).
  const cplTarget = client.scope.totalScope > 0 && metrics.targetLeads > 0
    ? client.scope.totalScope / metrics.targetLeads
    : null;
  const cplMTDTarget = cplTarget;
  const cplMTD = metrics.totalLeads > 0 ? metrics.totalCPL : null;

  const svTarget = client.scope.siteVisitTarget > 0 ? client.scope.siteVisitTarget : null;
  const svMTDTarget = svTarget !== null && daysInMonth > 0 ? (svTarget / daysInMonth) * daysTillYesterday : null;

  const cpsvTarget = client.scope.costPerSiteVisitTarget > 0 ? client.scope.costPerSiteVisitTarget : null;
  const cpsvMTDTarget = cpsvTarget;

  // Budget Over/Under = MTD Target − Amount Spent.
  // Positive = expected spend was more than actual → Underspent (red).
  // Negative = expected spend was less than actual → Overspent (orange).
  const budgetDifference = -pace.spendOverUnder;
  const budgetDiffVariant: Variant = budgetDifference > 0 ? "destructive" : budgetDifference < 0 ? "warning" : "default";
  const budgetDiffLabel = budgetDifference > 0 ? "Underspent" : budgetDifference < 0 ? "Overspent" : "On track";

  // Lead Over/Under = Actual-to-date − MTD Target. Use the same actual figure
  // the "Lead MTD" card shows — metrics.avgDailyLeads is leads ÷ *days with
  // data*, so rescaling it by calendar days elapsed inflates the actual
  // whenever some days have no entries yet.
  const leadDifference = pace.leadOverUnder;
  const leadDiffVariant: Variant = leadDifference < 0 ? "destructive" : leadDifference > 0 ? "success" : "default";
  const leadDiffLabel = leadDifference < 0 ? "Under Target" : leadDifference > 0 ? "Over Target" : "On track";

  // CPL MTD is judged directly against CPL MTD Target: at or under target is
  // good (green), over target is bad (red). Lower CPL = cheaper leads.
  const cplMTDVariant: Variant =
    cplMTDTarget === null || cplMTD === null ? "default" : cplMTD <= cplMTDTarget ? "success" : "destructive";
  const cplMTDLabel =
    cplMTDTarget === null || cplMTD === null
      ? "Spend ÷ Leads"
      : cplMTD <= cplMTDTarget
        ? "At or under target"
        : "Over target";

  // Site Visits Over/Under = Actual − MTD Target. More visits than target is good.
  const svDiff = svMTDTarget !== null && totalSiteVisits !== null ? totalSiteVisits - svMTDTarget : null;
  const svDiffVariant: Variant = svDiff === null ? "default" : svDiff > 0 ? "success" : svDiff < 0 ? "destructive" : "default";
  const svDiffLabel = svDiff === null ? "—" : svDiff > 0 ? "Over Target" : svDiff < 0 ? "Under Target" : "On track";

  // CPSV Over/Under = MTD actual CPSV vs MTD Target CPSV. Lower is good (cheaper visits).
  const cpsvDiff = cpsvMTDTarget !== null && totalCostPerSiteVisit !== null ? totalCostPerSiteVisit - cpsvMTDTarget : null;
  const cpsvDiffVariant: Variant = cpsvDiff === null ? "default" : cpsvDiff > 0 ? "destructive" : cpsvDiff < 0 ? "success" : "default";
  const cpsvDiffLabel = cpsvDiff === null ? "—" : cpsvDiff > 0 ? "Over Target" : cpsvDiff < 0 ? "Under Target" : "On track";

  const monthName = new Date(selectedYear, selectedMonth - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const monthProgress = daysInMonth > 0 ? (daysTillYesterday / daysInMonth) * 100 : 0;
  const hasLeadTarget = metrics.targetLeads > 0;

  // CPL Over/Under mirrors CPSV: actual − target, lower is better.
  const cplDiff = cplMTDTarget !== null && cplMTD !== null ? cplMTD - cplMTDTarget : null;
  const cplDiffLabel = cplDiff === null ? "—" : cplDiff > 0 ? "Over Target" : cplDiff < 0 ? "Under Target" : "On track";


  const siteVisitsCell = isEditingSiteVisits ? (
    <InlineEdit
      label="Site visits"
      value={siteVisitsInput}
      onChange={setSiteVisitsInput}
      onSave={saveSiteVisits}
      onCancel={() => setIsEditingSiteVisits(false)}
      saving={savingSiteVisits}
    />
  ) : (
    <div className="flex items-center justify-end gap-2">
      {onUpdateScope && <EditButton onClick={startEditingSiteVisits} label="Edit site visits" />}
      <span>{totalSiteVisits ?? "—"}</span>
    </div>
  );

  // Positive % is a rate (like CPL), so its MTD target is the monthly target.
  // Higher is better; the gap is shown in percentage points.
  const positiveTarget = client.scope.positivePercentageTarget && client.scope.positivePercentageTarget > 0 ? client.scope.positivePercentageTarget : null;
  const positiveDiff = positiveTarget !== null && positivePercentage !== null ? positivePercentage - positiveTarget : null;
  const positiveVariant: Variant = positiveDiff === null ? "default" : positiveDiff >= 0 ? "success" : "destructive";
  const positiveStatus =
    positiveTarget === null ? "No target set" : positivePercentage === null ? "Not entered yet" : positiveDiff! > 0 ? "Over Target" : positiveDiff! < 0 ? "Under Target" : "On track";
  const positiveCell = isEditingPositive ? (
    <InlineEdit
      label="Positive percentage"
      max={100}
      value={positiveInput}
      onChange={setPositiveInput}
      onSave={savePositive}
      onCancel={() => setIsEditingPositive(false)}
      saving={savingPositive}
    />
  ) : (
    <div className="flex items-center justify-end gap-2">
      {onUpdateScope && <EditButton onClick={startEditingPositive} label="Edit positive percentage" />}
      <span>{positivePercentage !== null ? `${positivePercentage}%` : "—"}</span>
    </div>
  );

  // Per-platform split (Google / Meta) — targets come from the month's scope.
  const platformStats = (["google", "meta"] as const).map((key) => {
    const label = key === "google" ? "Google" : "Meta";
    const leads = client.dailyPerformance.reduce((s, d) => s + ((key === "google" ? d.googleLeads : d.metaLeads) || 0), 0);
    const spend = client.dailyPerformance.reduce((s, d) => s + ((key === "google" ? d.googleSpend : d.metaSpend) || 0), 0);
    const leadTarget = (key === "google" ? client.scope.googleLeads : client.scope.metaLeads) || 0;
    const budget = (key === "google" ? client.scope.googleBudget : client.scope.metaBudget) || 0;
    const scopeCpl = (key === "google" ? client.scope.googleCPL : client.scope.metaCPL) || 0;
    const cplTarget = scopeCpl > 0 ? scopeCpl : budget > 0 && leadTarget > 0 ? budget / leadTarget : null;
    const leadMTD = daysInMonth > 0 ? (leadTarget / daysInMonth) * daysTillYesterday : 0;
    const cpl = leads > 0 ? spend / leads : null;
    const budgetMTD = daysInMonth > 0 ? (budget / daysInMonth) * daysTillYesterday : 0;
    const share = client.scope.totalScope > 0 && budget > 0 ? Math.round((budget / client.scope.totalScope) * 100) : null;
    return { key, label, leads, spend, budget, budgetMTD, share, leadTarget, leadMTD, cplTarget, cpl, active: leadTarget > 0 || budget > 0 || leads > 0 || spend > 0 };
  }).filter((p) => p.active);

  // Over/Under is shown as the gap between the two rounded figures on screen,
  // so it always matches what the reader can subtract themselves.
  const shownGap = (a: number, b: number) => Math.abs(Math.round(a) - Math.round(b));

  type Row = {
    metric: string;
    hint: string;
    target: ReactNode;
    mtdTarget: string;
    actual: ReactNode;
    pace?: { actual: number; target: number; tone: Variant };
    paceLabel?: string;
    editingTarget?: boolean;
    actualLabel?: string;
    diff: string;
    status: string;
    tone: Variant;
  };

  const platformBudgetRows: Row[] = platformStats.map((p) => {
    const gap = p.budgetMTD - p.spend; // positive = underspent
    const tone: Variant = p.budget > 0 ? (gap > 0 ? "destructive" : gap < 0 ? "warning" : "default") : "default";
    return {
      metric: "Budget",
      hint: p.share !== null ? `${p.share}% of total budget · excl. GST` : "excl. GST",
      target: p.budget > 0 ? formatCurrency(p.budget) : "—",
      mtdTarget: p.budget > 0 ? formatCurrency(p.budgetMTD) : "—",
      actual: formatCurrency(p.spend),
      pace: p.budgetMTD > 0 ? { actual: p.spend, target: p.budgetMTD, tone } : undefined,
      diff: p.budget > 0 ? formatCurrency(shownGap(p.budgetMTD, p.spend)) : "—",
      status: p.budget > 0 ? (gap > 0 ? "Underspent" : gap < 0 ? "Overspent" : "On track") : "No budget set",
      tone,
    };
  });

  const platformLeadRows: Row[] = platformStats.map((p) => {
    const diff = p.leads - p.leadMTD;
    const tone: Variant = p.leadTarget > 0 ? (diff < 0 ? "destructive" : diff > 0 ? "success" : "default") : "default";
    return {
      metric: "Leads",
      hint: `${p.label} Ads`,
      target: p.leadTarget > 0 ? p.leadTarget.toLocaleString() : "—",
      mtdTarget: p.leadTarget > 0 ? Math.round(p.leadMTD).toLocaleString() : "—",
      actual: p.leads.toLocaleString(),
      pace: p.leadMTD > 0 ? { actual: p.leads, target: p.leadMTD, tone } : undefined,
      diff: p.leadTarget > 0 ? shownGap(p.leads, p.leadMTD).toLocaleString() : "—",
      status: p.leadTarget > 0 ? (diff < 0 ? "Under Target" : diff > 0 ? "Over Target" : "On track") : "No target set",
      tone,
    };
  });

  const platformCplRows: Row[] = platformStats.map((p) => {
    const diff = p.cplTarget !== null && p.cpl !== null ? p.cpl - p.cplTarget : null;
    const tone: Variant = diff === null ? "default" : diff <= 0 ? "success" : "destructive";
    return {
      metric: "CPL",
      hint: `${formatCurrency(p.spend)} ÷ ${p.leads.toLocaleString()}`,
      target: p.cplTarget !== null ? formatCurrency(p.cplTarget) : "—",
      mtdTarget: p.cplTarget !== null ? formatCurrency(p.cplTarget) : "—",
      actual: p.cpl !== null ? formatCurrency(p.cpl) : "—",
      diff: diff !== null && p.cpl !== null && p.cplTarget !== null ? formatCurrency(shownGap(p.cpl, p.cplTarget)) : "—",
      status: diff === null ? (p.cplTarget === null ? "No target set" : "No leads yet") : diff > 0 ? "Over Target" : diff < 0 ? "Under Target" : "On track",
      tone,
    };
  });

  const overviewRows: Row[] = [
    {
      metric: "Budget",
      hint: "Campaign spend · excl. GST",
      target: formatCurrency(client.scope.totalScope),
      mtdTarget: formatCurrency(budgetMTDTarget),
      actual: formatCurrency(metrics.amountSpent),
      pace: budgetMTDTarget > 0 ? { actual: metrics.amountSpent, target: budgetMTDTarget, tone: budgetDiffVariant } : undefined,
      diff: formatCurrency(shownGap(budgetMTDTarget, metrics.amountSpent)),
      status: budgetDiffLabel,
      tone: budgetDiffVariant,
    },
    {
      metric: "Leads",
      hint: platformStats.length > 1 ? platformStats.map((p) => `${p.label} ${p.leads.toLocaleString()}`).join(" · ") : "Google + Meta",
      target: hasLeadTarget ? metrics.targetLeads.toLocaleString() : "—",
      mtdTarget: hasLeadTarget ? Math.round(leadMTDTarget).toLocaleString() : "—",
      actual: metrics.totalLeads.toLocaleString(),
      pace: hasLeadTarget && leadMTDTarget > 0 ? { actual: metrics.totalLeads, target: leadMTDTarget, tone: leadDiffVariant } : undefined,
      diff: hasLeadTarget ? shownGap(metrics.totalLeads, leadMTDTarget).toLocaleString() : "—",
      status: hasLeadTarget ? leadDiffLabel : "No target set",
      tone: hasLeadTarget ? leadDiffVariant : "default",
    },
    {
      metric: "CPL",
      hint: "Spend ÷ Leads",
      target: cplTarget !== null ? formatCurrency(cplTarget) : "—",
      mtdTarget: cplMTDTarget !== null ? formatCurrency(cplMTDTarget) : "—",
      actual: cplMTD !== null ? formatCurrency(cplMTD) : "—",
      diff: cplDiff !== null && cplMTD !== null && cplMTDTarget !== null ? formatCurrency(shownGap(cplMTD, cplMTDTarget)) : "—",
      status: cplDiff !== null ? cplDiffLabel : cplTarget === null ? "No target set" : "No leads yet",
      tone: cplMTDVariant,
    },
    {
      metric: "Site Visits",
      hint: client.scope.manualSiteVisits !== undefined ? "Manually entered" : "From weekly meetings",
      target: svTarget !== null ? String(svTarget) : "—",
      mtdTarget: svMTDTarget !== null ? String(Math.round(svMTDTarget)) : "—",
      actual: siteVisitsCell,
      pace: svMTDTarget !== null && svMTDTarget > 0 && totalSiteVisits !== null ? { actual: totalSiteVisits, target: svMTDTarget, tone: svDiffVariant } : undefined,
      diff: svDiff !== null && svMTDTarget !== null && totalSiteVisits !== null ? String(shownGap(totalSiteVisits, svMTDTarget)) : "—",
      status: svDiff !== null ? svDiffLabel : "No target set",
      tone: svDiff !== null ? svDiffVariant : "default",
    },
    {
      metric: "CPSV",
      hint: "Spend ÷ Site Visits",
      target: cpsvTarget !== null ? formatCurrency(cpsvTarget) : "—",
      mtdTarget: cpsvMTDTarget !== null ? formatCurrency(cpsvMTDTarget) : "—",
      actual: totalCostPerSiteVisit !== null ? formatCurrency(totalCostPerSiteVisit) : "—",
      diff: cpsvDiff !== null && totalCostPerSiteVisit !== null && cpsvMTDTarget !== null ? formatCurrency(shownGap(totalCostPerSiteVisit, cpsvMTDTarget)) : "—",
      status: cpsvDiff !== null ? cpsvDiffLabel : cpsvTarget === null ? "No target set" : "No site visits yet",
      tone: cpsvDiff !== null ? cpsvDiffVariant : "default",
    },
    {
      metric: "Positive %",
      hint:
        manualPositive !== null
          ? "Lead quality · manually entered"
          : weeklyQuality !== null
            ? "Lead quality · from weekly meetings"
            : sheetPositive !== null
              ? "Lead quality · from the client's sheet"
              : "Lead quality · from weekly meetings",
      target: positiveTarget !== null ? `${positiveTarget}%` : "—",
      mtdTarget: positiveTarget !== null ? `${positiveTarget}%` : "—",
      actual: positiveCell,
      pace: positiveTarget !== null && positivePercentage !== null ? { actual: positivePercentage, target: positiveTarget, tone: positiveVariant } : undefined,
      paceLabel: "Actual vs target",
      diff: positiveDiff !== null ? `${Math.abs(Math.round(positiveDiff * 10) / 10)} pts` : "—",
      status: positiveStatus,
      tone: positiveVariant,
    },
  ];

  const offTarget = (rows: Row[]) => rows.filter((r) => r.tone === "destructive").length;
  const tabs = [
    { value: "overview", label: "Overview", dot: null as string | null, alerts: offTarget(overviewRows) },
    ...platformStats.map((p, idx) => ({
      value: p.key,
      label: `${p.label} Ads`,
      dot: PLATFORM_DOT[p.key],
      alerts: offTarget([platformBudgetRows[idx], platformLeadRows[idx], platformCplRows[idx]]),
    })),
  ];
  // A platform tab can vanish when switching clients; fall back to Overview.
  const activeTab = tabs.some((t) => t.value === tab) ? tab : "overview";

  // One card per metric: status up top, the MTD actual as the headline, pace
  // against the MTD target, then the targets and gap underneath.
  // A render function (not a component) so inline editors keep focus.
  const renderCard = (r: Row) => {
    const pacePct = r.pace && r.pace.target > 0 ? (r.pace.actual / r.pace.target) * 100 : null;
    const lowerIsBetter = r.metric === "CPL" || r.metric === "CPSV";
    return (
      <article
        key={`${r.metric}-${r.hint}`}
        className={cn(
          "flex min-w-0 flex-col rounded-2xl border bg-card/80 p-4 transition-colors",
          r.tone === "destructive" && "border-destructive/30",
        )}
        aria-label={r.metric}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{r.metric}</h3>
            <p className="truncate text-xs text-muted-foreground/80" title={r.hint}>{r.hint}</p>
          </div>
          <StatusPill tone={r.tone}>{r.status}</StatusPill>
        </div>

        <div className="mt-3 font-display text-2xl font-bold tabular-nums">
          <div className="flex items-center">{r.actual}</div>
        </div>
        <p className="text-xs text-muted-foreground">{r.actualLabel ?? "Month to date"}</p>

        <div className="mt-3 min-h-[28px]">
          {pacePct !== null ? (
            <div title={`${Math.round(pacePct)}% of MTD target`}>
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">{r.paceLabel ?? "Pace vs MTD target"}</span>
                <span className={cn("font-semibold tabular-nums", TONE_TEXT[r.pace!.tone])}>{Math.round(pacePct)}%</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-foreground/10" aria-hidden="true">
                <div className={cn("h-full rounded-full", TONE_BAR[r.pace!.tone])} style={{ width: `${Math.min(100, pacePct)}%` }} />
              </div>
            </div>
          ) : lowerIsBetter ? (
            <p className="text-xs text-muted-foreground">Lower is better</p>
          ) : null}
        </div>

        <dl className="mt-3 grid grid-cols-3 gap-2 border-t pt-3 text-xs tabular-nums">
          <div className={cn("min-w-0", r.editingTarget && "col-span-3")}>
            <dt className="text-muted-foreground">Monthly target</dt>
            <dd className={cn("mt-0.5 text-sm font-medium", typeof r.target === "string" && "truncate")}>{r.target}</dd>
          </div>
          {!r.editingTarget && (
            <>
              <div className="min-w-0">
                <dt className="text-muted-foreground">MTD target</dt>
                <dd className="mt-0.5 truncate text-sm font-medium">{r.mtdTarget}</dd>
              </div>
              <div className="min-w-0 text-right">
                <dt className="text-muted-foreground">Over / under</dt>
                <dd className={cn("mt-0.5 truncate text-sm font-semibold", TONE_TEXT[r.tone])}>{r.diff}</dd>
              </div>
            </>
          )}
        </dl>
      </article>
    );
  };

  // Cards for figures that have no target row (lead quality, budget share).
  const renderInfoCard = (label: string, value: ReactNode, sub: ReactNode, action?: ReactNode) => (
    <article className="flex min-w-0 flex-col rounded-2xl border border-dashed bg-card/50 p-4" aria-label={label}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</h3>
        {action}
      </div>
      <div className="mt-3 font-display text-2xl font-bold tabular-nums">{value}</div>
      <p className="mt-auto pt-3 text-xs text-muted-foreground">{sub}</p>
    </article>
  );

  return (
    <section className="glass rounded-3xl p-5 sm:p-6" aria-label="QC scorecard">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">QC Scorecard</h2>
          <p className="text-sm text-muted-foreground">{monthName} · targets vs month-to-date actuals</p>
        </div>
        <div className="flex min-w-[200px] flex-col items-end gap-1.5">
          <span className="text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">{daysTillYesterday}</span> of {daysInMonth} days elapsed
          </span>
          <div className="h-1.5 w-48 overflow-hidden rounded-full bg-foreground/10" aria-hidden="true">
            <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, monthProgress)}%` }} />
          </div>
        </div>
      </div>

      <TabsPrimitive.Root value={activeTab} onValueChange={setTab}>
        {/* Underline tabs: a second level under the page's pill tabs */}
        <TabsPrimitive.List aria-label="Scorecard view" className="mb-5 flex gap-6 border-b">
          {tabs.map((t) => (
            <TabsPrimitive.Trigger
              key={t.value}
              value={t.value}
              className="-mb-px inline-flex items-center gap-2 border-b-2 border-transparent pb-2.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=active]:border-primary data-[state=active]:font-semibold data-[state=active]:text-foreground"
            >
              {t.dot && <span aria-hidden="true" className={cn("h-2 w-2 rounded-full", t.dot)} />}
              {t.label}
              {t.alerts > 0 && (
                <span className="rounded-full bg-destructive/10 px-1.5 text-[11px] font-semibold tabular-nums text-destructive" title={`${t.alerts} metric${t.alerts === 1 ? "" : "s"} off target`}>
                  {t.alerts}
                </span>
              )}
            </TabsPrimitive.Trigger>
          ))}
        </TabsPrimitive.List>

        <TabsPrimitive.Content value="overview" className="focus-visible:outline-none">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {overviewRows.map(renderCard)}
          </div>
        </TabsPrimitive.Content>

        {platformStats.map((p, idx) => (
          <TabsPrimitive.Content key={p.key} value={p.key} className="focus-visible:outline-none">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {[platformBudgetRows[idx], platformLeadRows[idx], platformCplRows[idx]].map(renderCard)}
              {renderInfoCard(
                "Share of budget",
                p.share !== null ? `${p.share}%` : "—",
                p.budget > 0 ? `${formatCurrency(p.budget)} of ${formatCurrency(client.scope.totalScope)}` : "No budget set",
              )}
            </div>
          </TabsPrimitive.Content>
        ))}
      </TabsPrimitive.Root>
    </section>
  );
};
