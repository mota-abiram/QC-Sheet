import { ClientScope, DailyPerformance } from "@/types/dashboard";
import { formatCurrency } from "@/utils/calculations";
import { shareToWhatsApp } from "@/utils/whatsapp";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Check, ChevronDown, Copy, Share2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

interface PerformanceTableProps {
  dailyPerformance: DailyPerformance[];
  clientName?: string;
  scope?: ClientScope | null;
}

export const PerformanceTable = ({ dailyPerformance, clientName, scope }: PerformanceTableProps) => {
  const [isOpen, setIsOpen] = useState(false);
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

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen}>
      <Card className="transition-shadow duration-200 hover:shadow-md">
        <CardHeader>
          <CollapsibleTrigger className="w-full group">
            <div className="flex items-center justify-between">
              <CardTitle className="transition-colors group-hover:text-primary">Daily Performance</CardTitle>
              <ChevronDown
                className={`h-5 w-5 transition-transform duration-200 text-muted-foreground group-hover:text-primary ${isOpen ? 'rotate-180' : ''}`}
              />
            </div>
          </CollapsibleTrigger>
        </CardHeader>
        <CollapsibleContent>
          <CardContent>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-[180px]">Date</TableHead>
                    <TableHead className="text-right">Google Spend</TableHead>
                    <TableHead className="text-right">Google Leads</TableHead>
                    <TableHead className="text-right">Google CPL</TableHead>
                    <TableHead className="text-right">Meta Spend</TableHead>
                    <TableHead className="text-right">Meta Leads</TableHead>
                    <TableHead className="text-right">Meta CPL</TableHead>
                    <TableHead className="text-right">Total Spend</TableHead>
                    <TableHead className="text-right">Total Leads</TableHead>
                    <TableHead className="text-right">Avg CPL</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredPerformance.map((day) => (
                    <TableRow key={day.date}>
                      <TableCell className="font-medium">
                        {formatDate(day.date)}
                      </TableCell>
                      <TableCell className="text-right">
                        {hasData(day) ? formatCurrency(day.googleSpend) : "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        {hasData(day) ? day.googleLeads : "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        {hasData(day) ? formatCurrency(day.googleCPL) : "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        {hasData(day) ? formatCurrency(day.metaSpend) : "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        {hasData(day) ? day.metaLeads : "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        {hasData(day) ? formatCurrency(day.metaCPL) : "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        {hasData(day) ? formatCurrency(day.googleSpend + day.metaSpend) : "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        {hasData(day) ? day.googleLeads + day.metaLeads : "—"}
                      </TableCell>
                      <TableCell className="text-right font-semibold">
                        {hasData(day) ? formatCurrency(day.averageCPL) : "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        {hasData(day) && (
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleCopy(day)}
                              title="Copy report text"
                            >
                              {copiedDate === day.date ? (
                                <Check className="h-4 w-4 text-success" />
                              ) : (
                                <Copy className="h-4 w-4" />
                              )}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleShare(day)}
                              title="Share on WhatsApp"
                            >
                              <Share2 className="h-4 w-4" />
                            </Button>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
};
