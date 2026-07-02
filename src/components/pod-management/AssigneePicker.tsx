import { useState, useRef, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { Employee } from './TaskMentionInput';

interface AssigneePickerProps {
  employees: Employee[];
  value: Employee[];
  onChange: (emps: Employee[]) => void;
  max?: number;
}

const AVATAR_COLORS = [
  'bg-indigo-500', 'bg-emerald-500', 'bg-violet-500', 'bg-rose-500',
  'bg-amber-500', 'bg-cyan-500', 'bg-pink-500', 'bg-teal-500',
];

function getColor(id: string) {
  let n = 0;
  for (let i = 0; i < id.length; i++) n += id.charCodeAt(i);
  return AVATAR_COLORS[n % AVATAR_COLORS.length];
}

function initials(emp: Employee) {
  const name = emp.full_name || emp.email;
  return name.split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 2);
}

export const AssigneePicker = ({ employees, value, onChange, max }: AssigneePickerProps) => {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [dropdownRect, setDropdownRect] = useState<{
    left: number; top: number; width: number; maxHeight: number;
  } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedIds = useMemo(() => new Set(value.map(e => e.id)), [value]);

  const matches = useMemo(() => {
    if (!open) return [];
    const base = employees.filter(e => !selectedIds.has(e.id));
    if (query === '') return base;
    return base.filter(e =>
      (e.full_name || e.email).toLowerCase().includes(query.toLowerCase()),
    );
  }, [open, query, employees, selectedIds]);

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
    if (max === 1) {
      onChange([emp]);
      setOpen(false);
    } else {
      onChange([...value, emp]);
    }
    setQuery('');
  };

  const remove = (id: string) => onChange(value.filter(e => e.id !== id));
  const canAdd = !max || value.length < max;

  return (
    <div className="flex flex-col gap-1.5">
      {value.map(emp => (
        <div
          key={emp.id}
          className="flex items-center justify-between bg-white border border-slate-200 rounded-lg px-3 py-1.5 shadow-sm dark:border-border dark:bg-background"
        >
          <div className="flex items-center gap-2 min-w-0">
            <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] text-white font-bold shrink-0 ${getColor(emp.id)}`}>
              {initials(emp)}
            </div>
            <span className="text-xs font-medium truncate text-slate-700 dark:text-foreground">{emp.full_name || emp.email}</span>
          </div>
          <button
            type="button"
            onClick={() => remove(emp.id)}
            className="ml-2 shrink-0 text-slate-400 hover:text-red-500 transition-colors"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}

      {canAdd && (
        <div className="relative">
          <div className="flex items-center gap-1.5 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-1.5 text-xs dark:border-border dark:bg-muted">
            <svg className="w-3.5 h-3.5 text-slate-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path d="M12 4v16m8-8H4" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
            </svg>
            <input
              ref={inputRef}
              value={query}
              onChange={e => { setQuery(e.target.value); setOpen(true); }}
              onFocus={() => setOpen(true)}
              onBlur={() => setTimeout(() => setOpen(false), 150)}
              placeholder="@assign"
              className="w-full bg-transparent outline-none placeholder:text-slate-400 text-slate-600 dark:text-muted-foreground dark:placeholder:text-muted-foreground"
            />
          </div>

          {open && matches.length > 0 && dropdownRect && createPortal(
            <div
              className="fixed z-[9999] overflow-y-auto rounded-md border bg-popover text-popover-foreground shadow-xl"
              style={{ left: dropdownRect.left, top: dropdownRect.top, width: Math.max(dropdownRect.width, 200), maxHeight: dropdownRect.maxHeight }}
            >
              {matches.map(emp => (
                <button
                  key={emp.id}
                  type="button"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => pick(emp)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-muted"
                >
                  <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] text-white font-bold shrink-0 ${getColor(emp.id)}`}>
                    {initials(emp)}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{emp.full_name || 'No name'}</div>
                    <div className="text-[11px] text-muted-foreground truncate">{emp.email}</div>
                  </div>
                </button>
              ))}
            </div>,
            document.body,
          )}
        </div>
      )}
    </div>
  );
};
