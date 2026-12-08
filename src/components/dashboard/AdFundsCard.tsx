import { useQuery } from "@tanstack/react-query";
import { ExternalLink, RefreshCw, Wallet } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Client, DailyPerformance } from "@/types/dashboard";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { LOW_FUNDS_DAYS } from "@/hooks/useFundsRunway";
import { budgetTrackerClientUrl } from "@/components/dashboard/ClientHeader";
import { formatCurrency } from "@/utils/calculations";
import { cn } from "@/lib/utils";

type Platform = "google" | "meta";

interface PlatformFundsDetail {
  postpaid: boolean;
  daysRemaining: number | null;
  availableFunds: number | null;
  dailyBudget: number | null;
  todaySpend: number | null;
  monthlySpend: number | null;
  updatedAt: string | null;
}

interface ClientFundsResponse {
  matched: boolean;
  platforms: Partial<Record<Platform, PlatformFundsDetail>>;
  payments: {
    date: string;
    platform: Platform;
    method?: string | null;
    amount: number | null;
    /** "detected" = inferred by SpendFlow from a jump in the daily balance. */
    source?: "recorded" | "detected";
  }[];
}

export const AD_FUNDS_SECTION_ID = "client-funds";

const PLATFORM_LABEL: Record<Platform, string> = { google: "Google Ads", meta: "Meta Ads" };
const PLATFORM_DOT: Record<Platform, string> = { google: "bg-[hsl(217_89%_61%)]", meta: "bg-[hsl(262_60%_58%)]" };

const money = (v: number | null) => (v === null ? "—" : formatCurrency(v));

const formatDate = (iso: string) => {
  // "YYYY-MM-DD" parsed by hand so the timezone can't shift the day.
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};

type Payment = ClientFundsResponse["payments"][number];

const DetectedTag = () => (
  <span
    className="ml-1.5 rounded bg-foreground/5 px-1 py-px text-[10px] font-medium text-muted-foreground"
    title="Not entered in SpendFlow: worked out from a jump in the account's daily balance"
  >
    auto-detected
  </span>
);

/** Newest first; ISO dates sort as strings. */
const byNewest = (a: Payment, b: Payment) => (b.date || "").localeCompare(a.date || "");

// A top-up's recorded amount is the actual credit added to the ad account
// (excl. GST). Ad platforms in India charge 18% GST on top of it, so the client
// pays credit + 18%. Spend reported by the Google Ads / Meta APIs is excl. GST.
const GST_RATE = 0.18;
const addGst = (credit: number) => {
  const gst = Math.round(credit * GST_RATE);
  return { gst, total: Math.round(credit) + gst };
};

const Stat = ({ label, value, fromQc }: { label: string; value: string; fromQc?: boolean }) => (
  <div className="min-w-0">
    <div className="text-[11px] text-muted-foreground">{label}</div>
    <div className="truncate text-sm font-semibold tabular-nums" title={fromQc ? "From QC Sheet data" : undefined}>
      {value}
      {fromQc && <sup className="ml-0.5 text-[9px] font-semibold text-primary">QC</sup>}
    </div>
  </div>
);

/** This month's spend from QC Sheet's own daily data, used where SpendFlow has none. */
export interface QcSpendSource {
  rows: DailyPerformance[];
  googleBudget: number;
  metaBudget: number;
  month: number;
  year: number;
}

interface QcSpend {
  dailyBudget: number | null;
  today: number | null;
  month: number | null;
  /** Average spend per day that had spend, for runway. */
  burn: number | null;
}

const qcSpendFor = (platform: Platform, src?: QcSpendSource): QcSpend | null => {
  if (!src) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  const now = new Date();
  const todayIso = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const prefix = `${src.year}-${pad(src.month)}-`;
  const spendOf = (r: DailyPerformance) => (platform === "google" ? r.googleSpend : r.metaSpend) || 0;
  const rows = src.rows.filter((r) => r.date.startsWith(prefix));
  const month = rows.reduce((t, r) => t + spendOf(r), 0);
  const spendDays = rows.filter((r) => spendOf(r) > 0 && r.date !== todayIso).length;
  const pastSpend = rows.filter((r) => r.date !== todayIso).reduce((t, r) => t + spendOf(r), 0);
  const budget = platform === "google" ? src.googleBudget : src.metaBudget;
  const daysInMonth = new Date(src.year, src.month, 0).getDate();
  const dailyBudget = budget > 0 ? budget / daysInMonth : null;
  return {
    dailyBudget,
    today: rows.find((r) => r.date === todayIso) ? spendOf(rows.find((r) => r.date === todayIso)!) : null,
    month: month > 0 ? month : null,
    burn: spendDays > 0 ? pastSpend / spendDays : dailyBudget,
  };
};

/** Compact platform balance: name + runway, available funds, then 3 spend stats. */
const FundsRow = ({
  platform,
  funds,
  qc,
  lastTopUp,
}: {
  platform: Platform;
  funds: PlatformFundsDetail;
  qc: QcSpend | null;
  lastTopUp: Payment | null;
}) => {
  const label = PLATFORM_LABEL[platform];

  // SpendFlow first; where its sync has nothing (0 or missing), fall back to QC Sheet.
  const pick = (sf: number | null, fallback: number | null | undefined) =>
    (sf ?? 0) > 0 || fallback === null || fallback === undefined || fallback <= 0
      ? { value: sf, fromQc: false }
      : { value: fallback, fromQc: true };
  const dailyBudget = pick(funds.dailyBudget, qc?.dailyBudget);
  const today = pick(funds.todaySpend, qc?.today);
  const month = pick(funds.monthlySpend, qc?.month);

  let days = funds.daysRemaining;
  let daysFromQc = false;
  if (!funds.postpaid && days === null && funds.availableFunds !== null && qc?.burn && qc.burn > 0) {
    days = Math.round((funds.availableFunds / qc.burn) * 10) / 10;
    daysFromQc = true;
  }

  const low = !funds.postpaid && days !== null && days < LOW_FUNDS_DAYS;
  const status = funds.postpaid
    ? "Postpaid"
    : days === null
      ? "Not spending · runway unknown"
      : `${daysFromQc ? "≈ " : ""}${days} days left${low ? " · top up" : ""}`;
  const anyQc = dailyBudget.fromQc || today.fromQc || month.fromQc || daysFromQc;

  return (
    <div className={cn("rounded-2xl border bg-card px-4 py-3", low && "border-destructive/50 bg-destructive/5")}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <span aria-hidden="true" className={cn("h-2 w-2 rounded-full", PLATFORM_DOT[platform])} />
          {label}
        </span>
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-[11px] font-semibold",
            low ? "bg-destructive/10 text-destructive" : "bg-foreground/5 text-muted-foreground",
          )}
        >
          {status}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div>
          <div className="font-display text-2xl font-bold leading-none tabular-nums">
            {funds.postpaid ? "Billed after spend" : money(funds.availableFunds)}
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">{funds.postpaid ? "Postpaid account" : "Available funds"}</div>
          {!funds.postpaid && (
            <div className="mt-1.5 text-xs">
              <span className="text-muted-foreground">Last funds added </span>
              {lastTopUp ? (
                <span className="font-semibold tabular-nums">
                  {formatDate(lastTopUp.date)}
                  {lastTopUp.amount !== null && (
                    <span className="font-normal text-muted-foreground">
                      {" · "}
                      {lastTopUp.source === "detected" ? "≈ " : ""}
                      {formatCurrency(lastTopUp.amount)} + GST
                    </span>
                  )}
                  {lastTopUp.source === "detected" && <DetectedTag />}
                </span>
              ) : (
                <span className="text-muted-foreground">— none recorded</span>
              )}
            </div>
          )}
        </div>
        <div className="grid min-w-[260px] flex-1 grid-cols-3 gap-3 text-right sm:max-w-[340px]">
          <Stat label="Daily budget" value={money(dailyBudget.value)} fromQc={dailyBudget.fromQc} />
          <Stat label="Spent today" value={money(today.value)} fromQc={today.fromQc} />
          <Stat label="This month" value={money(month.value)} fromQc={month.fromQc} />
        </div>
      </div>
      {(funds.updatedAt || anyQc) && (
        <div className="mt-2 flex flex-wrap justify-between gap-2 text-[11px] text-muted-foreground">
          {funds.updatedAt && (
            <span>Synced {new Date(funds.updatedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span>
          )}
          {anyQc && (
            <span>
              <sup className="text-[9px] font-semibold text-primary">QC</sup> SpendFlow has no spend data; shown from QC Sheet
            </span>
          )}
        </div>
      )}
    </div>
  );
};

const TOP_UPS_SHOWN = 4;


/** Compact top-ups table: date + platform/method share one cell to save width. */
const TopUpsTable = ({ payments }: { payments: ClientFundsResponse["payments"] }) => {
  const rows = [...payments]
    .sort(byNewest)
    .slice(0, TOP_UPS_SHOWN)
    .map((p) => ({ ...p, ...(p.amount !== null ? addGst(p.amount) : { gst: null, total: null }) }));
  const sum = (k: "amount" | "gst" | "total") => rows.reduce((t, r) => t + (r[k] ?? 0), 0);

  if (rows.length === 0) {
    return (
      <div className="flex min-w-0 flex-col">
        <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Recent top-ups</h3>
        <div className="flex flex-1 items-center justify-center rounded-2xl border border-dashed bg-card/60 px-4 py-6 text-center text-sm text-muted-foreground">
          No top-ups recorded in SpendFlow for this client yet.
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Recent top-ups</h3>
        <span className="text-[11px] text-muted-foreground">
          {payments.length > TOP_UPS_SHOWN ? `Latest ${TOP_UPS_SHOWN} of ${payments.length}` : "Credit excl. GST + 18% GST"}
        </span>
      </div>
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[420px] text-[13px] tabular-nums">
          <thead>
            <tr className="border-b bg-foreground/[0.03] text-[10px] uppercase tracking-wider text-muted-foreground">
              <th scope="col" className="px-3 py-2 text-left font-semibold">Date</th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">Ad credit</th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">GST 18%</th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">Total paid</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className={cn("transition-colors hover:bg-foreground/[0.025]", i > 0 && "border-t")}>
                <td className="px-3 py-2 align-middle">
                  <div className="whitespace-nowrap font-medium">{formatDate(r.date)}</div>
                  <div className="flex items-center gap-1.5 whitespace-nowrap text-[11px] text-muted-foreground">
                    <span aria-hidden="true" className={cn("h-1.5 w-1.5 rounded-full", PLATFORM_DOT[r.platform])} />
                    {PLATFORM_LABEL[r.platform]}
                    {r.method ? ` · ${r.method}` : ""}
                    {r.source === "detected" && <DetectedTag />}
                  </div>
                </td>
                <td className="px-3 py-2 text-right align-middle font-semibold">
                  {r.source === "detected" && r.amount !== null ? "≈ " : ""}
                  {money(r.amount)}
                </td>
                <td className="px-3 py-2 text-right align-middle text-muted-foreground">{money(r.gst)}</td>
                <td className="px-3 py-2 text-right align-middle font-semibold">{money(r.total)}</td>
              </tr>
            ))}
          </tbody>
          {rows.length > 1 && (
            <tfoot>
              <tr className="border-t-2 bg-foreground/[0.03] font-semibold">
                <th scope="row" className="px-3 py-2 text-left text-[10px] uppercase tracking-wider text-muted-foreground">Total</th>
                <td className="px-3 py-2 text-right">{formatCurrency(sum("amount"))}</td>
                <td className="px-3 py-2 text-right text-muted-foreground">{formatCurrency(sum("gst"))}</td>
                <td className="px-3 py-2 text-right">{formatCurrency(sum("total"))}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
};

/**
 * Shown when SpendFlow can't find the client. SpendFlow matches on the Google
 * Ads customer ID, then the Meta ad account ID, then the client name, so say
 * which of those this client is missing.
 */
const NoMatch = ({ client }: { client: Client }) => {
  const checks = [
    { label: "Google Ads customer ID", value: client.googleAdsCustomerId },
    { label: "Meta ad account ID", value: client.metaAdAccountId },
  ];
  const missing = checks.filter((c) => !c.value);
  return (
    <div className="rounded-2xl border border-dashed border-warning/50 bg-warning/5 px-4 py-3 text-sm">
      <p className="font-semibold">No SpendFlow match for this client, so its balance can't be shown.</p>
      <ul className="mt-1.5 space-y-0.5 text-muted-foreground">
        {checks.map((c) => (
          <li key={c.label}>
            {c.label}: {c.value ? <span className="font-medium text-foreground">{c.value}</span> : <span className="font-medium text-warning">not set</span>}
          </li>
        ))}
        <li>
          Names tried: <span className="font-medium text-foreground">{[...new Set([client.spendflowName, client.name, client.displayName].filter(Boolean))].join(" / ")}</span>
        </li>
      </ul>
      <p className="mt-1.5 text-muted-foreground">
        {missing.length > 0
          ? `In Edit Client, set "SpendFlow client name" to this client's name in SpendFlow (or add its ad account IDs).`
          : "These IDs aren't in SpendFlow. Add the client in SpendFlow with the same ad account IDs."}
      </p>
    </div>
  );
};

export const AdFundsCard = ({ client, qcSpend }: { client: Client; qcSpend?: QcSpendSource }) => {
  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ["client-funds", client.id, client.spendflowName],
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke<ClientFundsResponse>("client-funds", {
        body: { clientId: client.id },
      });
      if (error) throw error;
      return data;
    },
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  const platforms = data?.matched ? (["google", "meta"] as const).filter((p) => data.platforms[p]) : [];
  const hasTopUps = (data?.payments?.length ?? 0) > 0;

  return (
    <section id={AD_FUNDS_SECTION_ID} className="glass scroll-mt-4 rounded-3xl p-4 sm:p-5" aria-label="Ad funds">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <Wallet className="h-4 w-4" /> Ad funds
          </h2>
          <span className="text-xs text-muted-foreground">All spend and credit excl. GST</span>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={cn("h-4 w-4", isFetching && "animate-spin")} /> Refresh
          </Button>
          <Button variant="ghost" size="sm" asChild>
            <a href={budgetTrackerClientUrl(client, "google")} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="h-4 w-4" /> SpendFlow
            </a>
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-2" role="status" aria-label="Loading funds">
          <Skeleton className="h-14 rounded-2xl" />
        </div>
      ) : isError || !data ? (
        <p className="text-sm text-muted-foreground">Couldn't load funds from SpendFlow. Try Refresh.</p>
      ) : !data.matched ? (
        <NoMatch client={client} />
      ) : platforms.length === 0 ? (
        <p className="rounded-2xl border border-dashed bg-card/60 px-4 py-3 text-sm text-muted-foreground">
          SpendFlow found this client but has no synced balance yet. Open it in SpendFlow and run a sync.
        </p>
      ) : (
        // With top-ups: balances left, table right. Without: no empty panel
        // (each card already says "none recorded"); cards sit side by side.
        <div className={cn("grid gap-4", hasTopUps && "xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]")}>
          <div className={cn("grid content-start gap-3", !hasTopUps && platforms.length > 1 && "lg:grid-cols-2")}>
            {platforms.map((p) => (
              <FundsRow
                key={p}
                platform={p}
                funds={data.platforms[p]!}
                qc={qcSpendFor(p, qcSpend)}
                lastTopUp={[...(data.payments ?? [])].filter((pay) => pay.platform === p).sort(byNewest)[0] ?? null}
              />
            ))}
          </div>
          {hasTopUps && <TopUpsTable payments={data.payments ?? []} />}
        </div>
      )}
    </section>
  );
};
