import { useEffect, useMemo, useState } from 'react';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { ChevronLeft, ChevronRight, Briefcase, TrendingUp, MoreHorizontal } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';

interface MatrixClient {
  id: string;
  display_name: string;
}

interface MatrixTask {
  id: string;
  client_id: string;
  category: 'account_manager' | 'performance_marketer' | 'other';
  task_description: string;
  task_date: string;
  is_completed: boolean;
  carried_forward_from: string | null;
}

interface ClientTaskMatrixProps {
  clients: MatrixClient[];
  dateColumns: string[];
  today: string;
  monthLabel: string;
  isReadOnly: boolean;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onCurrentMonth: () => void;
  formatDisplayDate: (d: string) => string;
}

const CATEGORY_META: Record<MatrixTask['category'], { label: string; icon: typeof Briefcase; color: string }> = {
  account_manager: { label: 'AM', icon: Briefcase, color: 'text-blue-500' },
  performance_marketer: { label: 'PM', icon: TrendingUp, color: 'text-purple-500' },
  other: { label: 'Other', icon: MoreHorizontal, color: 'text-muted-foreground' },
};

const CATEGORY_ORDER: MatrixTask['category'][] = ['account_manager', 'performance_marketer', 'other'];

export const ClientTaskMatrix = ({
  clients,
  dateColumns,
  today,
  monthLabel,
  isReadOnly,
  onPrevMonth,
  onNextMonth,
  onCurrentMonth,
  formatDisplayDate,
}: ClientTaskMatrixProps) => {
  const [tasks, setTasks] = useState<MatrixTask[]>([]);
  const [team, setTeam] = useState<Record<string, string[]>>({});
  const [scope, setScope] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(false);

  const clientIds = useMemo(() => clients.map(c => c.id), [clients]);

  // Tasks that have been carried forward (hide the original)
  const carriedFromIds = useMemo(
    () => new Set(tasks.filter(t => t.carried_forward_from).map(t => t.carried_forward_from)),
    [tasks],
  );

  useEffect(() => {
    if (clientIds.length === 0 || dateColumns.length === 0) {
      setTasks([]);
      return;
    }
    const from = dateColumns[0];
    const to = dateColumns[dateColumns.length - 1];

    const load = async () => {
      setLoading(true);
      const [taskRes, assignRes, scopeRes] = await Promise.all([
        supabase
          .from('daily_tasks')
          .select('id, client_id, category, task_description, task_date, is_completed, carried_forward_from')
          .in('client_id', clientIds)
          .gte('task_date', from)
          .lte('task_date', to),
        supabase.from('client_assignments').select('client_id, user_id').in('client_id', clientIds),
        supabase
          .from('client_activity_types')
          .select('client_id, target_count, activity_types ( display_name )')
          .in('client_id', clientIds),
      ]);

      setTasks((taskRes.data as MatrixTask[]) || []);

      // Build team map (client_id -> [names])
      const assignments = assignRes.data || [];
      const userIds = [...new Set(assignments.map(a => a.user_id))];
      const nameById: Record<string, string> = {};
      if (userIds.length > 0) {
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id, full_name, email')
          .in('id', userIds);
        (profiles || []).forEach(p => {
          nameById[p.id] = p.full_name || p.email;
        });
      }
      const teamMap: Record<string, string[]> = {};
      assignments.forEach(a => {
        const name = nameById[a.user_id];
        if (!name) return;
        (teamMap[a.client_id] ||= []).push(name);
      });
      setTeam(teamMap);

      // Build scope map (client_id -> ["8 Statics", ...])
      const scopeMap: Record<string, string[]> = {};
      (scopeRes.data || []).forEach((row: any) => {
        if (!row.target_count) return;
        const label = row.activity_types?.display_name;
        if (!label) return;
        (scopeMap[row.client_id] ||= []).push(`${row.target_count} ${label}`);
      });
      setScope(scopeMap);

      setLoading(false);
    };
    load();
  }, [clientIds, dateColumns]);

  const toggle = async (task: MatrixTask, checked: boolean) => {
    if (isReadOnly) return;
    setTasks(prev => prev.map(t => (t.id === task.id ? { ...t, is_completed: checked } : t)));
    await supabase
      .from('daily_tasks')
      .update({ is_completed: checked, completed_at: checked ? new Date().toISOString() : null })
      .eq('id', task.id);
  };

  const cellTasks = (clientId: string, date: string) =>
    tasks.filter(
      t => t.client_id === clientId && t.task_date === date && !carriedFromIds.has(t.id),
    );

  return (
    <section className="overflow-hidden rounded-xl border border-slate-100 bg-white shadow-[0_4px_20px_-2px_rgba(0,0,0,0.05)] dark:border-border dark:bg-card">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 bg-white p-4 dark:border-border dark:bg-card">
        <div className="flex rounded-md shadow-sm">
          <button className="border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 dark:border-border dark:bg-muted dark:text-foreground">Month</button>
          <button className="border-y border-r border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-500 dark:border-border dark:bg-background dark:text-muted-foreground">Week</button>
          <button className="border-y border-r border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-500 dark:border-border dark:bg-background dark:text-muted-foreground">Day</button>
        </div>
        <Button variant="ghost" size="icon" className="h-7 w-7 rounded-md text-slate-600 hover:bg-slate-100 dark:text-muted-foreground dark:hover:bg-muted dark:hover:text-foreground" onClick={onPrevMonth}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <button
          type="button"
          className="min-w-[130px] text-center text-sm font-bold text-slate-700 dark:text-foreground"
          onClick={onCurrentMonth}
        >
          {monthLabel}
        </button>
        <Button variant="ghost" size="icon" className="h-7 w-7 rounded-md text-slate-600 hover:bg-slate-100 dark:text-muted-foreground dark:hover:bg-muted dark:hover:text-foreground" onClick={onNextMonth}>
          <ChevronRight className="h-4 w-4" />
        </Button>
        {loading && <span className="ml-2 text-xs text-slate-400 dark:text-muted-foreground">Loading...</span>}
      </div>

      <ScrollArea className="w-full whitespace-nowrap">
        <div className="min-w-max">
          <div className="flex border-b border-slate-100 bg-slate-50 dark:border-border dark:bg-muted/40">
            <div className="sticky left-0 z-20 w-44 shrink-0 border-r border-slate-100 bg-slate-50 px-3 py-3 text-xs font-bold uppercase tracking-wider text-slate-500 dark:border-border dark:bg-muted dark:text-muted-foreground">
              Client
            </div>
            <div className="w-52 shrink-0 border-r border-slate-100 px-3 py-3 text-xs font-bold uppercase tracking-wider text-slate-500 dark:border-border dark:text-muted-foreground">
              Scope
            </div>
            <div className="w-44 shrink-0 border-r border-slate-100 px-3 py-3 text-xs font-bold uppercase tracking-wider text-slate-500 dark:border-border dark:text-muted-foreground">
              Team
            </div>
            {dateColumns.map(date => {
              const d = new Date(date + 'T00:00:00');
              return (
                <div
                  key={date}
                  className={cn(
                    'w-56 shrink-0 border-r border-slate-100 px-3 py-3 text-center dark:border-border',
                    date === today ? 'bg-blue-50/30 dark:bg-blue-500/10' : '',
                  )}
                >
                  <div className={cn('text-[10px] font-bold uppercase text-slate-400 dark:text-muted-foreground', date === today && 'text-blue-600 dark:text-blue-300')}>
                    {d.toLocaleDateString('en-IN', { weekday: 'short' })}
                  </div>
                  <div className={cn('text-sm font-bold text-slate-700 dark:text-foreground', date === today && 'text-blue-600 dark:text-blue-300')}>
                    {d.getDate()}
                  </div>
                </div>
              );
            })}
          </div>

          {clients.length === 0 ? (
            <div className="px-3 py-10 text-center text-sm text-slate-400 dark:text-muted-foreground">No clients in this POD</div>
          ) : (
            clients.map(client => (
              <div key={client.id} className="flex border-b border-slate-100 last:border-b-0 dark:border-border">
                <div className="sticky left-0 z-10 w-44 shrink-0 whitespace-normal border-r border-slate-100 bg-white px-3 py-3 text-sm font-semibold text-slate-800 dark:border-border dark:bg-card dark:text-foreground">
                  {client.display_name}
                </div>
                <div className="w-52 shrink-0 whitespace-normal border-r border-slate-100 px-3 py-3 text-xs text-slate-500 dark:border-border dark:text-muted-foreground">
                  {(scope[client.id] || []).length > 0 ? (
                    <ul className="space-y-1">
                      {scope[client.id].map((s, i) => (
                        <li key={i} className="rounded bg-slate-50 px-2 py-1 dark:bg-muted dark:text-foreground">{s}</li>
                      ))}
                    </ul>
                  ) : (
                    <span className="text-slate-300 dark:text-muted-foreground/50">—</span>
                  )}
                </div>
                <div className="w-44 shrink-0 whitespace-normal border-r border-slate-100 px-3 py-3 text-xs text-slate-600 dark:border-border dark:text-muted-foreground">
                  {(team[client.id] || []).join(', ') || <span className="text-slate-300 dark:text-muted-foreground/50">—</span>}
                </div>
                {dateColumns.map(date => {
                  const items = cellTasks(client.id, date);
                  return (
                    <div
                      key={date}
                      className={cn(
                        'w-56 shrink-0 whitespace-normal border-r border-slate-100 p-2 align-top transition-colors hover:bg-slate-50 dark:border-border dark:hover:bg-muted/40',
                        date === today && 'bg-blue-50/30 dark:bg-blue-500/10',
                      )}
                    >
                      {items.length === 0 ? (
                        <span className="text-[11px] text-slate-300 dark:text-muted-foreground/50">—</span>
                      ) : (
                        <div className="space-y-2">
                          {CATEGORY_ORDER.map(cat => {
                            const catItems = items.filter(t => t.category === cat);
                            if (catItems.length === 0) return null;
                            const meta = CATEGORY_META[cat];
                            return (
                              <div key={cat}>
                                <div className={cn('mb-1 flex items-center gap-1 text-[10px] font-bold uppercase', meta.color)}>
                                  <meta.icon className="h-3 w-3" />
                                  {meta.label}
                                </div>
                                <div className="space-y-1">
                                  {catItems.map(task => (
                                    <label key={task.id} className="flex cursor-pointer items-start gap-1.5 rounded-md border border-slate-100 bg-white p-1.5 hover:bg-slate-50 dark:border-border dark:bg-background dark:hover:bg-muted/60">
                                      <Checkbox
                                        checked={task.is_completed}
                                        onCheckedChange={c => toggle(task, c as boolean)}
                                        disabled={isReadOnly}
                                        className="mt-0.5 h-3.5 w-3.5"
                                      />
                                      <span
                                        className={cn(
                                          'text-xs leading-snug text-slate-700 dark:text-foreground',
                                          task.is_completed && 'text-slate-400 line-through dark:text-muted-foreground',
                                        )}
                                      >
                                        {task.task_description}
                                      </span>
                                    </label>
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
    </section>
  );
};
