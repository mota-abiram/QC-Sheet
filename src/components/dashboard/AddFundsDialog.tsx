import { Copy, ExternalLink, PlusCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { PLATFORM_DOT } from "@/components/dashboard/platform-colors";
import { formatGoogleId, googleAddFundsUrl, metaAddFundsUrl } from "@/utils/addFunds";
import { cn } from "@/lib/utils";
import { Client } from "@/types/dashboard";

/** "Add Funds" button and pop-up: choose Google Ads or Meta Ads and open its billing page. */
export const AddFundsDialog = ({ client }: { client: Client }) => {
  const platforms = [
    {
      key: "google" as const,
      label: "Google Ads",
      url: googleAddFundsUrl(client.googleAdsCustomerId),
      account: client.googleAdsCustomerId ? formatGoogleId(client.googleAdsCustomerId) : null,
    },
    {
      key: "meta" as const,
      label: "Meta Ads",
      url: metaAddFundsUrl(client.metaAdAccountId),
      account: client.metaAdAccountId || null,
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
    <Dialog>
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
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 font-semibold">
                  <span aria-hidden="true" className={cn("h-2 w-2 rounded-full", PLATFORM_DOT[p.key])} />
                  {p.label}
                </span>
                <Button size="sm" asChild>
                  <a href={p.url} target="_blank" rel="noopener noreferrer">
                    Add {p.label} funds
                    <ExternalLink className="h-4 w-4 ml-1.5" />
                  </a>
                </Button>
              </div>
              {p.account ? (
                <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                  Account <span className="font-medium tabular-nums text-foreground">{p.account}</span>
                  <button type="button" onClick={() => copy(p.account!)} aria-label={`Copy ${p.label} account ID`}>
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </p>
              ) : (
                <p className="mt-2 text-xs text-warning">
                  No {p.label} account ID saved for this client. Choose the account on the billing page, or add the
                  ID in Edit Client.
                </p>
              )}
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
};
