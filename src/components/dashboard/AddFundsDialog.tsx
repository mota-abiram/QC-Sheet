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
export const AddFundsDialog = ({ client, projects }: { client: Client; projects?: Client[] }) => {
  const [open, setOpen] = useState(false);
  const clients = projects ?? [client];
  // Same query as the Ad funds card. An ID saved on a client wins over SpendFlow's.
  const { accounts, isLoading } = useClientFunds(clients, open);
  const unique = (ids: (string | null | undefined)[]) => [...new Set(ids.filter((id): id is string => !!id))];
  const googleIds = unique(clients.map((c, i) => c.googleAdsCustomerId || accounts[i]?.google));
  const metaIds = unique(clients.flatMap((c, i) => (c.metaAdAccountId ? [c.metaAdAccountId] : accounts[i]?.meta ?? [])));

  // Several accounts get one link each
  const links = (ids: string[], url: (id?: string) => string, show: (id: string) => string) =>
    (ids.length ? ids : [undefined]).map((id) => ({ id: id ? show(id) : null, url: url(id) }));
  const platforms = [
    {
      key: "google" as const,
      label: "Google Ads",
      fromSpendflow: !clients.some((c) => c.googleAdsCustomerId),
      accounts: links(googleIds, googleAddFundsUrl, formatGoogleId),
    },
    {
      key: "meta" as const,
      label: "Meta Ads",
      fromSpendflow: !clients.some((c) => c.metaAdAccountId),
      accounts: links(metaIds, metaAddFundsUrl, (id) => id),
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
