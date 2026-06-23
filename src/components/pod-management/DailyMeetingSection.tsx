import { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Button } from '@/components/ui/button';
import { 
  Trash2, 
  ArrowRight, 
  AlertTriangle, 
  CheckCircle2, 
  Briefcase,
  MoreHorizontal,
  Calendar,
  TrendingDown,
  TrendingUp,
  ExternalLink,
  DollarSign,
  Users as UsersIcon,
  Target
} from 'lucide-react';
import { useDailyTasks, DailyTask, DepartmentAnalytics } from '@/hooks/useDailyTasks';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Pod, PodClient } from '@/hooks/usePods';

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
    color: 'border-blue-500/50 bg-blue-500/5',
    headerColor: 'bg-blue-500/10 text-blue-400',
  },
  performance_marketer: {
    label: 'Performance Marketer',
    icon: TrendingUp,
    color: 'border-purple-500/50 bg-purple-500/5',
    headerColor: 'bg-purple-500/10 text-purple-400',
  },
  other: {
    label: 'Other',
    icon: MoreHorizontal,
    color: 'border-gray-500/50 bg-gray-500/5',
    headerColor: 'bg-muted text-muted-foreground',
  },
};

type CategoryKey = 'account_manager' | 'performance_marketer' | 'other';

export const DailyMeetingSection = ({ clients, pods, podClients, fetchPodClients, isReadOnly, preselectedClientId, onClientChange, onPodChange, sharedPodId }: DailyMeetingSectionProps) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [selectedPodId, setSelectedPodId] = useState<string>(sharedPodId || '');
  const [selectedClientId, setSelectedClientId] = useState<string>(preselectedClientId || '');
  const [filteredClients, setFilteredClients] = useState<Client[]>(clients);
  const [scopeSummary, setScopeSummary] = useState<ScopeSummary>({ totalSpent: 0, totalLeads: 0 });
  const [activitySummaries, setActivitySummaries] = useState<MarketingActivitySummary[]>([]);
  const [taskInputs, setTaskInputs] = useState<Record<CategoryKey, string>>({
    account_manager: '',
    performance_marketer: '',
    other: '',
  });
  const [selectedDate, setSelectedDate] = useState(() => {
    const today = new Date();
    return today.toISOString().split('T')[0];
  });

  const {
    tasks,
    assignedUsers,
    loading,
    analytics,
    addTask,
    toggleTaskCompletion,
    carryForwardTasks,
    deleteTask,
    formatDateLocal,
  } = useDailyTasks(selectedClientId || null);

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

  // Handle POD selection - filter clients based on selected POD
  useEffect(() => {
    const filterClientsByPod = async () => {
      if (!selectedPodId) {
        setFilteredClients(clients);
        return;
      }

      const podClientsList = await fetchPodClients(selectedPodId);
      const podClientIds = podClientsList.map(pc => pc.client_id);
      setFilteredClients(clients.filter(c => podClientIds.includes(c.id)));
      
      // Reset client selection if current client is not in the filtered list
      if (selectedClientId && !podClientIds.includes(selectedClientId)) {
        setSelectedClientId('');
      }
    };

    filterClientsByPod();
  }, [selectedPodId, clients, fetchPodClients, selectedClientId]);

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

  // Get today and yesterday dates
  const today = formatDateLocal(new Date());
  const yesterday = formatDateLocal(new Date(Date.now() - 86400000));

  // Get tasks that have been carried forward (to hide original from yesterday)
  const carriedForwardFromIds = useMemo(() => {
    return new Set(tasks.filter(t => t.carried_forward_from).map(t => t.carried_forward_from));
  }, [tasks]);

  // Group tasks by date (with Today and Yesterday pinned at top)
  const tasksByDate = useMemo(() => {
    const grouped: Record<string, DailyTask[]> = {};
    
    tasks.forEach(task => {
      // Skip tasks that have been carried forward (don't show in original date)
      if (carriedForwardFromIds.has(task.id)) return;
      
      if (!grouped[task.task_date]) {
        grouped[task.task_date] = [];
      }
      grouped[task.task_date].push(task);
    });

    // Separate Today, Yesterday, and other dates
    const todayTasks = grouped[today] || [];
    const yesterdayTasks = grouped[yesterday] || [];
    
    // Get other dates sorted in descending order
    const otherDates = Object.keys(grouped)
      .filter(date => date !== today && date !== yesterday)
      .sort((a, b) => new Date(b).getTime() - new Date(a).getTime());

    const result: { date: string; tasks: DailyTask[] }[] = [];
    
    // Always show Today first (even if empty for UI consistency)
    if (todayTasks.length > 0) {
      result.push({ date: today, tasks: todayTasks });
    }
    
    // Then Yesterday
    if (yesterdayTasks.length > 0) {
      result.push({ date: yesterday, tasks: yesterdayTasks });
    }
    
    // Then other dates
    otherDates.forEach(date => {
      if (grouped[date].length > 0) {
        result.push({ date, tasks: grouped[date] });
      }
    });

    return result;
  }, [tasks, today, yesterday, carriedForwardFromIds]);

  // Get assigned user for a category
  const getAssignedUserForCategory = (category: CategoryKey) => {
    if (category === 'other') return user?.id || '';
    const assigned = assignedUsers.find(u => u.role === category);
    return assigned?.user_id || user?.id || '';
  };

  const handleAddTask = async (category: CategoryKey) => {
    const taskText = taskInputs[category].trim();
    if (!taskText || !selectedClientId || !user) return;

    const assignedUserId = getAssignedUserForCategory(category);
    await addTask(category, taskText, selectedDate, assignedUserId, user.id);
    setTaskInputs(prev => ({ ...prev, [category]: '' }));
  };

  const handleKeyDown = (e: React.KeyboardEvent, category: CategoryKey) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddTask(category);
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

  return (
    <div className="space-y-6">
      {/* Client Selector */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5" />
              Daily Task Management
            </CardTitle>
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
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <label className="text-sm font-medium mb-2 block">POD (Optional)</label>
              <Select value={selectedPodId || "all"} onValueChange={(val) => setSelectedPodId(val === "all" ? "" : val)}>
                <SelectTrigger>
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
            <div>
              <label className="text-sm font-medium mb-2 block">Select Client</label>
              <Select value={selectedClientId} onValueChange={setSelectedClientId}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose a client..." />
                </SelectTrigger>
                <SelectContent className="max-h-[200px] overflow-y-auto">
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
            <div>
              <label className="text-sm font-medium mb-2 block">Task Date</label>
              <Input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-full"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {selectedClientId && (
        <>
          {/* Analytics Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Card className="py-0">
              <CardContent className="p-3">
                <div className="text-lg font-bold">{analytics.totalTasks}</div>
                <div className="text-xs text-muted-foreground">Total Tasks</div>
              </CardContent>
            </Card>
            <Card className="py-0">
              <CardContent className="p-3">
                <div className="text-lg font-bold text-primary">{analytics.completedTasks}</div>
                <div className="text-xs text-muted-foreground">Completed</div>
              </CardContent>
            </Card>
            <Card className="cursor-pointer hover:bg-muted/50 transition-colors group py-0">
              <CardContent className="p-3">
                <div className="flex items-center gap-1">
                  <div className={`text-lg font-bold ${analytics.carryForwardRate > 30 ? 'text-destructive' : 'text-amber-500'}`}>
                    {analytics.carryForwardRate.toFixed(1)}%
                  </div>
                  {analytics.carryForwardRate > 30 && <TrendingDown className="h-4 w-4 text-destructive" />}
                </div>
                <div className="text-xs text-muted-foreground">Carryforward Rate</div>
                <div className="mt-1 pt-1 border-t border-border/50 space-y-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-blue-400">AM:</span>
                    <span className={analytics.byDepartment.account_manager.carryForwardRate > 30 ? 'text-destructive' : ''}>
                      {analytics.byDepartment.account_manager.carryForwardRate.toFixed(1)}%
                    </span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span className="text-purple-400">PM:</span>
                    <span className={analytics.byDepartment.performance_marketer.carryForwardRate > 30 ? 'text-destructive' : ''}>
                      {analytics.byDepartment.performance_marketer.carryForwardRate.toFixed(1)}%
                    </span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span className="text-muted-foreground">Other:</span>
                    <span className={analytics.byDepartment.other.carryForwardRate > 30 ? 'text-destructive' : ''}>
                      {analytics.byDepartment.other.carryForwardRate.toFixed(1)}%
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card className={`py-0 ${analytics.notDeliveringProperly ? 'border-destructive' : ''}`}>
              <CardContent className="p-3">
                <div className="flex items-center gap-1">
                  {analytics.notDeliveringProperly ? (
                    <>
                      <AlertTriangle className="h-4 w-4 text-destructive" />
                      <span className="text-destructive font-medium text-sm">Action Needed</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-primary" />
                      <span className="text-primary font-medium text-sm">On Track</span>
                    </>
                  )}
                </div>
                <div className="text-xs text-muted-foreground">Delivery Status</div>
              </CardContent>
            </Card>
          </div>

          {/* Marketing Scope Summary */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Spend & Leads Summary */}
            <Card className="border-primary/30 bg-primary/5">
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <DollarSign className="h-4 w-4 text-primary" />
                  Performance Summary (This Month)
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-background rounded-lg p-3 text-center">
                    <p className="text-sm text-muted-foreground">Total Spent</p>
                    <p className="text-xl font-bold">₹{scopeSummary.totalSpent.toLocaleString('en-IN')}</p>
                  </div>
                  <div className="bg-background rounded-lg p-3 text-center">
                    <p className="text-sm text-muted-foreground">Total Leads</p>
                    <p className="text-xl font-bold">{scopeSummary.totalLeads}</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Marketing Activities Summary */}
            <Card className="border-purple-500/30 bg-purple-500/5">
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <Target className="h-4 w-4 text-purple-500" />
                  Marketing Activities (This Month)
                </CardTitle>
              </CardHeader>
              <CardContent>
                {activitySummaries.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {activitySummaries.map((activity, idx) => (
                      <Badge 
                        key={idx} 
                        variant="outline" 
                        className={`${activity.done >= activity.total ? 'bg-green-500/10 border-green-500/50 text-green-600' : 'bg-background'}`}
                      >
                        {activity.name}: {activity.done}/{activity.total}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No activities configured</p>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Three Category Boxes Side by Side */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {(Object.entries(CATEGORY_CONFIG) as [CategoryKey, typeof CATEGORY_CONFIG.account_manager][]).map(([category, config]) => {
              const categoryTasks = tasks.filter(t => t.category === category);
              const pendingTasks = categoryTasks.filter(t => !t.is_completed);
              const completedTasks = categoryTasks.filter(t => t.is_completed);
              
              return (
                <Card key={category} className={`${config.color} border`}>
                  <CardHeader className={`pb-3 ${config.headerColor} rounded-t-lg`}>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <config.icon className="h-4 w-4" />
                      {config.label}
                      <Badge variant="outline" className="ml-auto text-xs">
                        {pendingTasks.length} pending
                      </Badge>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="pt-4">
                    {/* Task Input */}
                    {!isReadOnly && (
                      <div className="mb-4">
                        <Input
                          placeholder="Type task & press Enter..."
                          value={taskInputs[category]}
                          onChange={(e) => setTaskInputs(prev => ({ ...prev, [category]: e.target.value }))}
                          onKeyDown={(e) => handleKeyDown(e, category)}
                          className="bg-background"
                        />
                      </div>
                    )}

                    {/* Tasks List */}
                    <ScrollArea className="h-[350px] pr-2">
                      {loading ? (
                        <div className="text-center py-4 text-muted-foreground text-sm">Loading...</div>
                      ) : tasksByDate.length === 0 ? (
                        <div className="text-center py-4 text-muted-foreground text-sm">
                          No tasks yet
                        </div>
                      ) : (
                        <div className="space-y-4">
                          {tasksByDate.map(({ date, tasks: dateTasks }) => {
                            const categoryTasksForDate = dateTasks.filter(t => t.category === category);
                            if (categoryTasksForDate.length === 0) return null;

                            const incompleteCount = getIncompleteCountForCategoryAndDate(category, date);
                            const isNotToday = date !== today;

                            return (
                              <div key={date} className="space-y-2">
                                <div className="flex items-center justify-between">
                                  <span className={`text-xs font-medium ${
                                    date === today ? 'text-primary' : 
                                    date === yesterday ? 'text-amber-500' : 
                                    'text-muted-foreground'
                                  }`}>
                                    {formatDisplayDate(date)}
                                    {date === today && ' 📌'}
                                    {date === yesterday && ' 📌'}
                                  </span>
                                  {!isReadOnly && isNotToday && incompleteCount > 0 && (
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      onClick={() => handleCarryForward(date, category)}
                                      className="h-6 text-xs px-2"
                                    >
                                      <ArrowRight className="h-3 w-3 mr-1" />
                                      Carry ({incompleteCount})
                                    </Button>
                                  )}
                                </div>
                                <div className="space-y-1">
                                  {categoryTasksForDate.map(task => (
                                    <div
                                      key={task.id}
                                      className={`flex items-start gap-2 p-2 rounded-md transition-colors ${
                                        task.is_completed 
                                          ? 'bg-muted/50' 
                                          : 'bg-background hover:bg-muted/30'
                                      }`}
                                    >
                                      <Checkbox
                                        checked={task.is_completed}
                                        onCheckedChange={(checked) => 
                                          !isReadOnly && toggleTaskCompletion(task.id, checked as boolean)
                                        }
                                        disabled={isReadOnly}
                                        className="mt-0.5"
                                      />
                                      <div className="flex-1 min-w-0">
                                        <p className={`text-sm ${task.is_completed ? 'line-through text-muted-foreground' : ''}`}>
                                          {task.task_description}
                                        </p>
                                        {task.carried_forward_from && (
                                          <Badge variant="destructive" className="text-xs mt-1 h-5">
                                            Carried Forward
                                          </Badge>
                                        )}
                                      </div>
                                      {!isReadOnly && (
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          className="h-6 w-6 text-muted-foreground hover:text-destructive shrink-0"
                                          onClick={() => deleteTask(task.id)}
                                        >
                                          <Trash2 className="h-3 w-3" />
                                        </Button>
                                      )}
                                    </div>
                                  ))}
                                </div>
                                <Separator className="mt-2" />
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </ScrollArea>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
