import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { GbpLocationSelect, type GbpLocationOption } from "@/components/client-management/GbpLocationSelect";
import { supabase } from "@/integrations/supabase/client";

/** Picks and saves a client's Business Profile listing, without opening Edit Client. */
export const LinkGbpListing = ({ clientId, onLinked }: { clientId: string; onLinked: () => void }) => {
  const [locations, setLocations] = useState<GbpLocationOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [choice, setChoice] = useState({ accountId: "", locationId: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    supabase.functions.invoke("list-gbp-locations").then(({ data, error }) => {
      if (error || !data?.success) setError(data?.error || error?.message || "No response");
      else setLocations(data.locations || []);
      setLoading(false);
    });
  }, []);

  const link = async () => {
    setSaving(true);
    // .select() because row-level security turns a refused update into "no rows", not an error
    const { data, error } = await supabase
      .from("clients")
      .update({ gbp_account_id: choice.accountId, gbp_location_id: choice.locationId })
      .eq("id", clientId)
      .select("id");
    setSaving(false);
    if (error || !data?.length) {
      toast.error(error?.message || "You don't have permission to change this client");
      return;
    }
    toast.success("Listing linked");
    onLinked();
  };

  if (error) {
    return <p className="max-w-md text-sm text-destructive">Couldn't load your listings: {error}</p>;
  }

  return (
    <div className="flex w-full max-w-md flex-col items-center gap-3 text-left">
      <GbpLocationSelect
        locations={locations}
        loading={loading}
        accountId={choice.accountId}
        locationId={choice.locationId}
        onChange={(accountId, locationId) => setChoice({ accountId, locationId })}
      />
      <Button onClick={link} disabled={!choice.locationId || saving}>
        {saving ? "Linking…" : "Link listing"}
      </Button>
    </div>
  );
};
