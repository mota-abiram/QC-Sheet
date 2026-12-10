import { useState, useMemo, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import { Button } from '@/components/ui/button';
import {
  Trash2,
  ArrowRight,
  Briefcase,
  MoreHorizontal,
  TrendingUp,
  ExternalLink,
  Users as UsersIcon,
  Target,
  ChevronLeft,
  ChevronRight,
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

  const getIncompleteCountForDate = (date: string) => {
    return tasks.filter(t => t.task_date === date && !t.is_completed).length;
  };

  const selectedClient = clients.find(c => c.id === selectedClientId);
  const totalForSelectedDate = getIncompleteCountForDate(selectedDate);

  const labelCls = 'text-[11px] font-semibold uppercase tracking-wider text-muted-foreground';
  const completionPct = analytics.totalTasks ? (analytics.completedTasks / analytics.totalTasks) * 100 : 0;
  // Target is under 5%; 5–30% is a warning; above 30% the hook flags "not delivering properly".
  const cfTone = analytics.carryForwardRate <= 5 ? 'success' : analytics.carryForwardRate <= 30 ? 'warning' : 'destructive';
  const TONE_TEXT = { success: 'text-success', warning: 'text-warning', destructive: 'text-destructive' } as const;
  const cpl = scopeSummary.totalLeads > 0 ? scopeSummary.totalSpent / scopeSummary.totalLeads : 0;

  return (
    <div className="space-y-6">
      {/* Header + filters */}
      <section className="glass flex flex-col gap-5 rounded-3xl p-5 sm:p-6 lg:flex-row lg:items-end lg:justify-between" aria-label="Daily tasks">
        <div>
          <h2 className="text-lg font-semibold">Daily tasks</h2>
          <p className="text-sm text-muted-foreground">
            {selectedClient ? `${selectedClient.display_name} · ` : ''}
            Plan, tick off and carry forward the POD&apos;s daily work
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <label className={labelCls}>POD</label>
            <Select value={selectedPodId || 'all'} onValueChange={(val) => setSelectedPodId(val === 'all' ? '' : val)}>
              <SelectTrigger className="w-52">
                <SelectValue placeholder="All PODs" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All PODs</SelectItem>
                {pods.map((pod) => (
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
            <label className={labelCls}>Client</label>
            <Select value={selectedClientId} onValueChange={setSelectedClientId}>
              <SelectTrigger className="w-60">
                <SelectValue placeholder="Choose a client..." />
              </SelectTrigger>
              <SelectContent className="max-h-[220px] overflow-y-auto">
                {filteredClients.length > 0 ? (
                  filteredClients.map((client) => (
                    <SelectItem key={client.id} value={client.id}>
                      {client.display_name}
                    </SelectItem>
                  ))
                ) : (
                  <div className="py-4 text-center text-sm text-muted-foreground">
                    {selectedPodId ? 'No clients in this POD' : 'No clients available'}
                  </div>
                )}
              </SelectContent>
            </Select>
          </div>

          {selectedClientId && (
            <Button variant="outline" onClick={() => navigate(`/dashboard/${selectedClientId}`)} className="gap-1.5">
              <ExternalLink className="h-4 w-4" />
              Dashboard
            </Button>
          )}
        </div>
      </section>

      {/* This month at a glance */}
      <section className="glass grid grid-cols-2 gap-x-4 gap-y-5 rounded-3xl p-5 sm:p-6 lg:grid-cols-4" aria-label="Task summary">
        <div>
          <p className={labelCls}>Tasks · last 30 days</p>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums">{analytics.totalTasks}</p>
          <p className="text-xs text-muted-foreground">Across all three teams</p>
        </div>
        <div>
          <p className={labelCls}>Completed</p>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums">
            {analytics.completedTasks}
            <span className="ml-1.5 text-sm font-semibold text-muted-foreground">{Math.round(completionPct)}%</span>
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-foreground/10" aria-hidden="true">
            <div className="h-full rounded-full bg-success" style={{ width: `${Math.min(100, completionPct)}%` }} />
          </div>
        </div>
        <div>
          <p className={labelCls}>Carry-forward rate</p>
          <p className={cn('mt-1 font-display text-2xl font-bold tabular-nums', TONE_TEXT[cfTone])}>
            {analytics.carryForwardRate.toFixed(1)}%
            <span className="ml-1.5 text-xs font-medium text-muted-foreground">target &lt; 5%</span>
          </p>
          <p className="text-xs tabular-nums text-muted-foreground">
            AM {analytics.byDepartment.account_manager.carryForwardRate.toFixed(0)}% · PM{' '}
            {analytics.byDepartment.performance_marketer.carryForwardRate.toFixed(0)}% · Other{' '}
            {analytics.byDepartment.other.carryForwardRate.toFixed(0)}%
          </p>
        </div>
        <div>
          <p className={labelCls}>Delivery status</p>
          <p className="mt-1.5">
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-semibold',
                analytics.notDeliveringProperly ? 'bg-destructive/10 text-destructive' : 'bg-success/10 text-success',
              )}
            >
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-current" />
              {analytics.notDeliveringProperly ? 'Action needed' : 'On track'}
            </span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {analytics.notDeliveringProperly ? 'More than 30% of tasks are being carried forward' : 'Carry-forward is under 30%'}
          </p>
        </div>
      </section>

      {/* Client context */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="glass rounded-3xl p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-semibold">Performance this month</h3>
            {selectedClientId && (
              <button
                type="button"
                onClick={() => navigate(`/dashboard/${selectedClientId}`)}
                className="text-xs font-semibold text-muted-foreground hover:text-foreground"
              >
                Open dashboard →
              </button>
            )}
          </div>
          {selectedClientId ? (
            <div className="grid grid-cols-3 gap-3">
              {[
                { label: 'Spent', value: `₹${Math.round(scopeSummary.totalSpent).toLocaleString('en-IN')}` },
                { label: 'Leads', value: scopeSummary.totalLeads.toLocaleString('en-IN') },
                { label: 'CPL', value: cpl ? `₹${Math.round(cpl).toLocaleString('en-IN')}` : '—' },
              ].map((k) => (
                <div key={k.label} className="rounded-2xl border bg-card/70 p-3.5">
                  <p className={labelCls}>{k.label}</p>
                  <p className="mt-1 font-display text-xl font-bold tabular-nums">{k.value}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="rounded-2xl border border-dashed py-6 text-center text-sm text-muted-foreground">Choose a client to see spend and leads.</p>
          )}
        </div>

        <div className="glass rounded-3xl p-5 sm:p-6">
          <h3 className="mb-4 font-semibold">Marketing activities this month</h3>
          {activitySummaries.length > 0 ? (
            <ul className="space-y-2.5">
              {activitySummaries.map((activity, idx) => {
                const pct = activity.total > 0 ? (activity.done / activity.total) * 100 : 0;
                const done = activity.done >= activity.total;
                return (
                  <li key={idx} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
                    <span className="truncate text-sm font-medium">{activity.name}</span>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      <span className={cn('font-semibold', done ? 'text-success' : 'text-foreground')}>{activity.done}</span>/{activity.total}
                    </span>
                    <div className="col-span-2 h-1.5 overflow-hidden rounded-full bg-foreground/10" aria-hidden="true">
                      <div className={cn('h-full rounded-full', done ? 'bg-success' : 'bg-primary')} style={{ width: `${Math.min(100, pct)}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed py-6 text-center">
              <Target className="h-5 w-5 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                {selectedClientId ? 'No activities configured for this period.' : 'Choose a client to see its activities.'}
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Task planner */}
      <section className="glass overflow-hidden rounded-3xl" aria-label="Task planner">
        {/* Navigation header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b px-5 py-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="inline-flex rounded-full bg-foreground/5 p-1" role="group" aria-label="Calendar view">
              {(['month', 'week', 'day'] as const).map((view) => (
                <button
                  key={view}
                  type="button"
                  onClick={() => setCalendarView(view)}
                  aria-pressed={calendarView === view}
                  className={cn(
                    'rounded-full px-3.5 py-1 text-xs font-semibold capitalize transition-colors',
                    calendarView === view ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {view}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={goToPrev} aria-label="Previous">
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <button
                type="button"
                onClick={goToCurrent}
                className="min-w-[150px] text-center text-lg font-semibold tracking-tight"
                title="Jump to today"
              >
                {navLabel}
              </button>
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={goToNext} aria-label="Next">
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => setSelectedDate(today)}>
            Today
          </Button>
        </div>

        {/* Grid */}
        {loading ? (
          <div className="py-10 text-center text-sm text-muted-foreground">Loading tasks…</div>
        ) : (
          <ScrollArea className="w-full whitespace-nowrap">
            <div ref={sectionsRef} className="min-w-max">
              {/* Column headers */}
              <div className="flex border-b bg-card/60">
                <div className={cn('sticky left-0 z-20 w-[280px] shrink-0 border-r bg-card p-4', labelCls)}>Team</div>
                {dateColumns.map((date) => {
                  const d = new Date(date + 'T00:00:00');
                  const isSelected = date === selectedDate;
                  const isToday = date === today;
                  const count = tasks.filter((t) => t.task_date === date && !carriedForwardFromIds.has(t.id)).length;
                  return (
                    <button
                      key={date}
                      type="button"
                      data-today-column={isToday ? 'true' : undefined}
                      onClick={() => !isReadOnly && setSelectedDate(date)}
                      aria-pressed={isSelected}
                      className={cn(
                        'relative min-w-[220px] flex-1 shrink-0 border-r p-3 text-center transition-colors last:border-r-0',
                        !isReadOnly && 'cursor-pointer hover:bg-foreground/[0.03]',
                        isToday ? 'bg-primary/10' : isSelected ? 'bg-foreground/[0.04]' : '',
                      )}
                    >
                      <span className={cn('block text-[11px] font-semibold uppercase tracking-wider', isToday ? 'text-foreground' : 'text-muted-foreground')}>
                        {d.toLocaleDateString('en-IN', { weekday: 'short' })}
                        {isToday && ' · Today'}
                      </span>
                      <span className="mt-0.5 block font-display text-xl font-bold leading-none tabular-nums">{d.getDate()}</span>
                      {count > 0 && (
                        <span
                          className="absolute right-2 top-2 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-foreground/80 px-1 text-[10px] font-bold text-background"
                          title={`${count} task${count === 1 ? '' : 's'}`}
                        >
                          {count}
                        </span>
                      )}
                      {isSelected && <span aria-hidden="true" className="absolute inset-x-6 bottom-0 h-0.5 rounded-full bg-primary" />}
                    </button>
                  );
                })}
              </div>

              {/* Category rows */}
              {(Object.entries(CATEGORY_CONFIG) as [CategoryKey, typeof CATEGORY_CONFIG.account_manager][]).map(([category, config]) => {
                const pendingCount = tasks.filter((t) => t.category === category && !t.is_completed).length;
                return (
                  <div key={category} className="flex border-b last:border-b-0">
                    {/* Sidebar */}
                    <div className="sticky left-0 z-10 w-[280px] shrink-0 space-y-3 border-r bg-card p-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="rounded-lg bg-foreground/5 p-1.5 text-muted-foreground">
                            <config.icon className="h-4 w-4" />
                          </span>
                          <span className="text-sm font-semibold">{config.label}</span>
                        </div>
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums',
                            pendingCount > 0 ? 'bg-warning/15 text-warning' : 'bg-foreground/5 text-muted-foreground',
                          )}
                          title={`${pendingCount} open task${pendingCount === 1 ? '' : 's'}`}
                        >
                          {pendingCount} open
                        </span>
                      </div>
                      {selectedClientId && !isReadOnly && (
                        <AssigneePicker
                          employees={employees}
                          value={assigneeByCategory[category]}
                          onChange={(emps) => handleAssigneeChange(category, emps)}
                          max={category === 'account_manager' ? 1 : undefined}
                        />
                      )}
                      {!selectedClientId && <p className="text-xs text-muted-foreground">Choose a client to add tasks.</p>}
                    </div>

                    {/* Day cells */}
                    {dateColumns.map((date) => {
                      const cellItems = tasks.filter(
                        (t) => t.category === category && t.task_date === date && !carriedForwardFromIds.has(t.id),
                      );
                      const incompleteCount = getIncompleteCountForCategoryAndDate(category, date);
                      const isSelected = date === selectedDate;
                      const isToday = date === today;
                      return (
                        <div
                          key={date}
                          className={cn(
                            'min-w-[220px] flex-1 shrink-0 whitespace-normal border-r p-3 align-top transition-colors last:border-r-0',
                            isToday ? 'bg-primary/[0.05]' : isSelected ? 'bg-foreground/[0.02]' : '',
                          )}
                        >
                          {!isReadOnly && date !== today && incompleteCount > 0 && (
                            <div className="mb-1.5 flex justify-end">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleCarryForward(date, category)}
                                className="h-6 gap-0.5 rounded-full px-2 text-[11px] text-warning hover:bg-warning/10 hover:text-warning"
                                title="Carry incomplete tasks to today"
                              >
                                <ArrowRight className="h-3 w-3" />
                                Carry {incompleteCount}
                              </Button>
                            </div>
                          )}
                          {cellItems.length === 0 && <span className="text-[11px] text-muted-foreground/40">—</span>}
                          {cellItems.length > 0 && (
                            <div className="mb-2 space-y-1">
                              {cellItems.map((task) => (
                                <div
                                  key={task.id}
                                  className={cn(
                                    'group flex items-start gap-1.5 rounded-lg p-1.5 transition-colors',
                                    task.is_completed ? 'bg-foreground/[0.03]' : 'border bg-card shadow-sm hover:bg-card/80',
                                  )}
                                >
                                  <Checkbox
                                    checked={task.is_completed}
                                    onCheckedChange={(checked) => !isReadOnly && toggleTaskCompletion(task.id, checked as boolean)}
                                    disabled={isReadOnly}
                                    className="mt-0.5 h-3.5 w-3.5"
                                    aria-label={`Mark "${task.task_description}" ${task.is_completed ? 'not done' : 'done'}`}
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1">
                                      {task.recurring_task_id && (
                                        <span title="Recurring daily">
                                          <Repeat2 className="h-3 w-3 shrink-0 text-muted-foreground" />
                                        </span>
                                      )}
                                      <p className={cn('break-words text-xs leading-snug', task.is_completed && 'text-muted-foreground line-through')}>
                                        {task.task_description}
                                      </p>
                                    </div>
                                    {task.carried_forward_from && (
                                      <span className="mt-1 inline-block rounded-full bg-warning/15 px-1.5 text-[10px] font-semibold text-warning">Carried</span>
                                    )}
                                  </div>
                                  {!isReadOnly && (
                                    <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                                      {task.recurring_task_id && (
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          className="h-5 w-5 text-muted-foreground hover:text-foreground"
                                          title="Stop recurring"
                                          aria-label="Stop recurring"
                                          onClick={() => stopRecurring(task.recurring_task_id!)}
                                        >
                                          <Repeat2 className="h-3 w-3" />
                                        </Button>
                                      )}
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-5 w-5 text-muted-foreground hover:text-destructive"
                                        onClick={() => deleteTask(task.id)}
                                        title="Delete task"
                                        aria-label="Delete task"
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
                            <CellTaskInput placeholder="Add task..." onSubmit={(text, isRecurring) => submitTask(category, text, isRecurring, date)} />
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
            <ScrollBar orientation="horizontal" />
          </ScrollArea>
        )}

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-4">
          <p className="text-sm text-muted-foreground">
            {selectedClient ? (
              <>
                <span className="font-semibold text-foreground">{totalForSelectedDate}</span> incomplete task
                {totalForSelectedDate === 1 ? '' : 's'} for {selectedClient.display_name} {selectedDate === today ? "today" : `on ${formatDisplayDate(selectedDate)}`}
              </>
            ) : (
              'Choose a client to manage daily tasks.'
            )}
          </p>
          {selectedClientId && !isReadOnly && (
            <Button onClick={sendReport} disabled={sendingReport} className="gap-1.5">
              <Mail className="h-4 w-4" />
              {sendingReport ? 'Sending…' : 'Send report'}
            </Button>
          )}
        </div>
      </section>
    </div>
  );
};
