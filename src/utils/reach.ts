// Totals for the "Reach & impressions" card.

export interface MetaDelivery {
  totals?: { impressions: number; reach: number; frequency: number; spend: number };
  currency?: string;
  error?: string;
}

export interface GoogleDelivery {
  campaigns?: { impressions: number; cost: number }[];
  error?: string;
}

const perThousand = (spend: number, impressions: number) => (impressions > 0 ? (spend / impressions) * 1000 : null);

/** Impressions add up across campaigns; reach does not, so it comes only from Meta's account total. */
export function deliverySummary(meta: MetaDelivery | null, google: GoogleDelivery | null) {
  const m = meta?.totals ?? null;
  const g = google?.campaigns
    ? google.campaigns.reduce((t, c) => ({ impressions: t.impressions + c.impressions, spend: t.spend + c.cost }), { impressions: 0, spend: 0 })
    : null;
  return {
    meta: m ? { ...m, cpm: perThousand(m.spend, m.impressions) } : null,
    google: g ? { ...g, cpm: perThousand(g.spend, g.impressions) } : null,
    impressions: m || g ? (m?.impressions ?? 0) + (g?.impressions ?? 0) : null,
  };
}
