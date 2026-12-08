import { useEffect, useState } from "react";

// Read-only runway feed from SpendFlow (the funds tracker). It returns
// days-of-funds-remaining per ad account and nothing else — no balances,
// budgets or client names. See scripts/runwayStatus.mjs in the funds-tracker repo.
const RUNWAY_ENDPOINT =
  import.meta.env.VITE_FUNDS_RUNWAY_URL ||
  "https://spendflow.digitalmojo.in/api/runway-status";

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
  /** SHA-256 of the lowercased, alphanumeric-only client name. */
  nameHash: string | null;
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

/**
 * Fallback join key for Sheets-fed clients, which store no ad account ID at
 * all. Must stay byte-identical to nameHash() in the funds tracker's
 * runwayStatus.ts: lowercase, drop everything non-alphanumeric, SHA-256, hex.
 */
const hashName = async (name?: string | null): Promise<string | null> => {
  const normalised = (name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!normalised) return null;
  // crypto.subtle needs a secure context; http:// on a LAN IP has none.
  if (!globalThis.crypto?.subtle) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalised));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
};

export interface PlatformFunds extends PlatformRunway {
  isLow: boolean;
}

export interface FundsRunway {
  google: PlatformFunds | null;
  meta: PlatformFunds | null;
  /** False when no budget-tracker client matches this client's ad accounts. */
  matched: boolean;
}

/**
 * Postpaid accounts bill against an unlimited budget order, so they report zero
 * days forever and must never alert.
 */
const toPlatformFunds = (platform?: PlatformRunway | null): PlatformFunds | null => {
  if (!platform) return null;
  return {
    ...platform,
    isLow:
      platform.accountType !== "postpaid" &&
      platform.daysRemaining !== null &&
      platform.daysRemaining < LOW_FUNDS_DAYS,
  };
};

/** Worst runway wins, so an ambiguous match never hides a low balance. */
const worstOf = (candidates: RunwayClient[]): RunwayClient | undefined =>
  candidates.length > 0
    ? candidates.reduce((worst, c) =>
        (c.minDaysRemaining ?? Infinity) < (worst.minDaysRemaining ?? Infinity) ? c : worst
      )
    : undefined;

/**
 * Runway for one trackr client, matched to the budget tracker on ad account ID,
 * falling back to a hash of the client name. Returns null while loading, on
 * failure, or when the feed has no match — every one of those means "no alert",
 * so the button just stays neutral.
 */
export const useFundsRunway = (
  googleAdsCustomerId?: string,
  metaAdAccountId?: string,
  name?: string,
  displayName?: string,
  /** Client name in SpendFlow, when it differs from ours. */
  spendflowName?: string
): FundsRunway | null => {
  const [runway, setRunway] = useState<FundsRunway | null>(null);

  useEffect(() => {
    const google = digits(googleAdsCustomerId);
    const meta = digits(metaAdAccountId);

    if (!google && !meta && !name && !displayName && !spendflowName) {
      setRunway(null);
      return;
    }

    let cancelled = false;

    Promise.all([fetchRunway(), hashName(name), hashName(displayName), hashName(spendflowName)])
      .then(([data, hashedName, hashedDisplayName, hashedSpendflowName]) => {
        if (cancelled) return;

        // Google customer IDs are one-to-one with a funds-tracker client, but
        // one Meta ad account is often shared by several of them, so a Meta
        // match can be ambiguous. Name hashes can collide across a client's
        // several projects too. Prefer the Google match, then Meta, then name.
        const byGoogle = google
          ? data.clients.find((c) => c.googleAdsCustomerId === google)
          : undefined;
        const byMeta = meta
          ? data.clients.filter((c) => c.metaAdAccountIds.includes(meta))
          : [];
        const hashes = [hashedSpendflowName, hashedName, hashedDisplayName].filter(Boolean);
        const byName = data.clients.filter(
          (c) => c.nameHash && hashes.includes(c.nameHash)
        );

        const match = byGoogle ?? worstOf(byMeta) ?? worstOf(byName);

        if (!match) {
          setRunway({ google: null, meta: null, matched: false });
          return;
        }

        setRunway({
          google: toPlatformFunds(match.platforms.google),
          meta: toPlatformFunds(match.platforms.meta),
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
  }, [googleAdsCustomerId, metaAdAccountId, name, displayName, spendflowName]);

  return runway;
};
