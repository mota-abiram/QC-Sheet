import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export interface GbpLocationOption {
  accountId: string;
  accountName: string;
  locationId: string;
  title: string;
  address: string | null;
}

interface GbpLocationSelectProps {
  locations: GbpLocationOption[];
  loading: boolean;
  accountId: string;
  locationId: string;
  /** Empty strings mean no listing. */
  onChange: (accountId: string, locationId: string) => void;
}

// Every typed word has to appear in the name or address
const matches = (_value: string, search: string, keywords: string[] = []) => {
  const text = keywords.join(" ").toLowerCase();
  return search.toLowerCase().split(/\s+/).every((word) => text.includes(word)) ? 1 : 0;
};

export const GbpLocationSelect = ({ locations, loading, accountId, locationId, onChange }: GbpLocationSelectProps) => {
  const [open, setOpen] = useState(false);
  const selected = locations.find((l) => l.locationId === locationId);
  // A saved listing stays visible even while the list loads or if it is no longer shared
  const label = selected?.title ?? (loading ? "Loading locations…" : locationId ? `Location ${locationId}` : "None");

  const choose = (nextAccountId: string, nextLocationId: string) => {
    onChange(nextAccountId, nextLocationId);
    setOpen(false);
  };

  return (
    // modal: lets the list scroll while it sits on top of the client dialog
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>
        <button
          type="button"
          id="gbpLocationId"
          role="combobox"
          aria-expanded={open}
          className="flex h-10 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
        >
          <span className="truncate">{label}</span>
          <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] p-0">
        <Command filter={matches}>
          <CommandInput placeholder="Search by name or area…" />
          <CommandList>
            <CommandEmpty>{loading ? "Loading locations…" : "No listing found."}</CommandEmpty>
            <CommandGroup>
              <CommandItem value="__none__" keywords={["none"]} onSelect={() => choose("", "")}>
                <Check className={cn("mr-2 h-4 w-4 shrink-0", locationId && "invisible")} />
                <span className="text-muted-foreground">None</span>
              </CommandItem>
              {locations.map((l) => (
                <CommandItem
                  key={l.locationId}
                  value={`${l.accountId}|${l.locationId}`}
                  keywords={[l.title, l.address ?? ""]}
                  onSelect={() => choose(l.accountId, l.locationId)}
                >
                  <Check
                    className={cn(
                      "mr-2 h-4 w-4 shrink-0",
                      !(l.locationId === locationId && l.accountId === accountId) && "invisible",
                    )}
                  />
                  <span className="min-w-0">
                    <span className="block truncate">{l.title}</span>
                    {l.address && <span className="block truncate text-xs opacity-70">{l.address}</span>}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
};
