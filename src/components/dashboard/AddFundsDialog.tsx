import { useState } from "react";
import { Copy, ExternalLink, PlusCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { useClientFunds } from "@/components/dashboard/AdFundsCard";
import { PLATFORM_DOT } from "@/components/dashboard/platform-colors";
import { formatGoogleId, googleAddFundsUrl, metaAddFundsUrl } from "@/utils/addFunds";
import { cn } from "@/lib/utils";
import { Client } from "@/types/dashboard";

/** "Add Funds" button and pop-up: choose Google Ads or Meta Ads and open its billing page. */
export const AddFundsDialog = ({ client }: { client: Client }) => {
  const [open, setOpen] = useState(false);
  // Same query as the Ad funds card. An ID saved on the client wins over SpendFlow's.
  const { data, isLoading } = useClientFunds(client, open);
  const spendflow = data?.accounts;

  const googleId = client.googleAdsCustomerId || spendflow?.google || undefined;
  const metaIds = client.metaAdAccountId ? [client.metaAdAccountId] : spendflow?.meta ?? [];

  const platforms = [
    {
      key: "google" as const,
      label: "Google Ads",
      fromSpendflow: !client.googleAdsCustomerId,
      accounts: [{ id: googleId ? formatGoogleId(googleId) : null, url: googleAddFundsUrl(googleId) }],
    },
    {
      key: "meta" as const,
      label: "Meta Ads",
      fromSpendflow: !client.metaAdAccountId,
      // A client can have several Meta accounts: one link each
      accounts: (metaIds.length ? metaIds : [undefined]).map((id) => ({ id: id ?? null, url: metaAddFundsUrl(id) })),
    },
  ];

  const copy = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      toast.success("Account ID copied");
    } catch {
      toast.error("Couldn't copy. Select the ID and copy it.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <PlusCircle className="h-4 w-4 mr-2" />
          Add Funds
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Add funds · {client.displayName}</DialogTitle>
          <DialogDescription>
            Opens the platform's billing page in a new tab. Check the account number there before you pay.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {platforms.map((p) => (
            <div key={p.key} className="rounded-2xl border bg-card p-4">
              <span className="flex items-center gap-2 font-semibold">
                <span aria-hidden="true" className={cn("h-2 w-2 rounded-full", PLATFORM_DOT[p.key])} />
                {p.label}
              </span>
              {p.accounts.map((account) => (
                <div key={account.id ?? "none"} className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  {account.id ? (
                    <p className="flex items-center gap-2 text-xs text-muted-foreground">
                      Account <span className="font-medium tabular-nums text-foreground">{account.id}</span>
                      <button type="button" onClick={() => copy(account.id!)} aria-label={`Copy ${p.label} account ID`}>
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      {p.fromSpendflow && <span>from SpendFlow</span>}
                    </p>
                  ) : (
                    <p className="max-w-[12rem] text-xs text-warning">
                      {isLoading ? "Checking SpendFlow…" : "No account ID here or in SpendFlow. Choose the account on the billing page."}
                    </p>
                  )}
                  <Button size="sm" asChild className="ml-auto">
                    <a href={account.url} target="_blank" rel="noopener noreferrer">
                      Add {p.label} funds
                      <ExternalLink className="h-4 w-4 ml-1.5" />
                    </a>
                  </Button>
                </div>
              ))}
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
};
