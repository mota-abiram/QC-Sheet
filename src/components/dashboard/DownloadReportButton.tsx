import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Download, FileText, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import dmLogoLight from "@/assets/dmdark1.png";

interface DownloadReportButtonProps {
  clientId: string;
  clientName: string;
  month: number;
  year: number;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const REPORT_SECTIONS = [
  { id: "summary", label: "Monthly Summary (Budget & Leads)" },
  { id: "daily", label: "Daily Performance Table" },
  { id: "activities", label: "Marketing Activities" },
  { id: "weekly", label: "Weekly Meeting Data" },
  { id: "scope", label: "Scope vs Deliverables" },
];

export const DownloadReportButton = ({ clientId, clientName, month, year }: DownloadReportButtonProps) => {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedSections, setSelectedSections] = useState<string[]>(["summary", "daily", "activities"]);
  const [generating, setGenerating] = useState(false);
  const [format, setFormat] = useState<"excel" | "pdf">("excel");

  // Client-facing Excel report (Summary, Meta & Google campaigns, Quality,
  // Analysis). exceljs is loaded only when this runs.
  const generateExcel = async () => {
    setGenerating(true);
    try {
      const pad = (n: number) => String(n).padStart(2, "0");
      const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      const monthStart = new Date(year, month - 1, 1);
      const monthEnd = new Date(year, month, 0);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const end = monthEnd < today ? monthEnd : today;
      if (end < monthStart) {
        toast.error("This month hasn't started yet");
        return;
      }
      const startDate = iso(monthStart);
      const endDate = iso(end);
      const daysInPeriod = end.getDate();
      const fmtDay = (d: Date) => d.toLocaleDateString("en-US", { month: "long", day: "numeric" });

      const [clientRes, perfRes, weeklyRes, scopeRes, campaignsRes, report] = await Promise.all([
        supabase.from("clients").select("display_name, location, configuration").eq("id", clientId).maybeSingle(),
        supabase.from("daily_performance").select("google_spend, google_leads, meta_spend, meta_leads").eq("client_id", clientId).gte("date", startDate).lte("date", endDate),
        supabase.from("weekly_meetings").select("positive_leads_meta, positive_leads_google, site_visits_actual").eq("client_id", clientId).eq("month", month).eq("year", year),
        supabase.from("client_scopes").select("total_scope, target, average_cpl, site_visit_target, positive_percentage_target, manual_site_visits").eq("client_id", clientId).eq("month", month).eq("year", year).maybeSingle(),
        supabase.functions.invoke("campaign-report", { body: { clientId, startDate, endDate } }),
        import("@/utils/clientReport"),
      ]);
      if (perfRes.error) throw perfRes.error;

      const perf = perfRes.data ?? [];
      const sum = (k: "google_spend" | "google_leads" | "meta_spend" | "meta_leads") => perf.reduce((t, r) => t + Number(r[k] || 0), 0);
      const weekly = weeklyRes.data ?? [];
      const sumWeekly = (k: "positive_leads_meta" | "positive_leads_google" | "site_visits_actual") => {
        const vals = weekly.map((w) => w[k]).filter((v): v is number => v !== null && v !== undefined);
        return vals.length ? vals.reduce((a, b) => a + Number(b), 0) : null;
      };
      const scope = scopeRes.data;
      const campaigns = campaignsRes.error ? null : (campaignsRes.data as { google: unknown; meta: unknown } | null);
      const sideError = { error: campaignsRes.error?.message ?? "Campaign data unavailable" };

      const buf = await report.buildClientReport({
        clientName: clientRes.data?.display_name || clientName,
        location: clientRes.data?.location ?? undefined,
        configuration: clientRes.data?.configuration ?? undefined,
        periodLabel: `${fmtDay(monthStart)} – ${fmtDay(end)}, ${year}`,
        monthLabel: `${MONTHS[month - 1].slice(0, 3)}${year}`,
        daysInPeriod,
        google: (campaigns ? campaigns.google : sideError) as never,
        meta: (campaigns ? campaigns.meta : sideError) as never,
        totals: {
          meta: { spend: sum("meta_spend"), leads: sum("meta_leads") },
          google: { spend: sum("google_spend"), leads: sum("google_leads") },
        },
        positive: { meta: sumWeekly("positive_leads_meta"), google: sumWeekly("positive_leads_google") },
        siteVisits: scope?.manual_site_visits ?? sumWeekly("site_visits_actual"),
        targets: {
          budget: Number(scope?.total_scope) || 0,
          leads: Number(scope?.target) || 0,
          cpl: Number(scope?.average_cpl) || null,
          siteVisits: Number(scope?.site_visit_target) || 0,
          positivePct: Number(scope?.positive_percentage_target) || null,
        },
      });

      const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = report.reportFileName(clientRes.data?.display_name || clientName, `${MONTHS[month - 1].slice(0, 3)}${year}`);
      a.click();
      URL.revokeObjectURL(url);

      const failed = [campaigns?.google, campaigns?.meta].some((x) => x && typeof x === "object" && "error" in x) || !campaigns;
      if (failed) toast.warning("Report downloaded, but some campaign data couldn't be loaded — see the campaign tabs.");
      else toast.success("Excel report downloaded");
      setDialogOpen(false);
    } catch (err) {
      console.error("Excel report failed:", err);
      toast.error("Couldn't build the Excel report");
    } finally {
      setGenerating(false);
    }
  };

  const toggleSection = (id: string) => {
    setSelectedSections(prev =>
      prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id]
    );
  };

  const loadImageAsBase64 = (src: string): Promise<string> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('Image load failed'));
      img.src = src;
    });
  };

  const formatCurrency = (n: number) =>
    `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

  const generatePDF = async () => {
    if (selectedSections.length === 0) {
      toast.error("Please select at least one section");
      return;
    }
    setGenerating(true);

    try {
      // Fetch all needed data in parallel
      const [scopeRes, perfRes, activitiesRes, activityTypesRes, weeklyRes, clientRes] = await Promise.all([
        supabase.from('client_scopes').select('*').eq('client_id', clientId).eq('month', month).eq('year', year).single(),
        supabase.from('daily_performance').select('*').eq('client_id', clientId).eq('month', month).eq('year', year).order('date', { ascending: false }),
        supabase.from('marketing_activity_entries').select('*, activity_types(display_name)').eq('client_id', clientId).eq('month', month).eq('year', year),
        supabase.from('client_activity_types').select('*, activity_types(display_name)').eq('client_id', clientId),
        supabase.from('weekly_meetings').select('*').eq('client_id', clientId).eq('month', month).eq('year', year).order('week_number'),
        supabase.from('clients').select('logo_url, display_name').eq('id', clientId).single(),
      ]);

      const scope = scopeRes.data;
      const dailyPerf = perfRes.data || [];
      const actEntries = activitiesRes.data || [];
      const actTypes = activityTypesRes.data || [];
      const weeklyMeetings = weeklyRes.data || [];
      const clientData = clientRes.data;

      const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();
      const primaryColor: [number, number, number] = [251, 191, 36]; // brand yellow
      const darkColor: [number, number, number] = [17, 17, 17];
      const lightGray: [number, number, number] = [245, 245, 245];
      const medGray: [number, number, number] = [180, 180, 180];

      // ── COVER / HEADER ──────────────────────────────────────────────────────
      // Top bar
      doc.setFillColor(...darkColor);
      doc.rect(0, 0, pageW, 40, 'F');

      // DM Logo
      try {
        const dmBase64 = await loadImageAsBase64(dmLogoLight);
        doc.addImage(dmBase64, 'PNG', pageW - 55, 6, 45, 18);
      } catch (_) { }

      // Client Logo (if available)
      if (clientData?.logo_url) {
        try {
          const clientBase64 = await loadImageAsBase64(clientData.logo_url);
          doc.addImage(clientBase64, 'PNG', 10, 6, 40, 18);
        } catch (_) { }
      }

      // Title area
      doc.setFillColor(...primaryColor);
      doc.rect(0, 40, pageW, 22, 'F');
      doc.setFontSize(16);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(...darkColor);
      doc.text(`${clientName}`, 14, 52);
      doc.setFontSize(10);
      doc.setFont("helvetica", "normal");
      doc.text(`Monthly Performance Report — ${MONTHS[month - 1]} ${year}`, 14, 59);

      // Generated date
      doc.setFontSize(8);
      doc.setTextColor(...medGray);
      doc.text(`Generated: ${new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`, pageW - 14, 59, { align: 'right' });

      let currentY = 72;

      const addSectionHeader = (title: string, icon = '●') => {
        if (currentY > pageH - 40) { doc.addPage(); currentY = 20; }
        doc.setFillColor(...primaryColor);
        doc.rect(10, currentY - 5, pageW - 20, 10, 'F');
        doc.setFontSize(11);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(...darkColor);
        doc.text(`${icon}  ${title}`, 14, currentY + 1);
        currentY += 10;
      };

      // ── SUMMARY ─────────────────────────────────────────────────────────────
      if (selectedSections.includes("summary") && scope) {
        addSectionHeader("Monthly Budget & Performance Summary", "📊");
        currentY += 2;

        const totalSpent = dailyPerf.reduce((s, d) => s + (d.google_spend || 0) + (d.meta_spend || 0), 0);
        const totalLeads = dailyPerf.reduce((s, d) => s + (d.google_leads || 0) + (d.meta_leads || 0), 0);
        const avgCPL = totalLeads > 0 ? totalSpent / totalLeads : 0;
        const budgetUsed = scope.total_scope > 0 ? (totalSpent / scope.total_scope) * 100 : 0;

        const summaryData = [
          ["Total Scope", formatCurrency(scope.total_scope), "Total Spent (MTD)", formatCurrency(totalSpent)],
          ["Google Budget", formatCurrency(scope.google_budget), "Meta Budget", formatCurrency(scope.meta_budget)],
          ["Leads Target", scope.target?.toString() || "0", "Total Leads", totalLeads.toString()],
          ["Avg CPL Target", formatCurrency(scope.average_cpl || 0), "Actual Avg CPL", formatCurrency(avgCPL)],
          ["Budget Used", `${budgetUsed.toFixed(1)}%`, "Budget Left", formatCurrency(Math.max(0, scope.total_scope - totalSpent))],
          ["Site Visit Target", scope.site_visit_target?.toString() || "0", "Cost/SV Target", formatCurrency(scope.cost_per_site_visit_target || 0)],
        ];

        autoTable(doc, {
          startY: currentY,
          body: summaryData,
          theme: 'grid',
          styles: { fontSize: 9, cellPadding: 3 },
          columnStyles: {
            0: { fontStyle: 'bold', fillColor: lightGray, textColor: darkColor, cellWidth: 45 },
            1: { textColor: darkColor, cellWidth: 45 },
            2: { fontStyle: 'bold', fillColor: lightGray, textColor: darkColor, cellWidth: 45 },
            3: { textColor: darkColor, cellWidth: 45 },
          },
          margin: { left: 10, right: 10 },
        });
        currentY = (doc as any).lastAutoTable.finalY + 8;
      }

      // ── DAILY PERFORMANCE ────────────────────────────────────────────────────
      if (selectedSections.includes("daily") && dailyPerf.length > 0) {
        addSectionHeader("Daily Performance", "📅");
        currentY += 2;

        const tableData = dailyPerf
          .filter(d => d.google_spend > 0 || d.meta_spend > 0 || d.google_leads > 0 || d.meta_leads > 0)
          .map(d => [
            new Date(d.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
            formatCurrency(d.google_spend),
            d.google_leads.toString(),
            formatCurrency(d.google_cpl),
            formatCurrency(d.meta_spend),
            d.meta_leads.toString(),
            formatCurrency(d.meta_cpl),
            formatCurrency((d.google_spend || 0) + (d.meta_spend || 0)),
            ((d.google_leads || 0) + (d.meta_leads || 0)).toString(),
            formatCurrency(d.average_cpl),
          ]);

        autoTable(doc, {
          startY: currentY,
          head: [['Date', 'G.Spend', 'G.Leads', 'G.CPL', 'M.Spend', 'M.Leads', 'M.CPL', 'T.Spend', 'T.Leads', 'Avg CPL']],
          body: tableData,
          theme: 'striped',
          headStyles: { fillColor: darkColor, textColor: [255, 255, 255], fontSize: 8, fontStyle: 'bold' },
          alternateRowStyles: { fillColor: lightGray },
          styles: { fontSize: 7.5, cellPadding: 2 },
          margin: { left: 10, right: 10 },
        });
        currentY = (doc as any).lastAutoTable.finalY + 8;
      }

      // ── MARKETING ACTIVITIES ─────────────────────────────────────────────────
      if (selectedSections.includes("activities") && actTypes.length > 0) {
        addSectionHeader("Marketing Activities Overview", "🎯");
        currentY += 2;

        const actSummary: Record<string, { name: string; total: number; target: number }> = {};
        actTypes.forEach((t: any) => {
          actSummary[t.activity_type_id] = {
            name: t.activity_types?.display_name || 'Unknown',
            total: 0,
            target: t.target_count || 0,
          };
        });
        actEntries.forEach((e: any) => {
          if (actSummary[e.activity_type_id]) actSummary[e.activity_type_id].total += e.count || 0;
        });

        const actData = Object.values(actSummary).map(a => {
          const pct = a.target > 0 ? ((a.total / a.target) * 100).toFixed(0) + '%' : 'N/A';
          const status = a.target > 0 ? (a.total >= a.target ? '✓ On Track' : a.total >= a.target * 0.7 ? '⚠ Behind' : '✗ At Risk') : '-';
          return [a.name, a.total.toString(), a.target.toString(), pct, status];
        });

        autoTable(doc, {
          startY: currentY,
          head: [['Activity', 'Delivered', 'Target', 'Achievement', 'Status']],
          body: actData,
          theme: 'grid',
          headStyles: { fillColor: [34, 197, 94], textColor: [255, 255, 255], fontSize: 9, fontStyle: 'bold' },
          styles: { fontSize: 8.5, cellPadding: 3 },
          margin: { left: 10, right: 10 },
        });
        currentY = (doc as any).lastAutoTable.finalY + 8;
      }

      // ── WEEKLY MEETINGS ──────────────────────────────────────────────────────
      if (selectedSections.includes("weekly") && weeklyMeetings.length > 0) {
        addSectionHeader("Weekly Meeting Summary", "📋");
        currentY += 2;

        const weekData = weeklyMeetings.map(w => [
          `Week ${w.week_number}`,
          `${new Date(w.week_start_date).getDate()}-${new Date(w.week_end_date).getDate()} ${MONTHS[month - 1].slice(0, 3)}`,
          w.leads_target?.toString() || '-',
          w.leads_achieved?.toString() || '-',
          w.site_visits_actual?.toString() || '-',
          w.cpl_actual ? formatCurrency(w.cpl_actual) : '-',
          w.cost_per_site_visit_actual ? formatCurrency(w.cost_per_site_visit_actual) : '-',
          w.seo_overview?.toString() || '-',
          w.engagement_rate ? `${w.engagement_rate}%` : '-',
          w.cpm ? formatCurrency(w.cpm) : '-',
        ]);

        autoTable(doc, {
          startY: currentY,
          head: [['Week', 'Dates', 'L.Target', 'L.Actual', 'Site Visits', 'CPL', 'Cost/SV', 'SEO', 'Eng%', 'CPM']],
          body: weekData,
          theme: 'striped',
          headStyles: { fillColor: [99, 102, 241], textColor: [255, 255, 255], fontSize: 8, fontStyle: 'bold' },
          alternateRowStyles: { fillColor: lightGray },
          styles: { fontSize: 7.5, cellPadding: 2 },
          margin: { left: 10, right: 10 },
        });
        currentY = (doc as any).lastAutoTable.finalY + 8;
      }

      // ── SCOPE VS DELIVERABLES ─────────────────────────────────────────────────
      if (selectedSections.includes("scope") && actTypes.length > 0) {
        addSectionHeader("Scope vs Deliverables", "📈");
        currentY += 2;

        const actSummary2: Record<string, { name: string; total: number; target: number }> = {};
        actTypes.forEach((t: any) => {
          actSummary2[t.activity_type_id] = { name: t.activity_types?.display_name || 'Unknown', total: 0, target: t.target_count || 0 };
        });
        actEntries.forEach((e: any) => {
          if (actSummary2[e.activity_type_id]) actSummary2[e.activity_type_id].total += e.count || 0;
        });

        const svdData = Object.values(actSummary2).map(a => {
          const pct = a.target > 0 ? ((a.total / a.target) * 100).toFixed(1) + '%' : 'N/A';
          const gap = a.total - a.target;
          return [
            a.name,
            a.target.toString(),
            a.total.toString(),
            pct,
            gap >= 0 ? `+${gap}` : gap.toString(),
          ];
        });

        autoTable(doc, {
          startY: currentY,
          head: [['Activity', 'Target', 'Delivered', 'Achievement %', 'Gap']],
          body: svdData,
          theme: 'grid',
          headStyles: { fillColor: [239, 68, 68], textColor: [255, 255, 255], fontSize: 9, fontStyle: 'bold' },
          styles: { fontSize: 8.5, cellPadding: 3 },
          columnStyles: {
            4: {
              fontStyle: 'bold',
            }
          },
          margin: { left: 10, right: 10 },
        });
        currentY = (doc as any).lastAutoTable.finalY + 8;
      }

      // ── FOOTER on every page ─────────────────────────────────────────────────
      const totalPages = (doc as any).internal.getNumberOfPages();
      for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFillColor(...darkColor);
        doc.rect(0, pageH - 12, pageW, 12, 'F');
        doc.setFontSize(7);
        doc.setTextColor(...medGray);
        doc.text(`${clientName} · ${MONTHS[month - 1]} ${year} · Confidential`, 14, pageH - 4);
        doc.text(`Page ${i} of ${totalPages}`, pageW - 14, pageH - 4, { align: 'right' });
      }

      doc.save(`${clientName}_Report_${MONTHS[month - 1]}_${year}.pdf`);
      toast.success("Report downloaded successfully");
      setDialogOpen(false);
    } catch (err: any) {
      console.error("PDF generation error:", err);
      toast.error("Failed to generate report: " + err.message);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <>
      <Button
        onClick={() => setDialogOpen(true)}
        variant="outline"
        size="sm"
        className="shrink-0"
      >
        <Download className="h-4 w-4 mr-2" />
        <span className="hidden sm:inline">Download Report</span>
        <span className="sm:hidden">Report</span>
      </Button>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              Download Report
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Report format">
              {([
                { id: "excel", label: "Excel", sub: "Client report" },
                { id: "pdf", label: "PDF", sub: "Pick sections" },
              ] as const).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  role="radio"
                  aria-checked={format === f.id}
                  onClick={() => setFormat(f.id)}
                  className={`rounded-xl border p-3 text-left transition-colors ${format === f.id ? "border-primary bg-primary/10" : "hover:bg-foreground/5"}`}
                >
                  <span className="block text-sm font-semibold">{f.label}</span>
                  <span className="block text-xs text-muted-foreground">{f.sub}</span>
                </button>
              ))}
            </div>
            {format === "excel" ? (
              <p className="text-sm text-muted-foreground">
                Monthly report for <strong>{MONTHS[month - 1]} {year}</strong> with 5 tabs: overall summary, Meta and Google
                campaign reports (from the connected ad accounts), lead quality, and analysis &amp; next steps.
              </p>
            ) : (
            <>
            <p className="text-sm text-muted-foreground">
              Select sections to include in the PDF report for <strong>{MONTHS[month - 1]} {year}</strong>:
            </p>
            <div className="space-y-3">
              {REPORT_SECTIONS.map(section => (
                <div key={section.id} className="flex items-center gap-3">
                  <Checkbox
                    id={section.id}
                    checked={selectedSections.includes(section.id)}
                    onCheckedChange={() => toggleSection(section.id)}
                  />
                  <Label htmlFor={section.id} className="cursor-pointer text-sm font-normal">
                    {section.label}
                  </Label>
                </div>
              ))}
            </div>
            <div className="flex gap-2 pt-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedSections(REPORT_SECTIONS.map(s => s.id))}
              >
                Select All
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedSections([])}
              >
                Clear All
              </Button>
            </div>
            </>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button
              onClick={format === "excel" ? generateExcel : generatePDF}
              disabled={generating || (format === "pdf" && selectedSections.length === 0)}
            >
              {generating ? (
                <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Generating...</>
              ) : (
                <><Download className="h-4 w-4 mr-2" /> {format === "excel" ? "Download Excel" : "Download PDF"}</>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
