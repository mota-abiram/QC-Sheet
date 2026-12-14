// Links to the billing pages where money is added to a client's ad account.
// Neither Google nor Meta documents these as deep links, so the dialog also
// shows the account number to check before paying.

const digits = (id?: string) => (id ?? "").replace(/\D/g, "");

export function googleAddFundsUrl(customerId?: string): string {
  const id = digits(customerId);
  return `https://ads.google.com/aw/billing/summary${id ? `?__e=${id}` : ""}`;
}

export function metaAddFundsUrl(adAccountId?: string): string {
  const id = digits(adAccountId);
  return id
    ? `https://business.facebook.com/billing_hub/payment_settings?asset_id=${id}&placement=ads_manager`
    : "https://business.facebook.com/billing_hub/accounts";
}

/** Google writes customer IDs as 123-456-7890. */
export const formatGoogleId = (id: string) => digits(id).replace(/^(\d{3})(\d{3})(\d{4})$/, "$1-$2-$3");
