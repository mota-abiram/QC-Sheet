import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { DailyTask } from './useDailyTasks';

// Format date to local YYYY-MM-DD
const formatDateLocal = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

interface TaskWithClient extends DailyTask {
  client_name?: string;
}

export const useUserTasks = (userId: string | null) => {
  const [tasks, setTasks] = useState<TaskWithClient[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchUserTasks = useCallback(async () => {
    if (!userId) return;

    setLoading(true);
    try {
      const today = new Date();
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

      // Fetch tasks assigned to this user
      const { data: tasksData, error: tasksError } = await supabase
        .from('daily_tasks')
        .select('*')
        .eq('assigned_user_id', userId)
        .gte('task_date', formatDateLocal(sevenDaysAgo))
        .order('task_date', { ascending: false });

      if (tasksError) throw tasksError;

      if (tasksData && tasksData.length > 0) {
        // Get unique client IDs
        const clientIds = [...new Set(tasksData.map(t => t.client_id))];

        // Fetch client names
        const { data: clientsData } = await supabase
          .from('clients')
          .select('id, display_name')
          .in('id', clientIds);

        const clientMap = new Map(clientsData?.map(c => [c.id, c.display_name]) || []);

        const tasksWithClients: TaskWithClient[] = tasksData.map(task => ({
          ...task,
          client_name: clientMap.get(task.client_id) || 'Unknown Client',
        })) as TaskWithClient[];

        setTasks(tasksWithClients);
      } else {
        setTasks([]);
      }
    } catch (error) {
      console.error('Error fetching user tasks:', error);
    } finally {
      setLoading(false);
    }
  }, [userId]);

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

      setTasks(prev =>
        prev.map(t =>
          t.id === taskId
            ? { ...t, is_completed: isCompleted, completed_at: isCompleted ? new Date().toISOString() : null }
            : t
        )
      );

      return true;
    } catch (error) {
      console.error('Error updating task:', error);
      return false;
    }
  };

  useEffect(() => {
    if (userId) {
      fetchUserTasks();
    }
  }, [userId, fetchUserTasks]);

  // Group tasks by date
  const todaysTasks = tasks.filter(t => t.task_date === formatDateLocal(new Date()));
  const pendingTasks = todaysTasks.filter(t => !t.is_completed);
  const completedTodayTasks = todaysTasks.filter(t => t.is_completed);

  return {
    tasks,
    todaysTasks,
    pendingTasks,
    completedTodayTasks,
    loading,
    toggleTaskCompletion,
    fetchUserTasks,
    formatDateLocal,
  };
};
