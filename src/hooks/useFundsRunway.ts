import { useEffect, useState } from "react";

// Read-only runway feed from the budget tracker app (Firebase project
// budget-tracker-95f4e). It returns days-of-funds-remaining per ad account and
// nothing else — no balances, budgets or client names. See runwayStatus.ts in
// the Funds-tracker repo.
const RUNWAY_ENDPOINT =
  import.meta.env.VITE_FUNDS_RUNWAY_URL ||
  "https://us-central1-budget-tracker-95f4e.cloudfunctions.net/runwayStatus";

/** Funds are considered low at fewer than this many days of runway. */
export const LOW_FUNDS_DAYS = 5;

// The endpoint is cached and only refreshed by 30-minute syncs, so one fetch
// per module load is shared across every client the user visits in a session.
const CACHE_TTL_MS = 10 * 60 * 1000;

interface PlatformRunway {
  daysRemaining: number | null;
  accountType: string | null;
  updatedAt: string | null;
}

interface RunwayClient {
  googleAdsCustomerId: string | null;
  metaAdAccountIds: string[];
  platforms: Partial<Record<"google" | "meta", PlatformRunway>>;
  minDaysRemaining: number | null;
}

interface RunwayResponse {
  generatedAt: string;
  clients: RunwayClient[];
}

let cache: { fetchedAt: number; data: RunwayResponse } | null = null;
let inFlight: Promise<RunwayResponse> | null = null;

const fetchRunway = (): Promise<RunwayResponse> => {
  if (cache && Date.now() - cache.fetchedAt < CACHE_TTL_MS) {
    return Promise.resolve(cache.data);
  }
  if (inFlight) return inFlight;

  inFlight = fetch(RUNWAY_ENDPOINT)
    .then(async (res) => {
      if (!res.ok) throw new Error(`Runway feed returned ${res.status}`);
      const data = (await res.json()) as RunwayResponse;
      cache = { fetchedAt: Date.now(), data };
      return data;
    })
    .finally(() => {
      inFlight = null;
    });

  return inFlight;
};

/** The two apps store the same ad account IDs in different formats. */
const digits = (value?: string | null) => {
  const only = (value || "").replace(/\D/g, "");
  return only.length > 0 ? only : null;
};

export interface FundsRunway {
  /** Lowest runway across the client's prepaid Google/Meta accounts. */
  minDaysRemaining: number | null;
  isLow: boolean;
  google: PlatformRunway | null;
  meta: PlatformRunway | null;
  /** False when no budget-tracker client matches this client's ad accounts. */
  matched: boolean;
}

/**
 * Runway for one trackr client, matched to the budget tracker on ad account ID.
 * Returns null while loading, on failure, or when the feed has no match — every
 * one of those means "no alert", so the button just stays neutral.
 */
export const useFundsRunway = (
  googleAdsCustomerId?: string,
  metaAdAccountId?: string
): FundsRunway | null => {
  const [runway, setRunway] = useState<FundsRunway | null>(null);

  useEffect(() => {
    const google = digits(googleAdsCustomerId);
    const meta = digits(metaAdAccountId);

    if (!google && !meta) {
      setRunway(null);
      return;
    }

    let cancelled = false;

    fetchRunway()
      .then((data) => {
        if (cancelled) return;

        // Google customer IDs are one-to-one with a funds-tracker client, but
        // one Meta ad account is often shared by several of them, so a Meta
        // match can be ambiguous. Prefer the Google match; fall back to Meta
        // and take the worst runway among the accounts sharing it, which is
        // the safe direction to err for an alert.
        const byGoogle = google
          ? data.clients.find((c) => c.googleAdsCustomerId === google)
          : undefined;
        const byMeta = meta
          ? data.clients.filter((c) => c.metaAdAccountIds.includes(meta))
          : [];

        const match =
          byGoogle ??
          (byMeta.length > 0
            ? byMeta.reduce((worst, c) =>
                (c.minDaysRemaining ?? Infinity) < (worst.minDaysRemaining ?? Infinity) ? c : worst
              )
            : undefined);

        if (!match) {
          setRunway({
            minDaysRemaining: null,
            isLow: false,
            google: null,
            meta: null,
            matched: false,
          });
          return;
        }

        setRunway({
          minDaysRemaining: match.minDaysRemaining,
          isLow: match.minDaysRemaining !== null && match.minDaysRemaining < LOW_FUNDS_DAYS,
          google: match.platforms.google ?? null,
          meta: match.platforms.meta ?? null,
          matched: true,
        });
      })
      .catch((error) => {
        // A dashboard shouldn't break because a secondary app is unreachable.
        console.error("Failed to load funds runway:", error);
        if (!cancelled) setRunway(null);
      });

    return () => {
      cancelled = true;
    };
  }, [googleAdsCustomerId, metaAdAccountId]);

  return runway;
};
