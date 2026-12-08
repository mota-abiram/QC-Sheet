import { ClientScope, DailyPerformance } from "@/types/dashboard";
import { formatCurrency } from "@/utils/calculations";
import { shareToWhatsApp } from "@/utils/whatsapp";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Check, ChevronDown, Copy, Share2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { PLATFORM_DOT, PLATFORM_LABEL } from "./platform-colors";

interface PerformanceTableProps {
  dailyPerformance: DailyPerformance[];
  clientName?: string;
  scope?: ClientScope | null;
}

export const PerformanceTable = ({ dailyPerformance, clientName, scope }: PerformanceTableProps) => {
  const [isOpen, setIsOpen] = useState(true);
  const [copiedDate, setCopiedDate] = useState<string | null>(null);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  // Filter out future dates - only show up to today, sorted descending
  const filteredPerformance = dailyPerformance
    .filter(day => {
      const dayDate = new Date(day.date);
      dayDate.setHours(0, 0, 0, 0);
      return dayDate <= today;
    })
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  // Check if a row has any actual data (non-zero values)
  const hasData = (day: DailyPerformance) => {
    return day.googleSpend > 0 || day.googleLeads > 0 || day.metaSpend > 0 || day.metaLeads > 0;
  };

  // Shared by both the WhatsApp share and the copy-to-clipboard buttons so the
  // pasted text is byte-identical to what the share link would prefill.
  const buildMessage = (day: DailyPerformance) => {
    const dayDate = new Date(day.date);
    dayDate.setHours(0, 0, 0, 0);

    // Calculate cumulative spend and leads up to this date
    const cumulative = dailyPerformance.reduce(
      (acc, d) => {
        const dDate = new Date(d.date);
        dDate.setHours(0, 0, 0, 0);
        if (dDate <= dayDate) {
          acc.spend += d.googleSpend + d.metaSpend;
          acc.leads += d.googleLeads + d.metaLeads;
        }
        return acc;
      },
      { spend: 0, leads: 0 }
    );

    const totalSpend = day.googleSpend + day.metaSpend;
    const totalLeads = day.googleLeads + day.metaLeads;

    let message = `*Daily Performance Report*\n`;
    message += `*Date:* ${formatDate(day.date)}\n`;
    if (clientName) message += `*Client:* ${clientName}\n\n`;

    message += `*Google Ads:*\n`;
    message += `Spend: ${formatCurrency(day.googleSpend)}\n`;
    message += `Leads: ${day.googleLeads}\n`;
    message += `CPL: ${formatCurrency(day.googleCPL)}\n\n`;

    message += `*Meta Ads:*\n`;
    message += `Spend: ${formatCurrency(day.metaSpend)}\n`;
    message += `Leads: ${day.metaLeads}\n`;
    message += `CPL: ${formatCurrency(day.metaCPL)}\n\n`;

    message += `*Overall:*\n`;
    message += `Total Spend: ${formatCurrency(cumulative.spend)} / ${scope ? formatCurrency(scope.totalScope) : "—"}\n`;
    message += `Total Leads: ${cumulative.leads} / ${scope ? scope.target : "—"}\n`;
    message += `Avg CPL: ${formatCurrency(day.averageCPL)}`;

    return message;
  };

  const handleShare = (day: DailyPerformance) => {
    shareToWhatsApp(buildMessage(day));
  };

  const handleCopy = async (day: DailyPerformance) => {
    const message = buildMessage(day);
    try {
      await navigator.clipboard.writeText(message);
      setCopiedDate(day.date);
      setTimeout(() => setCopiedDate((current) => (current === day.date ? null : current)), 2000);
      toast.success("Report copied — paste it into WhatsApp");
    } catch {
      toast.error("Couldn't copy the report. Check clipboard permissions.");
    }
  };

  const isoParts = (d: string) => d.split("-").map(Number);
  const shortDate = (d: string) => {
    const [y, m, dd] = isoParts(d);
    const date = new Date(y, m - 1, dd);
    return {
      day: date.toLocaleDateString("en-IN", { day: "2-digit", month: "short" }),
      weekday: date.toLocaleDateString("en-IN", { weekday: "short" }),
      weekend: date.getDay() === 0 || date.getDay() === 6,
    };
  };

  /** CPL vs target: green at/under, amber up to 15% over, red beyond. */
  const cplClass = (cpl: number, target?: number) => {
    if (!cpl || !target) return "";
    if (cpl <= target) return "text-success";
    if (cpl <= target * 1.15) return "text-warning";
    return "text-destructive";
  };
  const cplTitle = (cpl: number, target?: number) =>
    target && cpl ? `Target ${formatCurrency(target)} · ${cpl <= target ? "on target" : `${Math.round(((cpl - target) / target) * 100)}% above`}` : undefined;

  const rows = filteredPerformance;
  const withData = rows.filter(hasData);
  const totals = withData.reduce(
    (t, d) => ({ gs: t.gs + d.googleSpend, gl: t.gl + d.googleLeads, ms: t.ms + d.metaSpend, ml: t.ml + d.metaLeads }),
    { gs: 0, gl: 0, ms: 0, ml: 0 },
  );
  const cpl = (spend: number, leads: number) => (leads > 0 ? spend / leads : 0);
  const best = withData.reduce<DailyPerformance | null>(
    (b, d) => (d.googleLeads + d.metaLeads > (b ? b.googleLeads + b.metaLeads : 0) ? d : b),
    null,
  );

  const money = (v: number) => formatCurrency(v);
  const cplValue = (spend: number, leads: number, target?: number, big = false) => {
    const v = cpl(spend, leads);
    return (
      <span className={cn(big ? "font-semibold" : "font-medium", cplClass(v, target))} title={cplTitle(v, target)}>
        {v ? money(v) : "—"}
      </span>
    );
  };

  // Spend · leads · CPL for one platform, as a compact row inside a card.
  const platformRow = (key: "google" | "meta", spend: number, leads: number, target?: number) => (
    <div className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-x-3 text-xs tabular-nums">
      <span className="inline-flex min-w-0 items-center gap-1.5 text-muted-foreground">
        <span aria-hidden="true" className={cn("h-2 w-2 shrink-0 rounded-full", PLATFORM_DOT[key])} />
        <span className="truncate">{PLATFORM_LABEL[key].replace(" Ads", "")}</span>
      </span>
      <span className="text-right">{money(spend)}</span>
      <span className="w-14 text-right">{leads} leads</span>
      <span className="w-16 text-right">{cplValue(spend, leads, target)}</span>
    </div>
  );

  // Headline figures shared by the day cards and the month-to-date card.
  const headline = (spend: number, leads: number) => (
    <dl className="mt-3 grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1.2fr)] gap-2 tabular-nums">
      <div className="min-w-0">
        <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Spend</dt>
        <dd className="truncate font-display text-lg font-bold">{money(spend)}</dd>
      </div>
      <div className="min-w-0">
        <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Leads</dt>
        <dd className="font-display text-lg font-bold">{leads}</dd>
      </div>
      <div className="min-w-0 text-right">
        <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">CPL</dt>
        <dd className="truncate font-display text-lg">{cplValue(spend, leads, scope?.averageCPL, true)}</dd>
      </div>
    </dl>
  );

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen}>
      <section className="glass rounded-3xl p-5 sm:p-6" aria-label="Daily performance">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Daily performance</h2>
            <p className="text-sm text-muted-foreground">
              {withData.length} day{withData.length === 1 ? "" : "s"} with data · newest first · spend excl. GST
            </p>
          </div>
          <CollapsibleTrigger asChild>
            <Button variant="outline" size="sm" className="gap-1.5">
              {isOpen ? "Hide days" : "Show days"}
              <ChevronDown className={cn("h-4 w-4 transition-transform duration-200", isOpen && "rotate-180")} />
            </Button>
          </CollapsibleTrigger>
        </div>

        <CollapsibleContent>
          <ul className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {withData.length > 0 && (
              <li className="flex min-w-0 flex-col rounded-2xl border border-primary/40 bg-primary/[0.06] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">Month to date</h3>
                  <span className="text-xs text-muted-foreground">{withData.length} days</span>
                </div>
                {headline(totals.gs + totals.ms, totals.gl + totals.ml)}
                <div className="mt-auto space-y-1.5 border-t pt-3">
                  {platformRow("google", totals.gs, totals.gl, scope?.googleCPL)}
                  {platformRow("meta", totals.ms, totals.ml, scope?.metaCPL)}
                </div>
              </li>
            )}
            {rows.map((day) => {
              const d = shortDate(day.date);
              const has = hasData(day);
              const isBest = best?.date === day.date;
              return (
                <li
                  key={day.date}
                  className={cn(
                    "group flex min-w-0 flex-col rounded-2xl border p-4 transition-colors",
                    has ? "bg-card/80 hover:bg-card" : "border-dashed bg-transparent",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-sm font-semibold tabular-nums">
                      {d.day}
                      <span className={cn("text-xs font-normal", d.weekend ? "text-primary" : "text-muted-foreground")}>{d.weekday}</span>
                      {isBest && (
                        <span className="rounded-full bg-success/10 px-1.5 py-0.5 text-[10px] font-semibold text-success">Best day</span>
                      )}
                    </h3>
                    {has && (
                      <div className="-mr-1.5 -mt-1.5 flex shrink-0 items-center opacity-60 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleCopy(day)} title="Copy report text" aria-label={`Copy report for ${d.day}`}>
                          {copiedDate === day.date ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
                        </Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleShare(day)} title="Share on WhatsApp" aria-label={`Share report for ${d.day} on WhatsApp`}>
                          <Share2 className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </div>
                  {has ? (
                    <>
                      {headline(day.googleSpend + day.metaSpend, day.googleLeads + day.metaLeads)}
                      <div className="mt-auto space-y-1.5 border-t pt-3">
                        {platformRow("google", day.googleSpend, day.googleLeads, scope?.googleCPL)}
                        {platformRow("meta", day.metaSpend, day.metaLeads, scope?.metaCPL)}
                      </div>
                    </>
                  ) : (
                    <p className="flex flex-1 items-center justify-center py-6 text-xs text-muted-foreground">No data entered for this day</p>
                  )}
                </li>
              );
            })}
          </ul>
          {scope && (
            <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>CPL against target:</span>
              <span className="text-success">● on target</span>
              <span className="text-warning">● up to 15% above</span>
              <span className="text-destructive">● more than 15% above</span>
              <span>· hover a CPL for its target</span>
            </p>
          )}
        </CollapsibleContent>
      </section>
    </Collapsible>
  );
};
