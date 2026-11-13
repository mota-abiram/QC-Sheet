import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ChevronDown, Save, Calendar, TrendingUp, Target, BarChart3, Download, Search, LineChart, FileText, AlertTriangle, CheckCircle, AlertCircle, Info, Table, ExternalLink, Users } from "lucide-react";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useWeeklyMeetings, WeeklyMeeting, getWeeksInMonth, calculateWeeklyTarget, formatDateLocal } from "@/hooks/useWeeklyMeetings";
import { supabase } from "@/integrations/supabase/client";
import { getDaysInMonth } from "date-fns";
import { toast } from "sonner";
import { LineChart as RechartsLineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";

import { Pod, PodClient } from '@/hooks/usePods';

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
  sharedClientId?: string;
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
}

export const WeeklyMeetingSection = ({ clients, pods, podClients, fetchPodClients, preSelectedClientId, readOnly = false, onClientChange, onPodChange, sharedPodId, sharedClientId }: WeeklyMeetingSectionProps) => {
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
  const [monthlyScope, setMonthlyScope] = useState<MonthlyScope>({ target: 0, siteVisitTarget: 0, costPerSiteVisitTarget: 0 });
  const [podFilteredClients, setPodFilteredClients] = useState<Client[]>(clients);

  // Handle POD selection - filter clients based on selected POD
  useEffect(() => {
    let cancelled = false;
    const filterClientsByPod = async () => {
      if (!selectedPodId) {
        if (!cancelled) setPodFilteredClients(clients);
        return;
      }

      const podClientsList = await fetchPodClients(selectedPodId);
      if (cancelled) return;
      const podClientIds = podClientsList.map(pc => pc.client_id);
      setPodFilteredClients(clients.filter(c => podClientIds.includes(c.id)));
      
      // Reset client selection if current client is not in the filtered list
      if (selectedClientId && !podClientIds.includes(selectedClientId)) {
        setSelectedClientId("");
      }
    };

    filterClientsByPod();
    return () => {
      cancelled = true;
    };
  }, [selectedPodId, clients, fetchPodClients]);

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

  useEffect(() => {
    if (sharedClientId !== undefined && sharedClientId !== selectedClientId) {
      setSelectedClientId(sharedClientId);
    }
  }, [sharedClientId]);

  // Notify parent of changes only when actually changed
  useEffect(() => {
    if (selectedClientId && selectedClientId !== sharedClientId) {
      onClientChange?.(selectedClientId);
    }
  }, [selectedClientId, sharedClientId, onClientChange]);

  useEffect(() => {
    if (selectedPodId && selectedPodId !== sharedPodId) {
      onPodChange?.(selectedPodId);
    }
  }, [selectedPodId, sharedPodId, onPodChange]);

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
        .select("target, site_visit_target, cost_per_site_visit_target")
        .eq("client_id", selectedClientId)
        .eq("month", selectedMonth)
        .eq("year", selectedYear)
        .maybeSingle();

      if (data) {
        setMonthlyScope({
          target: data.target || 0,
          siteVisitTarget: data.site_visit_target || 0,
          costPerSiteVisitTarget: data.cost_per_site_visit_target || 0,
        });
      } else {
        setMonthlyScope({ target: 0, siteVisitTarget: 0, costPerSiteVisitTarget: 0 });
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
          
          calculated[week.weekNumber] = {
            cpl: totalLeads > 0 ? totalSpend / totalLeads : null,
            totalSpend,
            totalLeads,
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
          weeklyTarget: calculateWeeklyTarget(target.monthlyTarget, selectedMonth, selectedYear),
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

  // Calculate weekly targets from monthly scope
  const getWeeklyTargets = () => {
    const daysInMonth = getDaysInMonth(new Date(selectedYear, selectedMonth - 1));
    return {
      leadsTarget: Math.round((monthlyScope.target / daysInMonth) * 7),
      siteVisitTarget: Math.round((monthlyScope.siteVisitTarget / daysInMonth) * 7),
      costPerSiteVisitTarget: monthlyScope.costPerSiteVisitTarget,
    };
  };

  const weeklyTargets = getWeeklyTargets();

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
      if (weekCalc?.totalLeads !== undefined && weeklyTargets.leadsTarget > 0) {
        const percentage = (weekCalc.totalLeads / weeklyTargets.leadsTarget) * 100;
        if (percentage < 70) {
          alerts.push({
            weekNumber: week.weekNumber,
            type: "error",
            message: `Leads at ${percentage.toFixed(0)}% of target (${weekCalc.totalLeads}/${weeklyTargets.leadsTarget})`,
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
  }, [weeks, meetings, calculatedMetrics, weeklyDeliverables, weeklyTargets, monthlyScope]);

  const getChartData = () => {
    return weeks.map(week => {
      const meeting = getMeetingForWeek(week.weekNumber);
      const weekCalc = calculatedMetrics[week.weekNumber];
      const compareMeeting = compareMeetings?.find(m => m.weekNumber === week.weekNumber);
      
      return {
        name: `W${week.weekNumber}`,
        leadsTarget: weeklyTargets.leadsTarget,
        leadsAchieved: weekCalc?.totalLeads ?? meeting?.leadsAchieved ?? null,
        siteVisits: meeting?.siteVisitsActual ?? null,
        cplCalculated: weekCalc?.cpl ?? null,
        costPerSiteVisit: meeting?.costPerSiteVisitActual ?? null,
        seoOverview: meeting?.seoOverview ?? null,
        engagementRate: meeting?.engagementRate ?? null,
        cpm: meeting?.cpm ?? null,
        // Compare data
        leadsAchievedCompare: compareMeeting?.leadsAchieved ?? null,
        cplCompare: null, // Would need separate calculation
      };
    });
  };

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
  const chartData = getChartData();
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
        weeklyTargets.leadsTarget,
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
          weeklyTargets.leadsTarget,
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

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Calendar className="h-5 w-5 text-primary" />
            <CardTitle>Weekly Meetings</CardTitle>
            {readOnly && <Badge variant="secondary">View Only</Badge>}
          </div>
          <div className="flex items-center gap-2">
            {selectedClientId && (
              <Button 
                variant="outline" 
                size="sm" 
                onClick={() => navigate(`/dashboard/${selectedClientId}`)}
              >
                <ExternalLink className="h-4 w-4 mr-2" />
                Dashboard
              </Button>
            )}
            {selectedClientId && !loading && (
              <>
                <Button variant="outline" size="sm" onClick={exportToCSV}>
                  <Download className="h-4 w-4 mr-2" />
                  CSV
                </Button>
                <Button variant="outline" size="sm" onClick={exportToPDF}>
                  <FileText className="h-4 w-4 mr-2" />
                  PDF
                </Button>
              </>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Filters */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <Label>POD (Optional)</Label>
            <Select value={selectedPodId || "all"} onValueChange={(val) => setSelectedPodId(val === "all" ? "" : val)}>
              <SelectTrigger>
                <SelectValue placeholder="All PODs" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All PODs</SelectItem>
                {pods.map(pod => (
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
          <div>
            <Label>Client</Label>
            <Select value={selectedClientId} onValueChange={(value) => {
              setSelectedClientId(value);
              setSearchQuery("");
            }}>
              <SelectTrigger>
                <SelectValue placeholder="Select a client" />
              </SelectTrigger>
              <SelectContent>
                <div className="flex items-center px-2 pb-2 sticky top-0 bg-popover">
                  <Search className="h-4 w-4 text-muted-foreground mr-2" />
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
                    filteredClients.map(client => (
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
          <div>
            <Label>Month</Label>
            <Select value={String(selectedMonth)} onValueChange={v => setSelectedMonth(parseInt(v))}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {months.map(m => (
                  <SelectItem key={m.value} value={String(m.value)}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Year</Label>
            <Select value={String(selectedYear)} onValueChange={v => setSelectedYear(parseInt(v))}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {years.map(y => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {!selectedClientId ? (
          <div className="text-center py-8 text-muted-foreground">
            Select a client to view weekly meetings
          </div>
        ) : loading ? (
          <LoadingSpinner text="Loading weekly meetings..." size="md" />
        ) : (
          <>
            {/* Collapsible Alerts */}
            {getWeeklyAlerts.length > 0 && (
              <Collapsible open={alertsExpanded} onOpenChange={setAlertsExpanded}>
                <Card className="mb-4 border-amber-500/30 bg-amber-500/5">
                  <CollapsibleTrigger className="w-full">
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <AlertTriangle className="h-5 w-5 text-amber-500" />
                          <CardTitle className="text-base">Performance Alerts ({getWeeklyAlerts.length})</CardTitle>
                        </div>
                        <ChevronDown className={`h-5 w-5 transition-transform ${alertsExpanded ? "rotate-180" : ""}`} />
                      </div>
                    </CardHeader>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <CardContent>
                      <ScrollArea className="max-h-[150px]">
                        <div className="space-y-2">
                          {getWeeklyAlerts.slice(0, 10).map((alert, idx) => (
                            <div 
                              key={idx}
                              className={`flex items-start gap-2 p-2 rounded text-sm ${
                                alert.type === "error" 
                                  ? "bg-destructive/10 text-destructive" 
                                  : alert.type === "warning"
                                  ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                                  : "bg-muted text-muted-foreground"
                              }`}
                            >
                              {alert.type === "error" ? (
                                <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5" />
                              ) : alert.type === "warning" ? (
                                <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
                              ) : (
                                <Info className="h-4 w-4 flex-shrink-0 mt-0.5" />
                              )}
                              <span>
                                <strong>Week {alert.weekNumber}:</strong> {alert.message}
                              </span>
                            </div>
                          ))}
                          {getWeeklyAlerts.length > 10 && (
                            <p className="text-xs text-muted-foreground text-center">
                              +{getWeeklyAlerts.length - 10} more alerts
                            </p>
                          )}
                        </div>
                      </ScrollArea>
                    </CardContent>
                  </CollapsibleContent>
                </Card>
              </Collapsible>
            )}

            {getWeeklyAlerts.length === 0 && meetings.length > 0 && (
              <Card className="mb-4 border-green-500/30 bg-green-500/5">
                <CardContent className="py-3">
                  <div className="flex items-center gap-2 text-green-600 dark:text-green-400">
                    <CheckCircle className="h-5 w-5" />
                    <span className="text-sm font-medium">All metrics within acceptable thresholds</span>
                  </div>
                </CardContent>
              </Card>
            )}

            <Tabs defaultValue="weekly" className="w-full">
              <TabsList className="grid w-full grid-cols-5 h-auto">
                <TabsTrigger value="weekly" className="flex items-center gap-1.5 text-xs sm:text-sm px-2 py-2">
                  <BarChart3 className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Weekly</span>
                </TabsTrigger>
                <TabsTrigger value="monthly" className="flex items-center gap-1.5 text-xs sm:text-sm px-2 py-2">
                  <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Monthly</span>
                </TabsTrigger>
                <TabsTrigger value="deliverables" className="flex items-center gap-1.5 text-xs sm:text-sm px-2 py-2">
                  <Target className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Scope</span>
                </TabsTrigger>
                <TabsTrigger value="charts" className="flex items-center gap-1.5 text-xs sm:text-sm px-2 py-2">
                  <LineChart className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Trends</span>
                </TabsTrigger>
                <TabsTrigger value="compare" className="flex items-center gap-1.5 text-xs sm:text-sm px-2 py-2">
                  <BarChart3 className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Compare</span>
                </TabsTrigger>
              </TabsList>

              <TabsContent value="weekly" className="mt-4">
                <ScrollArea className="h-[500px] pr-4">
                  <div className="space-y-4">
                    {weeks.map(week => {
                      const meeting = getMeetingForWeek(week.weekNumber);
                      const isExpanded = expandedWeeks.includes(week.weekNumber);
                      const hasEdits = !!editingValues[week.weekNumber];
                      const weekCalc = calculatedMetrics[week.weekNumber];

                      return (
                        <Collapsible
                          key={week.weekNumber}
                          open={isExpanded}
                          onOpenChange={() => toggleWeek(week.weekNumber)}
                        >
                          <Card>
                            <CollapsibleTrigger className="w-full">
                              <div className="flex items-center justify-between p-4">
                                <div className="flex items-center gap-3">
                                  <ChevronDown
                                    className={`h-5 w-5 transition-transform ${isExpanded ? "rotate-180" : ""}`}
                                  />
                                  <span className="font-medium">{week.label}</span>
                                  {meeting && (
                                    <Badge variant="secondary" className="ml-2">
                                      Data Entered
                                    </Badge>
                                  )}
                                </div>
                                {hasEdits && (
                                  <Badge variant="outline" className="bg-amber-500/10 text-amber-500">
                                    Unsaved Changes
                                  </Badge>
                                )}
                              </div>
                            </CollapsibleTrigger>
                            <CollapsibleContent>
                              <div className="p-4 pt-0 space-y-4">
                                {/* Row 1: Targets (Auto-calculated) - Performance Marketer Color */}
                                <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-4">
                                  <div className="flex items-center gap-2 mb-3">
                                    <Target className="h-4 w-4 text-blue-500" />
                                    <span className="font-medium text-sm text-blue-600 dark:text-blue-400">Row 1: Weekly Targets (Auto-calculated)</span>
                                    <Badge className="bg-blue-500/20 text-blue-600 dark:text-blue-400 text-xs">Performance Marketer</Badge>
                                  </div>
                                  <div className="grid grid-cols-3 gap-4">
                                    <div className="bg-background rounded-lg p-3 text-center">
                                      <p className="text-sm text-muted-foreground">Leads Target</p>
                                      <p className="text-2xl font-bold">{weeklyTargets.leadsTarget}</p>
                                      <p className="text-xs text-muted-foreground">Monthly: {monthlyScope.target}</p>
                                    </div>
                                    <div className="bg-background rounded-lg p-3 text-center">
                                      <p className="text-sm text-muted-foreground">Site Visit Target</p>
                                      <p className="text-2xl font-bold">{weeklyTargets.siteVisitTarget}</p>
                                      <p className="text-xs text-muted-foreground">Monthly: {monthlyScope.siteVisitTarget}</p>
                                    </div>
                                    <div className="bg-background rounded-lg p-3 text-center">
                                      <p className="text-sm text-muted-foreground">Cost per Site Visit Target</p>
                                      <p className="text-2xl font-bold">₹{weeklyTargets.costPerSiteVisitTarget}</p>
                                    </div>
                                  </div>
                                </div>

                                {/* Row 2: Actuals - Performance Marketer Color */}
                                <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-4">
                                  <div className="flex items-center gap-2 mb-3">
                                    <BarChart3 className="h-4 w-4 text-blue-500" />
                                    <span className="font-medium text-sm text-blue-600 dark:text-blue-400">Row 2: Actuals</span>
                                    <Badge className="bg-blue-500/20 text-blue-600 dark:text-blue-400 text-xs">Performance Marketer</Badge>
                                  </div>
                                  <div className="grid grid-cols-4 gap-4">
                                    <div className="space-y-1">
                                      <Label className="text-sm">CPL (Auto)</Label>
                                      <div className="bg-muted p-2 rounded text-center">
                                        <p className="font-bold text-lg">
                                          {weekCalc?.cpl !== null && weekCalc?.cpl !== undefined 
                                            ? `₹${weekCalc.cpl.toFixed(2)}` 
                                            : "—"}
                                        </p>
                                        <p className="text-xs text-muted-foreground">
                                          Spend: ₹{(weekCalc?.totalSpend || 0).toLocaleString('en-IN')}
                                        </p>
                                      </div>
                                    </div>
                                    <div className="space-y-1">
                                      <Label className="text-sm">Leads Achieved (Auto)</Label>
                                      <div className="bg-muted p-2 rounded text-center">
                                        <p className="font-bold text-lg">{weekCalc?.totalLeads ?? "—"}</p>
                                        {weeklyTargets.leadsTarget > 0 && weekCalc?.totalLeads !== undefined && (
                                          <p className={`text-xs ${weekCalc.totalLeads >= weeklyTargets.leadsTarget ? "text-green-500" : "text-red-500"}`}>
                                            {((weekCalc.totalLeads / weeklyTargets.leadsTarget) * 100).toFixed(0)}% of target
                                          </p>
                                        )}
                                      </div>
                                    </div>
                                    <div className="space-y-1">
                                      <Label className="text-sm">Site Visits (Manual)</Label>
                                      <Input
                                        type="number"
                                        value={getValue(week.weekNumber, "siteVisitsActual")}
                                        onChange={e => {
                                          handleInputChange(week.weekNumber, "siteVisitsActual", e.target.value);
                                          // Auto-calculate cost per site visit
                                          const siteVisits = parseFloat(e.target.value);
                                          const weekSpend = weekCalc?.totalSpend || 0;
                                          if (siteVisits > 0 && weekSpend > 0) {
                                            const costPerSV = weekSpend / siteVisits;
                                            setEditingValues(prev => ({
                                              ...prev,
                                              [week.weekNumber]: {
                                                ...prev[week.weekNumber],
                                                siteVisitsActual: siteVisits,
                                                costPerSiteVisitActual: parseFloat(costPerSV.toFixed(2)),
                                              },
                                            }));
                                          }
                                        }}
                                        placeholder="Enter"
                                        onWheel={e => e.currentTarget.blur()}
                                        disabled={readOnly}
                                      />
                                    </div>
                                    <div className="space-y-1">
                                      <Label className="text-sm">Cost per Site Visit (Auto)</Label>
                                      <div className="bg-muted p-2 rounded text-center">
                                        {(() => {
                                          const siteVisits = parseFloat(getValue(week.weekNumber, "siteVisitsActual")) || 0;
                                          const weekSpend = weekCalc?.totalSpend || 0;
                                          const costPerSV = siteVisits > 0 && weekSpend > 0 ? weekSpend / siteVisits : null;
                                          return (
                                            <>
                                              <p className="font-bold text-lg">
                                                {costPerSV !== null ? `₹${costPerSV.toFixed(2)}` : "—"}
                                              </p>
                                              <p className="text-xs text-muted-foreground">Spend ÷ Site Visits</p>
                                            </>
                                          );
                                        })()}
                                      </div>
                                    </div>
                                  </div>
                                </div>

                                {/* Row 3: Account Manager Metrics */}
                                <div className="bg-purple-500/10 border border-purple-500/30 rounded-lg p-4">
                                  <div className="flex items-center gap-2 mb-3">
                                    <TrendingUp className="h-4 w-4 text-purple-500" />
                                    <span className="font-medium text-sm text-purple-600 dark:text-purple-400">Row 3: Content & SEO Metrics</span>
                                    <Badge className="bg-purple-500/20 text-purple-600 dark:text-purple-400 text-xs">Account Manager</Badge>
                                  </div>
                                  <div className="grid grid-cols-3 gap-4">
                                    <div className="space-y-1">
                                      <Label className="text-sm">SEO Overview (Manual)</Label>
                                      <Input
                                        type="number"
                                        value={getValue(week.weekNumber, "seoOverview")}
                                        onChange={e => handleInputChange(week.weekNumber, "seoOverview", e.target.value)}
                                        placeholder="Enter score"
                                        onWheel={e => e.currentTarget.blur()}
                                        disabled={readOnly}
                                      />
                                    </div>
                                    <div className="space-y-1">
                                      <Label className="text-sm">Engagement Rate (Manual) %</Label>
                                      <Input
                                        type="number"
                                        step="0.01"
                                        value={getValue(week.weekNumber, "engagementRate")}
                                        onChange={e => handleInputChange(week.weekNumber, "engagementRate", e.target.value)}
                                        placeholder="Enter %"
                                        onWheel={e => e.currentTarget.blur()}
                                        disabled={readOnly}
                                      />
                                    </div>
                                    <div className="space-y-1">
                                      <Label className="text-sm">CPM (Manual)</Label>
                                      <div className="flex items-center gap-1">
                                        <span className="text-muted-foreground">₹</span>
                                        <Input
                                          type="number"
                                          step="0.01"
                                          value={getValue(week.weekNumber, "cpm")}
                                          onChange={e => handleInputChange(week.weekNumber, "cpm", e.target.value)}
                                          placeholder="Enter"
                                          onWheel={e => e.currentTarget.blur()}
                                          disabled={readOnly}
                                        />
                                      </div>
                                    </div>
                                  </div>
                                </div>

                                {/* Notes */}
                                <div>
                                  <Label>Notes</Label>
                                  <Textarea
                                    value={getValue(week.weekNumber, "notes") || ""}
                                    onChange={e => handleNotesChange(week.weekNumber, e.target.value)}
                                    placeholder="Add notes for this week's meeting..."
                                    className="mt-1"
                                    disabled={readOnly}
                                  />
                                </div>

                                {!readOnly && (
                                  <div className="flex justify-end">
                                    <Button onClick={() => handleSave(week.weekNumber)} disabled={!hasEdits}>
                                      <Save className="h-4 w-4 mr-2" />
                                      Save Week {week.weekNumber}
                                    </Button>
                                  </div>
                                )}
                              </div>
                            </CollapsibleContent>
                          </Card>
                        </Collapsible>
                      );
                    })}
                  </div>
                </ScrollArea>
              </TabsContent>

              <TabsContent value="monthly" className="mt-4">
                <div className="space-y-6">
                  {/* Scope Targets */}
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-lg">
                        Monthly Summary - {months.find(m => m.value === selectedMonth)?.label} {selectedYear}
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        <div className="bg-muted rounded-lg p-4 text-center">
                          <p className="text-sm text-muted-foreground mb-1">Total Leads Target</p>
                          <p className="text-2xl font-bold">{monthlyScope.target}</p>
                        </div>
                        <div className="bg-muted rounded-lg p-4 text-center">
                          <p className="text-sm text-muted-foreground mb-1">Total Leads Achieved</p>
                          <p className="text-2xl font-bold">
                            {Object.values(calculatedMetrics).reduce((sum, w) => sum + (w.totalLeads || 0), 0)}
                          </p>
                        </div>
                        <div className="bg-muted rounded-lg p-4 text-center">
                          <p className="text-sm text-muted-foreground mb-1">Site Visit Target</p>
                          <p className="text-2xl font-bold">{monthlyScope.siteVisitTarget}</p>
                        </div>
                        <div className="bg-muted rounded-lg p-4 text-center">
                          <p className="text-sm text-muted-foreground mb-1">Target Cost/Site Visit</p>
                          <p className="text-2xl font-bold">₹{monthlyScope.costPerSiteVisitTarget}</p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Monthly Overview - Accumulated Weekly Data */}
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-lg flex items-center gap-2">
                        <TrendingUp className="h-5 w-5" />
                        Monthly Overview (Accumulated Weekly Data)
                      </CardTitle>
                      <p className="text-sm text-muted-foreground">
                        Aggregated actuals from all weeks entered so far this month
                      </p>
                    </CardHeader>
                    <CardContent>
                      {(() => {
                        const totalLeads = Object.values(calculatedMetrics).reduce((sum, w) => sum + (w.totalLeads || 0), 0);
                        const totalSpend = Object.values(calculatedMetrics).reduce((sum, w) => sum + (w.totalSpend || 0), 0);
                        const avgCpl = totalLeads > 0 ? totalSpend / totalLeads : 0;

                        let totalSiteVisits = 0;
                        let totalCostPerSiteVisit = 0;
                        let csvCount = 0;
                        let totalSeo = 0;
                        let seoCount = 0;
                        let totalEngagement = 0;
                        let engCount = 0;
                        let totalCpm = 0;
                        let cpmCount = 0;

                        weeks.forEach(week => {
                          const meeting = getMeetingForWeek(week.weekNumber);
                          if (meeting?.siteVisitsActual) totalSiteVisits += meeting.siteVisitsActual;
                          if (meeting?.costPerSiteVisitActual) { totalCostPerSiteVisit += meeting.costPerSiteVisitActual; csvCount++; }
                          if (meeting?.seoOverview) { totalSeo += meeting.seoOverview; seoCount++; }
                          if (meeting?.engagementRate) { totalEngagement += meeting.engagementRate; engCount++; }
                          if (meeting?.cpm) { totalCpm += meeting.cpm; cpmCount++; }
                        });

                        const leadsPercent = monthlyScope.target > 0 ? (totalLeads / monthlyScope.target) * 100 : 0;
                        const siteVisitPercent = monthlyScope.siteVisitTarget > 0 ? (totalSiteVisits / monthlyScope.siteVisitTarget) * 100 : 0;

                        return (
                          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                            <div className="bg-muted rounded-lg p-4">
                              <p className="text-sm text-muted-foreground">Total Leads</p>
                              <p className="text-2xl font-bold">{totalLeads}</p>
                              <p className="text-xs text-muted-foreground">
                                {leadsPercent.toFixed(0)}% of target ({monthlyScope.target})
                              </p>
                            </div>
                            <div className="bg-muted rounded-lg p-4">
                              <p className="text-sm text-muted-foreground">Total Spend</p>
                              <p className="text-2xl font-bold">₹{totalSpend.toLocaleString('en-IN')}</p>
                            </div>
                            <div className="bg-muted rounded-lg p-4">
                              <p className="text-sm text-muted-foreground">Avg CPL</p>
                              <p className="text-2xl font-bold">₹{avgCpl.toFixed(2)}</p>
                            </div>
                            <div className="bg-muted rounded-lg p-4">
                              <p className="text-sm text-muted-foreground">Total Site Visits</p>
                              <p className="text-2xl font-bold">{totalSiteVisits}</p>
                              <p className="text-xs text-muted-foreground">
                                {siteVisitPercent.toFixed(0)}% of target ({monthlyScope.siteVisitTarget})
                              </p>
                            </div>
                            <div className="bg-muted rounded-lg p-4">
                              <p className="text-sm text-muted-foreground">Avg Cost/Site Visit</p>
                              <p className="text-2xl font-bold">₹{csvCount > 0 ? (totalCostPerSiteVisit / csvCount).toFixed(2) : '0'}</p>
                            </div>
                            <div className="bg-muted rounded-lg p-4">
                              <p className="text-sm text-muted-foreground">Avg SEO Overview</p>
                              <p className="text-2xl font-bold">{seoCount > 0 ? (totalSeo / seoCount).toFixed(1) : '0'}</p>
                            </div>
                            <div className="bg-muted rounded-lg p-4">
                              <p className="text-sm text-muted-foreground">Avg Engagement Rate</p>
                              <p className="text-2xl font-bold">{engCount > 0 ? (totalEngagement / engCount).toFixed(2) : '0'}%</p>
                            </div>
                            <div className="bg-muted rounded-lg p-4">
                              <p className="text-sm text-muted-foreground">Avg CPM</p>
                              <p className="text-2xl font-bold">₹{cpmCount > 0 ? (totalCpm / cpmCount).toFixed(2) : '0'}</p>
                            </div>
                          </div>
                        );
                      })()}
                    </CardContent>
                  </Card>

                  {/* Scope vs Deliverable Summary */}
                  <Card>
                    <CardHeader>
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-lg flex items-center gap-2">
                          <Target className="h-5 w-5" />
                          Scope vs Deliverable Overview
                        </CardTitle>
                        <Badge 
                          className={
                            scopeStats.percentage >= 100 
                              ? "bg-green-500/10 text-green-500" 
                              : scopeStats.percentage >= 70 
                              ? "bg-amber-500/10 text-amber-500" 
                              : "bg-red-500/10 text-red-500"
                          }
                        >
                          Overall: {scopeStats.percentage.toFixed(1)}%
                        </Badge>
                      </div>
                    </CardHeader>
                    <CardContent>
                      {(() => {
                        // Aggregate deliverables across all weeks by activity
                        const activityTotals: Record<string, { name: string; monthlyTarget: number; totalDelivered: number }> = {};
                        Object.values(weeklyDeliverables).forEach(weekDels => {
                          weekDels.forEach(d => {
                            if (!activityTotals[d.activityTypeId]) {
                              activityTotals[d.activityTypeId] = { name: d.name, monthlyTarget: d.monthlyTarget, totalDelivered: 0 };
                            }
                            activityTotals[d.activityTypeId].totalDelivered += d.delivered;
                          });
                        });

                        return (
                          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                            {Object.values(activityTotals).map((activity, idx) => {
                              const percent = activity.monthlyTarget > 0 ? (activity.totalDelivered / activity.monthlyTarget) * 100 : 0;
                              return (
                                <div 
                                  key={idx}
                                  className={`p-3 rounded-lg ${
                                    percent >= 100 ? "bg-green-500/5 border border-green-500/20" 
                                    : percent >= 70 ? "bg-amber-500/5 border border-amber-500/20"
                                    : "bg-red-500/5 border border-red-500/20"
                                  }`}
                                >
                                  <p className="text-sm font-medium">{activity.name}</p>
                                  <p className={`text-lg font-bold ${
                                    percent >= 100 ? "text-green-500" : percent >= 70 ? "text-amber-500" : "text-red-500"
                                  }`}>
                                    {activity.totalDelivered}/{activity.monthlyTarget}
                                  </p>
                                  <p className="text-xs text-muted-foreground">{percent.toFixed(0)}% delivered</p>
                                </div>
                              );
                            })}
                            {Object.keys(activityTotals).length === 0 && (
                              <p className="col-span-full text-sm text-muted-foreground text-center py-4">
                                No activity targets configured for this client
                              </p>
                            )}
                          </div>
                        );
                      })()}
                    </CardContent>
                  </Card>
                </div>
              </TabsContent>

              <TabsContent value="deliverables" className="mt-4">
                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-lg">Scope vs Deliverable</CardTitle>
                      <Badge 
                        className={
                          scopeStats.percentage >= 100 
                            ? "bg-green-500/10 text-green-500" 
                            : scopeStats.percentage >= 70 
                            ? "bg-amber-500/10 text-amber-500" 
                            : "bg-red-500/10 text-red-500"
                        }
                      >
                        Overall: {scopeStats.percentage.toFixed(1)}%
                      </Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Weekly targets based on monthly scope ÷ {daysInMonth} days × 7 days/week
                    </p>
                  </CardHeader>
                  <CardContent>
                    <ScrollArea className="h-[400px]">
                      <div className="space-y-6">
                        {weeks.map(week => {
                          const deliverables = weeklyDeliverables[week.weekNumber] || [];
                          const weekTotal = deliverables.reduce((sum, d) => sum + d.weeklyTarget, 0);
                          const weekDelivered = deliverables.reduce((sum, d) => sum + d.delivered, 0);
                          const weekPercentage = weekTotal > 0 ? (weekDelivered / weekTotal) * 100 : 0;

                          return (
                            <div key={week.weekNumber} className="border rounded-lg p-4">
                              <div className="flex items-center justify-between mb-3">
                                <h4 className="font-medium">{week.label}</h4>
                                <Badge 
                                  className={
                                    weekPercentage >= 100 
                                      ? "bg-green-500/10 text-green-500" 
                                      : weekPercentage >= 70 
                                      ? "bg-amber-500/10 text-amber-500" 
                                      : "bg-red-500/10 text-red-500"
                                  }
                                >
                                  {weekDelivered}/{weekTotal} ({weekPercentage.toFixed(0)}%)
                                </Badge>
                              </div>
                              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                                {deliverables.map(d => {
                                  const percent = d.weeklyTarget > 0 ? (d.delivered / d.weeklyTarget) * 100 : 0;
                                  const isUnderDelivered = percent < 100;
                                  return (
                                    <div 
                                      key={d.activityTypeId} 
                                      className={`p-3 rounded-lg ${isUnderDelivered ? "bg-red-500/5 border border-red-500/20" : "bg-green-500/5 border border-green-500/20"}`}
                                    >
                                      <p className="text-sm font-medium">{d.name}</p>
                                      <p className={`text-lg font-bold ${isUnderDelivered ? "text-red-500" : "text-green-500"}`}>
                                        {d.delivered}/{d.weeklyTarget}
                                      </p>
                                      <p className="text-xs text-muted-foreground">{percent.toFixed(0)}%</p>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </ScrollArea>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="charts" className="mt-4">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-lg">Weekly Trends - All Data</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    {/* Leads Chart */}
                    <div>
                      <h4 className="text-sm font-medium mb-2">Leads: Target vs Achieved</h4>
                      <div className="h-[200px]">
                        <ResponsiveContainer width="100%" height="100%">
                          <RechartsLineChart data={chartData}>
                            <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                            <XAxis dataKey="name" className="text-xs" />
                            <YAxis className="text-xs" />
                            <Tooltip />
                            <Legend />
                            <Line type="monotone" dataKey="leadsTarget" name="Leads Target" stroke="hsl(var(--muted-foreground))" strokeWidth={2} strokeDasharray="5 5" dot={{ r: 4 }} />
                            <Line type="monotone" dataKey="leadsAchieved" name="Leads Achieved" stroke="hsl(var(--primary))" strokeWidth={2} dot={{ r: 4 }} />
                          </RechartsLineChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    {/* CPL & Cost per Site Visit Chart */}
                    <div>
                      <h4 className="text-sm font-medium mb-2">CPL & Cost per Site Visit (₹)</h4>
                      <div className="h-[200px]">
                        <ResponsiveContainer width="100%" height="100%">
                          <RechartsLineChart data={chartData}>
                            <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                            <XAxis dataKey="name" className="text-xs" />
                            <YAxis className="text-xs" />
                            <Tooltip />
                            <Legend />
                            <Line type="monotone" dataKey="cplCalculated" name="CPL" stroke="hsl(var(--chart-1))" strokeWidth={2} dot={{ r: 4 }} />
                            <Line type="monotone" dataKey="costPerSiteVisit" name="Cost/Site Visit" stroke="hsl(var(--chart-2))" strokeWidth={2} dot={{ r: 4 }} />
                          </RechartsLineChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    {/* Site Visits Chart */}
                    <div>
                      <h4 className="text-sm font-medium mb-2">Site Visits</h4>
                      <div className="h-[200px]">
                        <ResponsiveContainer width="100%" height="100%">
                          <RechartsLineChart data={chartData}>
                            <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                            <XAxis dataKey="name" className="text-xs" />
                            <YAxis className="text-xs" />
                            <Tooltip />
                            <Legend />
                            <Line type="monotone" dataKey="siteVisits" name="Site Visits" stroke="hsl(var(--chart-3))" strokeWidth={2} dot={{ r: 4 }} />
                          </RechartsLineChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    {/* Account Manager Metrics Chart */}
                    <div>
                      <h4 className="text-sm font-medium mb-2">Account Manager Metrics</h4>
                      <div className="h-[200px]">
                        <ResponsiveContainer width="100%" height="100%">
                          <RechartsLineChart data={chartData}>
                            <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                            <XAxis dataKey="name" className="text-xs" />
                            <YAxis className="text-xs" />
                            <Tooltip />
                            <Legend />
                            <Line type="monotone" dataKey="seoOverview" name="SEO Overview" stroke="hsl(var(--chart-4))" strokeWidth={2} dot={{ r: 4 }} />
                            <Line type="monotone" dataKey="engagementRate" name="Engagement Rate %" stroke="hsl(var(--chart-5))" strokeWidth={2} dot={{ r: 4 }} />
                            <Line type="monotone" dataKey="cpm" name="CPM" stroke="hsl(217, 91%, 60%)" strokeWidth={2} dot={{ r: 4 }} />
                          </RechartsLineChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="compare" className="mt-4">
                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-lg">Monthly Totals & Comparison</CardTitle>
                      <div className="flex items-center gap-2">
                        <Button 
                          variant={compareViewMode === "graph" ? "default" : "outline"} 
                          size="sm"
                          onClick={() => setCompareViewMode("graph")}
                        >
                          <LineChart className="h-4 w-4 mr-1" />
                          Graph
                        </Button>
                        <Button 
                          variant={compareViewMode === "data" ? "default" : "outline"} 
                          size="sm"
                          onClick={() => setCompareViewMode("data")}
                        >
                          <Table className="h-4 w-4 mr-1" />
                          Data
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {/* Multi-month compare selectors */}
                    <div className="space-y-3">
                      <Label className="text-sm font-medium">Add months to compare</Label>
                      <div className="flex gap-2 flex-wrap">
                        {compareMonths.map(cm => (
                          <Badge key={`${cm.month}-${cm.year}`} variant="secondary" className="flex items-center gap-1 px-3 py-1">
                            {months.find(m => m.value === cm.month)?.label} {cm.year}
                            <button onClick={() => removeCompareMonth(cm.month, cm.year)} className="ml-1 hover:text-destructive">×</button>
                          </Badge>
                        ))}
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <Select value="" onValueChange={v => {
                          const [month, year] = v.split('-').map(Number);
                          // This list re-filters on every add, which is exactly the
                          // timing window that makes Radix's hidden native <select>
                          // remount and fire a spurious empty change event — ignore
                          // it instead of pushing a NaN/undefined month into state.
                          if (!month || !year) return;
                          addCompareMonth(month, year);
                        }}>
                          <SelectTrigger>
                            <SelectValue placeholder="Add month to compare..." />
                          </SelectTrigger>
                          <SelectContent>
                            {years.flatMap(y => months.map(m => ({ month: m.value, year: y, label: `${m.label} ${y}` })))
                              .filter(opt => !(opt.month === selectedMonth && opt.year === selectedYear))
                              .filter(opt => !compareMonths.some(cm => cm.month === opt.month && cm.year === opt.year))
                              .map(opt => (
                                <SelectItem key={`${opt.month}-${opt.year}`} value={`${opt.month}-${opt.year}`}>
                                  {opt.label}
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {/* Monthly Totals with Expandable Weekly Breakdown */}
                    {(() => {
                      // Calculate monthly totals from all weeks
                      const monthlyTotals = {
                        siteVisits: 0,
                        costPerSiteVisit: 0,
                        cpl: 0,
                        seoOverview: 0,
                        engagementRate: 0,
                        cpm: 0,
                        totalSpend: 0,
                      };
                      
                      let cplCount = 0;
                      let costPerSiteVisitCount = 0;
                      let seoCount = 0;
                      let engagementCount = 0;
                      let cpmCount = 0;

                      weeks.forEach(week => {
                        const meeting = getMeetingForWeek(week.weekNumber);
                        const weekCalc = calculatedMetrics[week.weekNumber];
                        
                        if (meeting?.siteVisitsActual) monthlyTotals.siteVisits += meeting.siteVisitsActual;
                        if (meeting?.costPerSiteVisitActual) {
                          monthlyTotals.costPerSiteVisit += meeting.costPerSiteVisitActual;
                          costPerSiteVisitCount++;
                        }
                        if (weekCalc?.cpl) {
                          monthlyTotals.cpl += weekCalc.cpl;
                          cplCount++;
                        }
                        if (weekCalc?.totalSpend) monthlyTotals.totalSpend += weekCalc.totalSpend;
                        if (meeting?.seoOverview) {
                          monthlyTotals.seoOverview += meeting.seoOverview;
                          seoCount++;
                        }
                        if (meeting?.engagementRate) {
                          monthlyTotals.engagementRate += meeting.engagementRate;
                          engagementCount++;
                        }
                        if (meeting?.cpm) {
                          monthlyTotals.cpm += meeting.cpm;
                          cpmCount++;
                        }
                      });

                      // Calculate averages for rate-based metrics
                      const avgCpl = cplCount > 0 ? monthlyTotals.cpl / cplCount : 0;
                      const avgCostPerSiteVisit = costPerSiteVisitCount > 0 ? monthlyTotals.costPerSiteVisit / costPerSiteVisitCount : 0;
                      const avgSeo = seoCount > 0 ? monthlyTotals.seoOverview / seoCount : 0;
                      const avgEngagement = engagementCount > 0 ? monthlyTotals.engagementRate / engagementCount : 0;
                      const avgCpm = cpmCount > 0 ? monthlyTotals.cpm / cpmCount : 0;

                      // Compare month totals
                      const compareMonthlyTotals = {
                        siteVisits: 0,
                        costPerSiteVisit: 0,
                        cpl: 0,
                        seoOverview: 0,
                        engagementRate: 0,
                        cpm: 0,
                      };

                      let compareCplCount = 0;
                      let compareCostPerSiteVisitCount = 0;
                      let compareSeoCount = 0;
                      let compareEngagementCount = 0;
                      let compareCpmCount = 0;

                      if (compareMonth && compareYear && compareMeetings) {
                        compareMeetings.forEach(meeting => {
                          if (meeting.siteVisitsActual) compareMonthlyTotals.siteVisits += meeting.siteVisitsActual;
                          if (meeting.costPerSiteVisitActual) {
                            compareMonthlyTotals.costPerSiteVisit += meeting.costPerSiteVisitActual;
                            compareCostPerSiteVisitCount++;
                          }
                          if (meeting.cplActual) {
                            compareMonthlyTotals.cpl += meeting.cplActual;
                            compareCplCount++;
                          }
                          if (meeting.seoOverview) {
                            compareMonthlyTotals.seoOverview += meeting.seoOverview;
                            compareSeoCount++;
                          }
                          if (meeting.engagementRate) {
                            compareMonthlyTotals.engagementRate += meeting.engagementRate;
                            compareEngagementCount++;
                          }
                          if (meeting.cpm) {
                            compareMonthlyTotals.cpm += meeting.cpm;
                            compareCpmCount++;
                          }
                        });
                      }

                      const compareAvgCpl = compareCplCount > 0 ? compareMonthlyTotals.cpl / compareCplCount : 0;
                      const compareAvgCostPerSiteVisit = compareCostPerSiteVisitCount > 0 ? compareMonthlyTotals.costPerSiteVisit / compareCostPerSiteVisitCount : 0;
                      const compareAvgSeo = compareSeoCount > 0 ? compareMonthlyTotals.seoOverview / compareSeoCount : 0;
                      const compareAvgEngagement = compareEngagementCount > 0 ? compareMonthlyTotals.engagementRate / compareEngagementCount : 0;
                      const compareAvgCpm = compareCpmCount > 0 ? compareMonthlyTotals.cpm / compareCpmCount : 0;

                      // Define all metric cards (excluding leads as requested)
                      const metricCards = [
                        {
                          key: "siteVisits",
                          label: "Site Visits",
                          total: monthlyTotals.siteVisits,
                          compareTotal: compareMonthlyTotals.siteVisits,
                          isSum: true,
                          format: (v: number) => v.toLocaleString(),
                          weeklyKey: "siteVisitsActual" as keyof WeeklyMeeting,
                        },
                        {
                          key: "costPerSiteVisit",
                          label: "Avg Cost/Site Visit",
                          total: avgCostPerSiteVisit,
                          compareTotal: compareAvgCostPerSiteVisit,
                          isSum: false,
                          format: (v: number) => `₹${v.toFixed(2)}`,
                          weeklyKey: "costPerSiteVisitActual" as keyof WeeklyMeeting,
                        },
                        {
                          key: "cpl",
                          label: "Avg CPL",
                          total: avgCpl,
                          compareTotal: compareAvgCpl,
                          isSum: false,
                          format: (v: number) => `₹${v.toFixed(2)}`,
                          useCalculated: true,
                        },
                        {
                          key: "totalSpend",
                          label: "Total Spend",
                          total: monthlyTotals.totalSpend,
                          compareTotal: 0, // We don't have this for compare month
                          isSum: true,
                          format: (v: number) => `₹${v.toLocaleString()}`,
                          useCalculated: true,
                        },
                        {
                          key: "seoOverview",
                          label: "Avg SEO Overview",
                          total: avgSeo,
                          compareTotal: compareAvgSeo,
                          isSum: false,
                          format: (v: number) => v.toFixed(1),
                          weeklyKey: "seoOverview" as keyof WeeklyMeeting,
                        },
                        {
                          key: "engagementRate",
                          label: "Avg Engagement Rate",
                          total: avgEngagement,
                          compareTotal: compareAvgEngagement,
                          isSum: false,
                          format: (v: number) => `${v.toFixed(2)}%`,
                          weeklyKey: "engagementRate" as keyof WeeklyMeeting,
                        },
                        {
                          key: "cpm",
                          label: "Avg CPM",
                          total: avgCpm,
                          compareTotal: compareAvgCpm,
                          isSum: false,
                          format: (v: number) => `₹${v.toFixed(2)}`,
                          weeklyKey: "cpm" as keyof WeeklyMeeting,
                        },
                      ];

                      return (
                        <div className="space-y-4">
                          {/* Monthly Total Cards */}
                          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                            {metricCards.map(metric => {
                              const diff = compareMonth && compareYear ? metric.total - metric.compareTotal : null;
                              const diffPercent = compareMonth && compareYear && metric.compareTotal > 0 
                                ? ((metric.total - metric.compareTotal) / metric.compareTotal) * 100 
                                : null;
                              
                              return (
                                <Collapsible key={metric.key}>
                                  <CollapsibleTrigger asChild>
                                    <div className="bg-muted rounded-lg p-4 cursor-pointer hover:bg-muted/80 transition-colors">
                                      <div className="flex items-center justify-between">
                                        <p className="text-sm text-muted-foreground">{metric.label}</p>
                                        <ChevronDown className="h-4 w-4 text-muted-foreground" />
                                      </div>
                                      <p className="text-2xl font-bold mt-1">{metric.format(metric.total)}</p>
                                      {diff !== null && metric.compareTotal > 0 && (
                                        <p className={`text-xs mt-1 ${diff > 0 ? "text-green-500" : diff < 0 ? "text-red-500" : "text-muted-foreground"}`}>
                                          {diff > 0 ? "↑" : diff < 0 ? "↓" : "="} {Math.abs(diffPercent || 0).toFixed(1)}% vs {months.find(m => m.value === compareMonth)?.label}
                                        </p>
                                      )}
                                    </div>
                                  </CollapsibleTrigger>
                                  <CollapsibleContent>
                                    <div className="mt-2 bg-background border rounded-lg p-3 space-y-2">
                                      <p className="text-xs font-medium text-muted-foreground mb-2">Weekly Breakdown</p>
                                      {weeks.map(week => {
                                        const meeting = getMeetingForWeek(week.weekNumber);
                                        const weekCalc = calculatedMetrics[week.weekNumber];
                                        let weekValue: number | null = null;
                                        
                                        if (metric.useCalculated) {
                                          if (metric.key === "cpl") {
                                            weekValue = weekCalc?.cpl ?? null;
                                          } else if (metric.key === "totalSpend") {
                                            weekValue = weekCalc?.totalSpend ?? null;
                                          }
                                        } else if (metric.weeklyKey && meeting) {
                                          weekValue = meeting[metric.weeklyKey] as number | null;
                                        }

                                        // Get compare week value
                                        const compareMeeting = compareMeetings?.find(m => m.weekNumber === week.weekNumber);
                                        let compareWeekValue: number | null = null;
                                        if (compareMonth && compareYear && compareMeeting && metric.weeklyKey) {
                                          compareWeekValue = compareMeeting[metric.weeklyKey] as number | null;
                                        }

                                        const weekDiff = weekValue !== null && compareWeekValue !== null 
                                          ? weekValue - compareWeekValue 
                                          : null;

                                        return (
                                          <div key={week.weekNumber} className="flex items-center justify-between text-sm py-1 border-b last:border-0">
                                            <span className="text-muted-foreground">{week.label}</span>
                                            <div className="flex items-center gap-2">
                                              <span className="font-medium">
                                                {weekValue !== null ? metric.format(weekValue) : "-"}
                                              </span>
                                              {weekDiff !== null && (
                                                <span className={`text-xs ${weekDiff > 0 ? "text-green-500" : weekDiff < 0 ? "text-red-500" : "text-muted-foreground"}`}>
                                                  ({weekDiff > 0 ? "+" : ""}{metric.format(weekDiff)})
                                                </span>
                                              )}
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </CollapsibleContent>
                                </Collapsible>
                              );
                            })}
                          </div>

                          {/* Graph/Data View for Comparison */}
                          {compareMonth && compareYear && (
                            <>
                              <div className="border-t pt-4 mt-4">
                                <h4 className="text-sm font-medium mb-4">Comparison Visualization</h4>
                              </div>
                              {compareViewMode === "graph" ? (
                                <div className="space-y-4">
                                  {/* Site Visits Comparison */}
                                  <div>
                                    <h4 className="text-xs font-medium mb-2 text-muted-foreground">Site Visits</h4>
                                    <div className="h-[180px]">
                                      <ResponsiveContainer width="100%" height="100%">
                                        <RechartsLineChart data={chartData.map((d, i) => ({
                                          ...d,
                                          siteVisitsCompare: compareMeetings?.find(m => m.weekNumber === i + 1)?.siteVisitsActual ?? null,
                                        }))}>
                                          <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                                          <XAxis dataKey="name" className="text-xs" />
                                          <YAxis className="text-xs" />
                                          <Tooltip />
                                          <Legend />
                                          <Line type="monotone" dataKey="siteVisits" name={`Site Visits (${months.find(m => m.value === selectedMonth)?.label})`} stroke="hsl(var(--primary))" strokeWidth={2} dot={{ r: 4 }} />
                                          <Line type="monotone" dataKey="siteVisitsCompare" name={`Site Visits (${months.find(m => m.value === compareMonth)?.label})`} stroke="hsl(var(--primary))" strokeWidth={2} strokeDasharray="5 5" dot={{ r: 4 }} />
                                        </RechartsLineChart>
                                      </ResponsiveContainer>
                                    </div>
                                  </div>

                                  {/* CPL & Cost per Site Visit Comparison */}
                                  <div>
                                    <h4 className="text-xs font-medium mb-2 text-muted-foreground">CPL & Cost per Site Visit</h4>
                                    <div className="h-[180px]">
                                      <ResponsiveContainer width="100%" height="100%">
                                        <RechartsLineChart data={chartData.map((d, i) => ({
                                          ...d,
                                          costPerSiteVisitCompare: compareMeetings?.find(m => m.weekNumber === i + 1)?.costPerSiteVisitActual ?? null,
                                        }))}>
                                          <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                                          <XAxis dataKey="name" className="text-xs" />
                                          <YAxis className="text-xs" />
                                          <Tooltip formatter={(value: number) => `₹${value?.toFixed(2) ?? '-'}`} />
                                          <Legend />
                                          <Line type="monotone" dataKey="cplCalculated" name={`CPL (${months.find(m => m.value === selectedMonth)?.label})`} stroke="hsl(var(--chart-1))" strokeWidth={2} dot={{ r: 4 }} />
                                          <Line type="monotone" dataKey="costPerSiteVisit" name={`Cost/SV (${months.find(m => m.value === selectedMonth)?.label})`} stroke="hsl(var(--chart-2))" strokeWidth={2} dot={{ r: 4 }} />
                                          <Line type="monotone" dataKey="costPerSiteVisitCompare" name={`Cost/SV (${months.find(m => m.value === compareMonth)?.label})`} stroke="hsl(var(--chart-2))" strokeWidth={2} strokeDasharray="5 5" dot={{ r: 4 }} />
                                        </RechartsLineChart>
                                      </ResponsiveContainer>
                                    </div>
                                  </div>

                                  {/* AM Metrics Comparison */}
                                  <div>
                                    <h4 className="text-xs font-medium mb-2 text-muted-foreground">Account Manager Metrics</h4>
                                    <div className="h-[180px]">
                                      <ResponsiveContainer width="100%" height="100%">
                                        <RechartsLineChart data={chartData.map((d, i) => ({
                                          ...d,
                                          seoOverviewCompare: compareMeetings?.find(m => m.weekNumber === i + 1)?.seoOverview ?? null,
                                          engagementRateCompare: compareMeetings?.find(m => m.weekNumber === i + 1)?.engagementRate ?? null,
                                          cpmCompare: compareMeetings?.find(m => m.weekNumber === i + 1)?.cpm ?? null,
                                        }))}>
                                          <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                                          <XAxis dataKey="name" className="text-xs" />
                                          <YAxis className="text-xs" />
                                          <Tooltip />
                                          <Legend />
                                          <Line type="monotone" dataKey="seoOverview" name={`SEO (${months.find(m => m.value === selectedMonth)?.label})`} stroke="hsl(var(--chart-4))" strokeWidth={2} dot={{ r: 4 }} />
                                          <Line type="monotone" dataKey="seoOverviewCompare" name={`SEO (${months.find(m => m.value === compareMonth)?.label})`} stroke="hsl(var(--chart-4))" strokeWidth={2} strokeDasharray="5 5" dot={{ r: 4 }} />
                                          <Line type="monotone" dataKey="engagementRate" name={`Eng% (${months.find(m => m.value === selectedMonth)?.label})`} stroke="hsl(var(--chart-5))" strokeWidth={2} dot={{ r: 4 }} />
                                          <Line type="monotone" dataKey="engagementRateCompare" name={`Eng% (${months.find(m => m.value === compareMonth)?.label})`} stroke="hsl(var(--chart-5))" strokeWidth={2} strokeDasharray="5 5" dot={{ r: 4 }} />
                                        </RechartsLineChart>
                                      </ResponsiveContainer>
                                    </div>
                                  </div>
                                </div>
                              ) : (
                                <div className="overflow-x-auto">
                                  <table className="w-full text-sm">
                                    <thead>
                                      <tr className="border-b bg-muted/50">
                                        <th className="text-left p-2">Week</th>
                                        <th className="text-right p-2">Site Visits</th>
                                        <th className="text-right p-2">Cost/SV</th>
                                        <th className="text-right p-2">CPL</th>
                                        <th className="text-right p-2">SEO</th>
                                        <th className="text-right p-2">Eng%</th>
                                        <th className="text-right p-2">CPM</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {weeks.map(week => {
                                        const meeting = getMeetingForWeek(week.weekNumber);
                                        const weekCalc = calculatedMetrics[week.weekNumber];
                                        const compareMeeting = compareMeetings?.find(m => m.weekNumber === week.weekNumber);
                                        
                                        const renderCell = (current: number | null | undefined, compare: number | null | undefined, format: (v: number) => string) => {
                                          const diff = current !== null && current !== undefined && compare !== null && compare !== undefined 
                                            ? current - compare 
                                            : null;
                                          return (
                                            <td className="text-right p-2">
                                              <div className="flex flex-col items-end">
                                                <span>{current !== null && current !== undefined ? format(current) : "-"}</span>
                                                {diff !== null && (
                                                  <span className={`text-xs ${diff > 0 ? "text-green-500" : diff < 0 ? "text-red-500" : "text-muted-foreground"}`}>
                                                    {diff > 0 ? "+" : ""}{format(diff)}
                                                  </span>
                                                )}
                                              </div>
                                            </td>
                                          );
                                        };

                                        return (
                                          <tr key={week.weekNumber} className="border-b">
                                            <td className="p-2 font-medium">{week.label}</td>
                                            {renderCell(meeting?.siteVisitsActual, compareMeeting?.siteVisitsActual, (v) => v.toLocaleString())}
                                            {renderCell(meeting?.costPerSiteVisitActual, compareMeeting?.costPerSiteVisitActual, (v) => `₹${v.toFixed(0)}`)}
                                            {renderCell(weekCalc?.cpl, compareMeeting?.cplActual, (v) => `₹${v.toFixed(0)}`)}
                                            {renderCell(meeting?.seoOverview, compareMeeting?.seoOverview, (v) => v.toFixed(1))}
                                            {renderCell(meeting?.engagementRate, compareMeeting?.engagementRate, (v) => `${v.toFixed(1)}%`)}
                                            {renderCell(meeting?.cpm, compareMeeting?.cpm, (v) => `₹${v.toFixed(0)}`)}
                                          </tr>
                                        );
                                      })}
                                      {/* Totals row */}
                                      <tr className="border-t-2 font-bold bg-muted/30">
                                        <td className="p-2">Total/Avg</td>
                                        <td className="text-right p-2">{monthlyTotals.siteVisits.toLocaleString()}</td>
                                        <td className="text-right p-2">₹{avgCostPerSiteVisit.toFixed(0)}</td>
                                        <td className="text-right p-2">₹{avgCpl.toFixed(0)}</td>
                                        <td className="text-right p-2">{avgSeo.toFixed(1)}</td>
                                        <td className="text-right p-2">{avgEngagement.toFixed(1)}%</td>
                                        <td className="text-right p-2">₹{avgCpm.toFixed(0)}</td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </>
                          )}

                          {compareMonths.length === 0 ? (
                            <div className="text-center py-4 text-muted-foreground text-sm">
                              Add months above to compare data
                            </div>
                          ) : null}
                        </div>
                      );
                    })()}
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </>
        )}
      </CardContent>
    </Card>
  );
};
