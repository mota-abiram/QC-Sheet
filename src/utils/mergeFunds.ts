// Ad funds of several projects as one. Projects that SpendFlow matches to the
// same client share one balance, which must be counted once.

export type Platform = "google" | "meta";

export interface PlatformFundsDetail {
  postpaid: boolean;
  daysRemaining: number | null;
  availableFunds: number | null;
  dailyBudget: number | null;
  todaySpend: number | null;
  monthlySpend: number | null;
  updatedAt: string | null;
}

export interface ClientFundsResponse {
  matched: boolean;
  /** The SpendFlow client that was matched. */
  name?: string;
  /** Ad accounts SpendFlow holds for this client. */
  accounts?: { google: string | null; meta: string[] } | null;
  platforms: Partial<Record<Platform, PlatformFundsDetail | null>>;
  payments: {
    date: string;
    platform: Platform;
    method?: string | null;
    amount: number | null;
    /** "detected" = inferred by SpendFlow from a jump in the daily balance. */
    source?: "recorded" | "detected";
  }[];
}

const addUp = (values: (number | null)[]) => {
  const known = values.filter((v): v is number => v !== null);
  return known.length ? known.reduce((a, b) => a + b, 0) : null;
};

function mergePlatform(all: PlatformFundsDetail[]): PlatformFundsDetail {
  if (all.length === 1) return all[0];
  const prepaid = all.filter((f) => !f.postpaid);
  const availableFunds = addUp(prepaid.map((f) => f.availableFunds));
  // Each balance's daily burn is implied by its own runway
  const burn = prepaid.reduce((t, f) => t + (f.availableFunds && f.daysRemaining ? f.availableFunds / f.daysRemaining : 0), 0);
  return {
    postpaid: prepaid.length === 0,
    availableFunds,
    daysRemaining: availableFunds !== null && burn > 0 ? Math.round((availableFunds / burn) * 10) / 10 : null,
    dailyBudget: addUp(all.map((f) => f.dailyBudget)),
    todaySpend: addUp(all.map((f) => f.todaySpend)),
    monthlySpend: addUp(all.map((f) => f.monthlySpend)),
    updatedAt: all.map((f) => f.updatedAt).filter(Boolean).sort().pop() ?? null,
  };
}

export function mergeFunds(responses: ClientFundsResponse[]): ClientFundsResponse {
  const matched = [...new Map(responses.filter((r) => r.matched).map((r, i) => [r.name ?? String(i), r])).values()];
  if (matched.length <= 1) return matched[0] ?? responses[0];
  const platforms: ClientFundsResponse["platforms"] = {};
  for (const p of ["google", "meta"] as const) {
    const details = matched.map((r) => r.platforms[p]).filter((d): d is PlatformFundsDetail => !!d);
    if (details.length) platforms[p] = mergePlatform(details);
  }
  return { matched: true, platforms, payments: matched.flatMap((r) => r.payments ?? []) };
}
