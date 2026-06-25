import { useState } from 'react';
import { Repeat2, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

interface CellTaskInputProps {
  placeholder?: string;
  onSubmit: (text: string, isRecurring: boolean) => void;
}

// Compact task-description input used inside a calendar date cell.
// Supports a recurring toggle; no @mention (assignee is set separately in AssigneePicker).
export const CellTaskInput = ({ placeholder = 'Add task…', onSubmit }: CellTaskInputProps) => {
  const [value, setValue] = useState('');
  const [isRecurring, setIsRecurring] = useState(false);

  const submit = () => {
    const text = value.trim();
    if (!text) return;
    onSubmit(text, isRecurring);
    setValue('');
    setIsRecurring(false);
  };

  return (
    <div>
      <div className="relative flex items-center">
        <input
          value={value}
          onChange={e => setValue(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } }}
          placeholder={placeholder}
          className="w-full rounded border border-slate-200 bg-white px-2 py-1 pr-7 text-[11px] outline-none placeholder:text-slate-400 focus:border-blue-400 focus:ring-0 dark:border-border dark:bg-background dark:placeholder:text-muted-foreground dark:focus:border-primary"
        />
        <button
          type="button"
          title={isRecurring ? 'Recurring daily — click to toggle off' : 'Make recurring daily'}
          onClick={() => setIsRecurring(r => !r)}
          className={`absolute right-1.5 rounded p-0.5 transition-colors ${
            isRecurring
              ? 'text-blue-600 dark:text-blue-400'
              : 'text-slate-300 hover:text-slate-500 dark:text-muted-foreground/40 dark:hover:text-muted-foreground'
          }`}
        >
          <Repeat2 className="h-3 w-3" />
        </button>
      </div>
      {isRecurring && (
        <Badge variant="secondary" className="mt-1 gap-1 text-[10px] bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:border-blue-500/30">
          <Repeat2 className="h-2.5 w-2.5" />
          Recurring daily
          <button type="button" onClick={() => setIsRecurring(false)} className="ml-0.5">
            <X className="h-2.5 w-2.5" />
          </button>
        </Badge>
      )}
    </div>
  );
};
