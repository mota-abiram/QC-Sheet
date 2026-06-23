import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ClipboardList, CheckCircle2, Clock, AlertCircle } from 'lucide-react';
import { useUserTasks } from '@/hooks/useUserTasks';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';

export const UserTasksWidget = () => {
  const { user } = useAuth();
  const { 
    todaysTasks, 
    pendingTasks, 
    completedTodayTasks, 
    loading, 
    toggleTaskCompletion 
  } = useUserTasks(user?.id || null);

  const handleToggle = async (taskId: string, isCompleted: boolean) => {
    const success = await toggleTaskCompletion(taskId, isCompleted);
    if (success) {
      toast.success(isCompleted ? 'Task completed!' : 'Task marked incomplete');
    } else {
      toast.error('Failed to update task');
    }
  };

  if (!user) return null;

  if (loading) {
    return (
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-lg">
            <ClipboardList className="h-5 w-5" />
            My Tasks Today
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-sm text-muted-foreground animate-pulse">Loading tasks...</div>
        </CardContent>
      </Card>
    );
  }

  if (todaysTasks.length === 0) {
    return (
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-lg">
            <ClipboardList className="h-5 w-5" />
            My Tasks Today
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-sm text-muted-foreground flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-primary" />
            No tasks assigned for today
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-lg">
            <ClipboardList className="h-5 w-5" />
            My Tasks Today
          </CardTitle>
          <div className="flex items-center gap-2">
            {pendingTasks.length > 0 && (
              <Badge variant="destructive" className="flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {pendingTasks.length} pending
              </Badge>
            )}
            {completedTodayTasks.length > 0 && (
              <Badge variant="secondary" className="flex items-center gap-1">
                <CheckCircle2 className="h-3 w-3" />
                {completedTodayTasks.length} done
              </Badge>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <ScrollArea className="h-[200px] pr-2">
          <div className="space-y-2">
            {/* Show pending tasks first */}
            {pendingTasks.map(task => (
              <div
                key={task.id}
                className="flex items-start gap-3 p-2 rounded-lg border bg-background hover:border-primary/50 transition-colors"
              >
                <Checkbox
                  checked={false}
                  onCheckedChange={() => handleToggle(task.id, true)}
                  className="mt-0.5"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-sm">{task.task_description}</p>
                  <div className="flex items-center gap-2 mt-1">
                    <Badge variant="outline" className="text-xs">
                      {task.client_name}
                    </Badge>
                    {task.carried_forward_from && (
                      <Badge variant="destructive" className="text-xs flex items-center gap-1">
                        <AlertCircle className="h-3 w-3" />
                        Carried Forward
                      </Badge>
                    )}
                  </div>
                </div>
              </div>
            ))}
            
            {/* Completed tasks */}
            {completedTodayTasks.map(task => (
              <div
                key={task.id}
                className="flex items-start gap-3 p-2 rounded-lg border bg-muted/50 border-muted"
              >
                <Checkbox
                  checked={true}
                  onCheckedChange={() => handleToggle(task.id, false)}
                  className="mt-0.5"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-sm line-through text-muted-foreground">
                    {task.task_description}
                  </p>
                  <Badge variant="outline" className="text-xs mt-1">
                    {task.client_name}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        </ScrollArea>
      </CardContent>
    </Card>
  );
};
