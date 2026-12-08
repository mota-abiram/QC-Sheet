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

  const th = "px-3 py-2 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap";
  const td = "px-3 py-2.5 text-right tabular-nums whitespace-nowrap";
  const groupStart = "border-l border-border/60";
  const totalBg = "bg-foreground/[0.03]";

  const money = (v: number) => formatCurrency(v);
  const cplCell = (spend: number, leads: number, target?: number) => {
    const v = cpl(spend, leads);
    return (
      <span className={cn("font-medium", cplClass(v, target))} title={cplTitle(v, target)}>
        {v ? money(v) : "—"}
      </span>
    );
  };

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
          <div className="mt-5 max-h-[560px] overflow-auto rounded-2xl border bg-card/60">
            <table className="w-full min-w-[1000px] border-collapse text-sm">
              <thead className="sticky top-0 z-10 bg-card shadow-[0_1px_0_hsl(var(--border))]">
                <tr>
                  <th rowSpan={2} scope="col" className={cn(th, "text-left align-bottom")}>Date</th>
                  {(["google", "meta"] as const).map((k) => (
                    <th key={k} colSpan={3} scope="colgroup" className={cn("px-3 pt-3 pb-1 text-left text-xs font-semibold", groupStart)}>
                      <span className="inline-flex items-center gap-1.5">
                        <span aria-hidden="true" className={cn("h-2 w-2 rounded-full", PLATFORM_DOT[k])} />
                        {PLATFORM_LABEL[k]}
                      </span>
                    </th>
                  ))}
                  <th colSpan={3} scope="colgroup" className={cn("px-3 pt-3 pb-1 text-left text-xs font-semibold", groupStart, totalBg)}>
                    Total
                  </th>
                  <th rowSpan={2} scope="col" className={cn(th, "align-bottom")}>
                    <span className="sr-only">Report</span>
                  </th>
                </tr>
                <tr>
                  {[0, 1, 2].map((g) =>
                    ["Spend", "Leads", "CPL"].map((h, i) => (
                      <th key={`${g}-${h}`} scope="col" className={cn(th, i === 0 && groupStart, g === 2 && totalBg)}>
                        {h}
                      </th>
                    )),
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.map((day) => {
                  const d = shortDate(day.date);
                  const has = hasData(day);
                  const ts = day.googleSpend + day.metaSpend;
                  const tl = day.googleLeads + day.metaLeads;
                  const isBest = best?.date === day.date;
                  return (
                    <tr key={day.date} className="group border-t border-border/60 transition-colors hover:bg-foreground/[0.025]">
                      <th scope="row" className="px-3 py-2.5 text-left font-normal whitespace-nowrap">
                        <span className="font-medium tabular-nums">{d.day}</span>
                        <span className={cn("ml-2 text-xs", d.weekend ? "text-primary" : "text-muted-foreground")}>{d.weekday}</span>
                        {isBest && (
                          <span className="ml-2 rounded-full bg-success/10 px-1.5 py-0.5 text-[10px] font-semibold text-success">Best day</span>
                        )}
                      </th>
                      {has ? (
                        <>
                          <td className={cn(td, groupStart)}>{money(day.googleSpend)}</td>
                          <td className={td}>{day.googleLeads}</td>
                          <td className={td}>{cplCell(day.googleSpend, day.googleLeads, scope?.googleCPL)}</td>
                          <td className={cn(td, groupStart)}>{money(day.metaSpend)}</td>
                          <td className={td}>{day.metaLeads}</td>
                          <td className={td}>{cplCell(day.metaSpend, day.metaLeads, scope?.metaCPL)}</td>
                          <td className={cn(td, groupStart, totalBg, "font-semibold")}>{money(ts)}</td>
                          <td className={cn(td, totalBg, "font-semibold")}>{tl}</td>
                          <td className={cn(td, totalBg)}>{cplCell(ts, tl, scope?.averageCPL)}</td>
                        </>
                      ) : (
                        <td colSpan={9} className={cn("px-3 py-2.5 text-center text-xs text-muted-foreground", groupStart)}>
                          No data entered for this day
                        </td>
                      )}
                      <td className="px-2 py-1.5 text-right">
                        {has && (
                          <div className="flex items-center justify-end gap-0.5 opacity-60 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleCopy(day)} title="Copy report text" aria-label={`Copy report for ${d.day}`}>
                              {copiedDate === day.date ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
                            </Button>
                            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleShare(day)} title="Share on WhatsApp" aria-label={`Share report for ${d.day} on WhatsApp`}>
                              <Share2 className="h-4 w-4" />
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              {withData.length > 0 && (
                <tfoot className="sticky bottom-0 bg-card shadow-[0_-1px_0_hsl(var(--border))]">
                  <tr className="font-semibold">
                    <th scope="row" className="px-3 py-3 text-left">Month to date</th>
                    <td className={cn(td, groupStart)}>{money(totals.gs)}</td>
                    <td className={td}>{totals.gl}</td>
                    <td className={td}>{cplCell(totals.gs, totals.gl, scope?.googleCPL)}</td>
                    <td className={cn(td, groupStart)}>{money(totals.ms)}</td>
                    <td className={td}>{totals.ml}</td>
                    <td className={td}>{cplCell(totals.ms, totals.ml, scope?.metaCPL)}</td>
                    <td className={cn(td, groupStart, totalBg)}>{money(totals.gs + totals.ms)}</td>
                    <td className={cn(td, totalBg)}>{totals.gl + totals.ml}</td>
                    <td className={cn(td, totalBg)}>{cplCell(totals.gs + totals.ms, totals.gl + totals.ml, scope?.averageCPL)}</td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          {scope && (
            <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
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
