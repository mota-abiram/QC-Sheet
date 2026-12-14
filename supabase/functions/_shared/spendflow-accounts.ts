// The ad accounts SpendFlow holds for one client, from GET /api/v1/clients.
// Only used to build "Add Funds" links; never saved to the QC client, where an
// ad account ID would change where its dashboard data comes from.

export interface SpendflowClient {
  name?: string;
  platforms?: {
    google?: { customerId?: string | null };
    meta?: { accountIds?: (string | number)[] | null };
  };
}

export interface AdAccounts {
  google: string | null;
  meta: string[];
}

const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");

/** `name` is the SpendFlow client the funds lookup matched. Ambiguous names give nothing. */
export function adAccountsFor(clients: SpendflowClient[], name: string): AdAccounts | null {
  const found = clients.filter((c) => c.name === name);
  if (found.length !== 1) return null;
  const platforms = found[0].platforms;
  return {
    google: digits(platforms?.google?.customerId) || null,
    meta: [...new Set((platforms?.meta?.accountIds ?? []).map(digits).filter(Boolean))],
  };
}
