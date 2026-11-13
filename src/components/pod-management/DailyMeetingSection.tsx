import { useState, useMemo, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import { Button } from '@/components/ui/button';
import {
  Trash2,
  ArrowRight,
  CheckCircle2,
  Briefcase,
  MoreHorizontal,
  TrendingDown,
  TrendingUp,
  ExternalLink,
  Users as UsersIcon,
  Target,
  ChevronLeft,
  ChevronRight,
  ClipboardList as ClipboardIcon,
  Repeat2,
  Mail,
} from 'lucide-react';
import { useDailyTasks } from '@/hooks/useDailyTasks';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Pod, PodClient } from '@/hooks/usePods';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Employee } from './TaskMentionInput';
import { AssigneePicker } from './AssigneePicker';
import { CellTaskInput } from './CellTaskInput';

interface Client {
  id: string;
  name: string;
  display_name: string;
}

interface DailyMeetingSectionProps {
  clients: Client[];
  pods: Pod[];
  podClients: PodClient[];
  fetchPodClients: (podId: string) => Promise<PodClient[]>;
  isReadOnly: boolean;
  preselectedClientId?: string;
  onClientChange?: (clientId: string) => void;
  onPodChange?: (podId: string) => void;
  sharedPodId?: string;
  sharedClientId?: string;
}

interface MarketingActivitySummary {
  name: string;
  total: number;
  done: number;
}

interface ScopeSummary {
  totalSpent: number;
  totalLeads: number;
}

const CATEGORY_CONFIG = {
  account_manager: {
    label: 'Account Manager',
    icon: Briefcase,
  },
  performance_marketer: {
    label: 'Performance Marketer',
    icon: TrendingUp,
  },
  other: {
    label: 'Other',
    icon: MoreHorizontal,
  },
};

type CategoryKey = 'account_manager' | 'performance_marketer' | 'other';

// client_other_default_assignees isn't in the generated Database types yet
// (same as sync_logs/daily_metrics elsewhere in this codebase).
const db = supabase as any;

export const DailyMeetingSection = ({ clients, pods, podClients, fetchPodClients, isReadOnly, preselectedClientId, onClientChange, onPodChange, sharedPodId, sharedClientId }: DailyMeetingSectionProps) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [selectedPodId, setSelectedPodId] = useState<string>(sharedPodId || '');
  const [selectedClientId, setSelectedClientId] = useState<string>(preselectedClientId || '');
  const [filteredClients, setFilteredClients] = useState<Client[]>(clients);
  const [scopeSummary, setScopeSummary] = useState<ScopeSummary>({ totalSpent: 0, totalLeads: 0 });
  const [activitySummaries, setActivitySummaries] = useState<MarketingActivitySummary[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [assigneeByCategory, setAssigneeByCategory] = useState<Record<CategoryKey, Employee[]>>({
    account_manager: [],
    performance_marketer: [],
    other: [],
  });
  const [calendarView, setCalendarView] = useState<'month' | 'week' | 'day'>('month');
  const [sendingReport, setSendingReport] = useState(false);
  const [selectedDate, setSelectedDate] = useState(() => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  });
  // Month shown in the horizontal date list (first day of that month)
  const [displayMonth, setDisplayMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  const goToPrev = () => {
    if (calendarView === 'month') {
      setDisplayMonth(prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
    } else if (calendarView === 'week') {
      setSelectedDate(prev => {
        const d = new Date(prev + 'T00:00:00');
        d.setDate(d.getDate() - 7);
        return formatDateLocal(d);
      });
    } else {
      setSelectedDate(prev => {
        const d = new Date(prev + 'T00:00:00');
        d.setDate(d.getDate() - 1);
        return formatDateLocal(d);
      });
    }
  };

  const goToNext = () => {
    if (calendarView === 'month') {
      setDisplayMonth(prev => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
    } else if (calendarView === 'week') {
      setSelectedDate(prev => {
        const d = new Date(prev + 'T00:00:00');
        d.setDate(d.getDate() + 7);
        return formatDateLocal(d);
      });
    } else {
      setSelectedDate(prev => {
        const d = new Date(prev + 'T00:00:00');
        d.setDate(d.getDate() + 1);
        return formatDateLocal(d);
      });
    }
  };

  const goToCurrent = () => {
    const d = new Date();
    setDisplayMonth(new Date(d.getFullYear(), d.getMonth(), 1));
    setSelectedDate(formatDateLocal(d));
  };

  // Keep displayMonth in sync when week/day view changes selectedDate to a different month
  useEffect(() => {
    if (calendarView !== 'month') {
      const d = new Date(selectedDate + 'T00:00:00');
      setDisplayMonth(new Date(d.getFullYear(), d.getMonth(), 1));
    }
  }, [selectedDate, calendarView]);

  const {
    tasks,
    recurringTemplates,
    assignedUsers,
    loading,
    analytics,
    addTask,
    toggleTaskCompletion,
    carryForwardTasks,
    deleteTask,
    stopRecurring,
    instantiateRecurringForToday,
    formatDateLocal,
  } = useDailyTasks(selectedClientId || null);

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

  // Handle POD selection - filter clients based on selected POD
  useEffect(() => {
    let cancelled = false;
    const filterClientsByPod = async () => {
      if (!selectedPodId) {
        if (!cancelled) setFilteredClients(clients);
        return;
      }

      const podClientsList = await fetchPodClients(selectedPodId);
      if (cancelled) return;
      const podClientIds = podClientsList.map(pc => pc.client_id);
      setFilteredClients(clients.filter(c => podClientIds.includes(c.id)));
      
      // Reset client selection if current client is not in the filtered list
      if (selectedClientId && !podClientIds.includes(selectedClientId)) {
        setSelectedClientId('');
      }
    };

    filterClientsByPod();
    return () => {
      cancelled = true;
    };
  }, [selectedPodId, clients, fetchPodClients]);

  // Fetch scope summary (total spent / total leads) for selected client
  useEffect(() => {
    const fetchScopeSummary = async () => {
      if (!selectedClientId) {
        setScopeSummary({ totalSpent: 0, totalLeads: 0 });
        return;
      }

      const currentMonth = new Date().getMonth() + 1;
      const currentYear = new Date().getFullYear();

      const { data } = await supabase
        .from('daily_performance')
        .select('google_spend, meta_spend, google_leads, meta_leads')
        .eq('client_id', selectedClientId)
        .eq('month', currentMonth)
        .eq('year', currentYear);

      if (data) {
        const totalSpent = data.reduce((sum, d) => sum + Number(d.google_spend) + Number(d.meta_spend), 0);
        const totalLeads = data.reduce((sum, d) => sum + Number(d.google_leads) + Number(d.meta_leads), 0);
        setScopeSummary({ totalSpent, totalLeads });
      }
    };

    fetchScopeSummary();
  }, [selectedClientId]);

  // Fetch marketing activity summaries
  useEffect(() => {
    const fetchActivitySummaries = async () => {
      if (!selectedClientId) {
        setActivitySummaries([]);
        return;
      }

      const currentMonth = new Date().getMonth() + 1;
      const currentYear = new Date().getFullYear();

      // Fetch client activity types with targets
      const { data: catData } = await supabase
        .from('client_activity_types')
        .select(`
          id,
          target_count,
          activity_type_id,
          activity_types (
            id,
            display_name
          )
        `)
        .eq('client_id', selectedClientId);

      // Fetch marketing entries for this month
      const { data: entriesData } = await supabase
        .from('marketing_activity_entries')
        .select('activity_type_id, count')
        .eq('client_id', selectedClientId)
        .eq('month', currentMonth)
        .eq('year', currentYear);

      if (catData) {
        const summaries: MarketingActivitySummary[] = catData.map((cat: any) => {
          const entries = entriesData?.filter(e => e.activity_type_id === cat.activity_type_id) || [];
          const done = entries.reduce((sum, e) => sum + e.count, 0);
          return {
            name: cat.activity_types?.display_name || 'Unknown',
            total: cat.target_count || 0,
            done,
          };
        });
        setActivitySummaries(summaries);
      }
    };

    fetchActivitySummaries();
  }, [selectedClientId]);

  // Get today date
  const today = formatDateLocal(new Date());

  // Get tasks that have been carried forward (to hide original task)
  const carriedForwardFromIds = useMemo(() => {
    return new Set(tasks.filter(t => t.carried_forward_from).map(t => t.carried_forward_from));
  }, [tasks]);

  // Auto-scroll each section's date list so today is centered when opened
  const sectionsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (loading) return;
    const id = requestAnimationFrame(() => {
      sectionsRef.current
        ?.querySelectorAll<HTMLElement>('[data-today-column="true"]')
        .forEach(el => el.scrollIntoView({ inline: 'center', block: 'nearest' }));
    });
    return () => cancelAnimationFrame(id);
  }, [loading, selectedClientId, displayMonth]);

  // Date columns based on the active calendar view
  const dateColumns = useMemo(() => {
    if (calendarView === 'day') {
      return [selectedDate];
    }
    if (calendarView === 'week') {
      const anchor = new Date(selectedDate + 'T00:00:00');
      const day = anchor.getDay();
      const monday = new Date(anchor);
      monday.setDate(anchor.getDate() - (day === 0 ? 6 : day - 1));
      return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(monday);
        d.setDate(monday.getDate() + i);
        return formatDateLocal(d);
      });
    }
    // month view
    const year = displayMonth.getFullYear();
    const month = displayMonth.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    return Array.from({ length: daysInMonth }, (_, i) =>
      formatDateLocal(new Date(year, month, i + 1)),
    );
  }, [calendarView, selectedDate, displayMonth, formatDateLocal]);

  // Nav label changes per view
  const navLabel = useMemo(() => {
    if (calendarView === 'day') {
      const d = new Date(selectedDate + 'T00:00:00');
      return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
    }
    if (calendarView === 'week') {
      const first = new Date(dateColumns[0] + 'T00:00:00');
      const last = new Date(dateColumns[6] + 'T00:00:00');
      const sameMonth = first.getMonth() === last.getMonth();
      const firstStr = first.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
      const lastStr = last.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
      return sameMonth
        ? `${first.getDate()} – ${lastStr}`
        : `${firstStr} – ${lastStr}`;
    }
    return displayMonth.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  }, [calendarView, selectedDate, dateColumns, displayMonth]);

  // Get assigned user for a category
  const getAssignedUserForCategory = (category: CategoryKey) => {
    if (category === 'other') return user?.id || '';
    const assigned = assignedUsers.find(u => u.role === category);
    return assigned?.user_id || user?.id || '';
  };

  // Auto-instantiate recurring tasks for today only, once per client load
  useEffect(() => {
    if (!user || recurringTemplates.length === 0) return;
    instantiateRecurringForToday(recurringTemplates, user.id);
  }, [recurringTemplates, selectedClientId]);

  // Add a task. Assignee comes from the left-column AssigneePicker for that category.
  const submitTask = async (category: CategoryKey, taskText: string, isRecurring = false, taskDate = selectedDate) => {
    if (!taskText.trim() || !selectedClientId || !user) return;

    const assignees = assigneeByCategory[category];
    const assignedUserId = assignees[0]?.id || getAssignedUserForCategory(category);
    await addTask(category, taskText.trim(), taskDate, assignedUserId, user.id, isRecurring);
  };

  const sendReport = async () => {
    const recipients: (Employee & { categoryKey: CategoryKey })[] = (
      ['account_manager', 'performance_marketer', 'other'] as CategoryKey[]
    ).flatMap(cat =>
      assigneeByCategory[cat].map(emp => ({ ...emp, categoryKey: cat }))
    ).filter(r => r.email);

    if (recipients.length === 0) {
      toast.error('No assignees with email addresses selected.');
      return;
    }

    setSendingReport(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const { data: freshTasks, error: fetchError } = await supabase
        .from('daily_tasks')
        .select('*')
        .eq('client_id', selectedClientId)
        .eq('task_date', selectedDate);
      console.log('[sendReport] date:', selectedDate, 'client:', selectedClientId, 'tasks:', freshTasks, 'error:', fetchError);
      const clientName = clients.find(c => c.id === selectedClientId)?.display_name ?? '';

      const reportRecipients = recipients.map(r => ({
        name: r.full_name ?? r.email,
        email: r.email,
        role: r.categoryKey,
        tasks: (freshTasks ?? [])
          .filter((t: { category: string }) => t.category === r.categoryKey)
          .map((t: { is_completed: boolean; task_description: string }) => `${t.is_completed ? '✓ ' : ''}${t.task_description}`),
      }));

      const { data, error } = await supabase.functions.invoke('send-task-email', {
        headers: session ? { Authorization: `Bearer ${session.access_token}` } : {},
        body: {
          type: 'report',
          clientName,
          date: selectedDate,
          recipients: reportRecipients,
          sentByName: user?.email,
        },
      });

      if (error || (data as { error?: string })?.error) {
        // supabase-js discards the response body on a non-2xx status and
        // replaces it with the generic "Edge Function returned a non-2xx
        // status code" — the real reason (e.g. "Unauthorized", "No
        // authorization header") is only readable via error.context, the
        // raw Response object.
        let msg = (data as { details?: string; error?: string })?.details
          || (data as { error?: string })?.error;
        if (!msg && (error as { context?: Response })?.context) {
          try {
            const body = await (error as { context: Response }).context.clone().json();
            msg = body?.details || body?.error;
          } catch {
            // response wasn't JSON — fall through to the generic message
          }
        }
        toast.error(`Failed to send report: ${msg || error?.message || 'unknown error'}`);
      } else {
        toast.success(`Report sent to ${recipients.map(r => r.full_name || r.email).join(' & ')}`);
      }
    } finally {
      setSendingReport(false);
    }
  };

  // Load all employees with their roles once for the assignee pickers.
  useEffect(() => {
    const fetchEmployees = async () => {
      const [{ data: profiles }, { data: roles }] = await Promise.all([
        supabase.from('profiles').select('id, full_name, email').order('full_name', { ascending: true }),
        supabase.from('user_roles').select('user_id, role'),
      ]);
      if (profiles) {
        const roleMap = Object.fromEntries((roles ?? []).map(r => [r.user_id, r.role]));
        setEmployees(profiles.map(p => ({ ...p, role: roleMap[p.id] ?? 'other' })) as Employee[]);
      }
    };
    fetchEmployees();
  }, []);

  // Auto-populate AM/PM assignees when client changes, based on their
  // client_assignments + user_roles. Deliberately never touches `other` —
  // that's loaded/persisted separately below via client_other_default_assignees,
  // since client_assignments classifies rows by the user's GLOBAL role and
  // would misclassify (or collide with) a same-user "Other" default.
  useEffect(() => {
    if (!assignedUsers || assignedUsers.length === 0) {
      setAssigneeByCategory(prev => ({ ...prev, account_manager: [], performance_marketer: [] }));
      return;
    }
    const ams = assignedUsers.filter(u => u.role === 'account_manager').map(u => ({
      id: u.user_id, full_name: u.profile?.full_name ?? null, email: u.profile?.email ?? '', role: 'account_manager',
    }));
    const pms = assignedUsers.filter(u => u.role === 'performance_marketer').map(u => ({
      id: u.user_id, full_name: u.profile?.full_name ?? null, email: u.profile?.email ?? '', role: 'performance_team',
    }));
    setAssigneeByCategory(prev => ({
      ...prev,
      account_manager: ams,
      performance_marketer: pms,
    }));
  }, [assignedUsers]);

  // Load this client's persisted default "Other" assignee(s) — set once via
  // the picker below, remembered from then on so it doesn't need re-picking
  // every day. Also clears the field when switching to a client that has no
  // saved default, so a previous client's selection doesn't leak over.
  useEffect(() => {
    if (!selectedClientId) return;
    let cancelled = false;
    const loadOtherDefaults = async () => {
      const { data, error } = await db
        .from('client_other_default_assignees')
        .select('user_id')
        .eq('client_id', selectedClientId);
      if (cancelled) return;
      if (error) {
        console.error('Error loading default Other assignees:', error);
        return;
      }
      const ids = new Set((data ?? []).map(d => d.user_id));
      const defaults = employees.filter(e => ids.has(e.id));
      setAssigneeByCategory(prev => ({ ...prev, other: defaults }));
    };
    loadOtherDefaults();
    return () => { cancelled = true; };
  }, [selectedClientId, employees]);

  // Whatever is currently selected in "Other" becomes the saved default for
  // this client going forward — replaces the prior saved set, so removing
  // someone here also stops them defaulting in next time.
  const persistOtherDefaults = async (clientId: string, emps: Employee[]) => {
    await db.from('client_other_default_assignees').delete().eq('client_id', clientId);
    if (emps.length > 0) {
      const { error } = await db
        .from('client_other_default_assignees')
        .insert(emps.map(e => ({ client_id: clientId, user_id: e.id })));
      if (error) console.error('Error saving default Other assignees:', error);
    }
  };

  const handleAssigneeChange = (category: CategoryKey, emps: Employee[]) => {
    setAssigneeByCategory(prev => ({ ...prev, [category]: emps }));
    if (category === 'other' && selectedClientId) {
      persistOtherDefaults(selectedClientId, emps);
    }
  };

  const handleCarryForward = async (fromDate: string, category: 'account_manager' | 'performance_marketer' | 'other') => {
    if (!user) return;
    await carryForwardTasks(fromDate, user.id, category);
  };

  // Get incomplete count for a specific category and date (excluding already carried forward)
  const getIncompleteCountForCategoryAndDate = (category: CategoryKey, date: string) => {
    const categoryTasks = tasks.filter(
      t => t.category === category && t.task_date === date && !t.is_completed
    );
    // Exclude tasks that have already been carried forward
    return categoryTasks.filter(t => !carriedForwardFromIds.has(t.id)).length;
  };

  const formatDisplayDate = (dateStr: string) => {
    const date = new Date(dateStr + 'T00:00:00');
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    if (dateStr === formatDateLocal(today)) return 'Today';
    if (dateStr === formatDateLocal(yesterday)) return 'Yesterday';
    
    return date.toLocaleDateString('en-IN', { 
      weekday: 'short', 
      day: 'numeric', 
      month: 'short' 
    });
  };

  const getTasksForCategoryAndDate = (category: CategoryKey, date: string) => {
    return tasks.filter(t => t.category === category && t.task_date === date);
  };

  const getIncompleteCountForDate = (date: string) => {
    return tasks.filter(t => t.task_date === date && !t.is_completed).length;
  };

  const selectedClient = clients.find(c => c.id === selectedClientId);
  const totalForSelectedDate = getIncompleteCountForDate(selectedDate);

  return (
    <div className="space-y-8 rounded-xl bg-[#f7f9fb] p-0 text-slate-900 dark:bg-background dark:text-foreground">
      <section className="flex flex-col gap-6 rounded-lg border border-slate-100 bg-white p-5 shadow-[0_4px_20px_-2px_rgba(0,0,0,0.05)] dark:border-border dark:bg-card dark:shadow-[0_12px_32px_-20px_rgba(255,255,255,0.25)] lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="mb-1 flex items-center gap-2 text-sm text-slate-400 transition-colors hover:text-slate-700 dark:text-muted-foreground dark:hover:text-foreground"
          >
            <ChevronLeft className="h-4 w-4" />
            Back to Dashboard
          </button>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-foreground">Daily Task Management</h1>
          <p className="text-sm text-slate-500 dark:text-muted-foreground">
            Monitor and manage operational POD tasks and deliverables.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-4">
          <div className="space-y-1.5">
            <label className="ml-1 text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-muted-foreground">POD Name</label>
            <Select value={selectedPodId || "all"} onValueChange={(val) => setSelectedPodId(val === "all" ? "" : val)}>
              <SelectTrigger className="h-11 w-56 rounded-xl border-slate-200 bg-white text-slate-700 shadow-sm focus:ring-yellow-400 dark:border-border dark:bg-background dark:text-foreground">
                <SelectValue placeholder="All PODs" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All PODs</SelectItem>
                {pods.map(pod => (
                  <SelectItem key={pod.id} value={pod.id}>
                    <div className="flex items-center gap-2">
                      <UsersIcon className="h-3 w-3" />
                      {pod.name}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <label className="ml-1 text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-muted-foreground">Client</label>
            <Select value={selectedClientId} onValueChange={setSelectedClientId}>
              <SelectTrigger className="h-11 w-64 rounded-xl border-slate-200 bg-white text-slate-700 shadow-sm focus:ring-yellow-400 dark:border-border dark:bg-background dark:text-foreground">
                <SelectValue placeholder="Choose a client..." />
              </SelectTrigger>
              <SelectContent className="max-h-[220px] overflow-y-auto">
                {filteredClients.length > 0 ? (
                  filteredClients.map(client => (
                    <SelectItem key={client.id} value={client.id}>
                      {client.display_name}
                    </SelectItem>
                  ))
                ) : (
                  <div className="py-4 text-center text-sm text-muted-foreground">
                    {selectedPodId ? "No clients in this POD" : "No clients available"}
                  </div>
                )}
              </SelectContent>
            </Select>
          </div>

          {selectedClientId && (
            <Button
              className="h-11 rounded-xl bg-slate-900 px-5 text-sm font-medium text-white hover:bg-slate-800 dark:bg-primary dark:text-primary-foreground dark:hover:bg-primary/90"
              onClick={() => navigate(`/dashboard/${selectedClientId}`)}
            >
              <ExternalLink className="mr-2 h-4 w-4" />
              Dashboard View
            </Button>
          )}

        </div>
      </section>

      <>
          <section className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-4">
            <div className="group relative overflow-hidden rounded-xl border border-slate-100 bg-white p-6 shadow-[0_4px_20px_-2px_rgba(0,0,0,0.05)] dark:border-border dark:bg-card">
              <ClipboardIcon className="absolute right-4 top-4 h-12 w-12 text-slate-900/10 transition-opacity group-hover:text-slate-900/20 dark:text-white/10 dark:group-hover:text-white/20" />
              <p className="text-sm font-medium text-slate-500 dark:text-muted-foreground">Total Tasks</p>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-3xl font-bold text-slate-900 dark:text-foreground">{analytics.totalTasks}</span>
                <span className="text-xs font-medium text-slate-400 dark:text-muted-foreground">Current Month</span>
              </div>
            </div>

            <div className="group relative overflow-hidden rounded-xl border border-slate-100 bg-white p-6 shadow-[0_4px_20px_-2px_rgba(0,0,0,0.05)] dark:border-border dark:bg-card">
              <CheckCircle2 className="absolute right-4 top-4 h-12 w-12 text-slate-900/10 transition-opacity group-hover:text-slate-900/20 dark:text-white/10 dark:group-hover:text-white/20" />
              <p className="text-sm font-medium text-slate-500 dark:text-muted-foreground">Completed</p>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-3xl font-bold text-slate-900 dark:text-foreground">{analytics.completedTasks}</span>
                <span className="text-xs font-medium text-emerald-500 dark:text-emerald-400">
                  {analytics.totalTasks ? Math.round((analytics.completedTasks / analytics.totalTasks) * 100) : 0}% done
                </span>
              </div>
            </div>

            <div className="group relative overflow-hidden rounded-xl border border-slate-100 bg-white p-6 shadow-[0_4px_20px_-2px_rgba(0,0,0,0.05)] dark:border-border dark:bg-card">
              {analytics.carryForwardRate > 30 ? (
                <TrendingDown className="absolute right-4 top-4 h-12 w-12 text-red-500/10 transition-opacity group-hover:text-red-500/20" />
              ) : (
                <TrendingUp className="absolute right-4 top-4 h-12 w-12 text-slate-900/10 transition-opacity group-hover:text-slate-900/20 dark:text-white/10 dark:group-hover:text-white/20" />
              )}
              <p className="text-sm font-medium text-slate-500 dark:text-muted-foreground">Carryforward Rate</p>
              <div className="mt-2 flex items-baseline gap-2">
                <span className={cn('text-3xl font-bold', analytics.carryForwardRate > 30 ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-foreground')}>
                  {analytics.carryForwardRate.toFixed(1)}%
                </span>
                <span className="text-xs font-medium text-amber-500 dark:text-amber-400">Target &lt; 5%</span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-[10px] text-slate-500 dark:border-border dark:text-muted-foreground">
                <span>AM {analytics.byDepartment.account_manager.carryForwardRate.toFixed(0)}%</span>
                <span>PM {analytics.byDepartment.performance_marketer.carryForwardRate.toFixed(0)}%</span>
                <span>Other {analytics.byDepartment.other.carryForwardRate.toFixed(0)}%</span>
              </div>
            </div>

            <div className={cn(
              'flex flex-col justify-between rounded-xl border bg-white p-6 shadow-[0_4px_20px_-2px_rgba(0,0,0,0.05)] dark:bg-card',
              analytics.notDeliveringProperly ? 'border-red-200 dark:border-red-500/50' : 'border-slate-100 dark:border-border',
            )}>
              <div>
                <p className="text-sm font-medium text-slate-500 dark:text-muted-foreground">Delivery Status</p>
                <div className="mt-2 flex items-center gap-2">
                  <span className="relative flex h-3 w-3">
                    {!analytics.notDeliveringProperly && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />}
                    <span className={cn('relative inline-flex h-3 w-3 rounded-full', analytics.notDeliveringProperly ? 'bg-red-500' : 'bg-emerald-500')} />
                  </span>
                  <span className={cn('text-xl font-bold', analytics.notDeliveringProperly ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-foreground')}>
                    {analytics.notDeliveringProperly ? 'Action Needed' : 'On Track'}
                  </span>
                </div>
              </div>
              <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-muted">
                <div className={cn('h-full', analytics.notDeliveringProperly ? 'w-2/5 bg-red-500' : 'w-4/5 bg-emerald-500')} />
              </div>
            </div>
          </section>

          <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="overflow-hidden rounded-xl border border-slate-100 bg-white shadow-[0_4px_20px_-2px_rgba(0,0,0,0.05)] dark:border-border dark:bg-card">
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-6 py-4 dark:border-border dark:bg-muted/30">
                <h3 className="flex items-center gap-2 font-semibold text-slate-700 dark:text-foreground">
                  <span className="text-yellow-500 dark:text-primary">●</span>
                  Performance Summary
                  <span className="ml-1 text-sm font-normal text-slate-400 dark:text-muted-foreground">(This Month)</span>
                </h3>
                {selectedClientId && (
                  <button
                    type="button"
                    onClick={() => navigate(`/dashboard/${selectedClientId}`)}
                    className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                  >
                    View Details
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-4 p-6 sm:grid-cols-2">
                <div className="rounded-lg border border-slate-100 bg-slate-50 p-4 dark:border-border dark:bg-background">
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-muted-foreground">Total Spent</p>
                  <p className="mt-1 text-xl font-bold text-slate-900 dark:text-foreground">₹{scopeSummary.totalSpent.toLocaleString('en-IN')}</p>
                </div>
                <div className="rounded-lg border border-slate-100 bg-slate-50 p-4 dark:border-border dark:bg-background">
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-muted-foreground">Total Leads</p>
                  <p className="mt-1 text-xl font-bold text-slate-900 dark:text-foreground">{scopeSummary.totalLeads}</p>
                </div>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-100 bg-white shadow-[0_4px_20px_-2px_rgba(0,0,0,0.05)] dark:border-border dark:bg-card">
              <div className="border-b border-slate-100 bg-slate-50/70 px-6 py-4 dark:border-border dark:bg-muted/30">
                <h3 className="flex items-center gap-2 font-semibold text-slate-700 dark:text-foreground">
                  <span className="text-purple-500">●</span>
                  Marketing Activities
                  <span className="ml-1 text-sm font-normal text-slate-400 dark:text-muted-foreground">(This Month)</span>
                </h3>
              </div>
              <div className="p-6">
                {activitySummaries.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {activitySummaries.map((activity, idx) => (
                      <Badge
                        key={idx}
                        variant="outline"
                        className={cn(
                          'rounded-md border-slate-200 bg-slate-50 px-3 py-1 text-xs text-slate-700 dark:border-border dark:bg-background dark:text-foreground',
                          activity.done >= activity.total && 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300',
                        )}
                      >
                        {activity.name}: {activity.done}/{activity.total}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <div className="flex min-h-[104px] flex-col items-center justify-center text-center">
                    <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-50 dark:bg-muted">
                      <Target className="h-6 w-6 text-slate-300 dark:text-muted-foreground" />
                    </div>
                    <p className="text-sm text-slate-500 dark:text-muted-foreground">No activities configured for this period.</p>
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className="overflow-hidden rounded-[10px] border border-slate-200 bg-white shadow-md dark:border-border dark:bg-card">
            {/* Navigation header */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white p-4 dark:border-border dark:bg-card">
              <div className="flex flex-wrap items-center gap-4">
                {/* View switcher */}
                <div className="inline-flex p-1 bg-slate-100 rounded-lg dark:bg-muted">
                  {(['month', 'week', 'day'] as const).map((view) => (
                    <button
                      key={view}
                      type="button"
                      onClick={() => setCalendarView(view)}
                      className={cn(
                        'px-4 py-1.5 text-sm font-medium capitalize rounded-md transition-colors',
                        calendarView === view
                          ? 'bg-white shadow-sm font-semibold text-slate-900 dark:bg-background dark:text-foreground'
                          : 'text-slate-500 hover:text-slate-700 dark:text-muted-foreground dark:hover:text-foreground',
                      )}
                    >
                      {view.charAt(0).toUpperCase() + view.slice(1)}
                    </button>
                  ))}
                </div>
                {/* Date navigation */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={goToPrev}
                    className="p-1.5 rounded-full hover:bg-slate-100 transition-colors dark:hover:bg-muted"
                  >
                    <ChevronLeft className="h-5 w-5 text-slate-600 dark:text-muted-foreground" />
                  </button>
                  <button
                    type="button"
                    onClick={goToCurrent}
                    className="min-w-[150px] text-center text-xl font-bold tracking-tight text-slate-800 dark:text-foreground"
                    title="Jump to today"
                  >
                    {navLabel}
                  </button>
                  <button
                    type="button"
                    onClick={goToNext}
                    className="p-1.5 rounded-full hover:bg-slate-100 transition-colors dark:hover:bg-muted"
                  >
                    <ChevronRight className="h-5 w-5 text-slate-600 dark:text-muted-foreground" />
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDate(today)}
                className="text-sm font-semibold text-slate-900 px-4 py-2 hover:bg-slate-50 rounded-lg transition-colors dark:text-foreground dark:hover:bg-muted"
              >
                Today
              </button>
            </div>

            {/* Grid */}
            <div className="p-0">
              {loading ? (
                <div className="py-10 text-center text-sm text-slate-500 dark:text-muted-foreground">Loading...</div>
              ) : (
                <ScrollArea className="w-full whitespace-nowrap">
                  <div ref={sectionsRef} className="min-w-max">
                    {/* Column headers */}
                    <div className="flex border-b border-slate-200 bg-slate-50/50 dark:border-border dark:bg-muted/40">
                      <div className="sticky left-0 z-20 w-[280px] shrink-0 border-r border-slate-200 bg-slate-50/50 p-4 text-xs font-bold uppercase tracking-wider text-slate-400 dark:border-border dark:bg-muted dark:text-muted-foreground">
                        Tasks / Teams
                      </div>
                      {dateColumns.map(date => {
                        const d = new Date(date + 'T00:00:00');
                        const isSelected = date === selectedDate;
                        const isToday = date === today;
                        const count = tasks.filter(t => t.task_date === date && !carriedForwardFromIds.has(t.id)).length;
                        return (
                          <button
                            key={date}
                            type="button"
                            data-today-column={isToday ? 'true' : undefined}
                            onClick={() => !isReadOnly && setSelectedDate(date)}
                            className={cn(
                              'relative flex-1 min-w-[220px] shrink-0 border-r border-slate-200 p-4 text-center transition-colors last:border-r-0 dark:border-border',
                              !isReadOnly && 'cursor-pointer hover:bg-slate-100 dark:hover:bg-muted',
                              isSelected ? 'bg-blue-50/60 dark:bg-primary/20' : isToday ? 'bg-blue-50/30 dark:bg-blue-500/10' : '',
                            )}
                          >
                            <span className={cn('block text-xs font-bold uppercase', isToday ? 'text-blue-600 dark:text-blue-300' : 'text-slate-400 dark:text-muted-foreground')}>
                              {d.toLocaleDateString('en-IN', { weekday: 'short' })}
                            </span>
                            <span className={cn('flex items-center justify-center gap-1 text-xl font-extrabold leading-none mt-0.5', isToday ? 'text-blue-600 dark:text-blue-300' : 'text-slate-700 dark:text-foreground')}>
                              {d.getDate()}
                              {isToday && <span className="w-2 h-2 rounded-full bg-blue-600 dark:bg-blue-400" />}
                              {isSelected && !isToday && <span className="w-2 h-2 rounded-full bg-slate-400 dark:bg-muted-foreground" />}
                            </span>
                            {count > 0 && (
                              <span className="absolute right-2 top-2 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-slate-900 px-1 text-[9px] font-bold text-white dark:bg-primary dark:text-primary-foreground">
                                {count}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Category rows */}
                    {(Object.entries(CATEGORY_CONFIG) as [CategoryKey, typeof CATEGORY_CONFIG.account_manager][]).map(
                      ([category, config]) => {
                        const pendingCount = tasks.filter(t => t.category === category && !t.is_completed).length;
                        return (
                          <div key={category} className="flex border-b border-slate-200 last:border-b-0 hover:bg-slate-50/30 transition-colors dark:border-border dark:hover:bg-muted/10">
                            {/* Sidebar */}
                            <div className="sticky left-0 z-10 w-[280px] shrink-0 space-y-3 border-r border-slate-200 bg-white p-4 dark:border-border dark:bg-card">
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                  <div className="p-1.5 bg-slate-100 rounded-lg text-slate-500 dark:bg-muted dark:text-muted-foreground">
                                    <config.icon className="h-4 w-4" />
                                  </div>
                                  <span className="text-sm font-bold text-slate-800 dark:text-foreground">{config.label}</span>
                                </div>
                                <span className="text-xs font-bold px-2 py-0.5 bg-slate-100 rounded-full text-slate-500 dark:bg-muted dark:text-muted-foreground">
                                  {pendingCount}
                                </span>
                              </div>
                              {selectedClientId && !isReadOnly && (
                                <AssigneePicker
                                  employees={employees}
                                  value={assigneeByCategory[category]}
                                  onChange={emps => handleAssigneeChange(category, emps)}
                                  max={category === 'account_manager' ? 1 : undefined}
                                />
                              )}
                              {!selectedClientId && (
                                <p className="text-[11px] font-medium text-slate-400 dark:text-muted-foreground">Select a client to add tasks.</p>
                              )}
                            </div>

                            {/* Day cells */}
                            {dateColumns.map(date => {
                              const cellItems = tasks.filter(
                                t => t.category === category && t.task_date === date && !carriedForwardFromIds.has(t.id),
                              );
                              const incompleteCount = getIncompleteCountForCategoryAndDate(category, date);
                              const isSelected = date === selectedDate;
                              const isToday = date === today;
                              return (
                                <div
                                  key={date}
                                  className={cn(
                                    'flex-1 min-w-[220px] shrink-0 border-r border-slate-200 p-3 align-top whitespace-normal transition-colors last:border-r-0 dark:border-border',
                                    isSelected ? 'bg-blue-50/10 dark:bg-primary/10' : isToday ? 'bg-blue-50/10 dark:bg-blue-500/5' : '',
                                  )}
                                >
                                  {!isReadOnly && date !== today && incompleteCount > 0 && (
                                    <div className="flex justify-end mb-1.5">
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => handleCarryForward(date, category)}
                                        className="h-5 px-1.5 text-[10px] text-slate-500 hover:text-slate-900 dark:text-muted-foreground dark:hover:text-foreground"
                                        title="Carry incomplete tasks to today"
                                      >
                                        <ArrowRight className="h-3 w-3 mr-0.5" />
                                        Carry ({incompleteCount})
                                      </Button>
                                    </div>
                                  )}
                                  {cellItems.length === 0 && (
                                    <span className="text-[11px] text-slate-300 dark:text-muted-foreground/40">—</span>
                                  )}
                                  {cellItems.length > 0 && (
                                    <div className="space-y-1 mb-2">
                                      {cellItems.map(task => (
                                        <div
                                          key={task.id}
                                          className={cn(
                                            'group flex items-start gap-1.5 rounded-lg p-1.5 transition-colors',
                                            task.is_completed
                                              ? 'bg-slate-50 dark:bg-muted/40'
                                              : 'border border-slate-200 bg-white shadow-sm hover:bg-slate-50 dark:border-border dark:bg-background dark:hover:bg-muted/60',
                                          )}
                                        >
                                          <Checkbox
                                            checked={task.is_completed}
                                            onCheckedChange={checked =>
                                              !isReadOnly && toggleTaskCompletion(task.id, checked as boolean)
                                            }
                                            disabled={isReadOnly}
                                            className="mt-0.5 h-3.5 w-3.5"
                                          />
                                          <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-1">
                                              {task.recurring_task_id && (
                                                <span title="Recurring daily"><Repeat2 className="h-3 w-3 shrink-0 text-blue-400 dark:text-blue-300" /></span>
                                              )}
                                              <p className={cn('break-words text-xs leading-snug text-slate-700 dark:text-foreground', task.is_completed && 'text-slate-400 line-through dark:text-muted-foreground')}>
                                                {task.task_description}
                                              </p>
                                            </div>
                                            {task.carried_forward_from && (
                                              <Badge variant="destructive" className="mt-1 h-4 px-1 text-[9px]">Carried</Badge>
                                            )}
                                          </div>
                                          {!isReadOnly && (
                                            <div className="flex shrink-0 items-center gap-0.5 opacity-0 group-hover:opacity-100">
                                              {task.recurring_task_id && (
                                                <Button
                                                  variant="ghost"
                                                  size="icon"
                                                  className="h-5 w-5 text-blue-400 hover:text-blue-700 dark:text-blue-300 dark:hover:text-blue-100"
                                                  title="Stop recurring"
                                                  onClick={() => stopRecurring(task.recurring_task_id!)}
                                                >
                                                  <Repeat2 className="h-3 w-3" />
                                                </Button>
                                              )}
                                              <Button
                                                variant="ghost"
                                                size="icon"
                                                className="h-5 w-5 text-slate-400 hover:text-red-500 dark:text-muted-foreground dark:hover:text-red-400"
                                                onClick={() => deleteTask(task.id)}
                                              >
                                                <Trash2 className="h-3 w-3" />
                                              </Button>
                                            </div>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                  {!isReadOnly && selectedClientId && (
                                    <CellTaskInput
                                      placeholder="Add task..."
                                      onSubmit={(text, isRecurring) => submitTask(category, text, isRecurring, date)}
                                    />
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        );
                      },
                    )}
                  </div>
                  <ScrollBar orientation="horizontal" />
                </ScrollArea>
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between px-6 py-4 border-t border-slate-200 dark:border-border">
              <div className="flex items-center gap-2 text-sm italic text-slate-500 dark:text-muted-foreground">
                {selectedClient && <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />}
                <span>
                  {selectedClient
                    ? `${selectedClient.display_name}: ${totalForSelectedDate} incomplete task${totalForSelectedDate === 1 ? '' : 's'} on ${formatDisplayDate(selectedDate)}.`
                    : 'Select a client to manage daily tasks.'}
                </span>
              </div>
              {selectedClientId && !isReadOnly && (
                <button
                  type="button"
                  onClick={sendReport}
                  disabled={sendingReport}
                  className="flex items-center gap-2 bg-yellow-400 hover:bg-yellow-500 disabled:opacity-60 text-slate-900 font-bold px-6 py-2.5 rounded-[10px] shadow-lg transition-all transform hover:-translate-y-0.5 active:scale-95"
                >
                  <Mail className="h-5 w-5" />
                  {sendingReport ? 'Sending…' : 'Send Report'}
                </button>
              )}
            </div>
          </section>
        </>
    </div>
  );
};
