import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import type { Ga4DailyRow } from "@/hooks/useGa4Metrics";

const db = supabase as any;

interface SeoDataEntryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientId: string;
  /** Pass an existing row to edit it; omit to add a new day. */
  initial?: Ga4DailyRow | null;
  onSaved: () => void;
}

const today = () => new Date().toISOString().slice(0, 10);

const emptyForm = () => ({
  date: today(),
  sessions: "",
  users: "",
  new_users: "",
  pageviews: "",
  avg_session_duration: "",
  bounce_rate: "",
  organic_sessions: "",
});

type FormState = ReturnType<typeof emptyForm>;

const FIELDS: { key: keyof Omit<FormState, "date">; label: string; step?: string }[] = [
  { key: "sessions", label: "Sessions" },
  { key: "users", label: "Users" },
  { key: "new_users", label: "New Users" },
  { key: "pageviews", label: "Pageviews" },
  { key: "avg_session_duration", label: "Avg. Duration (sec)", step: "0.01" },
  { key: "bounce_rate", label: "Bounce Rate (%)", step: "0.01" },
  { key: "organic_sessions", label: "Organic Sessions" },
];

export const SeoDataEntryDialog = ({
  open,
  onOpenChange,
  clientId,
  initial,
  onSaved,
}: SeoDataEntryDialogProps) => {
  const [form, setForm] = useState<FormState>(emptyForm());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (initial) {
      setForm({
        date: initial.date,
        sessions: String(initial.sessions ?? ""),
        users: String(initial.users ?? ""),
        new_users: String(initial.new_users ?? ""),
        pageviews: String(initial.pageviews ?? ""),
        avg_session_duration: String(initial.avg_session_duration ?? ""),
        bounce_rate: String(initial.bounce_rate ?? ""),
        organic_sessions: String(initial.organic_sessions ?? ""),
      });
    } else {
      setForm(emptyForm());
    }
  }, [open, initial]);

  const set = (key: keyof FormState, value: string) =>
    setForm((f) => ({ ...f, [key]: value }));

  const handleSave = async () => {
    if (!form.date) {
      toast.error("Date is required");
      return;
    }
    setSaving(true);
    try {
      const num = (v: string) => (v === "" ? 0 : Number(v));
      const row = {
        client_id: clientId,
        date: form.date,
        sessions: num(form.sessions),
        users: num(form.users),
        new_users: num(form.new_users),
        pageviews: num(form.pageviews),
        avg_session_duration: num(form.avg_session_duration),
        bounce_rate: num(form.bounce_rate),
        organic_sessions: num(form.organic_sessions),
        synced_at: new Date().toISOString(),
      };
      const { error } = await db
        .from("daily_metrics")
        .upsert(row, { onConflict: "client_id,date" });
      if (error) throw new Error(error.message);
      toast.success(`Saved metrics for ${form.date}`);
      onSaved();
      onOpenChange(false);
    } catch (e: any) {
      toast.error(e.message || "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{initial ? "Edit SEO / GA4 Data" : "Add SEO / GA4 Data"}</DialogTitle>
          <DialogDescription>
            Manually enter Google Analytics metrics for a single day. Re-saving an
            existing date overwrites it.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="seo-date">Date</Label>
            <Input
              id="seo-date"
              type="date"
              value={form.date}
              max={today()}
              disabled={!!initial}
              onChange={(e) => set("date", e.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            {FIELDS.map((f) => (
              <div key={f.key} className="space-y-2">
                <Label htmlFor={`seo-${f.key}`}>{f.label}</Label>
                <Input
                  id={`seo-${f.key}`}
                  type="number"
                  min="0"
                  step={f.step ?? "1"}
                  inputMode="decimal"
                  value={form[f.key]}
                  onChange={(e) => set(f.key, e.target.value)}
                />
              </div>
            ))}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? "Saving..." : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
