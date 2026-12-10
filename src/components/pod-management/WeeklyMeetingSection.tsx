import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ChevronDown, Save, Calendar, Download, Search, FileText, AlertTriangle, CheckCircle, AlertCircle, Info, ExternalLink, Users } from "lucide-react";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useWeeklyMeetings, WeeklyMeeting, getWeeksInMonth, weekShareOfTarget, formatDateLocal } from "@/hooks/useWeeklyMeetings";
import { supabase } from "@/integrations/supabase/client";
import { getDaysInMonth } from "date-fns";
import { toast } from "sonner";
import { ComposedChart, Bar, Line, Scatter, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";

import { Pod, PodClient } from '@/hooks/usePods';
import { MonthlyComparison } from "./MonthlyComparison";
import { cn } from "@/lib/utils";

interface Client {
  id: string;
  name: string;
  display_name: string;
}

interface WeeklyMeetingSectionProps {
  clients: Client[];
  pods: Pod[];
  podClients: PodClient[];
  fetchPodClients: (podId: string) => Promise<PodClient[]>;
  preSelectedClientId?: string;
  readOnly?: boolean;
  onClientChange?: (clientId: string) => void;
  onPodChange?: (podId: string) => void;
  sharedPodId?: string;
}

interface ActivityDeliverable {
  activityTypeId: string;
  name: string;
  monthlyTarget: number;
  weeklyTarget: number;
  delivered: number;
}

interface WeekAlert {
  weekNumber: number;
  type: "error" | "warning" | "info";
  message: string;
  metric: string;
}

interface MonthlyScope {
  target: number;
  siteVisitTarget: number;
  costPerSiteVisitTarget: number;
  budget: number;
  cplTarget: number;
  positiveTarget: number;
}

const EMPTY_SCOPE: MonthlyScope = { target: 0, siteVisitTarget: 0, costPerSiteVisitTarget: 0, budget: 0, cplTarget: 0, positiveTarget: 0 };

export const WeeklyMeetingSection = ({ clients, pods, podClients, fetchPodClients, preSelectedClientId, readOnly = false, onClientChange, onPodChange, sharedPodId }: WeeklyMeetingSectionProps) => {
  const navigate = useNavigate();
  const currentDate = new Date();
  const [selectedPodId, setSelectedPodId] = useState<string>(sharedPodId || "");
  const [selectedClientId, setSelectedClientId] = useState<string>(preSelectedClientId || "");
  const [selectedMonth, setSelectedMonth] = useState(currentDate.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(currentDate.getFullYear());
  const [expandedWeeks, setExpandedWeeks] = useState<number[]>([]);
  const [editingValues, setEditingValues] = useState<Record<number, Partial<WeeklyMeeting>>>({});
  const [activityTargets, setActivityTargets] = useState<Record<string, { name: string; monthlyTarget: number }>>({});
  const [calculatedMetrics, setCalculatedMetrics] = useState<Record<number, Record<string, number | null>>>({});
  const [weeklyDeliverables, setWeeklyDeliverables] = useState<Record<number, ActivityDeliverable[]>>({});
  const [searchQuery, setSearchQuery] = useState("");
  const [compareMonths, setCompareMonths] = useState<Array<{ month: number; year: number }>>([]);
  const [compareMonth, setCompareMonth] = useState<number | null>(null);
  const [compareYear, setCompareYear] = useState<number | null>(null);
  const [compareViewMode, setCompareViewMode] = useState<"graph" | "data">("graph");
  const [alertsExpanded, setAlertsExpanded] = useState(true);
  const [trendMetric, setTrendMetric] = useState<string>("leads");
  const [monthlyScope, setMonthlyScope] = useState<MonthlyScope>(EMPTY_SCOPE);
  const [activeTab, setActiveTab] = useState("weekly");
  const [podFilteredClients, setPodFilteredClients] = useState<Client[]>(clients);

  // Handle POD selection - filter clients based on selected POD
  useEffect(() => {
    const filterClientsByPod = async () => {
      if (!selectedPodId) {
        setPodFilteredClients(clients);
        return;
      }

      const podClientsList = await fetchPodClients(selectedPodId);
      const podClientIds = podClientsList.map(pc => pc.client_id);
      setPodFilteredClients(clients.filter(c => podClientIds.includes(c.id)));
      
      // Reset client selection if current client is not in the filtered list
      if (selectedClientId && !podClientIds.includes(selectedClientId)) {
        setSelectedClientId("");
      }
    };

    filterClientsByPod();
  }, [selectedPodId, clients, fetchPodClients, selectedClientId]);

  useEffect(() => {
    if (preSelectedClientId) {
      setSelectedClientId(preSelectedClientId);
    }
  }, [preSelectedClientId]);

  // Sync shared pod/client from parent when switching tabs
  useEffect(() => {
    if (sharedPodId !== undefined && sharedPodId !== selectedPodId) {
      setSelectedPodId(sharedPodId);
    }
  }, [sharedPodId]);

  // Notify parent of changes
  useEffect(() => {
    onClientChange?.(selectedClientId);
  }, [selectedClientId]);

  useEffect(() => {
    onPodChange?.(selectedPodId);
  }, [selectedPodId]);

  const { meetings, loading, upsertMeeting, getWeeksInMonth: getWeeks } = useWeeklyMeetings(
    selectedClientId,
    selectedMonth,
    selectedYear
  );

  const { meetings: compareMeetings } = useWeeklyMeetings(
    compareMonth && compareYear ? selectedClientId : undefined,
    compareMonth || 1,
    compareYear || currentDate.getFullYear()
  );

  // For multi-month compare, use the first compare entry for backward compat
  const addCompareMonth = (month: number, year: number) => {
    if (compareMonths.some(cm => cm.month === month && cm.year === year)) return;
    setCompareMonths(prev => [...prev, { month, year }]);
    // Also set the single compare for chart backward compat
    if (!compareMonth) {
      setCompareMonth(month);
      setCompareYear(year);
    }
  };
  const removeCompareMonth = (month: number, year: number) => {
    const remaining = compareMonths.filter(cm => !(cm.month === month && cm.year === year));
    setCompareMonths(remaining);
    if (compareMonth === month && compareYear === year) {
      setCompareMonth(remaining[0]?.month ?? null);
      setCompareYear(remaining[0]?.year ?? null);
    }
  };

  const weeks = getWeeks();

  // Fetch monthly scope for targets
  useEffect(() => {
    const fetchMonthlyScope = async () => {
      if (!selectedClientId) return;
      
      const { data } = await supabase
        .from("client_scopes")
        .select("target, site_visit_target, cost_per_site_visit_target, total_scope, average_cpl, positive_percentage_target")
        .eq("client_id", selectedClientId)
        .eq("month", selectedMonth)
        .eq("year", selectedYear)
        .maybeSingle();

      if (data) {
        setMonthlyScope({
          target: data.target || 0,
          siteVisitTarget: data.site_visit_target || 0,
          costPerSiteVisitTarget: data.cost_per_site_visit_target || 0,
          budget: data.total_scope || 0,
          cplTarget: data.average_cpl || 0,
          positiveTarget: data.positive_percentage_target || 0,
        });
      } else {
        setMonthlyScope(EMPTY_SCOPE);
      }
    };

    fetchMonthlyScope();
  }, [selectedClientId, selectedMonth, selectedYear]);

  const filteredClients = useMemo(() => {
    if (!searchQuery) return podFilteredClients;
    const query = searchQuery.toLowerCase();
    return podFilteredClients.filter(client =>
      client.display_name.toLowerCase().includes(query) ||
      client.name.toLowerCase().includes(query)
    );
  }, [podFilteredClients, searchQuery]);

  useEffect(() => {
    const fetchActivityTargets = async () => {
      if (!selectedClientId) return;

      const { data: catData } = await supabase
        .from("client_activity_types")
        .select(`
          id,
          target_count,
          activity_type_id,
          activity_types (
            id,
            display_name
          )
        `)
        .eq("client_id", selectedClientId);

      if (catData) {
        const targets: Record<string, { name: string; monthlyTarget: number }> = {};
        catData.forEach((cat: any) => {
          targets[cat.activity_type_id] = {
            name: cat.activity_types?.display_name || "Unknown",
            monthlyTarget: cat.target_count || 0,
          };
        });
        setActivityTargets(targets);
      }
    };

    fetchActivityTargets();
  }, [selectedClientId]);

  useEffect(() => {
    const fetchCalculatedData = async () => {
      if (!selectedClientId || weeks.length === 0) return;

      const calculated: Record<number, Record<string, number | null>> = {};
      const deliverables: Record<number, ActivityDeliverable[]> = {};
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      
      for (const week of weeks) {
        if (week.startDate > today) {
          calculated[week.weekNumber] = { cpl: null, totalSpend: 0, totalLeads: 0 };
          deliverables[week.weekNumber] = [];
          continue;
        }
        
        const startDateStr = formatDateLocal(week.startDate);
        const endDateStr = formatDateLocal(week.endDate);
        
        const { data: perfData } = await supabase
          .from("daily_performance")
          .select("*")
          .eq("client_id", selectedClientId)
          .gte("date", startDateStr)
          .lte("date", endDateStr);

        if (perfData && perfData.length > 0) {
          const totalSpend = perfData.reduce((sum, d) => sum + Number(d.google_spend || 0) + Number(d.meta_spend || 0), 0);
          const totalLeads = perfData.reduce((sum, d) => sum + Number(d.google_leads || 0) + Number(d.meta_leads || 0), 0);
          const metaLeads = perfData.reduce((sum, d) => sum + Number(d.meta_leads || 0), 0);
          const googleLeads = perfData.reduce((sum, d) => sum + Number(d.google_leads || 0), 0);

          calculated[week.weekNumber] = {
            cpl: totalLeads > 0 ? totalSpend / totalLeads : null,
            totalSpend,
            totalLeads,
            metaLeads,
            googleLeads,
          };
        } else {
          calculated[week.weekNumber] = { cpl: null, totalSpend: 0, totalLeads: 0 };
        }

        const { data: entriesData } = await supabase
          .from("marketing_activity_entries")
          .select("activity_type_id, count")
          .eq("client_id", selectedClientId)
          .gte("date", startDateStr)
          .lte("date", endDateStr);

        const deliveredByActivity: Record<string, number> = {};
        entriesData?.forEach(entry => {
          deliveredByActivity[entry.activity_type_id] = (deliveredByActivity[entry.activity_type_id] || 0) + entry.count;
        });

        deliverables[week.weekNumber] = Object.entries(activityTargets).map(([activityTypeId, target]) => ({
          activityTypeId,
          name: target.name,
          monthlyTarget: target.monthlyTarget,
          weeklyTarget: weekShareOfTarget(target.monthlyTarget, week, selectedMonth, selectedYear),
          delivered: deliveredByActivity[activityTypeId] || 0,
        }));
      }
      
      setCalculatedMetrics(calculated);
      setWeeklyDeliverables(deliverables);
    };

    if (selectedClientId && weeks.length > 0) {
      fetchCalculatedData();
    }
  }, [selectedClientId, selectedMonth, selectedYear, weeks.length, activityTargets]);

  const toggleWeek = (weekNumber: number) => {
    setExpandedWeeks(prev =>
      prev.includes(weekNumber)
        ? prev.filter(w => w !== weekNumber)
        : [...prev, weekNumber]
    );
  };

  const getMeetingForWeek = (weekNumber: number): WeeklyMeeting | undefined => {
    return meetings.find(m => m.weekNumber === weekNumber);
  };

  const handleInputChange = (weekNumber: number, key: keyof WeeklyMeeting, value: string) => {
    setEditingValues(prev => ({
      ...prev,
      [weekNumber]: {
        ...prev[weekNumber],
        [key]: value === "" ? null : parseFloat(value),
      },
    }));
  };

  const handleNotesChange = (weekNumber: number, value: string) => {
    setEditingValues(prev => ({
      ...prev,
      [weekNumber]: {
        ...prev[weekNumber],
        notes: value,
      },
    }));
  };

  const handleSave = async (weekNumber: number) => {
    const weekInfo = weeks.find(w => w.weekNumber === weekNumber);
    if (!weekInfo) return;

    const existingMeeting = getMeetingForWeek(weekNumber);
    const updates = {
      ...existingMeeting,
      ...editingValues[weekNumber],
    };

    await upsertMeeting(weekInfo, updates);
    setEditingValues(prev => {
      const newValues = { ...prev };
      delete newValues[weekNumber];
      return newValues;
    });
  };

  const getValue = (weekNumber: number, key: keyof WeeklyMeeting): string => {
    const editingValue = editingValues[weekNumber]?.[key];
    if (editingValue !== undefined) {
      return editingValue === null ? "" : String(editingValue);
    }
    const meeting = getMeetingForWeek(weekNumber);
    const value = meeting?.[key];
    return value === null || value === undefined ? "" : String(value);
  };

  // A week's targets: the monthly scope split by the days the week covers,
  // so a short final week gets a short-week target.
  const targetsFor = (week: { startDate: Date; endDate: Date; weekNumber: number; label: string }) => ({
    leadsTarget: weekShareOfTarget(monthlyScope.target, week, selectedMonth, selectedYear),
    siteVisitTarget: weekShareOfTarget(monthlyScope.siteVisitTarget, week, selectedMonth, selectedYear),
    costPerSiteVisitTarget: monthlyScope.costPerSiteVisitTarget,
  });

  const getScopeVsDeliverableStats = () => {
    let totalTarget = 0;
    let totalDelivered = 0;

    Object.values(weeklyDeliverables).forEach(weekDeliverables => {
      weekDeliverables.forEach(d => {
        totalTarget += d.weeklyTarget;
        totalDelivered += d.delivered;
      });
    });

    const percentage = totalTarget > 0 ? (totalDelivered / totalTarget) * 100 : 0;
    return { totalTarget, totalDelivered, percentage };
  };

  const getWeeklyAlerts = useMemo((): WeekAlert[] => {
    const alerts: WeekAlert[] = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    weeks.forEach(week => {
      if (week.startDate > today) return;

      const meeting = getMeetingForWeek(week.weekNumber);
      const weekCalc = calculatedMetrics[week.weekNumber];
      const weekDeliverables = weeklyDeliverables[week.weekNumber] || [];

      // Check leads achieved vs target
      if (weekCalc?.totalLeads !== undefined && targetsFor(week).leadsTarget > 0) {
        const percentage = (weekCalc.totalLeads / targetsFor(week).leadsTarget) * 100;
        if (percentage < 70) {
          alerts.push({
            weekNumber: week.weekNumber,
            type: "error",
            message: `Leads at ${percentage.toFixed(0)}% of target (${weekCalc.totalLeads}/${targetsFor(week).leadsTarget})`,
            metric: "Leads",
          });
        }
      }

      // Check CPL
      if (weekCalc?.cpl && monthlyScope.costPerSiteVisitTarget > 0) {
        if (weekCalc.cpl > monthlyScope.costPerSiteVisitTarget * 1.3) {
          alerts.push({
            weekNumber: week.weekNumber,
            type: "warning",
            message: `CPL ₹${weekCalc.cpl.toFixed(0)} is ${((weekCalc.cpl / monthlyScope.costPerSiteVisitTarget - 1) * 100).toFixed(0)}% above target`,
            metric: "CPL",
          });
        }
      }

      const totalWeeklyTarget = weekDeliverables.reduce((sum, d) => sum + d.weeklyTarget, 0);
      const totalWeeklyDelivered = weekDeliverables.reduce((sum, d) => sum + d.delivered, 0);
      if (totalWeeklyTarget > 0) {
        const deliveryPercent = (totalWeeklyDelivered / totalWeeklyTarget) * 100;
        if (deliveryPercent < 70) {
          alerts.push({
            weekNumber: week.weekNumber,
            type: deliveryPercent < 50 ? "error" : "warning",
            message: `Deliverables at ${deliveryPercent.toFixed(0)}% (${totalWeeklyDelivered}/${totalWeeklyTarget})`,
            metric: "Deliverables",
          });
        }
      }
    });

    return alerts;
  }, [weeks, meetings, calculatedMetrics, weeklyDeliverables, monthlyScope]);

  const months = [
    { value: 1, label: "January" },
    { value: 2, label: "February" },
    { value: 3, label: "March" },
    { value: 4, label: "April" },
    { value: 5, label: "May" },
    { value: 6, label: "June" },
    { value: 7, label: "July" },
    { value: 8, label: "August" },
    { value: 9, label: "September" },
    { value: 10, label: "October" },
    { value: 11, label: "November" },
    { value: 12, label: "December" },
  ];

  const years = [2024, 2025, 2026, 2027];
  const daysInMonth = getDaysInMonth(new Date(selectedYear, selectedMonth - 1));
  const scopeStats = getScopeVsDeliverableStats();

  const exportToCSV = () => {
    if (!selectedClientId || meetings.length === 0) {
      toast.error("No data to export");
      return;
    }

    const clientName = clients.find(c => c.id === selectedClientId)?.display_name || "Client";
    const headers = ["Week", "Week Dates", "Leads Target", "Leads Achieved", "Site Visits", "CPL", "Cost/Site Visit", "SEO Overview", "Engagement Rate", "CPM", "Notes"];
    
    const rows = weeks.map(week => {
      const meeting = getMeetingForWeek(week.weekNumber);
      const weekCalc = calculatedMetrics[week.weekNumber];
      return [
        `Week ${week.weekNumber}`,
        `${week.startDate.getDate()}-${week.endDate.getDate()} ${week.startDate.toLocaleDateString('en-US', { month: 'short' })}`,
        targetsFor(week).leadsTarget,
        weekCalc?.totalLeads ?? meeting?.leadsAchieved ?? "",
        meeting?.siteVisitsActual ?? "",
        weekCalc?.cpl?.toFixed(2) ?? "",
        meeting?.costPerSiteVisitActual ?? "",
        meeting?.seoOverview ?? "",
        meeting?.engagementRate ?? "",
        meeting?.cpm ?? "",
        meeting?.notes?.replace(/,/g, ";") ?? "",
      ];
    });

    const csvContent = [
      headers.join(","),
      ...rows.map(row => row.join(","))
    ].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${clientName}_Weekly_Meetings_${months.find(m => m.value === selectedMonth)?.label}_${selectedYear}.csv`;
    link.click();
    toast.success("CSV exported successfully");
  };

  const exportToPDF = async () => {
    if (!selectedClientId || meetings.length === 0) {
      toast.error("No data to export");
      return;
    }

    try {
      const { jsPDF } = await import("jspdf");
      const { default: autoTable } = await import("jspdf-autotable");
      const { default: dmLogo } = await import("@/assets/dmdark1.png");

      const doc = new jsPDF({ orientation: "landscape" });
      const clientName = clients.find(c => c.id === selectedClientId)?.display_name || "Client";
      const monthName = months.find(m => m.value === selectedMonth)?.label || "";
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();

      const primaryColor: [number, number, number] = [251, 191, 36];
      const darkColor: [number, number, number] = [17, 17, 17];
      const lightGray: [number, number, number] = [245, 245, 245];
      const medGray: [number, number, number] = [180, 180, 180];

      // Load logos
      const loadImage = (src: string): Promise<string> => {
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

      // Dark header bar
      doc.setFillColor(...darkColor);
      doc.rect(0, 0, pageW, 30, 'F');

      try {
        const dmBase64 = await loadImage(dmLogo);
        doc.addImage(dmBase64, 'PNG', pageW - 55, 5, 45, 18);
      } catch (_) {}

      // Fetch client logo
      const { data: clientData } = await supabase
        .from("clients")
        .select("logo_url")
        .eq("id", selectedClientId)
        .single();

      if (clientData?.logo_url) {
        try {
          const clientBase64 = await loadImage(clientData.logo_url);
          doc.addImage(clientBase64, 'PNG', 10, 5, 40, 18);
        } catch (_) {}
      }

      // Title bar
      doc.setFillColor(...primaryColor);
      doc.rect(0, 30, pageW, 16, 'F');
      doc.setFontSize(14);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(...darkColor);
      doc.text(`${clientName} — Weekly Meeting Report`, 14, 40);
      doc.setFontSize(10);
      doc.setFont("helvetica", "normal");
      doc.text(`${monthName} ${selectedYear}`, 14, 44);
      doc.setFontSize(8);
      doc.setTextColor(...medGray);
      doc.text(`Generated: ${new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`, pageW - 14, 44, { align: 'right' });

      const tableData = weeks.map(week => {
        const meeting = getMeetingForWeek(week.weekNumber);
        const weekCalc = calculatedMetrics[week.weekNumber];
        return [
          `Week ${week.weekNumber}`,
          targetsFor(week).leadsTarget,
          weekCalc?.totalLeads ?? "-",
          meeting?.siteVisitsActual ?? "-",
          weekCalc?.cpl?.toFixed(2) ?? "-",
          meeting?.costPerSiteVisitActual ?? "-",
          meeting?.seoOverview ?? "-",
          meeting?.engagementRate ?? "-",
          meeting?.cpm ?? "-",
        ];
      });

      autoTable(doc, {
        head: [["Week", "Leads Target", "Leads Achieved", "Site Visits", "CPL", "Cost/Site Visit", "SEO", "Engagement", "CPM"]],
        body: tableData,
        startY: 52,
        theme: "grid",
        headStyles: { fillColor: darkColor, textColor: [255, 255, 255], fontSize: 9, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: lightGray },
        styles: { fontSize: 8.5, cellPadding: 3 },
        margin: { left: 10, right: 10 },
      });

      // Footer
      const totalPages = (doc as any).internal.getNumberOfPages();
      for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFillColor(...darkColor);
        doc.rect(0, pageH - 10, pageW, 10, 'F');
        doc.setFontSize(7);
        doc.setTextColor(...medGray);
        doc.text(`${clientName} · ${monthName} ${selectedYear} · Confidential`, 14, pageH - 3);
        doc.text(`Page ${i} of ${totalPages}`, pageW - 14, pageH - 3, { align: 'right' });
      }

      doc.save(`${clientName}_Weekly_Meetings_${monthName}_${selectedYear}.pdf`);
      toast.success("PDF exported successfully");
    } catch (error) {
      console.error("Error exporting PDF:", error);
      toast.error("Failed to export PDF");
    }
  };

  const inr = (v: number) => `₹${Math.round(v).toLocaleString("en-IN")}`;
  const monthName = months.find((m) => m.value === selectedMonth)?.label ?? "";
  const clientLabel = clients.find((c) => c.id === selectedClientId)?.display_name;
  const pctTone = (pct: number) => (pct >= 100 ? "success" : pct >= 70 ? "warning" : "destructive");
  const PILL: Record<string, string> = {
    success: "bg-success/10 text-success",
    warning: "bg-warning/15 text-warning",
    destructive: "bg-destructive/10 text-destructive",
    default: "bg-foreground/5 text-muted-foreground",
  };
  const BAR: Record<string, string> = {
    success: "bg-success",
    warning: "bg-warning",
    destructive: "bg-destructive",
    default: "bg-primary",
  };
  const labelCls = "text-[11px] font-semibold uppercase tracking-wider text-muted-foreground";
  const thCls = "px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap";
  const tabTrigger =
    "-mb-px rounded-none border-b-2 border-transparent bg-transparent px-0 pb-2.5 pt-0 text-sm font-medium text-muted-foreground shadow-none transition-colors hover:text-foreground data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-foreground data-[state=active]:shadow-none";

  const Progress = ({ value, tone }: { value: number; tone: string }) => (
    <div className="h-1.5 overflow-hidden rounded-full bg-foreground/10" aria-hidden="true">
      <div className={cn("h-full rounded-full", BAR[tone])} style={{ width: `${Math.min(100, value)}%` }} />
    </div>
  );

  const RoleChip = ({ role }: { role: "pm" | "am" }) => (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
        role === "pm" ? "bg-[#1a73e8]/10 text-[#1a73e8]" : "bg-[#c13584]/10 text-[#c13584]",
      )}
    >
      {role === "pm" ? "Performance marketer" : "Account manager"}
    </span>
  );

  // A labelled number input. A render function rather than a component so
  // the input isn't remounted (and doesn't lose focus) on every keystroke.
  const numberField = (f: {
    id: string;
    label: string;
    value: string;
    onChange: (v: string) => void;
    help?: string;
    prefix?: string;
    suffix?: string;
    step?: string;
  }) => (
    <div key={f.id} className="space-y-1.5">
      <Label htmlFor={f.id} className="text-xs font-medium text-muted-foreground">
        {f.label}
      </Label>
      <div className="relative">
        {f.prefix && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">{f.prefix}</span>}
        <Input
          id={f.id}
          type="number"
          inputMode="decimal"
          min="0"
          step={f.step}
          value={f.value}
          onChange={(e) => f.onChange(e.target.value)}
          onWheel={(e) => e.currentTarget.blur()}
          placeholder="—"
          className={cn("h-10 font-semibold tabular-nums", f.prefix && "pl-7", f.suffix && "pr-8")}
          aria-describedby={f.help ? `${f.id}-help` : undefined}
        />
        {f.suffix && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">{f.suffix}</span>}
      </div>
      {f.help && (
        <p id={`${f.id}-help`} className="text-xs text-muted-foreground">
          {f.help}
        </p>
      )}
    </div>
  );

  // Month roll-ups (same rules as before: sums for counts, spend ÷ leads for CPL, mean of entered weeks for rates)
  const totalLeads = Object.values(calculatedMetrics).reduce((sum, w) => sum + (w.totalLeads || 0), 0);
  const totalSpend = Object.values(calculatedMetrics).reduce((sum, w) => sum + (w.totalSpend || 0), 0);
  const avgCpl = totalLeads > 0 ? totalSpend / totalLeads : 0;
  const entered = (key: keyof WeeklyMeeting) =>
    weeks.map((w) => getMeetingForWeek(w.weekNumber)?.[key] as number | null | undefined).filter((v): v is number => !!v);
  const mean = (vals: number[]) => (vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0);
  const totalSiteVisits = entered("siteVisitsActual").reduce((a, b) => a + b, 0);
  // Cost per site visit: spend in the weeks that have site visits entered, ÷ those visits
  const svSpend = weeks.reduce(
    (sum, w) => sum + ((getMeetingForWeek(w.weekNumber)?.siteVisitsActual ?? 0) > 0 ? calculatedMetrics[w.weekNumber]?.totalSpend || 0 : 0),
    0,
  );
  const costPerSv = totalSiteVisits > 0 && svSpend > 0 ? svSpend / totalSiteVisits : 0;
  // Lead quality: leads-weighted across the weeks it was entered for
  const quality = weeks.reduce(
    (acc, w) => {
      const q = getMeetingForWeek(w.weekNumber)?.qualityPercentActual;
      const l = calculatedMetrics[w.weekNumber]?.totalLeads || 0;
      return q !== null && q !== undefined && l > 0 ? { pos: acc.pos + (q * l) / 100, leads: acc.leads + l } : acc;
    },
    { pos: 0, leads: 0 },
  );
  const leadQuality = quality.leads > 0 ? (quality.pos / quality.leads) * 100 : null;
  const savedWeeks = weeks.filter((w) => getMeetingForWeek(w.weekNumber)).length;
  const avgSeo = mean(entered("seoOverview"));
  const avgEngagement = mean(entered("engagementRate"));
  const avgCpm = mean(entered("cpm"));
  // Where the month says we should be today (100% for past months)
  const nowD = new Date();
  const isCurrentMonth = nowD.getMonth() + 1 === selectedMonth && nowD.getFullYear() === selectedYear;
  const expectedPct = isCurrentMonth ? (Math.max(0, nowD.getDate() - 1) / daysInMonth) * 100 : 100;
  const paceTone = (pct: number) =>
    expectedPct <= 0 ? "default" : pct >= expectedPct ? "success" : pct >= expectedPct * 0.7 ? "warning" : "destructive";
  const leadsPct = monthlyScope.target > 0 ? (totalLeads / monthlyScope.target) * 100 : 0;
  const svPct = monthlyScope.siteVisitTarget > 0 ? (totalSiteVisits / monthlyScope.siteVisitTarget) * 100 : 0;
  const spendPct = monthlyScope.budget > 0 ? (totalSpend / monthlyScope.budget) * 100 : 0;
  const isFutureMonth = selectedYear > nowD.getFullYear() || (selectedYear === nowD.getFullYear() && selectedMonth > nowD.getMonth() + 1);
  const daysElapsed = isCurrentMonth ? Math.max(0, nowD.getDate() - 1) : isFutureMonth ? 0 : daysInMonth;
  const daysLeft = daysInMonth - daysElapsed;
  // Status of a count goal (leads, site visits) given the share of the month gone
  const goalStatus = (pct: number): { label: string; tone: "success" | "warning" | "destructive" | "default" } => {
    if (pct >= 100) return { label: "Target met", tone: "success" };
    if (isFutureMonth) return { label: "Not started", tone: "default" };
    if (!isCurrentMonth) return { label: "Missed", tone: "destructive" };
    if (expectedPct <= 0) return { label: "Just started", tone: "default" };
    return pct >= expectedPct
      ? { label: "On pace", tone: "success" }
      : pct >= expectedPct * 0.7
        ? { label: "Slightly behind", tone: "warning" }
        : { label: "Behind", tone: "destructive" };
  };
  // "Need N more · ~M a day", or how it ended for a past month
  const goalFooter = (actual: number, target: number) => {
    const gap = Math.max(0, Math.ceil(target - actual));
    if (gap === 0) return `${Math.round(actual - target).toLocaleString("en-IN")} over target`;
    if (!isCurrentMonth && !isFutureMonth) return `Short by ${gap.toLocaleString("en-IN")}`;
    return daysLeft > 0 ? `Need ${gap.toLocaleString("en-IN")} more · ~${Math.ceil(gap / daysLeft)} a day` : `Need ${gap.toLocaleString("en-IN")} more`;
  };
  // Activities are judged against the share of the month gone in the current month
  const activityTone = (pct: number) =>
    pct >= 100 ? "success" : isCurrentMonth ? (pct >= expectedPct ? "success" : pct >= expectedPct * 0.7 ? "warning" : "destructive") : pctTone(pct);
  const openWeek = (weekNumber: number) => {
    setActiveTab("weekly");
    setExpandedWeeks((prev) => (prev.includes(weekNumber) ? prev : [...prev, weekNumber]));
  };

  // Activities across all weeks, for the scope grid and the monthly table
  const activityList: { id: string; name: string; monthlyTarget: number; delivered: number }[] = [];
  Object.values(weeklyDeliverables).forEach((weekDels) =>
    weekDels.forEach((d) => {
      const found = activityList.find((a) => a.id === d.activityTypeId);
      if (found) found.delivered += d.delivered;
      else activityList.push({ id: d.activityTypeId, name: d.name, monthlyTarget: d.monthlyTarget, delivered: d.delivered });
    }),
  );

  const alertCounts = getWeeklyAlerts.reduce(
    (c, a) => ({ ...c, [a.type]: (c[a.type] ?? 0) + 1 }),
    {} as Record<string, number>,
  );

  // ---- Trends: one row per week with every metric and its target ----
  type TrendKey = "leads" | "spend" | "siteVisits" | "cpl" | "costPerSv" | "cpm" | "quality" | "seo" | "engagement";
  const count = (v: number) => Math.round(v).toLocaleString("en-IN");
  const TREND_METRICS: {
    key: TrendKey;
    label: string;
    group: "Volume" | "Cost" | "Quality & content";
    fmt: (v: number) => string;
    better: "up" | "down" | null;
    kind: "bar" | "line";
    month: number | null;
    monthLabel: string;
    help: string;
  }[] = [
    { key: "leads", label: "Leads", group: "Volume", fmt: count, better: "up", kind: "bar", month: totalLeads, monthLabel: "Month to date", help: "Google + Meta leads from daily performance" },
    { key: "spend", label: "Spend", group: "Volume", fmt: inr, better: null, kind: "bar", month: totalSpend, monthLabel: "Month to date", help: "Google + Meta spend; the target is the budget's share for the week" },
    { key: "siteVisits", label: "Site visits", group: "Volume", fmt: count, better: "up", kind: "bar", month: totalSiteVisits, monthLabel: "Month to date", help: "Entered in each week's meeting" },
    { key: "cpl", label: "Cost per lead", group: "Cost", fmt: inr, better: "down", kind: "line", month: avgCpl || null, monthLabel: "Month", help: "Spend ÷ leads" },
    { key: "costPerSv", label: "Cost per site visit", group: "Cost", fmt: inr, better: "down", kind: "line", month: costPerSv || null, monthLabel: "Month", help: "Spend ÷ site visits" },
    { key: "cpm", label: "CPM", group: "Cost", fmt: inr, better: "down", kind: "line", month: avgCpm || null, monthLabel: "Average", help: "Cost per 1,000 impressions" },
    { key: "quality", label: "Lead quality", group: "Quality & content", fmt: (v) => `${v.toFixed(1)}%`, better: "up", kind: "line", month: leadQuality, monthLabel: "Month", help: "Positive leads ÷ leads" },
    { key: "seo", label: "SEO overview", group: "Quality & content", fmt: (v) => v.toFixed(1), better: "up", kind: "line", month: avgSeo || null, monthLabel: "Average", help: "Score out of 100" },
    { key: "engagement", label: "Engagement rate", group: "Quality & content", fmt: (v) => `${v.toFixed(2)}%`, better: "up", kind: "line", month: avgEngagement || null, monthLabel: "Average", help: "Social engagement" },
  ];
  const trendRows = weeks.map((w) => {
    const m = getMeetingForWeek(w.weekNumber);
    const c = calculatedMetrics[w.weekNumber];
    const t = targetsFor(w);
    const started = w.startDate <= nowD;
    const spend = started && c ? c.totalSpend || 0 : null;
    const sv = m?.siteVisitsActual ?? null;
    const v: Record<TrendKey, number | null> = {
      leads: started && c ? c.totalLeads ?? 0 : null,
      spend,
      siteVisits: sv,
      cpl: c?.cpl ?? null,
      costPerSv: sv && spend ? spend / sv : null,
      cpm: m?.cpm ?? null,
      quality: m?.qualityPercentActual ?? null,
      seo: m?.seoOverview ?? null,
      engagement: m?.engagementRate ?? null,
    };
    const target: Partial<Record<TrendKey, number | null>> = {
      leads: t.leadsTarget || null,
      siteVisits: t.siteVisitTarget || null,
      spend: monthlyScope.budget ? weekShareOfTarget(monthlyScope.budget, w, selectedMonth, selectedYear) : null,
      cpl: monthlyScope.cplTarget || null,
      costPerSv: monthlyScope.costPerSiteVisitTarget || null,
      quality: monthlyScope.positiveTarget || null,
    };
    return { week: w, name: `W${w.weekNumber}`, started, v, target };
  });
  const trend = TREND_METRICS.find((m) => m.key === trendMetric) ?? TREND_METRICS[0];
  // Latest entered week, the one before it, and the change between them
  const trendSummary = (key: TrendKey) => {
    const pts = trendRows.filter((r) => r.v[key] !== null);
    const last = pts[pts.length - 1];
    const prev = pts[pts.length - 2];
    const change = last && prev && prev.v[key] ? ((last.v[key]! - prev.v[key]!) / prev.v[key]!) * 100 : null;
    return { last, prev, change, n: pts.length };
  };
  // Good or bad depends on the metric: lower is better for costs
  const changeTone = (change: number | null, better: "up" | "down" | null) =>
    change === null || better === null || Math.abs(change) < 0.5
      ? "default"
      : (change > 0) === (better === "up")
        ? "success"
        : "destructive";
  const sparkline = (key: TrendKey, active: boolean) => {
    const vals = trendRows.map((r) => r.v[key]);
    const nums = vals.filter((x): x is number => x !== null);
    if (nums.length === 0) return <div className="h-7 w-24" aria-hidden="true" />;
    const lo = Math.min(...nums);
    const hi = Math.max(...nums);
    const W = 96;
    const H = 28;
    const x = (i: number) => (vals.length === 1 ? W / 2 : 3 + (i * (W - 6)) / (vals.length - 1));
    const y = (v: number) => (hi === lo ? H / 2 : H - 4 - ((v - lo) / (hi - lo)) * (H - 8));
    // Split at gaps so missing weeks aren't bridged
    const segs: string[] = [];
    let cur: string[] = [];
    vals.forEach((v, i) => {
      if (v === null) {
        if (cur.length) segs.push(cur.join(" "));
        cur = [];
      } else cur.push(`${x(i).toFixed(1)},${y(v).toFixed(1)}`);
    });
    if (cur.length) segs.push(cur.join(" "));
    const lastI = vals.map((v, i) => (v === null ? -1 : i)).filter((i) => i >= 0).pop()!;
    const color = active ? "#b7790b" : "hsl(var(--muted-foreground))";
    return (
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="shrink-0" aria-hidden="true">
        {segs.map((pts, i) => (
          <polyline key={i} points={pts} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        ))}
        <circle cx={x(lastI)} cy={y(vals[lastI]!)} r={3} fill={color} stroke="hsl(var(--card))" strokeWidth={1.5} />
      </svg>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header + filters */}
      <section className="glass rounded-3xl p-5 sm:p-6" aria-label="Weekly meetings">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              Weekly meetings
              {readOnly && (
                <span className="rounded-full bg-foreground/5 px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">View only</span>
              )}
            </h2>
            <p className="text-sm text-muted-foreground">
              {clientLabel ? `${clientLabel} · ` : ""}
              {monthName} {selectedYear}
              {selectedClientId && ` · ${weeks.length} weeks`}
            </p>
          </div>
          {selectedClientId && (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => navigate(`/dashboard/${selectedClientId}`)} className="gap-1.5">
                <ExternalLink className="h-4 w-4" />
                Dashboard
              </Button>
              {!loading && (
                <>
                  <Button variant="outline" size="sm" onClick={exportToCSV} className="gap-1.5">
                    <Download className="h-4 w-4" />
                    CSV
                  </Button>
                  <Button variant="outline" size="sm" onClick={exportToPDF} className="gap-1.5">
                    <FileText className="h-4 w-4" />
                    PDF
                  </Button>
                </>
              )}
            </div>
          )}
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1.4fr_1fr_0.7fr]">
          <div className="space-y-1.5">
            <Label className={labelCls}>POD</Label>
            <Select value={selectedPodId || "all"} onValueChange={(val) => setSelectedPodId(val === "all" ? "" : val)}>
              <SelectTrigger>
                <SelectValue placeholder="All PODs" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All PODs</SelectItem>
                {pods.map((pod) => (
                  <SelectItem key={pod.id} value={pod.id}>
                    <div className="flex items-center gap-2">
                      <Users className="h-3 w-3" />
                      {pod.name}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className={labelCls}>Client</Label>
            <Select
              value={selectedClientId}
              onValueChange={(value) => {
                setSelectedClientId(value);
                setSearchQuery("");
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select a client" />
              </SelectTrigger>
              <SelectContent>
                <div className="sticky top-0 flex items-center bg-popover px-2 pb-2">
                  <Search className="mr-2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search clients..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="h-8"
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  />
                </div>
                <ScrollArea className="h-[200px]">
                  {filteredClients.length > 0 ? (
                    filteredClients.map((client) => (
                      <SelectItem key={client.id} value={client.id}>
                        {client.display_name}
                      </SelectItem>
                    ))
                  ) : (
                    <div className="py-4 text-center text-sm text-muted-foreground">
                      {selectedPodId ? "No clients in this POD" : "No clients found"}
                    </div>
                  )}
                </ScrollArea>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className={labelCls}>Month</Label>
            <Select value={String(selectedMonth)} onValueChange={(v) => setSelectedMonth(parseInt(v))}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {months.map((m) => (
                  <SelectItem key={m.value} value={String(m.value)}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className={labelCls}>Year</Label>
            <Select value={String(selectedYear)} onValueChange={(v) => setSelectedYear(parseInt(v))}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {years.map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </section>

      {!selectedClientId ? (
        <section className="glass flex flex-col items-center gap-3 rounded-3xl px-6 py-14 text-center">
          <span className="rounded-2xl bg-primary/10 p-3">
            <Calendar className="h-7 w-7 text-primary" />
          </span>
          <p className="font-medium">Select a client to view weekly meetings</p>
          <p className="text-sm text-muted-foreground">Pick a POD to narrow the client list.</p>
        </section>
      ) : loading ? (
        <section className="glass rounded-3xl py-14">
          <LoadingSpinner text="Loading weekly meetings..." size="md" />
        </section>
      ) : (
        <>
          {/* Alerts */}
          {getWeeklyAlerts.length > 0 ? (
            <Collapsible open={alertsExpanded} onOpenChange={setAlertsExpanded}>
              <section className="glass rounded-3xl p-4 sm:px-6" aria-label="Performance alerts">
                <CollapsibleTrigger className="flex w-full items-center justify-between gap-3 text-left">
                  <span className="flex flex-wrap items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-warning" />
                    <span className="font-semibold">Performance alerts</span>
                    {alertCounts.error > 0 && (
                      <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", PILL.destructive)}>{alertCounts.error} critical</span>
                    )}
                    {alertCounts.warning > 0 && (
                      <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", PILL.warning)}>{alertCounts.warning} warning</span>
                    )}
                    {alertCounts.info > 0 && (
                      <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", PILL.default)}>{alertCounts.info} info</span>
                    )}
                  </span>
                  <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", alertsExpanded && "rotate-180")} />
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <ul className="mt-3 divide-y divide-border/60 rounded-2xl border bg-card/60">
                    {getWeeklyAlerts.slice(0, 10).map((alert, idx) => (
                      <li key={idx} className="flex items-start gap-3 px-3 py-2.5 text-sm">
                        {alert.type === "error" ? (
                          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                        ) : alert.type === "warning" ? (
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                        ) : (
                          <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                        )}
                        <span className="shrink-0 rounded-md bg-foreground/5 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-muted-foreground">
                          W{alert.weekNumber}
                        </span>
                        <span>{alert.message}</span>
                      </li>
                    ))}
                  </ul>
                  {getWeeklyAlerts.length > 10 && (
                    <p className="mt-2 text-center text-xs text-muted-foreground">+{getWeeklyAlerts.length - 10} more alerts</p>
                  )}
                </CollapsibleContent>
              </section>
            </Collapsible>
          ) : (
            meetings.length > 0 && (
              <div className="flex items-center gap-2 rounded-2xl border border-success/20 bg-success/5 px-4 py-2.5 text-sm font-medium text-success">
                <CheckCircle className="h-4 w-4" />
                All metrics within acceptable thresholds
              </div>
            )
          )}

          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <TabsList className="h-auto w-full justify-start gap-6 overflow-x-auto rounded-none border-x-0 border-t-0 border-b bg-transparent p-0 backdrop-blur-none">
              <TabsTrigger value="weekly" className={tabTrigger}>Weekly</TabsTrigger>
              <TabsTrigger value="monthly" className={tabTrigger}>Monthly</TabsTrigger>
              <TabsTrigger value="deliverables" className={tabTrigger}>Scope</TabsTrigger>
              <TabsTrigger value="charts" className={tabTrigger}>Trends</TabsTrigger>
              <TabsTrigger value="compare" className={tabTrigger}>Compare</TabsTrigger>
            </TabsList>

            {/* Weekly entries */}
            <TabsContent value="weekly" className="mt-5">
              <section className="glass rounded-3xl p-5 sm:p-6" aria-label="Weekly entries">
                <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold">Weekly entries</h3>
                    <p className="text-sm text-muted-foreground">Open a week to review its numbers and add the manual figures</p>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">{meetings.length}</span> of {weeks.length} weeks saved
                  </p>
                </div>
                <div className="space-y-2.5">
                  {weeks.map((week) => {
                    const meeting = getMeetingForWeek(week.weekNumber);
                    const isExpanded = expandedWeeks.includes(week.weekNumber);
                    const hasEdits = !!editingValues[week.weekNumber];
                    const weekCalc = calculatedMetrics[week.weekNumber];
                    const leads = weekCalc?.totalLeads ?? null;
                    const leadPct = targetsFor(week).leadsTarget > 0 && leads !== null ? (leads / targetsFor(week).leadsTarget) * 100 : null;
                    const sv = parseFloat(getValue(week.weekNumber, "siteVisitsActual")) || 0;
                    const spend = weekCalc?.totalSpend || 0;
                    const costPerSV = sv > 0 && spend > 0 ? spend / sv : null;
                    const future = week.startDate > new Date();
                    const shownLeads = future ? null : leads;

                    return (
                      <Collapsible key={week.weekNumber} open={isExpanded} onOpenChange={() => toggleWeek(week.weekNumber)}>
                        <div className={cn("rounded-2xl border bg-card/70 transition-shadow", isExpanded && "shadow-sm")}>
                          <CollapsibleTrigger className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-left">
                            <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", isExpanded && "rotate-180")} />
                            <span className="min-w-[180px] font-medium">{week.label}</span>
                            {hasEdits ? (
                              <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", PILL.warning)}>Unsaved changes</span>
                            ) : meeting ? (
                              <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", PILL.success)}>Saved</span>
                            ) : (
                              <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", PILL.default)}>
                                {future ? "Upcoming" : "Not entered"}
                              </span>
                            )}
                            <span className="ml-auto hidden items-center gap-5 text-xs text-muted-foreground md:flex">
                              <span>
                                Leads{" "}
                                <span className={cn("font-semibold tabular-nums", leadPct !== null && !future && leadPct >= 100 ? "text-success" : "text-foreground")}>
                                  {shownLeads ?? "—"}
                                </span>
                                <span className="tabular-nums">/{targetsFor(week).leadsTarget}</span>
                              </span>
                              <span>
                                CPL <span className="font-semibold tabular-nums text-foreground">{weekCalc?.cpl ? inr(weekCalc.cpl) : "—"}</span>
                              </span>
                              <span>
                                Site visits <span className="font-semibold tabular-nums text-foreground">{sv || "—"}</span>
                              </span>
                            </span>
                          </CollapsibleTrigger>
                          <CollapsibleContent>
                            <div className="space-y-5 border-t px-4 pb-4 pt-4 sm:px-5">
                              {/* 1. Read-only: this week against its targets */}
                              <div>
                                <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-2">
                                  <p className={labelCls}>This week at a glance</p>
                                  <span className="text-xs text-muted-foreground">Calculated from daily performance and the monthly scope</span>
                                </div>
                                <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">
                                  {(() => {
                                    const q = parseFloat(getValue(week.weekNumber, "qualityPercentActual"));
                                    const svPct = targetsFor(week).siteVisitTarget > 0 ? (sv / targetsFor(week).siteVisitTarget) * 100 : null;
                                    const tiles: { label: string; value: string; sub?: string; pct?: number | null; tone?: "success" | "warning" | "destructive" | "default" }[] = [
                                      {
                                        label: "Leads",
                                        value: shownLeads !== null ? String(shownLeads) : "—",
                                        sub: `Target ${targetsFor(week).leadsTarget}`,
                                        pct: future ? null : leadPct,
                                      },
                                      { label: "Spend", value: future ? "—" : inr(spend), sub: "Google + Meta" },
                                      { label: "CPL", value: weekCalc?.cpl ? inr(weekCalc.cpl) : "—", sub: "Spend ÷ leads" },
                                      {
                                        label: "Site visits",
                                        value: sv ? String(sv) : "—",
                                        sub: `Target ${targetsFor(week).siteVisitTarget}`,
                                        pct: sv ? svPct : null,
                                      },
                                      {
                                        label: "Cost / site visit",
                                        value: costPerSV !== null ? inr(costPerSV) : "—",
                                        sub: targetsFor(week).costPerSiteVisitTarget ? `Target ${inr(targetsFor(week).costPerSiteVisitTarget)}` : "No target",
                                        tone:
                                          costPerSV !== null && targetsFor(week).costPerSiteVisitTarget > 0
                                            ? costPerSV <= targetsFor(week).costPerSiteVisitTarget
                                              ? "success"
                                              : "destructive"
                                            : "default",
                                      },
                                      { label: "Lead quality", value: isNaN(q) ? "—" : `${q}%`, sub: "Positive ÷ leads" },
                                    ];
                                    return tiles.map((t) => {
                                      const tone = t.tone ?? (t.pct === null || t.pct === undefined ? "default" : t.pct >= 100 ? "success" : t.pct >= 70 ? "warning" : "destructive");
                                      return (
                                        <div key={t.label} className="rounded-xl bg-foreground/[0.035] px-3 py-2.5">
                                          <p className="text-xs text-muted-foreground">{t.label}</p>
                                          <p className={cn("mt-0.5 font-display text-xl font-bold tabular-nums", t.tone && t.tone !== "default" && (t.tone === "success" ? "text-success" : "text-destructive"))}>
                                            {t.value}
                                          </p>
                                          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                                            <span className="truncate">{t.sub}</span>
                                            {t.pct !== null && t.pct !== undefined && (
                                              <span className={cn("font-semibold tabular-nums", tone === "success" ? "text-success" : tone === "warning" ? "text-warning" : "text-destructive")}>
                                                {Math.round(t.pct)}%
                                              </span>
                                            )}
                                          </div>
                                          {t.pct !== null && t.pct !== undefined && (
                                            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-foreground/10" aria-hidden="true">
                                              <div
                                                className={cn("h-full rounded-full", tone === "success" ? "bg-success" : tone === "warning" ? "bg-warning" : "bg-destructive")}
                                                style={{ width: `${Math.min(100, t.pct)}%` }}
                                              />
                                            </div>
                                          )}
                                        </div>
                                      );
                                    });
                                  })()}
                                </div>
                              </div>

                              {/* 2. Manual entry, grouped by who fills it in */}
                              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                                <fieldset className="rounded-xl border bg-card/60 p-4" disabled={readOnly}>
                                  <legend className="sr-only">Leads and site visits</legend>
                                  <div className="mb-3 flex items-center justify-between gap-2">
                                    <div>
                                      <p className="text-sm font-semibold">Leads &amp; site visits</p>
                                      <p className="text-xs text-muted-foreground">From the client&apos;s feedback this week</p>
                                    </div>
                                    <RoleChip role="pm" />
                                  </div>
                                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                    {numberField({
                                      id: `sv-${week.weekNumber}`,
                                      label: "Site visits",
                                      value: getValue(week.weekNumber, "siteVisitsActual"),
                                      help: `Target ${targetsFor(week).siteVisitTarget}`,
                                      onChange: (v) => {
                                        handleInputChange(week.weekNumber, "siteVisitsActual", v);
                                        const siteVisits = parseFloat(v);
                                        const weekSpend = weekCalc?.totalSpend || 0;
                                        if (siteVisits > 0 && weekSpend > 0) {
                                          setEditingValues((prev) => ({
                                            ...prev,
                                            [week.weekNumber]: {
                                              ...prev[week.weekNumber],
                                              siteVisitsActual: siteVisits,
                                              costPerSiteVisitActual: parseFloat((weekSpend / siteVisits).toFixed(2)),
                                            },
                                          }));
                                        }
                                      },
                                    })}
                                    {(["meta", "google"] as const).map((ch) => {
                                      const key = ch === "meta" ? "positiveLeadsMeta" : "positiveLeadsGoogle";
                                      const chLeads = weekCalc?.[ch === "meta" ? "metaLeads" : "googleLeads"] ?? null;
                                      return numberField({
                                        id: `pl-${ch}-${week.weekNumber}`,
                                        label: `Positive leads · ${ch === "meta" ? "Meta" : "Google"}`,
                                        value: getValue(week.weekNumber, key),
                                        help: chLeads !== null ? `of ${chLeads} ${ch === "meta" ? "Meta" : "Google"} leads` : "From client feedback",
                                        onChange: (v) => {
                                          // Keep the week's Lead quality % in step: positive ÷ leads.
                                          const other = ch === "meta" ? "positiveLeadsGoogle" : "positiveLeadsMeta";
                                          const mine = v === "" ? 0 : parseFloat(v) || 0;
                                          const theirs = parseFloat(getValue(week.weekNumber, other)) || 0;
                                          const weekLeads = weekCalc?.totalLeads || 0;
                                          setEditingValues((prev) => ({
                                            ...prev,
                                            [week.weekNumber]: {
                                              ...prev[week.weekNumber],
                                              [key]: v === "" ? null : mine,
                                              qualityPercentActual:
                                                weekLeads > 0 && (mine > 0 || theirs > 0) ? parseFloat((((mine + theirs) / weekLeads) * 100).toFixed(1)) : null,
                                            },
                                          }));
                                        },
                                      });
                                    })}
                                  </div>
                                </fieldset>

                                <fieldset className="rounded-xl border bg-card/60 p-4" disabled={readOnly}>
                                  <legend className="sr-only">Content and SEO</legend>
                                  <div className="mb-3 flex items-center justify-between gap-2">
                                    <div>
                                      <p className="text-sm font-semibold">Content &amp; SEO</p>
                                      <p className="text-xs text-muted-foreground">From GA4, Search Console and social insights</p>
                                    </div>
                                    <RoleChip role="am" />
                                  </div>
                                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                    {numberField({
                                      id: `seo-${week.weekNumber}`,
                                      label: "SEO overview",
                                      value: getValue(week.weekNumber, "seoOverview"),
                                      help: "Score out of 100",
                                      onChange: (v) => handleInputChange(week.weekNumber, "seoOverview", v),
                                    })}
                                    {numberField({
                                      id: `eng-${week.weekNumber}`,
                                      label: "Engagement rate",
                                      value: getValue(week.weekNumber, "engagementRate"),
                                      suffix: "%",
                                      step: "0.01",
                                      help: "Social posts",
                                      onChange: (v) => handleInputChange(week.weekNumber, "engagementRate", v),
                                    })}
                                    {numberField({
                                      id: `cpm-${week.weekNumber}`,
                                      label: "CPM",
                                      value: getValue(week.weekNumber, "cpm"),
                                      prefix: "₹",
                                      step: "0.01",
                                      help: "Cost per 1,000 impressions",
                                      onChange: (v) => handleInputChange(week.weekNumber, "cpm", v),
                                    })}
                                  </div>
                                </fieldset>
                              </div>

                              {/* 3. Notes */}
                              <div className="space-y-1.5">
                                <Label htmlFor={`notes-${week.weekNumber}`} className="text-sm font-semibold">
                                  Meeting notes
                                </Label>
                                <Textarea
                                  id={`notes-${week.weekNumber}`}
                                  value={getValue(week.weekNumber, "notes") || ""}
                                  onChange={(e) => handleNotesChange(week.weekNumber, e.target.value)}
                                  placeholder="Decisions, blockers and next steps from this week's meeting…"
                                  disabled={readOnly}
                                  className="min-h-[96px]"
                                />
                              </div>

                              {!readOnly && (
                                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-foreground/[0.035] px-4 py-3">
                                  <p className="text-xs text-muted-foreground">
                                    {hasEdits ? (
                                      <span className="font-semibold text-warning">Unsaved changes</span>
                                    ) : meeting ? (
                                      "All changes saved"
                                    ) : (
                                      "Nothing entered for this week yet"
                                    )}
                                  </p>
                                  <div className="flex items-center gap-2">
                                    {hasEdits && (
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() =>
                                          setEditingValues((prev) => {
                                            const next = { ...prev };
                                            delete next[week.weekNumber];
                                            return next;
                                          })
                                        }
                                      >
                                        Discard
                                      </Button>
                                    )}
                                    <Button size="sm" onClick={() => handleSave(week.weekNumber)} disabled={!hasEdits} className="gap-1.5">
                                      <Save className="h-4 w-4" />
                                      Save week {week.weekNumber}
                                    </Button>
                                  </div>
                                </div>
                              )}
                            </div>
                          </CollapsibleContent>
                        </div>
                      </Collapsible>
                    );
                  })}
                </div>
              </section>
            </TabsContent>

            {/* Month summary */}
            <TabsContent value="monthly" className="mt-5 space-y-5">
              {/* 1. Goals: the month against its targets */}
              <section className="glass rounded-3xl p-5 sm:p-6" aria-label="Monthly goals">
                <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold">
                      {monthName} {selectedYear} at a glance
                    </h3>
                    <p className="text-sm text-muted-foreground">Month to date against the monthly scope</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-full bg-foreground/5 px-2.5 py-1 font-medium tabular-nums text-muted-foreground">
                      {isCurrentMonth
                        ? `${daysElapsed} of ${daysInMonth} days done · ${Math.round(expectedPct)}% of the month`
                        : isFutureMonth
                          ? "Month not started"
                          : "Month closed"}
                    </span>
                    <span className="rounded-full bg-foreground/5 px-2.5 py-1 font-medium tabular-nums text-muted-foreground">
                      {savedWeeks} of {weeks.length} weeks entered
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {(() => {
                    const goals: {
                      label: string;
                      value: string;
                      of?: string;
                      pct: number | null;
                      status?: { label: string; tone: "success" | "warning" | "destructive" | "default" };
                      footer?: string;
                      footerTone?: string;
                      tick?: number | null;
                      tickTitle?: string;
                      barTone?: "success" | "warning" | "destructive" | "default";
                      empty?: string;
                    }[] = [
                      {
                        label: "Leads",
                        value: totalLeads.toLocaleString("en-IN"),
                        of: monthlyScope.target > 0 ? `/ ${monthlyScope.target.toLocaleString("en-IN")}` : undefined,
                        pct: monthlyScope.target > 0 ? leadsPct : null,
                        status: monthlyScope.target > 0 ? goalStatus(leadsPct) : undefined,
                        footer: monthlyScope.target > 0 ? goalFooter(totalLeads, monthlyScope.target) : undefined,
                        tick: isCurrentMonth ? expectedPct : null,
                        tickTitle: `Expected by today: ${Math.round(expectedPct)}%`,
                        empty: "No leads target in the scope",
                      },
                      {
                        label: "Site visits",
                        value: totalSiteVisits.toLocaleString("en-IN"),
                        of: monthlyScope.siteVisitTarget > 0 ? `/ ${monthlyScope.siteVisitTarget.toLocaleString("en-IN")}` : undefined,
                        pct: monthlyScope.siteVisitTarget > 0 ? svPct : null,
                        status: monthlyScope.siteVisitTarget > 0 ? goalStatus(svPct) : undefined,
                        footer: monthlyScope.siteVisitTarget > 0 ? goalFooter(totalSiteVisits, monthlyScope.siteVisitTarget) : undefined,
                        tick: isCurrentMonth ? expectedPct : null,
                        tickTitle: `Expected by today: ${Math.round(expectedPct)}%`,
                        empty: "No site visit target in the scope",
                      },
                      {
                        label: "Spend",
                        value: inr(totalSpend),
                        of: monthlyScope.budget > 0 ? `/ ${inr(monthlyScope.budget)}` : undefined,
                        pct: monthlyScope.budget > 0 ? spendPct : null,
                        status:
                          monthlyScope.budget > 0
                            ? spendPct > 100
                              ? { label: "Over budget", tone: "destructive" }
                              : isCurrentMonth && expectedPct > 0 && spendPct > expectedPct * 1.15
                                ? { label: "Spending fast", tone: "warning" }
                                : isCurrentMonth && expectedPct > 0 && spendPct < expectedPct * 0.7
                                  ? { label: "Underspending", tone: "warning" }
                                  : { label: `${Math.round(spendPct)}% used`, tone: "default" }
                            : undefined,
                        footer:
                          monthlyScope.budget > 0
                            ? totalSpend <= monthlyScope.budget
                              ? `${inr(monthlyScope.budget - totalSpend)} left${isCurrentMonth && daysLeft > 0 ? ` · ~${inr((monthlyScope.budget - totalSpend) / daysLeft)} a day` : ""}`
                              : `${inr(totalSpend - monthlyScope.budget)} over budget`
                            : undefined,
                        tick: isCurrentMonth ? expectedPct : null,
                        tickTitle: `Expected by today: ${Math.round(expectedPct)}%`,
                        barTone: spendPct > 100 ? "destructive" : "default",
                        empty: "No budget in the scope",
                      },
                      {
                        label: "Lead quality",
                        value: leadQuality !== null ? `${leadQuality.toFixed(1)}%` : "—",
                        of: monthlyScope.positiveTarget > 0 ? `/ ${monthlyScope.positiveTarget}%` : undefined,
                        pct: leadQuality,
                        status:
                          leadQuality === null
                            ? { label: "Not entered yet", tone: "default" }
                            : monthlyScope.positiveTarget > 0
                              ? leadQuality >= monthlyScope.positiveTarget
                                ? { label: "On target", tone: "success" }
                                : leadQuality >= monthlyScope.positiveTarget - 5
                                  ? { label: "Slightly under", tone: "warning" }
                                  : { label: "Under target", tone: "destructive" }
                              : undefined,
                        footer:
                          leadQuality === null
                            ? "Add positive leads in each week"
                            : `${Math.round(quality.pos).toLocaleString("en-IN")} positive of ${quality.leads.toLocaleString("en-IN")} leads` +
                              (monthlyScope.positiveTarget > 0
                                ? ` · ${leadQuality >= monthlyScope.positiveTarget ? "+" : "−"}${Math.abs(leadQuality - monthlyScope.positiveTarget).toFixed(1)} pts`
                                : ""),
                        tick: monthlyScope.positiveTarget > 0 ? monthlyScope.positiveTarget : null,
                        tickTitle: `Target ${monthlyScope.positiveTarget}%`,
                        barTone:
                          leadQuality !== null && monthlyScope.positiveTarget > 0
                            ? leadQuality >= monthlyScope.positiveTarget
                              ? "success"
                              : leadQuality >= monthlyScope.positiveTarget - 5
                                ? "warning"
                                : "destructive"
                            : "default",
                      },
                    ];
                    return goals.map((g) => (
                      <div key={g.label} className="flex flex-col rounded-2xl border bg-card/70 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <p className={labelCls}>{g.label}</p>
                          {g.status && (
                            <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold", PILL[g.status.tone])}>
                              {g.status.label}
                            </span>
                          )}
                        </div>
                        <p className="mt-2 flex items-baseline gap-1.5">
                          <span className="font-display text-3xl font-bold tabular-nums">{g.value}</span>
                          {g.of && <span className="text-sm font-medium tabular-nums text-muted-foreground">{g.of}</span>}
                        </p>
                        <div className="flex-1" />
                        {g.pct !== null ? (
                          <div className="mt-3">
                            <div className="relative">
                              <Progress value={g.pct} tone={g.barTone ?? (g.status ? g.status.tone : "default")} />
                              {g.tick !== null && g.tick !== undefined && (
                                <span
                                  className="absolute -top-1 h-3.5 w-0.5 rounded-full bg-foreground/60"
                                  style={{ left: `${Math.min(100, g.tick)}%` }}
                                  title={g.tickTitle}
                                />
                              )}
                            </div>
                            {g.footer && <p className="mt-2 text-xs tabular-nums text-muted-foreground">{g.footer}</p>}
                          </div>
                        ) : (
                          <p className="mt-3 text-xs text-muted-foreground">{g.footer ?? g.empty}</p>
                        )}
                      </div>
                    ));
                  })()}
                </div>
                {isCurrentMonth && (
                  <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span className="inline-block h-3 w-0.5 rounded-full bg-foreground/60" aria-hidden="true" />
                    The tick marks where the month should be by today; on Lead quality it marks the target
                  </p>
                )}
              </section>

              {/* 2. Efficiency and content, side by side like the week form */}
              <div className="grid gap-5 lg:grid-cols-5">
                <section className="glass rounded-3xl p-5 sm:p-6 lg:col-span-3" aria-label="Cost efficiency">
                  <div className="mb-4">
                    <h3 className="text-lg font-semibold">Cost efficiency</h3>
                    <p className="text-sm text-muted-foreground">What each result cost this month · lower is better</p>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {[
                      { label: "Cost per lead", value: avgCpl, target: monthlyScope.cplTarget, sub: "Spend ÷ leads" },
                      { label: "Cost per site visit", value: costPerSv, target: monthlyScope.costPerSiteVisitTarget, sub: "Spend ÷ site visits" },
                      { label: "Avg CPM", value: avgCpm, target: 0, sub: "Cost per 1,000 impressions" },
                    ].map((k) => {
                      const diff = k.value && k.target ? ((k.value - k.target) / k.target) * 100 : null;
                      return (
                        <div key={k.label} className="rounded-2xl border bg-card/70 p-4">
                          <p className={labelCls}>{k.label}</p>
                          <p className="mt-2 font-display text-2xl font-bold tabular-nums">{k.value ? inr(k.value) : "—"}</p>
                          <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                            {k.target ? `Target ${inr(k.target)}` : k.sub}
                          </p>
                          {diff !== null && (
                            <span
                              className={cn(
                                "mt-2 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
                                PILL[diff <= 0 ? "success" : diff <= 15 ? "warning" : "destructive"],
                              )}
                            >
                              {Math.abs(Math.round(diff))}% {diff <= 0 ? "under target" : "over target"}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section className="glass rounded-3xl p-5 sm:p-6 lg:col-span-2" aria-label="Content and SEO">
                  <div className="mb-4">
                    <h3 className="text-lg font-semibold">Content & SEO</h3>
                    <p className="text-sm text-muted-foreground">Average of the weeks entered</p>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {[
                      { label: "SEO overview", value: avgSeo ? avgSeo.toFixed(1) : "—", of: avgSeo ? "/ 100" : undefined, pct: avgSeo || null, n: entered("seoOverview").length },
                      { label: "Engagement rate", value: avgEngagement ? `${avgEngagement.toFixed(2)}%` : "—", n: entered("engagementRate").length },
                    ].map((k) => (
                      <div key={k.label} className="rounded-2xl border bg-card/70 p-4">
                        <p className={labelCls}>{k.label}</p>
                        <p className="mt-2 flex items-baseline gap-1.5">
                          <span className="font-display text-2xl font-bold tabular-nums">{k.value}</span>
                          {k.of && <span className="text-sm text-muted-foreground">{k.of}</span>}
                        </p>
                        {k.pct ? (
                          <div className="mt-2.5">
                            <Progress value={k.pct} tone={k.pct >= 70 ? "success" : k.pct >= 50 ? "warning" : "destructive"} />
                          </div>
                        ) : null}
                        <p className="mt-2 text-xs text-muted-foreground">
                          {k.n > 0 ? `From ${k.n} week${k.n === 1 ? "" : "s"}` : "Not entered yet"}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              </div>

              {/* 3. Week by week */}
              <section className="glass rounded-3xl p-5 sm:p-6" aria-label="Week by week">
                <div className="mb-4">
                  <h3 className="text-lg font-semibold">Week by week</h3>
                  <p className="text-sm text-muted-foreground">Open a week to see or edit its entry</p>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                  {weeks.map((week) => {
                    const meeting = getMeetingForWeek(week.weekNumber);
                    const calc = calculatedMetrics[week.weekNumber];
                    const future = week.startDate > nowD;
                    const leads = future ? null : calc?.totalLeads ?? null;
                    const lp = leads !== null && targetsFor(week).leadsTarget > 0 ? (leads / targetsFor(week).leadsTarget) * 100 : null;
                    const [, title = week.label, dates = ""] = week.label.match(/^(Week \d+)\s*\((.*)\)$/) ?? [];
                    const rows: [string, string][] = [
                      ["Spend", !future && calc?.totalSpend ? inr(calc.totalSpend) : "—"],
                      ["CPL", calc?.cpl ? inr(calc.cpl) : "—"],
                      ["Site visits", meeting?.siteVisitsActual ? String(meeting.siteVisitsActual) : "—"],
                      ["Lead quality", meeting?.qualityPercentActual ? `${Number(meeting.qualityPercentActual).toFixed(1)}%` : "—"],
                    ];
                    return (
                      <button
                        key={week.weekNumber}
                        type="button"
                        onClick={() => openWeek(week.weekNumber)}
                        className={cn(
                          "group rounded-2xl border bg-card/70 p-4 text-left transition-colors hover:border-primary/50 hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          future && "opacity-60",
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold">{title}</p>
                            <p className="text-xs text-muted-foreground">{dates}</p>
                          </div>
                          <span
                            className={cn(
                              "whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold",
                              meeting ? PILL.success : PILL.default,
                            )}
                          >
                            {meeting ? "Saved" : future ? "Upcoming" : "Not entered"}
                          </span>
                        </div>
                        <div className="mt-3">
                          <div className="flex items-baseline justify-between text-xs">
                            <span className="text-muted-foreground">Leads</span>
                            <span className="tabular-nums">
                              <span className="font-display text-lg font-bold">{leads ?? "—"}</span>
                              <span className="text-muted-foreground"> / {targetsFor(week).leadsTarget}</span>
                            </span>
                          </div>
                          <div className="mt-1.5">
                            <Progress value={lp ?? 0} tone={lp === null ? "default" : pctTone(lp)} />
                          </div>
                        </div>
                        <dl className="mt-3 space-y-1.5 border-t pt-3 text-xs">
                          {rows.map(([k, v]) => (
                            <div key={k} className="flex justify-between gap-2">
                              <dt className="text-muted-foreground">{k}</dt>
                              <dd className="font-semibold tabular-nums">{v}</dd>
                            </div>
                          ))}
                        </dl>
                        <p className="mt-3 text-xs font-medium text-primary opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                          Open week →
                        </p>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* 4. Scope vs deliverable */}
              <section className="glass rounded-3xl p-5 sm:p-6" aria-label="Scope versus deliverable">
                <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold">Scope vs deliverable</h3>
                    <p className="text-sm text-muted-foreground">Activities delivered this month against the monthly scope</p>
                  </div>
                  {activityList.length > 0 &&
                    (() => {
                      const delivered = activityList.reduce((n, a) => n + a.delivered, 0);
                      const target = activityList.reduce((n, a) => n + a.monthlyTarget, 0);
                      const pct = target > 0 ? (delivered / target) * 100 : 0;
                      return (
                        <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums", PILL[activityTone(pct)])}>
                          {delivered} of {target} delivered · {Math.round(pct)}%
                        </span>
                      );
                    })()}
                </div>
                {activityList.length === 0 ? (
                  <p className="rounded-2xl border border-dashed py-8 text-center text-sm text-muted-foreground">
                    No activity targets configured for this client
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {activityList.map((a) => {
                      const pct = a.monthlyTarget > 0 ? (a.delivered / a.monthlyTarget) * 100 : 0;
                      const tone = activityTone(pct);
                      const left = Math.max(0, a.monthlyTarget - a.delivered);
                      return (
                        <div key={a.id} className="rounded-2xl border bg-card/70 p-4">
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-medium leading-snug">{a.name}</p>
                            <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums", PILL[tone])}>
                              {Math.round(pct)}%
                            </span>
                          </div>
                          <p className="mt-2 flex items-baseline gap-1.5">
                            <span className="font-display text-2xl font-bold tabular-nums">{a.delivered}</span>
                            <span className="text-sm tabular-nums text-muted-foreground">/ {a.monthlyTarget}</span>
                          </p>
                          <div className="relative mt-2.5">
                            <Progress value={pct} tone={tone} />
                            {isCurrentMonth && (
                              <span
                                className="absolute -top-1 h-3.5 w-0.5 rounded-full bg-foreground/60"
                                style={{ left: `${expectedPct}%` }}
                                title={`Expected by today: ${Math.round(expectedPct)}%`}
                              />
                            )}
                          </div>
                          <p className="mt-2 text-xs tabular-nums text-muted-foreground">{left > 0 ? `${left} to go` : "Done"}</p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </TabsContent>

            {/* Scope grid: activity × week */}
            <TabsContent value="deliverables" className="mt-5">
              {(() => {
                const today0 = new Date();
                today0.setHours(0, 0, 0, 0);
                const stateOf = (w: (typeof weeks)[number]) =>
                  w.startDate > today0 ? "upcoming" : w.endDate >= today0 ? "current" : "past";
                // Targets come from the scope for every week; delivered counts only exist for weeks that have started
                const cellOf = (week: (typeof weeks)[number], a: (typeof activityList)[number]) => ({
                  target: weekShareOfTarget(a.monthlyTarget, week, selectedMonth, selectedYear),
                  delivered: (weeklyDeliverables[week.weekNumber] || []).find((x) => x.activityTypeId === a.id)?.delivered ?? 0,
                });
                // Tone of a delivered/target pair: upcoming weeks aren't judged, the
                // current week only once it's met, past weeks by how close they got.
                const toneOf = (delivered: number, target: number, state: string) =>
                  state === "upcoming"
                    ? "default"
                    : target <= 0
                      ? delivered > 0 ? "success" : "default"
                      : delivered >= target
                        ? "success"
                        : state === "current"
                          ? "default"
                          : pctTone((delivered / target) * 100);
                const weekTotals = weeks.map((w) => {
                  const cells = activityList.map((a) => cellOf(w, a));
                  return {
                    week: w,
                    state: stateOf(w),
                    target: cells.reduce((n, c) => n + c.target, 0),
                    delivered: cells.reduce((n, c) => n + c.delivered, 0),
                  };
                });
                const monthDelivered = activityList.reduce((n, a) => n + a.delivered, 0);
                const monthTarget = activityList.reduce((n, a) => n + a.monthlyTarget, 0);
                const started = weekTotals.filter((t) => t.state !== "upcoming");
                // What should be done by today: the whole month for a past month, its elapsed share for this one
                const dueByNow = isFutureMonth ? 0 : isCurrentMonth ? Math.round((monthTarget * expectedPct) / 100) : monthTarget;
                const closed = weekTotals.filter((t) => t.state === "past" && t.target > 0);
                const weeksOnTarget = closed.filter((t) => t.delivered >= t.target).length;
                const current = weekTotals.find((t) => t.state === "current");
                const doneActivities = activityList.filter((a) => a.monthlyTarget > 0 && a.delivered >= a.monthlyTarget).length;
                const daysLeftInWeek = current ? Math.round((current.week.endDate.getTime() - today0.getTime()) / 86400000) + 1 : 0;
                const short = (w: (typeof weeks)[number]) => w.label.match(/\((.*)\)/)?.[1] ?? "";

                const kpis: { label: string; value: string; of?: string; sub: string; pct: number | null; tone: string }[] = [
                  {
                    label: "Delivered so far",
                    value: String(monthDelivered),
                    of: dueByNow > 0 ? `/ ${dueByNow} due${isCurrentMonth ? " by today" : ""}` : undefined,
                    sub: `${monthTarget} in the month's scope`,
                    pct: dueByNow > 0 ? Math.min(100, (monthDelivered / dueByNow) * 100) : null,
                    tone: dueByNow > 0 ? pctTone((monthDelivered / dueByNow) * 100) : "default",
                  },
                  current
                    ? {
                        label: "This week",
                        value: String(current.delivered),
                        of: `/ ${current.target}`,
                        sub: `${short(current.week)} · ${daysLeftInWeek} day${daysLeftInWeek === 1 ? "" : "s"} left`,
                        pct: current.target > 0 ? (current.delivered / current.target) * 100 : null,
                        tone: current.target > 0 && current.delivered >= current.target ? "success" : "default",
                      }
                    : {
                        label: "Best week",
                        value: (() => {
                          const best = [...started].filter((t) => t.target > 0).sort((a, b) => b.delivered / b.target - a.delivered / a.target)[0];
                          return best ? `Week ${best.week.weekNumber}` : "—";
                        })(),
                        sub: "Highest share of its weekly target",
                        pct: null,
                        tone: "default",
                      },
                  {
                    label: "Weeks on target",
                    value: String(weeksOnTarget),
                    of: `/ ${closed.length}`,
                    sub: closed.length ? "Finished weeks that met their target" : "No finished weeks yet",
                    pct: closed.length ? (weeksOnTarget / closed.length) * 100 : null,
                    tone: closed.length ? pctTone((weeksOnTarget / closed.length) * 100) : "default",
                  },
                  {
                    label: "Activities complete",
                    value: String(doneActivities),
                    of: `/ ${activityList.length}`,
                    sub: "Met their monthly target",
                    pct: activityList.length ? (doneActivities / activityList.length) * 100 : null,
                    tone: "success",
                  },
                ];

                const cellBox = (delivered: number, target: number, state: string, emphasis = false) => {
                  const tone = toneOf(delivered, target, state);
                  return (
                    <div
                      className={cn(
                        "rounded-xl px-2.5 py-2",
                        state === "upcoming" ? "bg-foreground/[0.02]" : emphasis ? "bg-foreground/[0.05]" : "bg-foreground/[0.035]",
                      )}
                    >
                      <p className="flex items-baseline justify-center gap-1 tabular-nums">
                        <span className={cn("font-semibold", state === "upcoming" && "text-muted-foreground/60", emphasis && "font-display text-base")}>
                          {state === "upcoming" ? "–" : delivered}
                        </span>
                        <span className="text-[11px] text-muted-foreground">/ {target}</span>
                      </p>
                      <div className="mt-1.5">
                        <Progress value={state === "upcoming" ? 0 : target > 0 ? (delivered / target) * 100 : delivered > 0 ? 100 : 0} tone={tone} />
                      </div>
                    </div>
                  );
                };

                return (
                  <section className="glass rounded-3xl p-5 sm:p-6" aria-label="Scope by week">
                    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                      <div>
                        <h3 className="text-lg font-semibold">Scope by week</h3>
                        <p className="text-sm text-muted-foreground">
                          Each activity's monthly target split across the weeks by their days
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                        {[
                          ["bg-success", "Met"],
                          ["bg-warning", "70–99%"],
                          ["bg-destructive", "Under 70%"],
                          ["bg-primary", "In progress"],
                        ].map(([c, l]) => (
                          <span key={l} className="flex items-center gap-1.5">
                            <span className={cn("h-2 w-2 rounded-full", c)} aria-hidden="true" />
                            {l}
                          </span>
                        ))}
                      </div>
                    </div>

                    {activityList.length === 0 ? (
                      <p className="rounded-2xl border border-dashed py-8 text-center text-sm text-muted-foreground">
                        No activity targets configured for this client
                      </p>
                    ) : (
                      <>
                        <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
                          {kpis.map((k) => (
                            <div key={k.label} className="rounded-2xl border bg-card/70 p-4">
                              <p className={labelCls}>{k.label}</p>
                              <p className="mt-2 flex items-baseline gap-1.5">
                                <span className="font-display text-2xl font-bold tabular-nums">{k.value}</span>
                                {k.of && <span className="text-sm tabular-nums text-muted-foreground">{k.of}</span>}
                              </p>
                              {k.pct !== null && (
                                <div className="mt-2.5">
                                  <Progress value={k.pct} tone={k.tone} />
                                </div>
                              )}
                              <p className="mt-2 text-xs tabular-nums text-muted-foreground">{k.sub}</p>
                            </div>
                          ))}
                        </div>

                        {/* Wide screens: activity × week grid */}
                        <div className="hidden overflow-x-auto rounded-2xl border bg-card/70 md:block">
                          <table className="w-full min-w-[760px] border-separate border-spacing-0 text-sm">
                            <thead>
                              <tr>
                                <th scope="col" className={cn(thCls, "border-b text-left")}>Activity</th>
                                {weekTotals.map(({ week, state }) => (
                                  <th
                                    key={week.weekNumber}
                                    scope="col"
                                    className={cn(thCls, "border-b text-center", state === "current" && "bg-primary/[0.07]")}
                                  >
                                    <span className="block">Week {week.weekNumber}</span>
                                    <span className="block font-normal normal-case tracking-normal">
                                      {state === "current" ? "This week" : short(week)}
                                    </span>
                                  </th>
                                ))}
                                <th scope="col" className={cn(thCls, "border-b border-l text-center")}>
                                  <span className="block">Month</span>
                                  <span className="block font-normal normal-case tracking-normal">Total</span>
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {activityList.map((a) => (
                                <tr key={a.id}>
                                  <th scope="row" className="border-b border-border/60 px-3 py-2 text-left font-medium">
                                    {a.name}
                                  </th>
                                  {weekTotals.map(({ week, state }) => {
                                    const d = cellOf(week, a);
                                    return (
                                      <td
                                        key={week.weekNumber}
                                        className={cn("border-b border-border/60 px-1.5 py-2", state === "current" && "bg-primary/[0.07]")}
                                      >
                                        {cellBox(d.delivered, d.target, state)}
                                      </td>
                                    );
                                  })}
                                  <td className="border-b border-l border-border/60 px-2 py-2">
                                    {cellBox(a.delivered, a.monthlyTarget, isFutureMonth ? "upcoming" : isCurrentMonth ? "current" : "past", true)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                            <tfoot>
                              <tr>
                                <th scope="row" className="px-3 py-2 text-left font-semibold">All activities</th>
                                {weekTotals.map((t) => (
                                  <td key={t.week.weekNumber} className={cn("px-1.5 py-2", t.state === "current" && "bg-primary/[0.07]")}>
                                    {cellBox(t.delivered, t.target, t.state, true)}
                                  </td>
                                ))}
                                <td className="border-l px-2 py-2">
                                  {cellBox(monthDelivered, monthTarget, isFutureMonth ? "upcoming" : isCurrentMonth ? "current" : "past", true)}
                                </td>
                              </tr>
                            </tfoot>
                          </table>
                        </div>

                        {/* Small screens: one card per activity */}
                        <div className="grid grid-cols-1 gap-3 md:hidden">
                          {activityList.map((a) => (
                            <div key={a.id} className="rounded-2xl border bg-card/70 p-4">
                              <div className="flex items-baseline justify-between gap-2">
                                <p className="font-medium">{a.name}</p>
                                <p className="text-sm tabular-nums">
                                  <span className="font-semibold">{a.delivered}</span>
                                  <span className="text-muted-foreground"> / {a.monthlyTarget}</span>
                                </p>
                              </div>
                              <div className="mt-3 grid grid-cols-5 gap-1.5">
                                {weekTotals.map(({ week, state }) => {
                                  const d = cellOf(week, a);
                                  return (
                                    <div key={week.weekNumber}>
                                      <p className="mb-1 text-center text-[10px] font-semibold uppercase text-muted-foreground">W{week.weekNumber}</p>
                                      {cellBox(d.delivered, d.target, state)}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </section>
                );
              })()}
            </TabsContent>

            {/* Trends: one metric at a time, so scales never mix */}
            <TabsContent value="charts" className="mt-5 space-y-5">
              {/* 1. Every metric at a glance; pick one to chart */}
              <section className="glass rounded-3xl p-5 sm:p-6" aria-label="Metric overview">
                <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold">Weekly trends</h3>
                    <p className="text-sm text-muted-foreground">
                      {monthName} {selectedYear} · latest week and its change from the week before · pick a metric to chart it
                    </p>
                  </div>
                </div>
                <div className="grid gap-3 md:grid-cols-3">
                  {(["Volume", "Cost", "Quality & content"] as const).map((group) => (
                    <div key={group} className="rounded-2xl border bg-card/70 p-2">
                      <p className={cn(labelCls, "px-2.5 pb-1 pt-1.5")}>{group}</p>
                      <div className="space-y-1">
                        {TREND_METRICS.filter((m) => m.group === group).map((m) => {
                          const { last, change } = trendSummary(m.key);
                          const active = trend.key === m.key;
                          const tone = changeTone(change, m.better);
                          return (
                            <button
                              key={m.key}
                              type="button"
                              onClick={() => setTrendMetric(m.key)}
                              aria-pressed={active}
                              className={cn(
                                "flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                active ? "bg-primary/10 ring-1 ring-primary/40" : "hover:bg-foreground/[0.04]",
                              )}
                            >
                              <div className="min-w-0 flex-1">
                                <p className={cn("truncate text-xs", active ? "font-semibold text-foreground" : "text-muted-foreground")}>{m.label}</p>
                                <p className="flex flex-wrap items-baseline gap-x-2">
                                  <span className="font-display text-lg font-bold tabular-nums">{last ? m.fmt(last.v[m.key]!) : "—"}</span>
                                  {last && <span className="text-[11px] text-muted-foreground">W{last.week.weekNumber}</span>}
                                </p>
                              </div>
                              {change !== null && (
                                <span className={cn("shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums", PILL[tone])}>
                                  {change > 0 ? "▲" : change < 0 ? "▼" : ""} {Math.abs(change).toFixed(0)}%
                                </span>
                              )}
                              {sparkline(m.key, active)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* 2. The chosen metric, week by week against its target */}
              <section className="glass rounded-3xl p-5 sm:p-6" aria-label={`${trend.label} by week`}>
                {(() => {
                  const hasTarget = trendRows.some((r) => r.target[trend.key]);
                  const data = trendRows.map((r) => ({ name: r.name, value: r.v[trend.key], target: r.target[trend.key] ?? null, row: r }));
                  const { n } = trendSummary(trend.key);
                  const vsTarget = (v: number | null, t: number | null | undefined) =>
                    v === null || !t || trend.better === null ? null : ((v - t) / t) * 100;
                  const targetTone = (d: number | null) =>
                    d === null ? "default" : (trend.better === "up" ? d >= 0 : d <= 0) ? "success" : Math.abs(d) <= 15 ? "warning" : "destructive";
                  return (
                    <>
                      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                        <div>
                          <h3 className="text-lg font-semibold">{trend.label} by week</h3>
                          <p className="text-sm text-muted-foreground">{trend.help}</p>
                        </div>
                        <div className="text-right">
                          <p className={labelCls}>{trend.monthLabel}</p>
                          <p className="font-display text-2xl font-bold tabular-nums">{trend.month !== null ? trend.fmt(trend.month) : "—"}</p>
                        </div>
                      </div>

                      <div className="mb-2 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1.5">
                          {trend.kind === "bar" ? (
                            <span className="h-2.5 w-2.5 rounded-[3px] bg-[#b7790b]" aria-hidden="true" />
                          ) : (
                            <svg width="18" height="4" aria-hidden="true"><line x1="0" y1="2" x2="18" y2="2" stroke="#b7790b" strokeWidth="2" /></svg>
                          )}
                          {trend.label}
                        </span>
                        {hasTarget && (
                          <span className="inline-flex items-center gap-1.5">
                            <svg width="18" height="4" aria-hidden="true"><line x1="0" y1="2" x2="18" y2="2" stroke="#64748b" strokeWidth="2" strokeDasharray="4 3" /></svg>
                            {trend.key === "spend" ? "Budget for the week" : "Target"}
                          </span>
                        )}
                      </div>

                      {n === 0 ? (
                        <p className="flex h-[260px] items-center justify-center rounded-2xl border border-dashed text-sm text-muted-foreground">
                          No {trend.label.toLowerCase()} entered for {monthName} yet
                        </p>
                      ) : (
                        <div className="h-[260px]">
                          <ResponsiveContainer width="100%" height="100%">
                            <ComposedChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                              <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeOpacity={0.6} />
                              <XAxis dataKey="name" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={{ stroke: "hsl(var(--border))" }} padding={trend.kind === "line" ? { left: 28, right: 28 } : undefined} />
                              <YAxis
                                tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                                tickLine={false}
                                axisLine={false}
                                width={64}
                                tickFormatter={(v: number) => trend.fmt(v)}
                              />
                              <Tooltip
                                cursor={trend.kind === "bar" ? { fill: "hsl(var(--foreground))", fillOpacity: 0.04 } : { stroke: "hsl(var(--muted-foreground))", strokeDasharray: "3 3" }}
                                content={({ active, payload }) => {
                                  if (!active || !payload?.length) return null;
                                  const p = payload[0].payload as (typeof data)[number];
                                  const i = data.indexOf(p);
                                  const prev = data.slice(0, i).reverse().find((d) => d.value !== null);
                                  const d = vsTarget(p.value, p.target);
                                  const ch = p.value !== null && prev?.value ? ((p.value - prev.value) / prev.value) * 100 : null;
                                  return (
                                    <div className="min-w-[190px] rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
                                      <p className="mb-1 font-semibold">{p.row.week.label}</p>
                                      <p className="flex justify-between gap-3">
                                        <span className="text-muted-foreground">{trend.label}</span>
                                        <span className="font-medium tabular-nums">{p.value === null ? (p.row.started ? "Not entered" : "Upcoming") : trend.fmt(p.value)}</span>
                                      </p>
                                      {p.target ? (
                                        <p className="flex justify-between gap-3">
                                          <span className="text-muted-foreground">{trend.key === "spend" ? "Budget" : "Target"}</span>
                                          <span className="font-medium tabular-nums">{trend.fmt(p.target)}</span>
                                        </p>
                                      ) : null}
                                      {d !== null && (
                                        <p className="flex justify-between gap-3">
                                          <span className="text-muted-foreground">vs target</span>
                                          <span className={cn("font-medium tabular-nums", targetTone(d) === "success" ? "text-success" : targetTone(d) === "warning" ? "text-warning" : "text-destructive")}>
                                            {d > 0 ? "+" : ""}{d.toFixed(0)}%
                                          </span>
                                        </p>
                                      )}
                                      {ch !== null && (
                                        <p className="flex justify-between gap-3">
                                          <span className="text-muted-foreground">vs previous week</span>
                                          <span className="font-medium tabular-nums">{ch > 0 ? "+" : ""}{ch.toFixed(0)}%</span>
                                        </p>
                                      )}
                                    </div>
                                  );
                                }}
                              />
                              {trend.kind === "bar" ? (
                                <Bar dataKey="value" fill="#b7790b" radius={[4, 4, 0, 0]} maxBarSize={44} isAnimationActive={false} />
                              ) : (
                                <Line
                                  type="monotone"
                                  dataKey="value"
                                  stroke="#b7790b"
                                  strokeWidth={2}
                                  dot={{ r: 4, fill: "#b7790b", stroke: "hsl(var(--card))", strokeWidth: 2 }}
                                  activeDot={{ r: 5 }}
                                  connectNulls={false}
                                  isAnimationActive={false}
                                />
                              )}
                              {hasTarget && trend.kind === "bar" && (
                                // Each week has its own target, so mark it across that week's bar
                                <Scatter
                                  dataKey="target"
                                  isAnimationActive={false}
                                  shape={(props: { cx?: number; cy?: number }) =>
                                    props.cx === undefined || props.cy === undefined ? <g /> : (
                                      <line x1={props.cx - 30} x2={props.cx + 30} y1={props.cy} y2={props.cy} stroke="#64748b" strokeWidth={2} strokeDasharray="4 3" />
                                    )
                                  }
                                />
                              )}
                              {hasTarget && trend.kind === "line" && (
                                <Line
                                  type="linear"
                                  dataKey="target"
                                  stroke="#64748b"
                                  strokeWidth={2}
                                  strokeDasharray="4 3"
                                  dot={false}
                                  activeDot={false}
                                  isAnimationActive={false}
                                />
                              )}
                            </ComposedChart>
                          </ResponsiveContainer>
                        </div>
                      )}

                      {/* The same numbers as a table of weeks */}
                      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
                        {data.map((p) => {
                          const d = vsTarget(p.value, p.target);
                          return (
                            <div key={p.name} className={cn("rounded-xl bg-foreground/[0.035] px-3 py-2.5", !p.row.started && "opacity-60")}>
                              <p className="text-xs text-muted-foreground">{p.row.week.label}</p>
                              <p className="mt-0.5 font-display text-base font-bold tabular-nums">
                                {p.value !== null ? trend.fmt(p.value) : p.row.started ? "—" : "Upcoming"}
                              </p>
                              <p className="flex items-center justify-between gap-2 text-xs tabular-nums text-muted-foreground">
                                <span>{p.target ? `${trend.key === "spend" ? "Budget" : "Target"} ${trend.fmt(p.target)}` : " "}</span>
                                {d !== null && (
                                  <span className={cn("rounded-full px-1.5 py-0.5 text-[11px] font-semibold", PILL[targetTone(d)])}>
                                    {d > 0 ? "+" : ""}{d.toFixed(0)}%
                                  </span>
                                )}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  );
                })()}
              </section>
            </TabsContent>

            <TabsContent value="compare" className="mt-5">
              <MonthlyComparison
                clientId={selectedClientId}
                selectedMonth={selectedMonth}
                selectedYear={selectedYear}
                meetings={meetings}
                calculatedMetrics={calculatedMetrics}
                compareMonths={compareMonths}
                activeCompare={compareMonth && compareYear ? { month: compareMonth, year: compareYear } : null}
                compareMeetings={compareMeetings}
                monthOptions={years
                  .flatMap((y) => months.map((m) => ({ month: m.value, year: y })))
                  .filter((o) => !(o.month === selectedMonth && o.year === selectedYear))
                  .filter((o) => !compareMonths.some((cm) => cm.month === o.month && cm.year === o.year))}
                onAdd={(m) => addCompareMonth(m.month, m.year)}
                onRemove={(m) => removeCompareMonth(m.month, m.year)}
                onSelect={(m) => {
                  setCompareMonth(m.month);
                  setCompareYear(m.year);
                }}
                view={compareViewMode}
                onViewChange={setCompareViewMode}
              />
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
};
