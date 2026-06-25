import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

export interface DailyTask {
  id: string;
  client_id: string;
  assigned_user_id: string;
  category: 'account_manager' | 'performance_marketer' | 'other';
  task_description: string;
  task_date: string;
  is_completed: boolean;
  completed_at: string | null;
  carried_forward_from: string | null;
  recurring_task_id: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface RecurringTask {
  id: string;
  client_id: string;
  assigned_user_id: string;
  category: 'account_manager' | 'performance_marketer' | 'other';
  task_description: string;
  is_active: boolean;
  created_by: string;
  created_at: string;
}

export interface DepartmentAnalytics {
  totalTasks: number;
  completedTasks: number;
  carriedForwardTasks: number;
  carryForwardRate: number;
  completionRate: number;
}

export interface TaskAnalytics {
  totalTasks: number;
  completedTasks: number;
  carriedForwardTasks: number;
  carryForwardRate: number;
  completionRate: number;
  notDeliveringProperly: boolean;
  byDepartment: {
    account_manager: DepartmentAnalytics;
    performance_marketer: DepartmentAnalytics;
    other: DepartmentAnalytics;
  };
}

interface AssignedUser {
  user_id: string;
  role: 'account_manager' | 'performance_marketer';
  profile?: {
    full_name: string | null;
    email: string;
  };
}

// Format date to local YYYY-MM-DD
const formatDateLocal = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const useDailyTasks = (clientId: string | null) => {
  const [tasks, setTasks] = useState<DailyTask[]>([]);
  const [recurringTemplates, setRecurringTemplates] = useState<RecurringTask[]>([]);
  const [assignedUsers, setAssignedUsers] = useState<AssignedUser[]>([]);
  const [loading, setLoading] = useState(false);
  const defaultDeptAnalytics: DepartmentAnalytics = {
    totalTasks: 0,
    completedTasks: 0,
    carriedForwardTasks: 0,
    carryForwardRate: 0,
    completionRate: 0,
  };

  const [analytics, setAnalytics] = useState<TaskAnalytics>({
    totalTasks: 0,
    completedTasks: 0,
    carriedForwardTasks: 0,
    carryForwardRate: 0,
    completionRate: 0,
    notDeliveringProperly: false,
    byDepartment: {
      account_manager: { ...defaultDeptAnalytics },
      performance_marketer: { ...defaultDeptAnalytics },
      other: { ...defaultDeptAnalytics },
    },
  });

  // Fetch assigned users for a client
  const fetchAssignedUsers = useCallback(async () => {
    if (!clientId) return;

    try {
      const { data: assignments, error: assignError } = await supabase
        .from('client_assignments')
        .select('user_id')
        .eq('client_id', clientId);

      if (assignError) throw assignError;

      if (assignments && assignments.length > 0) {
        const userIds = assignments.map(a => a.user_id);

        const { data: profiles, error: profileError } = await supabase
          .from('profiles')
          .select('id, full_name, email')
          .in('id', userIds);

        if (profileError) throw profileError;

        const { data: roles, error: roleError } = await supabase
          .from('user_roles')
          .select('user_id, role')
          .in('user_id', userIds);

        if (roleError) throw roleError;

        const users: AssignedUser[] = [];

        assignments.forEach(assignment => {
          const profile = profiles?.find(p => p.id === assignment.user_id);
          const userRole = roles?.find(r => r.user_id === assignment.user_id);

          if (userRole && (userRole.role === 'account_manager' || userRole.role === 'performance_team')) {
            users.push({
              user_id: assignment.user_id,
              role: userRole.role === 'performance_team' ? 'performance_marketer' : 'account_manager',
              profile: profile ? { full_name: profile.full_name, email: profile.email } : undefined,
            });
          }
        });

        setAssignedUsers(users);
      }
    } catch (error) {
      console.error('Error fetching assigned users:', error);
    }
  }, [clientId]);

  // Fetch recurring templates — silently no-ops if the table doesn't exist yet
  const fetchRecurringTemplates = useCallback(async () => {
    if (!clientId) return [];

    try {
      const { data, error } = await (supabase as any)
        .from('recurring_tasks')
        .select('*')
        .eq('client_id', clientId)
        .eq('is_active', true)
        .order('created_at', { ascending: true });

      if (error) return [];  // table may not exist yet — silently skip

      const templates = (data as RecurringTask[]) || [];
      setRecurringTemplates(templates);
      return templates;
    } catch {
      return [];
    }
  }, [clientId]);

  // Fetch tasks for a client (last 30 days + today)
  const fetchTasks = useCallback(async () => {
    if (!clientId) return;

    setLoading(true);
    try {
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      const { data, error } = await supabase
        .from('daily_tasks')
        .select('*')
        .eq('client_id', clientId)
        .gte('task_date', formatDateLocal(thirtyDaysAgo))
        .order('task_date', { ascending: false });

      if (error) throw error;

      setTasks((data as DailyTask[]) || []);
      calculateAnalytics((data as DailyTask[]) || []);
    } catch (error) {
      console.error('Error fetching tasks:', error);
      toast.error('Failed to fetch tasks');
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  // Ensure recurring templates have an instance for today only.
  // Silently no-ops if the migration hasn't been applied yet.
  const instantiateRecurringForToday = useCallback(
    async (templates: RecurringTask[], createdBy: string) => {
      if (!clientId || templates.length === 0) return;

      try {
        const today = formatDateLocal(new Date());
        const templateIds = templates.map(t => t.id);

        const { data: existing } = await (supabase as any)
          .from('daily_tasks')
          .select('recurring_task_id')
          .eq('client_id', clientId)
          .eq('task_date', today)
          .in('recurring_task_id', templateIds);

        const alreadyPresentIds = new Set(
          ((existing as { recurring_task_id: string }[]) ?? []).map(r => r.recurring_task_id),
        );

        const toInsert = templates
          .filter(tmpl => !alreadyPresentIds.has(tmpl.id))
          .map(tmpl => ({
            client_id: tmpl.client_id,
            assigned_user_id: tmpl.assigned_user_id,
            category: tmpl.category,
            task_description: tmpl.task_description,
            task_date: today,
            recurring_task_id: tmpl.id,
            created_by: createdBy,
          }));

        if (toInsert.length === 0) return;

        const { error } = await (supabase as any).from('daily_tasks').insert(toInsert);
        if (error) return;

        await fetchTasks();
      } catch {
        // Migration not yet applied — ignore
      }
    },
    [clientId, fetchTasks],
  );

  // Calculate analytics per department
  const calculateDeptAnalytics = (taskList: DailyTask[], category: string): DepartmentAnalytics => {
    const deptTasks = taskList.filter(t => t.category === category);
    const totalTasks = deptTasks.length;
    const completedTasks = deptTasks.filter(t => t.is_completed).length;
    const carriedForwardTasks = deptTasks.filter(t => t.carried_forward_from !== null).length;

    const originalTasks = deptTasks.filter(t => t.carried_forward_from === null).length;
    const carryForwardRate = originalTasks > 0 ? (carriedForwardTasks / originalTasks) * 100 : 0;
    const completionRate = totalTasks > 0 ? (completedTasks / totalTasks) * 100 : 0;

    return { totalTasks, completedTasks, carriedForwardTasks, carryForwardRate, completionRate };
  };

  const calculateAnalytics = (taskList: DailyTask[]) => {
    const totalTasks = taskList.length;
    const completedTasks = taskList.filter(t => t.is_completed).length;
    const carriedForwardTasks = taskList.filter(t => t.carried_forward_from !== null).length;

    const originalTasks = taskList.filter(t => t.carried_forward_from === null).length;
    const carryForwardRate = originalTasks > 0 ? (carriedForwardTasks / originalTasks) * 100 : 0;
    const completionRate = totalTasks > 0 ? (completedTasks / totalTasks) * 100 : 0;
    const notDeliveringProperly = carryForwardRate > 30;

    setAnalytics({
      totalTasks,
      completedTasks,
      carriedForwardTasks,
      carryForwardRate,
      completionRate,
      notDeliveringProperly,
      byDepartment: {
        account_manager: calculateDeptAnalytics(taskList, 'account_manager'),
        performance_marketer: calculateDeptAnalytics(taskList, 'performance_marketer'),
        other: calculateDeptAnalytics(taskList, 'other'),
      },
    });
  };

  // Add a new task; if isRecurring, also create a template and back-fill today
  const addTask = async (
    category: 'account_manager' | 'performance_marketer' | 'other',
    taskDescription: string,
    taskDate: string,
    assignedUserId: string,
    createdBy: string,
    isRecurring = false,
  ) => {
    if (!clientId) return;

    try {
      let recurringTaskId: string | null = null;

      if (isRecurring) {
        const { data: tmpl, error: tmplError } = await (supabase as any)
          .from('recurring_tasks')
          .insert({
            client_id: clientId,
            assigned_user_id: assignedUserId,
            category,
            task_description: taskDescription,
            created_by: createdBy,
          })
          .select()
          .single();

        if (tmplError) throw tmplError;
        recurringTaskId = (tmpl as RecurringTask).id;
        setRecurringTemplates(prev => [...prev, tmpl as RecurringTask]);
      }

      const { data, error } = await supabase
        .from('daily_tasks')
        .insert({
          client_id: clientId,
          assigned_user_id: assignedUserId,
          category,
          task_description: taskDescription,
          task_date: taskDate,
          created_by: createdBy,
          ...(recurringTaskId ? { recurring_task_id: recurringTaskId } : {}),
        })
        .select()
        .single();

      if (error) throw error;

      setTasks(prev => [data as DailyTask, ...prev]);
      toast.success(isRecurring ? 'Recurring task added — will appear every day' : 'Task added successfully');
      return data;
    } catch (error) {
      console.error('Error adding task:', error);
      toast.error('Failed to add task');
      return null;
    }
  };

  // Toggle task completion
  const toggleTaskCompletion = async (taskId: string, isCompleted: boolean) => {
    try {
      const { error } = await supabase
        .from('daily_tasks')
        .update({
          is_completed: isCompleted,
          completed_at: isCompleted ? new Date().toISOString() : null,
        })
        .eq('id', taskId);

      if (error) throw error;

      const updated = tasks.map(t =>
        t.id === taskId
          ? { ...t, is_completed: isCompleted, completed_at: isCompleted ? new Date().toISOString() : null }
          : t,
      );
      setTasks(updated);
      calculateAnalytics(updated);
      toast.success(isCompleted ? 'Task completed' : 'Task marked incomplete');
    } catch (error) {
      console.error('Error updating task:', error);
      toast.error('Failed to update task');
    }
  };

  // Stop a recurring task template (deactivates it; existing instances remain)
  const stopRecurring = async (recurringTaskId: string) => {
    try {
      const { error } = await (supabase as any)
        .from('recurring_tasks')
        .update({ is_active: false })
        .eq('id', recurringTaskId);

      if (error) throw error;

      setRecurringTemplates(prev => prev.filter(t => t.id !== recurringTaskId));
      toast.success('Task stopped recurring');
    } catch (error) {
      console.error('Error stopping recurring task:', error);
      toast.error('Failed to stop recurring task');
    }
  };

  // Carry forward incomplete tasks to today (department-specific)
  const carryForwardTasks = async (
    fromDate: string,
    createdBy: string,
    category?: 'account_manager' | 'performance_marketer' | 'other',
  ) => {
    if (!clientId) return;

    try {
      let incompleteTasks = tasks.filter(t => t.task_date === fromDate && !t.is_completed);
      if (category) incompleteTasks = incompleteTasks.filter(t => t.category === category);

      if (incompleteTasks.length === 0) {
        toast.info('No incomplete tasks to carry forward');
        return;
      }

      const today = formatDateLocal(new Date());
      const existingCarriedForward = tasks.filter(t => t.task_date === today && t.carried_forward_from !== null);
      const alreadyCarriedIds = new Set(existingCarriedForward.map(t => t.carried_forward_from));

      const tasksToCarry = incompleteTasks.filter(t => !alreadyCarriedIds.has(t.id));
      if (tasksToCarry.length === 0) {
        toast.info('Tasks have already been carried forward');
        return;
      }

      const newTasks = tasksToCarry.map(task => ({
        client_id: clientId,
        assigned_user_id: task.assigned_user_id,
        category: task.category,
        task_description: task.task_description,
        task_date: today,
        carried_forward_from: task.id,
        created_by: createdBy,
      }));

      const { error } = await supabase.from('daily_tasks').insert(newTasks).select();
      if (error) throw error;

      await fetchTasks();
      toast.success(`${tasksToCarry.length} task(s) carried forward to today`);
    } catch (error) {
      console.error('Error carrying forward tasks:', error);
      toast.error('Failed to carry forward tasks');
    }
  };

  // Delete a task. If it belongs to a recurring template, deactivate the template too
  // so it won't be recreated on the next load.
  const deleteTask = async (taskId: string) => {
    try {
      const task = tasks.find(t => t.id === taskId);

      const { error } = await supabase.from('daily_tasks').delete().eq('id', taskId);
      if (error) throw error;

      setTasks(prev => prev.filter(t => t.id !== taskId));

      if (task?.recurring_task_id) {
        await (supabase as any)
          .from('recurring_tasks')
          .update({ is_active: false })
          .eq('id', task.recurring_task_id);
        setRecurringTemplates(prev => prev.filter(t => t.id !== task.recurring_task_id));
      }

      toast.success('Task deleted');
    } catch (error) {
      console.error('Error deleting task:', error);
      toast.error('Failed to delete task');
    }
  };

  useEffect(() => {
    if (clientId) {
      fetchTasks();
      fetchAssignedUsers();
      fetchRecurringTemplates();
    }
  }, [clientId, fetchTasks, fetchAssignedUsers, fetchRecurringTemplates]);

  return {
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
    fetchTasks,
    fetchRecurringTemplates,
    instantiateRecurringForToday,
    formatDateLocal,
  };
};
