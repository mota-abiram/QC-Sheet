import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Client } from "@/types/dashboard";
import { suggestPages } from "@/lib/metaPageMatch";

interface MetaPage {
  pageId: string;
  name: string;
  tokenIndex: number;
  instagram: { id: string; username: string } | null;
}

interface Row { pageId: string; checked: boolean; level: "strong" | "possible" | null }

interface TokenDiagnostic {
  tokenIndex: number;
  valid: boolean | null;
  type: string | null;
  scopes: string[];
  expiresAt: number | null;
  identity: { id: string; name: string } | null;
  assignedPages: number | null;
  businesses: Array<{ id: string; name: string; ownedPages: number | null; clientPages: number | null; errors: string[] }>;
  errors: string[];
}

/** Permissions the Page lookup and post counts need. */
const NEEDED_SCOPES = ["pages_show_list", "pages_read_engagement", "instagram_basic", "business_management"];

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clients: Client[];
  /** Called after links were saved so the client list can be reloaded. */
  onSaved: () => void;
}

const NONE = "__none__";

/**
 * Links many clients to their Facebook Page / Instagram account in one go. Pages are matched to
 * clients by name; every suggestion is shown for confirmation and nothing is saved until the
 * person presses the button. Clients that already have a Page or Instagram account are left alone.
 */
export const BulkLinkMetaPagesDialog = ({ open, onOpenChange, clients, onSaved }: Props) => {
  const [pages, setPages] = useState<MetaPage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failures, setFailures] = useState<Array<{ tokenIndex: number; message: string }>>([]);
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [addActivity, setAddActivity] = useState(false);
  const [target, setTarget] = useState("");
  const [saving, setSaving] = useState(false);
  const [diagnostics, setDiagnostics] = useState<TokenDiagnostic[] | null>(null);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagError, setDiagError] = useState<string | null>(null);

  const unlinked = useMemo(
    () => clients.filter((c) => c.isActive && !c.facebookPageId && !c.instagramAccountId)
      .sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [clients],
  );
  const linkedCount = useMemo(() => clients.filter((c) => c.isActive && (c.facebookPageId || c.instagramAccountId)).length, [clients]);

  // Load the Pages every time the dialog opens
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setDiagnostics(null);
    setDiagError(null);
    supabase.functions.invoke("list-meta-pages").then(({ data, error: err }) => {
      if (cancelled) return;
      setLoading(false);
      if (err || !data?.success) {
        setError(err?.message || data?.error || "Failed to load Pages");
        setPages([]);
        return;
      }
      setPages(data.pages || []);
      setFailures(data.failures || []);
    });
    return () => { cancelled = true; };
  }, [open]);

  // Pre-fill the suggestions once Pages are loaded
  useEffect(() => {
    if (!open) return;
    const taken = new Set(clients.map((c) => c.facebookPageId).filter(Boolean) as string[]);
    const free = pages.filter((p) => !taken.has(p.pageId));
    const suggestions = suggestPages(unlinked, free);
    const next: Record<string, Row> = {};
    for (const c of unlinked) {
      const s = suggestions.get(c.id);
      const page = s ? pages.find((p) => p.pageId === s.pageId) : undefined;
      // A client keeps one Meta token for ads and posts; don't suggest a Page from a different one.
      const tokenOk = !page || c.metaTokenIndex === undefined || c.metaTokenIndex === page.tokenIndex;
      next[c.id] = s && tokenOk ? { pageId: s.pageId, checked: s.level === "strong", level: s.level } : { pageId: "", checked: false, level: null };
    }
    setRows(next);
  }, [open, pages, unlinked, clients]);

  const runDiagnostic = async () => {
    setDiagLoading(true);
    setDiagError(null);
    const { data, error: err } = await supabase.functions.invoke("list-meta-pages", { body: { diagnose: true } });
    setDiagLoading(false);
    if (err || !data?.success) {
      setDiagError(err?.message || data?.error || "The check failed");
      return;
    }
    setDiagnostics(data.diagnostics || []);
  };

  const pagesFor = (c: Client) => pages.filter((p) => c.metaTokenIndex === undefined || p.tokenIndex === c.metaTokenIndex);
  const setRow = (id: string, patch: Partial<Row>) => setRows((r) => ({ ...r, [id]: { ...r[id], ...patch } }));

  const chosen = unlinked.filter((c) => rows[c.id]?.checked && rows[c.id]?.pageId);
  const targetNumber = Number(target);
  const targetOk = !addActivity || (Number.isInteger(targetNumber) && targetNumber >= 1);

  const save = async () => {
    setSaving(true);
    let ok = 0;
    const failed: string[] = [];
    const saved: string[] = [];

    for (const c of chosen) {
      const page = pages.find((p) => p.pageId === rows[c.id].pageId);
      if (!page) continue;
      const update: { facebook_page_id: string; instagram_account_id?: string; meta_token_index?: number } = { facebook_page_id: page.pageId };
      if (page.instagram) update.instagram_account_id = page.instagram.id;
      if (c.metaTokenIndex === undefined) update.meta_token_index = page.tokenIndex;
      const { error: err } = await supabase.from("clients").update(update).eq("id", c.id);
      if (err) failed.push(`${c.displayName}: ${err.message}`);
      else { ok++; saved.push(c.id); }
    }

    // Optionally give the linked clients the "Social Media Posts" activity so the Marketing tab shows it.
    let activityNote = "";
    if (addActivity && saved.length > 0) {
      const { data: type } = await supabase.from("activity_types").select("id").eq("name", "social_media_posts").maybeSingle();
      if (!type) {
        activityNote = " The Social Media Posts activity type was not found, so no activity was added.";
      } else {
        const { data: existing } = await supabase.from("client_activity_types").select("client_id").eq("activity_type_id", type.id).in("client_id", saved);
        const have = new Set((existing ?? []).map((r) => r.client_id));
        const toAdd = saved.filter((id) => !have.has(id)).map((id) => ({ client_id: id, activity_type_id: type.id, target_count: targetNumber }));
        if (toAdd.length > 0) {
          const { error: err } = await supabase.from("client_activity_types").insert(toAdd);
          activityNote = err ? ` Linking worked, but adding the activity failed: ${err.message}` : ` Added Social Media Posts (target ${targetNumber}) to ${toAdd.length}.`;
        }
      }
    }

    setSaving(false);
    if (ok > 0) {
      toast.success(`Linked ${ok} client${ok === 1 ? "" : "s"}.${activityNote}`);
      onSaved();
    }
    if (failed.length > 0) {
      toast.error(`${failed.length} failed: ${failed.slice(0, 3).join("; ")}`);
    } else {
      onOpenChange(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Link Meta Pages to clients</DialogTitle>
          <DialogDescription>
            Pages are matched to clients by name. Check each suggestion, fix any that are wrong, then save.
            {linkedCount > 0 && ` ${linkedCount} client${linkedCount === 1 ? " is" : "s are"} already linked and not shown.`}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-2 pr-1">
          {loading && <p className="text-sm text-muted-foreground">Loading Pages from Meta…</p>}
          {error && <p className="text-sm text-destructive">Couldn't load Pages: {error}</p>}
          {!loading && !error && failures.length > 0 && (
            <p className="text-sm text-destructive">Meta refused to list Pages: {failures[0].message.slice(0, 200)}</p>
          )}
          {!loading && !error && failures.length === 0 && pages.length === 0 && (
            <p className="text-sm text-destructive">
              Meta returned no Pages. The Meta system user needs the client Pages assigned in Business Manager
              (Business settings → Users → System users → Add assets).
            </p>
          )}
          {!loading && pages.length === 0 && (
            <div className="space-y-2 rounded-lg border p-3">
              <Button variant="outline" size="sm" onClick={runDiagnostic} disabled={diagLoading}>
                {diagLoading ? "Checking…" : "Check what the Meta token can see"}
              </Button>
              {diagError && <p className="text-sm text-destructive">Check failed: {diagError}</p>}
              {diagnostics?.map((d) => {
                const missing = NEEDED_SCOPES.filter((sc) => !d.scopes.includes(sc));
                return (
                  <div key={d.tokenIndex} className="space-y-1 text-xs">
                    <div className="font-semibold">Token #{d.tokenIndex + 1}</div>
                    <div>
                      {d.valid === false ? <span className="text-destructive">Meta says this token is not valid.</span>
                        : <>Type: {d.type ?? "unknown"}{d.identity ? ` · user "${d.identity.name}" (${d.identity.id})` : ""}</>}
                    </div>
                    <div>Pages assigned to this user: <b>{d.assignedPages ?? "unknown"}</b></div>
                    {d.businesses.map((b) => (
                      <div key={b.id}>
                        Business "{b.name}": owns <b>{b.ownedPages ?? "?"}</b> Pages, has <b>{b.clientPages ?? "?"}</b> shared in
                        {b.errors.length > 0 && <span className="text-destructive"> ({b.errors[0]})</span>}
                      </div>
                    ))}
                    {d.businesses.length === 0 && <div className="text-muted-foreground">No business visible to this token.</div>}
                    <div>
                      Permissions: {d.scopes.length ? d.scopes.join(", ") : "none reported"}
                      {missing.length > 0 && <span className="text-destructive"> · missing: {missing.join(", ")}</span>}
                    </div>
                    {d.errors.map((e, i) => <div key={i} className="text-destructive">{e}</div>)}
                  </div>
                );
              })}
            </div>
          )}

          {!loading && pages.length > 0 && unlinked.length === 0 && (
            <p className="text-sm text-muted-foreground">Every active client is already linked.</p>
          )}

          {!loading && pages.length > 0 && unlinked.map((c) => {
            const row = rows[c.id];
            if (!row) return null;
            const page = pages.find((p) => p.pageId === row.pageId);
            return (
              <div key={c.id} className="grid grid-cols-[auto_1fr_1.2fr_1fr] items-center gap-3 rounded-lg border p-2.5">
                <Checkbox
                  checked={row.checked}
                  disabled={!row.pageId}
                  onCheckedChange={(v) => setRow(c.id, { checked: v === true })}
                  aria-label={`Link ${c.displayName}`}
                />
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium">{c.displayName}</div>
                  {row.level && (
                    <div className={`text-[11px] ${row.level === "strong" ? "text-green-700" : "text-amber-700"}`}>
                      {row.level === "strong" ? "Strong name match" : "Possible match, please check"}
                    </div>
                  )}
                </div>
                <Select
                  value={row.pageId || NONE}
                  onValueChange={(v) => {
                    if (!v) return; // spurious empty value from Radix's native-select resync
                    setRow(c.id, v === NONE ? { pageId: "", checked: false, level: null } : { pageId: v, checked: true, level: null });
                  }}
                >
                  <SelectTrigger><SelectValue placeholder="Select a Page" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}><span className="text-muted-foreground">No Page</span></SelectItem>
                    {pagesFor(c).map((p) => (
                      <SelectItem key={p.pageId} value={p.pageId}>{p.name} ({p.pageId})</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <div className="truncate text-xs text-muted-foreground">
                  {page ? (page.instagram ? `Instagram: @${page.instagram.username}` : "No Instagram connected") : ""}
                </div>
              </div>
            );
          })}
        </div>

        {pages.length > 0 && unlinked.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 border-t pt-3">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={addActivity} onCheckedChange={(v) => setAddActivity(v === true)} />
              Also add the Social Media Posts activity, monthly target
            </label>
            <Input
              className="h-8 w-20"
              inputMode="numeric"
              placeholder="e.g. 8"
              value={target}
              disabled={!addActivity}
              onChange={(e) => setTarget(e.target.value.replace(/\D/g, ""))}
            />
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
          <Button onClick={save} disabled={saving || chosen.length === 0 || !targetOk}>
            {saving ? "Saving…" : `Link ${chosen.length} client${chosen.length === 1 ? "" : "s"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
