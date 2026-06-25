import { useState, useRef, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Badge } from '@/components/ui/badge';
import { UserCircle2, X } from 'lucide-react';
import { Employee } from './TaskMentionInput';

interface AssigneePickerProps {
  employees: Employee[];
  value: Employee | null;
  onChange: (emp: Employee | null) => void;
}

// Compact @mention picker used in the category left column to pick an assignee.
// Does not submit a task — purely manages the selected employee.
export const AssigneePicker = ({ employees, value, onChange }: AssigneePickerProps) => {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [dropdownRect, setDropdownRect] = useState<{
    left: number; top: number; width: number; maxHeight: number;
  } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const matches = useMemo(() => {
    if (!open) return [];
    if (query === '') return employees;
    return employees.filter(e =>
      (e.full_name || e.email).toLowerCase().includes(query.toLowerCase()),
    );
  }, [open, query, employees]);

  useEffect(() => {
    if (!open || matches.length === 0) { setDropdownRect(null); return; }
    const update = () => {
      const el = inputRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const gap = 4;
      const desiredH = 320;
      const spaceBelow = window.innerHeight - r.bottom - gap;
      const spaceAbove = r.top - gap;
      const above = spaceBelow < 100 && spaceAbove > spaceBelow;
      const maxHeight = Math.max(80, Math.min(desiredH, above ? spaceAbove : spaceBelow));
      setDropdownRect({ left: r.left, top: above ? r.top - maxHeight - gap : r.bottom + gap, width: r.width, maxHeight });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => { window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true); };
  }, [open, matches.length]);

  const pick = (emp: Employee) => {
    onChange(emp);
    setOpen(false);
    setQuery('');
  };

  if (value) {
    return (
      <Badge variant="secondary" className="gap-1 text-[11px] cursor-pointer w-full justify-between" onClick={() => { onChange(null); setQuery(''); }}>
        <span className="flex items-center gap-1 min-w-0">
          <UserCircle2 className="h-3 w-3 shrink-0" />
          <span className="truncate">{value.full_name || value.email}</span>
        </span>
        <X className="h-3 w-3 shrink-0" />
      </Badge>
    );
  }

  return (
    <div className="relative">
      <div className="flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-border dark:bg-background">
        <UserCircle2 className="h-3 w-3 shrink-0 text-slate-400 dark:text-muted-foreground" />
        <input
          ref={inputRef}
          value={query}
          onChange={e => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="@assign"
          className="w-full bg-transparent outline-none placeholder:text-slate-400 dark:placeholder:text-muted-foreground"
        />
      </div>

      {open && matches.length > 0 && dropdownRect && createPortal(
        <div
          className="fixed z-[9999] overflow-y-auto rounded-md border bg-popover text-popover-foreground shadow-xl"
          style={{ left: dropdownRect.left, top: dropdownRect.top, width: Math.max(dropdownRect.width, 180), maxHeight: dropdownRect.maxHeight }}
        >
          {matches.map(emp => (
            <button
              key={emp.id}
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => pick(emp)}
              className="flex w-full flex-col items-start px-3 py-1.5 text-left hover:bg-muted"
            >
              <span className="text-sm font-medium">{emp.full_name || 'No name'}</span>
              <span className="text-[11px] text-muted-foreground">{emp.email}</span>
            </button>
          ))}
        </div>,
        document.body,
      )}
    </div>
  );
};
