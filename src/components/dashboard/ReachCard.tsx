import { useCallback, useEffect, useRef, useState } from "react";
import { Eye, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { supabase } from "@/integrations/supabase/client";
import { deliverySummary, type GoogleDelivery, type MetaDelivery } from "@/utils/reach";

interface ReachCardProps {
  clientId: string;
  hasMeta: boolean;
  hasGoogle: boolean;
  month: number; // 1-based
  year: number;
}

type State =
  | { loading: true }
  | { loading: false; meta: MetaDelivery | null; google: GoogleDelivery | null; error?: string };

const pad = (n: number) => String(n).padStart(2, "0");
const num = (n: number) => new Intl.NumberFormat("en-IN").format(Math.round(n));

export const ReachCard = ({ clientId, hasMeta, hasGoogle, month, year }: ReachCardProps) => {
  const [state, setState] = useState<State>({ loading: true });
  const request = useRef(0);
  const linked = hasMeta || hasGoogle;

  const load = useCallback(async () => {
    const id = ++request.current;
    if (!linked) return;
    const now = new Date();
    const monthEnd = new Date(year, month, 0);
    const end = monthEnd < now ? monthEnd : now;
    if (new Date(year, month - 1, 1) > now) return setState({ loading: false, meta: null, google: null, error: "This month has not started." });
    setState({ loading: true });
    const { data, error } = await supabase.functions.invoke("campaign-report", {
      body: { clientId, startDate: `${year}-${pad(month)}-01`, endDate: `${year}-${pad(month)}-${pad(end.getDate())}` },
    });
    if (id !== request.current) return; // the month or client changed meanwhile
    setState({ loading: false, meta: data?.meta ?? null, google: data?.google ?? null, error: error?.message });
  }, [clientId, linked, month, year]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <section className="glass rounded-3xl p-5 sm:p-6" aria-label="Reach and impressions">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-lg font-semibold">
          <Eye className="h-5 w-5" aria-hidden="true" />
          Reach &amp; impressions
        </h3>
        {linked && (
          <Button variant="outline" size="sm" onClick={load} disabled={state.loading} className="gap-1.5">
            <RefreshCw className={`h-4 w-4 ${state.loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        )}
      </div>
      {!linked ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Add this client&apos;s Meta or Google Ads account in Edit Client to see how many people the ads reached.
        </p>
      ) : state.loading === true ? (
        <div className="flex justify-center py-6">
          <LoadingSpinner text="Reading from the ad platforms..." />
        </div>
      ) : (
        <ReachFigures meta={state.meta} google={state.google} error={state.error} />
      )}
    </section>
  );
};

export function ReachFigures({ meta, google, error }: { meta: MetaDelivery | null; google: GoogleDelivery | null; error?: string }) {
  const s = deliverySummary(meta, google);
  const money = (v: number | null) =>
    v === null ? "—" : new Intl.NumberFormat("en-IN", { style: "currency", currency: meta?.currency || "INR", maximumFractionDigits: 2 }).format(v);
  const problems = [
    error,
    meta?.error && `Meta: ${meta.error}`,
    google?.error && `Google: ${google.error}`,
    meta && !meta.error && !meta.totals && "Meta reach needs the report function to be updated.",
  ].filter(Boolean);

  return (
    <>
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Figure label="Meta reach" value={s.meta ? num(s.meta.reach) : "—"} hint="People, each counted once" />
        <Figure label="Impressions" value={s.impressions !== null ? num(s.impressions) : "—"} hint={`Meta ${s.meta ? num(s.meta.impressions) : "—"} · Google ${s.google ? num(s.google.impressions) : "—"}`} />
        <Figure label="Frequency" value={s.meta && s.meta.reach ? s.meta.frequency.toFixed(2) : "—"} hint="Times each person saw a Meta ad" />
        <Figure label="Meta CPM" value={money(s.meta?.cpm ?? null)} hint="Spend per 1,000 impressions" />
        <Figure label="Google CPM" value={money(s.google?.cpm ?? null)} hint="Spend per 1,000 impressions" />
      </div>
      {problems.length > 0 && <p className="mt-3 text-sm text-destructive">{problems.join(" · ")}</p>}
    </>
  );
}

function Figure({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-2xl border bg-card/70 p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-2xl font-bold tabular-nums">{value}</p>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}
