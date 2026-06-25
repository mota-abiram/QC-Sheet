import { useState, useRef, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Mail, X, Repeat2 } from 'lucide-react';

export interface Employee {
  id: string;
  full_name: string | null;
  email: string;
  role?: string;
}

interface TaskMentionInputProps {
  employees: Employee[];
  placeholder?: string;
  disabled?: boolean;
  /** Called on Enter. assignee is the @mentioned employee; isRecurring if toggled. */
  onSubmit: (text: string, assignee: Employee | null, isRecurring: boolean) => void;
}

// Task input that supports "@name" mentions to pick an assignee from the
// employee list. The chosen assignee is surfaced as a chip and passed to onSubmit.
export const TaskMentionInput = ({
  employees,
  placeholder,
  disabled,
  onSubmit,
}: TaskMentionInputProps) => {
  const [value, setValue] = useState('');
  const [assignee, setAssignee] = useState<Employee | null>(null);
  const [isRecurring, setIsRecurring] = useState(false);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [dropdownRect, setDropdownRect] = useState<{
    left: number;
    top: number;
    width: number;
    maxHeight: number;
  } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const matches = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    return employees
      .filter(e => (e.full_name || e.email).toLowerCase().includes(q))
      .slice(0, 6);
  }, [mentionQuery, employees]);

  const handleChange = (text: string) => {
    setValue(text);
    // Detect a trailing "@token" (letters/spaces) the user is typing.
    const m = text.match(/@([\p{L}\p{N}.\s]*)$/u);
    setMentionQuery(m ? m[1] : null);
  };

  const pickAssignee = (emp: Employee) => {
    setAssignee(emp);
    // Replace the trailing "@query" with "@Name ".
    const name = emp.full_name || emp.email;
    setValue(prev => prev.replace(/@([\p{L}\p{N}.\s]*)$/u, `@${name} `));
    setMentionQuery(null);
    inputRef.current?.focus();
  };

  const resolveAssignee = (): Employee | null => {
    if (assignee) return assignee;
    // Best-effort: match any "@name" present in the text to an employee.
    const m = value.match(/@([\p{L}\p{N}.\s]+)/u);
    if (!m) return null;
    const typed = m[1].trim().toLowerCase();
    return (
      employees.find(e => (e.full_name || '').toLowerCase() === typed) ||
      employees.find(e => (e.full_name || e.email).toLowerCase().startsWith(typed)) ||
      null
    );
  };

  const submit = () => {
    const text = value.trim();
    if (!text) return;
    onSubmit(text, resolveAssignee(), isRecurring);
    setValue('');
    setAssignee(null);
    setIsRecurring(false);
    setMentionQuery(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      // If the mention dropdown is open with matches, pick the first.
      if (mentionQuery !== null && matches.length > 0) {
        pickAssignee(matches[0]);
        return;
      }
      submit();
    } else if (e.key === 'Escape') {
      setMentionQuery(null);
    }
  };

  useEffect(() => {
    if (mentionQuery === null || matches.length === 0) {
      setDropdownRect(null);
      return;
    }

    const updatePosition = () => {
      const input = inputRef.current;
      if (!input) return;

      const rect = input.getBoundingClientRect();
      const gap = 4;
      const desiredHeight = 224;
      const spaceBelow = window.innerHeight - rect.bottom - gap;
      const spaceAbove = rect.top - gap;
      const openAbove = spaceBelow < 140 && spaceAbove > spaceBelow;
      const maxHeight = Math.max(96, Math.min(desiredHeight, openAbove ? spaceAbove : spaceBelow));

      setDropdownRect({
        left: rect.left,
        top: openAbove ? rect.top - maxHeight - gap : rect.bottom + gap,
        width: rect.width,
        maxHeight,
      });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [mentionQuery, matches.length]);

  return (
    <div className="relative">
      <div className="relative flex items-center">
        <Input
          ref={inputRef}
          placeholder={placeholder}
          value={value}
          disabled={disabled}
          onChange={e => handleChange(e.target.value)}
          onKeyDown={handleKeyDown}
          className="bg-background pr-8"
        />
        <button
          type="button"
          title={isRecurring ? 'Recurring daily — click to toggle off' : 'Make recurring daily'}
          onClick={() => setIsRecurring(r => !r)}
          className={`absolute right-2 rounded p-0.5 transition-colors ${
            isRecurring
              ? 'text-blue-600 dark:text-blue-400'
              : 'text-slate-300 hover:text-slate-500 dark:text-muted-foreground/40 dark:hover:text-muted-foreground'
          }`}
        >
          <Repeat2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Mention dropdown */}
      {mentionQuery !== null && matches.length > 0 && dropdownRect && createPortal(
        <div
          className="fixed z-[9999] overflow-y-auto rounded-md border bg-popover text-popover-foreground shadow-xl"
          style={{
            left: dropdownRect.left,
            top: dropdownRect.top,
            width: dropdownRect.width,
            maxHeight: dropdownRect.maxHeight,
          }}
        >
          {matches.map(emp => (
            <button
              key={emp.id}
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => pickAssignee(emp)}
              className="flex w-full flex-col items-start px-3 py-1.5 text-left hover:bg-muted"
            >
              <span className="text-sm font-medium">{emp.full_name || 'No name'}</span>
              <span className="text-[11px] text-muted-foreground">{emp.email}</span>
            </button>
          ))}
        </div>,
        document.body,
      )}

      {/* Chips row */}
      {(assignee || isRecurring) && (
        <div className="mt-1 flex flex-wrap gap-1">
          {isRecurring && (
            <Badge variant="secondary" className="gap-1 text-[11px] bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:border-blue-500/30">
              <Repeat2 className="h-3 w-3" />
              Recurring daily
              <button type="button" onClick={() => setIsRecurring(false)} className="ml-0.5">
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
          {assignee && (
            <Badge variant="secondary" className="gap-1 text-[11px]">
              <Mail className="h-3 w-3" />
              Emails {assignee.full_name || assignee.email}
              <button type="button" onClick={() => setAssignee(null)} className="ml-0.5">
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
        </div>
      )}
    </div>
  );
};
