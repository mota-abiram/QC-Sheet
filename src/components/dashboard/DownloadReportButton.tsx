import { useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Download, FileText, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import dmLogo from "@/assets/dmdark1.png";

interface DownloadReportButtonProps {
  clientId: string;
  clientName: string;
  month: number;
  year: number;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const REPORT_SECTIONS = [
  { id: "summary", label: "Executive summary, highlights, platforms & charts" },
  { id: "channels", label: "Channel summary & targets vs actual" },
  { id: "quality", label: "Lead quality & site visits" },
  { id: "analysis", label: "Key takeaways & next steps" },
  { id: "daily", label: "Daily performance table" },
  { id: "weekly", label: "Week by week, with meeting notes" },
  { id: "activities", label: "Marketing activities" },
  { id: "scope", label: "Scope by week" },
  { id: "gbp", label: "Google Business Profile" },
  { id: "meta", label: "Meta Ads campaign report" },
  { id: "google", label: "Google Ads campaign report" },
];

// One item per line; blank lines dropped
const lines = (s: string) => s.split("\n").map((l) => l.replace(/^[-•*\d.)\s]+/, "").trim()).filter(Boolean);

/** Shows a rendered sheet scaled down to fit the dialog width so nothing is cut off at the right edge. */
function PreviewPane({ html }: { html: string }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const fit = () => {
      const o = outer.current, i = inner.current;
      const sheet = i?.firstElementChild as HTMLElement | null;
      if (!o || !i || !sheet) return;
      const natural = parseFloat(sheet.style.width) || sheet.scrollWidth;
      const room = o.clientWidth - 24;
      i.style.zoom = natural > room && room > 0 ? String(room / natural) : "1";
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (outer.current) ro.observe(outer.current);
    return () => ro.disconnect();
  }, [html]);
  return (
    <div ref={outer} className="flex-1 overflow-auto bg-white rounded-md border p-3">
      <div ref={inner} dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}

export const DownloadReportButton = ({ clientId, clientName, month, year }: DownloadReportButtonProps) => {
  const [dialogOpen, setDialogOpen] = useState(false);
  // The finished Excel report as HTML, so it can be read without a spreadsheet app
  const [preview, setPreview] = useState<{ name: string; html: string }[] | null>(null);
  const [previewTab, setPreviewTab] = useState(0);
  const [selectedSections, setSelectedSections] = useState<string[]>(REPORT_SECTIONS.map((s) => s.id));
  const [takeaways, setTakeaways] = useState("");
  const [nextSteps, setNextSteps] = useState("");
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
        supabase.from("clients").select("logo_url, display_name, location, configuration, google_ads_customer_id, meta_ad_account_id, google_sheets_url").eq("id", clientId).maybeSingle(),
        supabase.from("daily_performance").select("*").eq("client_id", clientId).gte("date", startDate).lte("date", endDate),
        supabase.from("weekly_meetings").select("positive_leads_meta, positive_leads_google, site_visits_actual, quality_percent_actual, leads_achieved").eq("client_id", clientId).eq("month", month).eq("year", year),
        supabase.from("client_scopes").select("total_scope, target, average_cpl, site_visit_target, positive_percentage_target, manual_site_visits, positive_percentage").eq("client_id", clientId).eq("month", month).eq("year", year).maybeSingle(),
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

      // Without positive-lead counts, fall back to the Positive % the dashboard shows
      // (entered by hand, else the weekly meetings' lead quality) and estimate the counts.
      let positive = { meta: sumWeekly("positive_leads_meta"), google: sumWeekly("positive_leads_google") };
      let positiveEstimatedPct: number | undefined;
      let positiveFromSheet: "total" | "leads" | undefined;
      // Leads rated Positive per channel in the client's lead tabs (sync-lead-quality)
      const channelSum = (k: "meta_positive_leads" | "google_positive_leads") => {
        const rows = perf.filter((r) => r[k] !== null && r[k] !== undefined);
        return rows.length ? rows.reduce((t, r) => t + Number(r[k] || 0), 0) : null;
      };
      const chMeta = channelSum("meta_positive_leads");
      const chGoogle = channelSum("google_positive_leads");
      if (positive.meta === null && positive.google === null && (chMeta !== null || chGoogle !== null)) {
        positive = { meta: chMeta, google: chGoogle };
        positiveFromSheet = "leads";
      }
      // Positive leads recorded in the client's sheet (a total across channels)
      const sheetRows = perf.filter((r) => r.positive_leads !== null && r.positive_leads !== undefined);
      if (positive.meta === null && positive.google === null && sheetRows.length > 0) {
        const total = sheetRows.reduce((t, r) => t + Number(r.positive_leads || 0), 0);
        const all = sum("meta_leads") + sum("google_leads");
        const meta = all > 0 ? Math.round((total * sum("meta_leads")) / all) : 0;
        positive = { meta, google: total - meta };
        positiveFromSheet = "total";
      }
      if (positive.meta === null && positive.google === null) {
        const rated = weekly.filter((w) => w.quality_percent_actual !== null && w.quality_percent_actual !== undefined);
        const weight = rated.reduce((t, w) => t + (Number(w.leads_achieved) || 0), 0);
        const weeklyPct = !rated.length
          ? null
          : weight > 0
            ? rated.reduce((t, w) => t + Number(w.quality_percent_actual) * (Number(w.leads_achieved) || 0), 0) / weight
            : rated.reduce((t, w) => t + Number(w.quality_percent_actual), 0) / rated.length;
        const pct = scope?.positive_percentage ?? (weeklyPct !== null ? Math.round(weeklyPct * 10) / 10 : null);
        if (pct !== null && pct !== undefined) {
          positive = { meta: Math.round((sum("meta_leads") * pct) / 100), google: Math.round((sum("google_leads") * pct) / 100) };
          positiveEstimatedPct = pct;
        }
      }
      const campaigns = campaignsRes.error ? null : (campaignsRes.data as { google: unknown; meta: unknown } | null);
      const sideError = { error: campaignsRes.error?.message ?? "Campaign data unavailable" };

      // Logos and the summary chart are cosmetic: the report still builds without them.
      const [agencyLogo, clientLogo, summaryChart] = await Promise.all([
        loadImageAsBase64(dmLogo).catch(() => undefined),
        clientRes.data?.logo_url ? loadImageAsBase64(clientRes.data.logo_url).catch(() => undefined) : Promise.resolve(undefined),
        import("@/utils/reportCharts")
          .then(({ renderSummaryChart }) =>
            renderSummaryChart({
              meta: { spend: sum("meta_spend"), leads: sum("meta_leads") },
              google: { spend: sum("google_spend"), leads: sum("google_leads") },
              daily: [...perf]
                .sort((a, b) => String(a.date).localeCompare(String(b.date)))
                .map((r) => ({ date: String(r.date), metaLeads: Number(r.meta_leads || 0), googleLeads: Number(r.google_leads || 0) })),
            }),
          )
          .catch(() => undefined),
      ]);

      const { buffer: buf, preview: sheets } = await report.buildClientReportWithPreview({
        // With no ad account linked, that channel's leads are read from the client's sheet
        leadSource: {
          meta: !clientRes.data?.meta_ad_account_id && clientRes.data?.google_sheets_url ? "sheet" : "platform",
          google: !clientRes.data?.google_ads_customer_id && clientRes.data?.google_sheets_url ? "sheet" : "platform",
        },
        branding: { agencyLogo, clientLogo },
        charts: { summary: summaryChart },
        clientName: clientRes.data?.display_name || clientName,
        location: clientRes.data?.location ?? undefined,
        configuration: clientRes.data?.configuration ?? undefined,
        periodLabel: `${fmtDay(monthStart)} – ${fmtDay(end)}, ${year}`,
        monthLabel: `${MONTHS[month - 1].slice(0, 3)}${year}`,
        daysInPeriod,
        daysInMonth: monthEnd.getDate(),
        google: (campaigns ? campaigns.google : sideError) as never,
        meta: (campaigns ? campaigns.meta : sideError) as never,
        totals: {
          meta: { spend: sum("meta_spend"), leads: sum("meta_leads") },
          google: { spend: sum("google_spend"), leads: sum("google_leads") },
        },
        positive,
        positiveEstimatedPct,
        positiveFromSheet,
        siteVisits: scope?.manual_site_visits ?? sumWeekly("site_visits_actual"),
        targets: {
          budget: Number(scope?.total_scope) || 0,
          leads: Number(scope?.target) || 0,
          cpl: Number(scope?.average_cpl) || null,
          siteVisits: Number(scope?.site_visit_target) || 0,
          positivePct: Number(scope?.positive_percentage_target) || null,
        },
        analysis: lines(takeaways).length || lines(nextSteps).length ? { takeaways: lines(takeaways), nextSteps: lines(nextSteps) } : undefined,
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
      setPreviewTab(0);
      setPreview(sheets);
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
      // Never leave the caller waiting: a logo that can't load or be read must fail fast.
      const timer = setTimeout(() => reject(new Error('Image load timed out')), 8000);
      img.onload = () => {
        clearTimeout(timer);
        try {
          const canvas = document.createElement('canvas');
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0);
          resolve(canvas.toDataURL('image/png')); // throws if the image is cross-origin without CORS
        } catch (e) {
          reject(e);
        }
      };
      img.onerror = () => {
        clearTimeout(timer);
        reject(new Error('Image load failed'));
      };
      img.src = src;
    });
  };

  // Reads a file served from /public as base64 (the PDF fonts)
  const fetchBase64 = async (path: string): Promise<string> => {
    const res = await fetch(`${import.meta.env.BASE_URL}${path}`);
    if (!res.ok) throw new Error(`Could not load ${path}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  };

  const generatePDF = async () => {
    if (selectedSections.length === 0) {
      toast.error("Please select at least one section");
      return;
    }
    setGenerating(true);

    try {
      const pad = (v: number) => String(v).padStart(2, "0");
      const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      const monthStart = new Date(year, month - 1, 1);
      const monthEnd = new Date(year, month, 0);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const end = monthEnd < today ? monthEnd : today;
      // Campaign tables come from the connected ad accounts, month to date
      const wantsCampaigns = end >= monthStart && selectedSections.some((s) => ["meta", "google", "gbp", "analysis"].includes(s));

      const [scopeRes, perfRes, activitiesRes, activityTypesRes, weeklyRes, clientRes, campaignsRes] = await Promise.all([
        supabase
          .from("client_scopes")
          .select("total_scope, google_budget, meta_budget, target, average_cpl, site_visit_target, cost_per_site_visit_target, positive_percentage_target, manual_site_visits")
          .eq("client_id", clientId)
          .eq("month", month)
          .eq("year", year)
          .maybeSingle(),
        supabase
          .from("daily_performance")
          .select("date, google_spend, google_leads, meta_spend, meta_leads")
          .eq("client_id", clientId)
          .eq("month", month)
          .eq("year", year)
          .order("date"),
        supabase.from("marketing_activity_entries").select("activity_type_id, count, date").eq("client_id", clientId).eq("month", month).eq("year", year),
        supabase.from("client_activity_types").select("activity_type_id, target_count, activity_types(display_name)").eq("client_id", clientId),
        supabase
          .from("weekly_meetings")
          .select("week_number, site_visits_actual, quality_percent_actual, seo_overview, engagement_rate, cpm, notes, positive_leads_meta, positive_leads_google")
          .eq("client_id", clientId)
          .eq("month", month)
          .eq("year", year)
          .order("week_number"),
        supabase.from("clients").select("logo_url, display_name, location, configuration").eq("id", clientId).maybeSingle(),
        wantsCampaigns
          ? supabase.functions.invoke("campaign-report", { body: { clientId, startDate: iso(monthStart), endDate: iso(end) } })
          : Promise.resolve(null),
      ]);
      const failed = [scopeRes, perfRes, activitiesRes, activityTypesRes, weeklyRes].find((r) => r.error);
      if (failed?.error) throw new Error(failed.error.message);

      const n = (v: unknown) => Number(v) || 0;
      const nOrNull = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
      const scope = scopeRes.data;
      const entries = activitiesRes.data ?? [];
      const weeklyRows = weeklyRes.data ?? [];
      const sumWeekly = (k: "positive_leads_meta" | "positive_leads_google") => {
        const vals = weeklyRows.map((w) => w[k]).filter((v): v is number => v !== null && v !== undefined);
        return vals.length ? vals.reduce((a, b) => a + Number(b), 0) : null;
      };
      const campaigns = campaignsRes && !campaignsRes.error ? (campaignsRes.data as { google: unknown; meta: unknown; gbp?: unknown } | null) : null;
      const sideError = { error: campaignsRes?.error?.message ?? "Campaign data unavailable" };
      const displayName = clientRes.data?.display_name || clientName;

      // Fonts and logos are optional: the report still renders without them
      const [{ buildPdfReport, pdfReportFileName }, fonts, agencyLogo, clientLogo] = await Promise.all([
        import("@/utils/pdfReport"),
        Promise.all(["Inter-Regular", "Inter-SemiBold", "Inter-Bold", "SpaceGrotesk-Bold"].map((f) => fetchBase64(`fonts/${f}.ttf`)))
          .then(([regular, semibold, bold, display]) => ({ regular, semibold, bold, display }))
          .catch(() => undefined),
        loadImageAsBase64(dmLogo).catch(() => undefined),
        clientRes.data?.logo_url ? loadImageAsBase64(clientRes.data.logo_url).catch(() => undefined) : Promise.resolve(undefined),
      ]);

      const doc = buildPdfReport(
        {
          clientName: displayName,
          month,
          year,
          today: new Date(),
          sections: selectedSections,
          scope: scope
            ? {
                totalScope: n(scope.total_scope),
                googleBudget: n(scope.google_budget),
                metaBudget: n(scope.meta_budget),
                leadsTarget: n(scope.target),
                cplTarget: n(scope.average_cpl),
                siteVisitTarget: n(scope.site_visit_target),
                costPerSvTarget: n(scope.cost_per_site_visit_target),
                positiveTarget: n(scope.positive_percentage_target),
              }
            : null,
          daily: (perfRes.data ?? []).map((d) => ({
            date: d.date,
            googleSpend: n(d.google_spend),
            googleLeads: n(d.google_leads),
            metaSpend: n(d.meta_spend),
            metaLeads: n(d.meta_leads),
          })),
          client: { location: clientRes.data?.location, configuration: clientRes.data?.configuration },
          positive: { meta: sumWeekly("positive_leads_meta"), google: sumWeekly("positive_leads_google") },
          siteVisitsOverride: nOrNull(scope?.manual_site_visits),
          google: (wantsCampaigns ? (campaigns ? campaigns.google : sideError) : null) as never,
          meta: (wantsCampaigns ? (campaigns ? campaigns.meta : sideError) : null) as never,
          // Left out (not "unlinked") when the month has no data to fetch yet
          gbp: (wantsCampaigns ? (campaigns ? campaigns.gbp ?? null : sideError) : undefined) as never,
          analysis: lines(takeaways).length || lines(nextSteps).length ? { takeaways: lines(takeaways), nextSteps: lines(nextSteps) } : undefined,
          weekly: weeklyRows.map((w) => ({
            weekNumber: w.week_number,
            siteVisits: nOrNull(w.site_visits_actual),
            quality: nOrNull(w.quality_percent_actual),
            seo: nOrNull(w.seo_overview),
            engagement: nOrNull(w.engagement_rate),
            cpm: nOrNull(w.cpm),
            notes: w.notes ?? null,
          })),
          activities: (activityTypesRes.data ?? []).map((t) => ({
            name: (t.activity_types as { display_name?: string } | null)?.display_name || "Activity",
            target: n(t.target_count),
            entries: entries.filter((e) => e.activity_type_id === t.activity_type_id).map((e) => ({ date: e.date, count: n(e.count) })),
          })),
        },
        { fonts, agencyLogo, clientLogo },
      );

      doc.save(pdfReportFileName(displayName, month, year));
      const campaignFailed = wantsCampaigns && (!campaigns || [campaigns.google, campaigns.meta, campaigns.gbp].some((x) => x && typeof x === "object" && "error" in x));
      if (campaignFailed) toast.warning("Report downloaded, but some campaign data couldn't be loaded.");
      else toast.success("Report downloaded");
      setDialogOpen(false);
    } catch (err) {
      console.error("PDF generation error:", err);
      toast.error("Failed to generate report: " + (err as Error).message);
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
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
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
            {(format === "excel" || selectedSections.includes("analysis")) && (
              <div className="space-y-3 border-t pt-3">
                <p className="text-xs text-muted-foreground">
                  Optional. One point per line. Left blank, takeaways and next steps are generated from the month's numbers.
                </p>
                <div className="space-y-1.5">
                  <Label htmlFor="pdf-takeaways" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Key takeaways</Label>
                  <Textarea id="pdf-takeaways" rows={3} value={takeaways} onChange={(e) => setTakeaways(e.target.value)} placeholder="Google drove 83% of positive leads…" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pdf-next" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Next steps</Label>
                  <Textarea id="pdf-next" rows={3} value={nextSteps} onChange={(e) => setNextSteps(e.target.value)} placeholder="Shift ₹20k from Demand Gen to Search…" />
                </div>
              </div>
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

      <Dialog open={preview !== null} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent className="max-w-[min(1200px,95vw)] h-[90vh] flex flex-col gap-3">
          <DialogHeader>
            <DialogTitle>Report preview</DialogTitle>
            <p className="text-sm text-muted-foreground">The Excel file has been downloaded. This is the same report, readable here without a spreadsheet app.</p>
          </DialogHeader>
          <div className="flex gap-1 flex-wrap border-b">
            {preview?.map((sheet, i) => (
              <button
                key={sheet.name}
                type="button"
                onClick={() => setPreviewTab(i)}
                className={`px-3 py-1.5 text-sm rounded-t-md border-b-2 ${i === previewTab ? "border-primary font-medium" : "border-transparent text-muted-foreground hover:text-foreground"}`}
              >
                {sheet.name}
              </button>
            ))}
          </div>
          {/* Built from the report's own data, with all text escaped */}
          <PreviewPane html={preview?.[previewTab]?.html ?? ""} />
        </DialogContent>
      </Dialog>
    </>
  );
};
