import { useEffect, useState, useRef } from "react";
import { useForm } from "react-hook-form";
import { Client } from "@/types/dashboard";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { supabase } from "@/integrations/supabase/client";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { Check, X, Plus, Trash2, Pencil, Upload, Image } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { useActivityTypes } from "@/hooks/useActivityTypes";
import { GbpLocationSelect, type GbpLocationOption } from "./GbpLocationSelect";

const DATE_FORMAT_OPTIONS = [
  { value: "mm/dd/yyyy", label: "MM/DD/YYYY (e.g., 12/25/2024)" },
  { value: "dd/mm/yyyy", label: "DD/MM/YYYY (e.g., 25/12/2024)" },
  { value: "yyyy-mm-dd", label: "YYYY-MM-DD (e.g., 2024-12-25)" },
  { value: "dd-mm-yyyy", label: "DD-MM-YYYY (e.g., 25-12-2024)" },
  { value: "mm-dd-yyyy", label: "MM-DD-YYYY (e.g., 12-25-2024)" },
];
interface ClientFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  client: Client | null;
  onSave: (client: Client) => void;
}

export const ClientFormDialog = ({ open, onOpenChange, client, onSave }: ClientFormDialogProps) => {
  const { activityTypes, refetch: refetchActivityTypes } = useActivityTypes();
  const [accountManagers, setAccountManagers] = useState<Array<{ id: string; full_name: string; email: string }>>([]);
  const [performanceMarketers, setPerformanceMarketers] = useState<
    Array<{ id: string; full_name: string; email: string }>
  >([]);
  const [selectedAccountManagers, setSelectedAccountManagers] = useState<string[]>([]);
  const [selectedPerformanceMarketers, setSelectedPerformanceMarketers] = useState<string[]>([]);
  const [amPopoverOpen, setAmPopoverOpen] = useState(false);
  const [pmPopoverOpen, setPmPopoverOpen] = useState(false);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoUploading, setLogoUploading] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);

  // Dynamic activities state
  const [clientActivities, setClientActivities] = useState<Array<{ name: string; target: number }>>([]);
  const [newActivityName, setNewActivityName] = useState("");
  const [editMappings, setEditMappings] = useState(false);

  // Google Ads MCC child-account picker state.
  const [adsAccounts, setAdsAccounts] = useState<Array<{ customerId: string; name: string; loginCustomerId: string }>>([]);
  const [adsAccountsLoading, setAdsAccountsLoading] = useState(false);
  const [adsAccountsError, setAdsAccountsError] = useState<string | null>(null);

  const loadAdsAccounts = async () => {
    setAdsAccountsLoading(true);
    setAdsAccountsError(null);
    try {
      const { data, error } = await supabase.functions.invoke("list-google-ads-accounts");
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || "Failed to load accounts");
      setAdsAccounts(data.accounts || []);
    } catch (e: any) {
      setAdsAccountsError(e?.message || "Failed to load Google Ads accounts");
    } finally {
      setAdsAccountsLoading(false);
    }
  };

  // Meta Ads ad-account picker state.
  const [metaAccounts, setMetaAccounts] = useState<Array<{ adAccountId: string; name: string; tokenIndex: number }>>([]);
  const [metaAccountsLoading, setMetaAccountsLoading] = useState(false);
  const [metaAccountsError, setMetaAccountsError] = useState<string | null>(null);
  // Tokens (Business Portfolios) whose accounts couldn't be listed
  const [metaFailures, setMetaFailures] = useState<Array<{ tokenIndex: number; message: string }>>([]);
  // Type an ad account ID that isn't in the list
  const [metaManual, setMetaManual] = useState(false);

  const loadMetaAccounts = async () => {
    setMetaAccountsLoading(true);
    setMetaAccountsError(null);
    try {
      const { data, error } = await supabase.functions.invoke("list-meta-ads-accounts");
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || "Failed to load accounts");
      setMetaAccounts(data.accounts || []);
      setMetaFailures(data.failures || []);
    } catch (e: any) {
      setMetaAccountsError(e?.message || "Failed to load Meta Ads accounts");
    } finally {
      setMetaAccountsLoading(false);
    }
  };

  // Facebook Page / Instagram pickers (same Meta tokens as the ad account list).
  const [metaPages, setMetaPages] = useState<Array<{ pageId: string; name: string; tokenIndex: number; instagram: { id: string; username: string } | null }>>([]);
  const [metaPagesLoading, setMetaPagesLoading] = useState(false);
  const [metaPagesError, setMetaPagesError] = useState<string | null>(null);
  // Tokens whose Pages couldn't be listed (e.g. a missing permission), with Meta's reason
  const [metaPagesFailures, setMetaPagesFailures] = useState<Array<{ tokenIndex: number; message: string }>>([]);
  // Type the IDs by hand instead of picking
  const [pagesManual, setPagesManual] = useState(false);

  const loadMetaPages = async () => {
    setMetaPagesLoading(true);
    setMetaPagesError(null);
    try {
      const { data, error } = await supabase.functions.invoke("list-meta-pages");
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || "Failed to load Pages");
      setMetaPages(data.pages || []);
      setMetaPagesFailures(data.failures || []);
    } catch (e) {
      setMetaPagesError((e as Error)?.message || "Failed to load Facebook Pages");
    } finally {
      setMetaPagesLoading(false);
    }
  };

  // Google Business Profile location picker state.
  const [gbpLocations, setGbpLocations] = useState<GbpLocationOption[]>([]);
  const [gbpLoading, setGbpLoading] = useState(false);
  const [gbpError, setGbpError] = useState<string | null>(null);

  const loadGbpLocations = async () => {
    setGbpLoading(true);
    setGbpError(null);
    try {
      const { data, error } = await supabase.functions.invoke("list-gbp-locations");
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || "Failed to load locations");
      setGbpLocations(data.locations || []);
    } catch (e) {
      setGbpError((e as Error)?.message || "Failed to load Business Profile locations");
    } finally {
      setGbpLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      loadAdsAccounts();
      loadMetaAccounts();
      loadMetaPages();
      loadGbpLocations();
    }
  }, [open]);

  const DEFAULT_MAPPINGS = {
    dateColumn: "A",
    dateFormat: "dd/mm/yyyy",
    googleSpendColumn: "E",
    googleLeadsColumn: "F",
    metaSpendColumn: "B",
    metaLeadsColumn: "C",
  };

  const { register, handleSubmit, reset, watch, setValue, formState: { errors } } = useForm<any>({
    defaultValues: {
      name: "",
      displayName: "",
      googleSheetsUrl: "",
      googleAdsCustomerId: "",
      googleAdsLoginCustomerId: "",
      metaAdAccountId: "",
      facebookPageId: "",
      instagramAccountId: "",
      instagramUsername: "",
      spendflowName: "",
      location: "",
      configuration: "",
      metaTokenIndex: undefined,
      gaPropertyId: "",
      gbpAccountId: "",
      gbpLocationId: "",
      googleSheetsApiKey: "",
      clientType: "both",
      sheetMappings: { ...DEFAULT_MAPPINGS },
    },
  });

  // Page / Instagram pickers. A client has one Meta token for both ads and posts, so once a token
  // is chosen (by the ad account or an earlier pick) only Pages that token can see are offered.
  const chosenToken = watch("metaTokenIndex");
  const hasMetaToken = chosenToken !== undefined && chosenToken !== null && chosenToken !== "";
  const pageOptions = metaPages.filter((p) => !hasMetaToken || p.tokenIndex === Number(chosenToken));
  const instagramOptions = pageOptions.filter((p) => p.instagram);
  const savedPageId: string = watch("facebookPageId") || "";
  const savedInstagramId: string = watch("instagramAccountId") || "";
  // A saved ID the token can't list (entered by hand earlier) stays visible instead of looking empty.
  const savedPageNotListed = !!savedPageId && !pageOptions.some((p) => p.pageId === savedPageId);
  const savedInstagramNotListed = !!savedInstagramId && !instagramOptions.some((p) => p.instagram!.id === savedInstagramId);

  // Get available activities (not already added to client)
  const availableActivities = activityTypes.filter(
    at => !clientActivities.some(ca => ca.name.toLowerCase() === at.displayName.toLowerCase())
  );

  const addActivityFromPill = (activityName: string) => {
    if (clientActivities.some(a => a.name.toLowerCase() === activityName.toLowerCase())) {
      return;
    }
    setClientActivities(prev => [...prev, { name: activityName, target: 0 }]);
  };

  const addActivity = async () => {
    const trimmedName = newActivityName.trim();
    if (!trimmedName) {
      toast.error("Please enter an activity name");
      return;
    }
    if (clientActivities.some(a => a.name.toLowerCase() === trimmedName.toLowerCase())) {
      toast.error("This activity already exists");
      return;
    }
    
    // Check if it's a new activity type that doesn't exist in the system
    const existsInSystem = activityTypes.some(
      at => at.displayName.toLowerCase() === trimmedName.toLowerCase()
    );
    
    if (!existsInSystem) {
      // Create new activity type in the system
      try {
        await supabase.from('activity_types').insert({
          name: trimmedName.toLowerCase().replace(/\s+/g, '_'),
          display_name: trimmedName,
        });
        await refetchActivityTypes();
        toast.success(`New activity "${trimmedName}" created`);
      } catch (error) {
        console.error('Error creating activity type:', error);
      }
    }
    
    setClientActivities(prev => [...prev, { name: trimmedName, target: 0 }]);
    setNewActivityName("");
  };

  const removeActivity = (index: number) => {
    setClientActivities(prev => prev.filter((_, i) => i !== index));
  };

  const updateActivityTarget = (index: number, target: number) => {
    setClientActivities(prev => prev.map((a, i) => i === index ? { ...a, target } : a));
  };

  useEffect(() => {
    const fetchUsers = async () => {
      // Fetch account managers
      const { data: amRoles } = await supabase.from("user_roles").select("user_id").eq("role", "account_manager");

      if (amRoles) {
        const amIds = amRoles.map((r) => r.user_id);
        const { data: amProfiles } = await supabase.from("profiles").select("id, full_name, email").in("id", amIds);
        setAccountManagers(amProfiles || []);
      }

      // Fetch performance marketers
      const { data: pmRoles } = await supabase.from("user_roles").select("user_id").eq("role", "performance_team");

      if (pmRoles) {
        const pmIds = pmRoles.map((r) => r.user_id);
        const { data: pmProfiles } = await supabase.from("profiles").select("id, full_name, email").in("id", pmIds);
        setPerformanceMarketers(pmProfiles || []);
      }
    };

    if (open) {
      fetchUsers();
    }
  }, [open]);

  useEffect(() => {
    const loadClientAssignments = async () => {
      if (client) {
        // Fetch existing assignments for this client
        const { data: assignments } = await supabase
          .from("client_assignments")
          .select("user_id")
          .eq("client_id", client.id);

        if (assignments) {
          const userIds = assignments.map((a) => a.user_id);

          // Get roles for these users
          const { data: userRoles } = await supabase.from("user_roles").select("user_id, role").in("user_id", userIds);

          const amIds = userRoles?.filter((ur) => ur.role === "account_manager").map((ur) => ur.user_id) || [];
          const pmIds = userRoles?.filter((ur) => ur.role === "performance_team").map((ur) => ur.user_id) || [];

          setSelectedAccountManagers(amIds);
          setSelectedPerformanceMarketers(pmIds);
        }

        // Fetch client's dynamic activities
        const { data: clientActivityTypes } = await supabase
          .from("client_activity_types")
          .select(`
            *,
            activity_types (*)
          `)
          .eq("client_id", client.id);

        if (clientActivityTypes) {
          setClientActivities(
            clientActivityTypes.map((cat: any) => ({
              name: cat.activity_types?.display_name || "",
              target: cat.target_count || 0,
            }))
          );
        } else {
          setClientActivities([]);
        }

        // Load existing logo
        const { data: clientData } = await supabase
          .from("clients")
          .select("logo_url, sheet_column_mappings")
          .eq("id", client.id)
          .single();
        setLogoUrl(clientData?.logo_url || null);

        reset({
          name: client.name,
          displayName: client.displayName,
          googleSheetsUrl: client.googleSheetsUrl || "",
          googleAdsCustomerId: client.googleAdsCustomerId || "",
          googleAdsLoginCustomerId: client.googleAdsLoginCustomerId || "",
          metaAdAccountId: client.metaAdAccountId || "",
          facebookPageId: client.facebookPageId || "",
          instagramAccountId: client.instagramAccountId || "",
          instagramUsername: client.instagramUsername || "",
          spendflowName: client.spendflowName || "",
          location: client.location || "",
          configuration: client.configuration || "",
          metaTokenIndex: client.metaTokenIndex,
          gaPropertyId: client.gaPropertyId || "",
          gbpAccountId: client.gbpAccountId || "",
          gbpLocationId: client.gbpLocationId || "",
          googleSheetsApiKey: "",
          clientType: (client as any).clientType || "both",
          // Start from the saved mappings, so saving the form doesn't reset them to the defaults
          sheetMappings: { ...DEFAULT_MAPPINGS, ...((clientData?.sheet_column_mappings as Record<string, string> | null) ?? {}) },
        });
        setEditMappings(false);
      }
    };

    if (open) {
      loadClientAssignments();
    }
  }, [client, reset, open]);

  useEffect(() => {
    if (!client && open) {
      setSelectedAccountManagers([]);
      setSelectedPerformanceMarketers([]);
      setClientActivities([]);
      setEditMappings(false);
      setLogoUrl(null);
      reset({
        name: "",
        displayName: "",
        googleSheetsUrl: "",
        googleAdsCustomerId: "",
        googleAdsLoginCustomerId: "",
        metaAdAccountId: "",
        facebookPageId: "",
        instagramAccountId: "",
        instagramUsername: "",
        spendflowName: "",
        location: "",
        configuration: "",
        metaTokenIndex: undefined,
        gaPropertyId: "",
        gbpAccountId: "",
        gbpLocationId: "",
        googleSheetsApiKey: "",
        clientType: "both",
        sheetMappings: { ...DEFAULT_MAPPINGS },
      });
    }
  }, [open]);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please upload an image file");
      return;
    }
    setLogoUploading(true);
    try {
      const fileName = `${Date.now()}-${file.name}`;
      const { error: uploadError } = await supabase.storage
        .from("client-logos")
        .upload(fileName, file, { upsert: true });
      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage.from("client-logos").getPublicUrl(fileName);
      setLogoUrl(urlData.publicUrl);
      toast.success("Logo uploaded");
    } catch (err: any) {
      toast.error("Failed to upload logo: " + err.message);
    } finally {
      setLogoUploading(false);
    }
  };

  const onSubmit = async (data: any) => {
    // Save client first
    const clientData: any = {
      ...(client?.id ? { id: client.id } : {}),
      name: data.name,
      displayName: data.displayName,
      accountManagerIds: selectedAccountManagers,
      performanceMarketerIds: selectedPerformanceMarketers,
      googleSheetsUrl: data.googleSheetsUrl,
      googleAdsCustomerId: data.googleAdsCustomerId?.replace(/-/g, "").trim() || undefined,
      googleAdsLoginCustomerId: data.googleAdsLoginCustomerId?.replace(/\D/g, "").trim() || undefined,
      metaAdAccountId: data.metaAdAccountId?.replace(/\D/g, "").trim() || undefined,
      facebookPageId: data.facebookPageId?.replace(/\D/g, "").trim() || undefined,
      instagramAccountId: data.instagramAccountId?.replace(/\D/g, "").trim() || undefined,
      // "@name" or a profile link -> "name"
      instagramUsername: data.instagramUsername?.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/^@/, "").split(/[/?#]/)[0].toLowerCase() || undefined,
      spendflowName: data.spendflowName?.trim() || undefined,
      location: data.location?.trim() || undefined,
      configuration: data.configuration?.trim() || undefined,
      metaTokenIndex: data.metaTokenIndex === undefined || data.metaTokenIndex === ""
        ? undefined
        : Number(data.metaTokenIndex),
      gaPropertyId: data.gaPropertyId?.trim() || undefined,
      // Accept "accounts/123" / "locations/456" pasted in, keep the numbers
      gbpAccountId: data.gbpAccountId?.replace(/\D/g, "").trim() || undefined,
      gbpLocationId: data.gbpLocationId?.replace(/\D/g, "").trim() || undefined,
      googleSheetsApiKey: data.googleSheetsApiKey,
      sheetColumnMappings: data.sheetMappings,
      enabledActivities: {},
      defaultContentTargets: {},
      logoUrl,
      clientType: data.clientType || 'both',
      scope: {
        totalScope: 0, dailyBudget: 0, googleBudget: 0,
        googleBudgetPercentage: 0, googleLeads: 0, googleCPL: 0,
        metaBudget: 0, metaBudgetPercentage: 0, metaLeads: 0,
        metaCPL: 0, averageCPL: 0, target: 0, clientChurning: 0,
        valueAdd: 0, clientRating: 0, contentTargets: {},
      },
      dailyPerformance: [],
      marketingActivities: {},
      _activities: clientActivities,
    };

    onSave(clientData);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh]">
        <DialogHeader>
          <DialogTitle>{client ? "Edit Client" : "Add New Client"}</DialogTitle>
          <DialogDescription>Fill in the client details and select marketing activities</DialogDescription>
        </DialogHeader>

        <ScrollArea className="max-h-[70vh] pr-4">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
            <div className="space-y-4">
              <h3 className="font-semibold text-lg">Basic Information</h3>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="name">Client Name *</Label>
                  <Input id="name" {...register("name", { required: true })} placeholder="" />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="displayName">Brand Name *</Label>
                  <Input id="displayName" {...register("displayName", { required: true })} placeholder="" />
                </div>

                <div className="space-y-2 col-span-2">
                  <Label htmlFor="clientType">Client Type *</Label>
                  <Select
                    value={watch("clientType") || "both"}
                    onValueChange={(value) => setValue("clientType", value)}
                  >
                    <SelectTrigger id="clientType">
                      <SelectValue placeholder="Select client type" />
                    </SelectTrigger>
                    <SelectContent className="max-h-[300px] overflow-y-auto">
                      <SelectItem value="both">Both (Performance + Social Media)</SelectItem>
                      <SelectItem value="performance">Performance only</SelectItem>
                      <SelectItem value="social_media">Social Media only</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Controls which dashboard sections appear. Social-only hides performance metrics &amp; sheet sync; Performance-only hides marketing activities.
                  </p>
                </div>

                {/* Client Logo Upload */}
                <div className="space-y-2 col-span-2">
                  <Label>Client Logo (Optional)</Label>
                  <div className="flex items-center gap-3">
                    {logoUrl ? (
                      <div className="relative">
                        <img src={logoUrl} alt="Client logo" className="h-16 w-auto max-w-[120px] object-contain border rounded-lg p-1" />
                        <button
                          type="button"
                          onClick={() => setLogoUrl(null)}
                          className="absolute -top-2 -right-2 bg-destructive text-destructive-foreground rounded-full h-5 w-5 flex items-center justify-center text-xs"
                        >×</button>
                      </div>
                    ) : (
                      <div className="h-16 w-20 border-2 border-dashed rounded-lg flex items-center justify-center text-muted-foreground">
                        <Image className="h-6 w-6" />
                      </div>
                    )}
                    <div>
                      <input
                        ref={logoInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleLogoUpload}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => logoInputRef.current?.click()}
                        disabled={logoUploading}
                      >
                        <Upload className="h-4 w-4 mr-2" />
                        {logoUploading ? "Uploading..." : logoUrl ? "Change Logo" : "Upload Logo"}
                      </Button>
                      <p className="text-xs text-muted-foreground mt-1">PNG, JPG, SVG. Used in PDF reports.</p>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Account Managers</Label>
                  <Popover open={amPopoverOpen} onOpenChange={setAmPopoverOpen}>
                    <PopoverTrigger asChild>
                      <Button variant="outline" className="w-full justify-start text-left font-normal">
                        {selectedAccountManagers.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {selectedAccountManagers.map((id) => {
                              const am = accountManagers.find((a) => a.id === id);
                              return (
                                <Badge key={id} variant="secondary" className="mr-1">
                                  {am?.full_name || am?.email}
                                  <X
                                    className="ml-1 h-3 w-3 cursor-pointer"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedAccountManagers((prev) => prev.filter((i) => i !== id));
                                    }}
                                  />
                                </Badge>
                              );
                            })}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">Select account managers...</span>
                        )}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-[400px] p-0 bg-popover" align="start">
                      <Command>
                        <CommandInput placeholder="Search account managers..." />
                        <CommandEmpty>No account managers found.</CommandEmpty>
                        <CommandGroup className="max-h-64 overflow-auto">
                          {accountManagers.map((am) => (
                            <CommandItem
                              key={am.id}
                              onSelect={() => {
                                setSelectedAccountManagers((prev) =>
                                  prev.includes(am.id) ? prev.filter((id) => id !== am.id) : [...prev, am.id],
                                );
                              }}
                            >
                              <Check
                                className={`mr-2 h-4 w-4 ${
                                  selectedAccountManagers.includes(am.id) ? "opacity-100" : "opacity-0"
                                }`}
                              />
                              {am.full_name || am.email}
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  <p className="text-xs text-muted-foreground">Select multiple account managers for this client</p>
                </div>

                <div className="space-y-2">
                  <Label>Performance Marketers</Label>
                  <Popover open={pmPopoverOpen} onOpenChange={setPmPopoverOpen}>
                    <PopoverTrigger asChild>
                      <Button variant="outline" className="w-full justify-start text-left font-normal">
                        {selectedPerformanceMarketers.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {selectedPerformanceMarketers.map((id) => {
                              const pm = performanceMarketers.find((p) => p.id === id);
                              return (
                                <Badge key={id} variant="secondary" className="mr-1">
                                  {pm?.full_name || pm?.email}
                                  <X
                                    className="ml-1 h-3 w-3 cursor-pointer"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedPerformanceMarketers((prev) => prev.filter((i) => i !== id));
                                    }}
                                  />
                                </Badge>
                              );
                            })}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">Select performance marketers...</span>
                        )}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-[400px] p-0 bg-popover" align="start">
                      <Command>
                        <CommandInput placeholder="Search performance marketers..." />
                        <CommandEmpty>No performance marketers found.</CommandEmpty>
                        <CommandGroup className="max-h-64 overflow-auto">
                          {performanceMarketers.map((pm) => (
                            <CommandItem
                              key={pm.id}
                              onSelect={() => {
                                setSelectedPerformanceMarketers((prev) =>
                                  prev.includes(pm.id) ? prev.filter((id) => id !== pm.id) : [...prev, pm.id],
                                );
                              }}
                            >
                              <Check
                                className={`mr-2 h-4 w-4 ${
                                  selectedPerformanceMarketers.includes(pm.id) ? "opacity-100" : "opacity-0"
                                }`}
                              />
                              {pm.full_name || pm.email}
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  <p className="text-xs text-muted-foreground">Select multiple performance marketers for this client</p>
                </div>

                <div className="space-y-2 col-span-2">
                  <Label htmlFor="googleAdsCustomerId">Google Ads Account (Optional)</Label>
                  {adsAccountsError ? (
                    // MCC not connected or list failed — fall back to manual entry.
                    <>
                      <Input
                        id="googleAdsCustomerId"
                        {...register("googleAdsCustomerId")}
                        placeholder="e.g. 123-456-7890"
                        inputMode="numeric"
                      />
                      <p className="text-xs text-muted-foreground">
                        Couldn't load accounts ({adsAccountsError}). Enter the customer ID manually, or
                        connect Google Ads from the Clients page first.
                      </p>
                    </>
                  ) : (
                    <>
                      <Select
                        value={
                          watch("googleAdsCustomerId")
                            ? `${watch("googleAdsCustomerId")}|${watch("googleAdsLoginCustomerId") || ""}`
                            : "__none__"
                        }
                        onValueChange={(v) => {
                          if (v === "__none__") {
                            setValue("googleAdsCustomerId", "");
                            setValue("googleAdsLoginCustomerId", "");
                            return;
                          }
                          const [customerId, loginCustomerId] = v.split("|");
                          // Radix's hidden native <select> (used for HTML form
                          // compatibility) remounts whenever the set of options
                          // changes — e.g. when the async account list finishes
                          // loading right after a real value was just set. That
                          // remount can fire a spurious change event with an
                          // empty/unmatched value before the browser has a
                          // matching <option> to select. Ignore it instead of
                          // wiping out a value the user (or reset()) just set.
                          if (!customerId) return;
                          setValue("googleAdsCustomerId", customerId);
                          setValue("googleAdsLoginCustomerId", loginCustomerId);
                        }}
                      >
                        <SelectTrigger>
                          {/* Deliberately no custom `children` here — passing a
                              reactively-computed label to SelectValue causes an
                              intermittent Radix "removeChild" crash when it
                              recomputes at the same time the option list loads
                              or the popover closes. Plain placeholder-only mode
                              relies on Radix's own (slower-to-settle but stable)
                              label mirroring, which resolves correctly once the
                              form value and account list have both settled. */}
                          <SelectValue placeholder={adsAccountsLoading ? "Loading accounts…" : "Select an ad account"} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">
                            <span className="text-muted-foreground">None</span>
                          </SelectItem>
                          {adsAccounts.map((a) => (
                            <SelectItem key={a.customerId} value={`${a.customerId}|${a.loginCustomerId}`}>
                              {a.name} ({a.customerId})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">
                        Pick this client's Google Ads account. Pulls daily spend &amp; leads directly into
                        the dashboard.
                      </p>
                    </>
                  )}
                </div>

                <div className="space-y-2 col-span-2">
                  <Label htmlFor="metaAdAccountId">Meta Ads Account (Optional)</Label>
                  {metaAccountsError || metaManual ? (
                    <>
                      <Input
                        id="metaAdAccountId"
                        {...register("metaAdAccountId")}
                        placeholder="e.g. 1234567890"
                        inputMode="numeric"
                      />
                      <p className="text-xs text-muted-foreground">
                        {metaAccountsError
                          ? <>Couldn't load accounts ({metaAccountsError}). Enter the ad account ID manually, or set the Meta system-user token first.</>
                          : <>Enter the ad account ID (Ads Manager → account dropdown, digits after act_). Data loads only once the system user has been given access to this account.</>}
                      </p>
                      {metaManual && !metaAccountsError && (
                        <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => setMetaManual(false)}>
                          Back to the account list
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <Select
                        value={
                          watch("metaAdAccountId")
                            ? `${watch("metaAdAccountId")}|${watch("metaTokenIndex") ?? ""}`
                            : "__none__"
                        }
                        onValueChange={(v) => {
                          if (v === "__none__") {
                            setValue("metaAdAccountId", "");
                            setValue("metaTokenIndex", undefined);
                            return;
                          }
                          const [adAccountId, tokenIndex] = v.split("|");
                          // See the note on the Google Ads select above: ignore
                          // spurious empty values from Radix's native-select resync.
                          if (!adAccountId) return;
                          setValue("metaAdAccountId", adAccountId);
                          setValue("metaTokenIndex", tokenIndex === "" ? undefined : Number(tokenIndex));
                        }}
                      >
                        <SelectTrigger>
                          {/* See the note on the Google Ads select above. */}
                          <SelectValue placeholder={metaAccountsLoading ? "Loading accounts…" : "Select an ad account"} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">
                            <span className="text-muted-foreground">None</span>
                          </SelectItem>
                          {metaAccounts.map((a) => (
                            <SelectItem key={a.adAccountId} value={`${a.adAccountId}|${a.tokenIndex}`}>
                              {a.name} ({a.adAccountId})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">
                        Pick this client's Meta ad account. Pulls daily spend &amp; leads directly into the
                        dashboard. Not listed?{" "}
                        <button type="button" className="font-medium text-primary hover:underline" onClick={() => setMetaManual(true)}>
                          Enter the ID instead
                        </button>
                      </p>
                      {metaFailures.length > 0 && (
                        <p className="text-xs text-destructive">
                          {metaFailures.length === 1 ? "One Meta token" : `${metaFailures.length} Meta tokens`} couldn't list
                          {" "}{metaFailures.length === 1 ? "its" : "their"} accounts, so some ad accounts may be missing (token
                          {" "}{metaFailures.map((f) => `#${f.tokenIndex + 1}`).join(", ")}: {metaFailures[0].message.slice(0, 160)}).
                        </p>
                      )}
                    </>
                  )}
                </div>

                {metaPagesError || pagesManual ? (
                  <>
                    <div className="space-y-2">
                      <Label htmlFor="facebookPageId">Facebook Page ID (Optional)</Label>
                      <Input id="facebookPageId" {...register("facebookPageId")} placeholder="e.g. 105234567890123" inputMode="numeric" />
                      <p className="text-xs text-muted-foreground">
                        {metaPagesError
                          ? <>Couldn't load Pages ({metaPagesError}). Enter the ID manually (Business Suite → Settings → Page details).</>
                          : <>Meta Business Suite → Settings → Page details. Counts posts published this month on the Marketing tab.</>}
                      </p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="instagramAccountId">Instagram Account ID (Optional)</Label>
                      <Input id="instagramAccountId" {...register("instagramAccountId")} placeholder="e.g. 17841400000000000" inputMode="numeric" />
                      <p className="text-xs text-muted-foreground">
                        The Instagram professional account's numeric ID (Business settings → Instagram accounts). Needs the same Meta access as the Page.
                      </p>
                      {pagesManual && !metaPagesError && (
                        <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => setPagesManual(false)}>
                          Back to the lists
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="space-y-2">
                      <Label htmlFor="facebookPageId">Facebook Page (Optional)</Label>
                      <Select
                        value={watch("facebookPageId") || "__none__"}
                        onValueChange={(v) => {
                          if (!v) return; // spurious empty value from Radix's native-select resync
                          if (v === "__none__") { setValue("facebookPageId", ""); return; }
                          setValue("facebookPageId", v);
                          const page = metaPages.find((p) => p.pageId === v);
                          if (!page) return;
                          // The client keeps one Meta token for ads and posts: take the Page's when none is set.
                          if (!hasMetaToken) setValue("metaTokenIndex", page.tokenIndex);
                          // Offer the Page's connected Instagram account if none is chosen yet.
                          if (page.instagram && !watch("instagramAccountId")) setValue("instagramAccountId", page.instagram.id);
                        }}
                      >
                        <SelectTrigger id="facebookPageId">
                          <SelectValue placeholder={metaPagesLoading ? "Loading Pages…" : "Select a Page"} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__"><span className="text-muted-foreground">None</span></SelectItem>
                          {savedPageNotListed && (
                            <SelectItem value={watch("facebookPageId") as string}>Saved Page ({watch("facebookPageId")})</SelectItem>
                          )}
                          {pageOptions.map((p) => (
                            <SelectItem key={p.pageId} value={p.pageId}>{p.name} ({p.pageId})</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">
                        Counts posts published this month on the Marketing tab. Not listed?{" "}
                        <button type="button" className="font-medium text-primary hover:underline" onClick={() => setPagesManual(true)}>
                          Enter the IDs instead
                        </button>
                      </p>
                      {!metaPagesLoading && metaPagesFailures.length > 0 && (
                        <p className="text-xs text-destructive">
                          Meta refused to list Pages{metaPagesFailures.length > 1 ? ` for ${metaPagesFailures.length} tokens` : ""}:
                          {" "}{metaPagesFailures[0].message.slice(0, 200)}
                        </p>
                      )}
                      {!metaPagesLoading && metaPagesFailures.length === 0 && metaPages.length === 0 && (
                        <p className="text-xs text-destructive">
                          Meta returned no Pages. The Meta system user needs the client's Pages assigned in Business Manager
                          (Business settings → Users → System users → Add assets).
                        </p>
                      )}
                      {!metaPagesLoading && metaPages.length > 0 && pageOptions.length === 0 && (
                        <p className="text-xs text-destructive">
                          No Pages for this client's Meta token (#{Number(chosenToken) + 1}). Its Pages may sit under another Business Portfolio's token.
                        </p>
                      )}
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="instagramAccountId">Instagram Account (Optional)</Label>
                      <Select
                        value={watch("instagramAccountId") || "__none__"}
                        onValueChange={(v) => {
                          if (!v) return;
                          if (v === "__none__") { setValue("instagramAccountId", ""); return; }
                          setValue("instagramAccountId", v);
                          const page = metaPages.find((p) => p.instagram?.id === v);
                          if (page && !hasMetaToken) setValue("metaTokenIndex", page.tokenIndex);
                        }}
                      >
                        <SelectTrigger id="instagramAccountId">
                          <SelectValue placeholder={metaPagesLoading ? "Loading accounts…" : "Select an Instagram account"} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__"><span className="text-muted-foreground">None</span></SelectItem>
                          {savedInstagramNotListed && (
                            <SelectItem value={watch("instagramAccountId") as string}>Saved account ({watch("instagramAccountId")})</SelectItem>
                          )}
                          {instagramOptions.map((p) => (
                            <SelectItem key={p.instagram!.id} value={p.instagram!.id}>
                              @{p.instagram!.username} ({p.name})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">
                        Only Instagram accounts connected to a Page appear here. Picking a Page fills this in for you.
                      </p>
                    </div>
                  </>
                )}

                <div className="space-y-2 col-span-2">
                  <Label htmlFor="instagramUsername">Instagram username (Optional)</Label>
                  <Input
                    id="instagramUsername"
                    {...register("instagramUsername", {
                      validate: (v) =>
                        !v?.trim() ||
                        /^(https?:\/\/(www\.)?instagram\.com\/|@)?[A-Za-z0-9._]{1,30}(\/?([?#].*)?)?$/i.test(v.trim()) ||
                        "Enter a username like @clientname",
                    })}
                    placeholder="e.g. @clientname"
                  />
                  <p className="text-xs text-muted-foreground">
                    For clients who haven't shared their account: counts their public Instagram posts. Needs a Business or
                    Creator account, and is ignored when an Instagram account is selected above.
                  </p>
                  {errors.instagramUsername && (
                    <p className="text-xs text-destructive">{String(errors.instagramUsername.message)}</p>
                  )}
                </div>

                <div className="space-y-2 col-span-2">
                  <Label htmlFor="gbpLocationId">Google Business Profile (Optional)</Label>
                  {gbpError ? (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        <Input id="gbpAccountId" {...register("gbpAccountId")} placeholder="Account ID, e.g. 1234567890" inputMode="numeric" />
                        <Input id="gbpLocationId" {...register("gbpLocationId")} placeholder="Location ID, e.g. 9876543210" inputMode="numeric" />
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Couldn't load locations ({gbpError}). Enter the IDs manually, or connect Business Profile
                        from the Clients page first.
                      </p>
                    </>
                  ) : (
                    <>
                      <GbpLocationSelect
                        locations={gbpLocations}
                        loading={gbpLoading}
                        accountId={watch("gbpAccountId") || ""}
                        locationId={watch("gbpLocationId") || ""}
                        onChange={(accountId, locationId) => {
                          setValue("gbpAccountId", accountId);
                          setValue("gbpLocationId", locationId);
                        }}
                      />
                      <p className="text-xs text-muted-foreground">
                        Pick this client's Business Profile listing. Adds profile views, calls, directions, search
                        terms and reviews to the PDF report.
                      </p>
                    </>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="location">Location (Optional)</Label>
                  <Input id="location" {...register("location")} placeholder="e.g. Kompally, Hyderabad" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="configuration">Configuration (Optional)</Label>
                  <Input id="configuration" {...register("configuration")} placeholder="e.g. 1, 2 & 3 BHK" />
                </div>
                <p className="col-span-2 -mt-2 text-xs text-muted-foreground">Location and configuration appear on the monthly Excel report.</p>

                <div className="space-y-2 col-span-2">
                  <Label htmlFor="spendflowName">SpendFlow client name (Optional)</Label>
                  <Input id="spendflowName" {...register("spendflowName")} placeholder="e.g. Nifty" />
                  <p className="text-xs text-muted-foreground">
                    Only needed when this client has a different name in SpendFlow. Links its ad funds
                    without changing where its data comes from.
                  </p>
                </div>

                <div className="space-y-2 col-span-2">
                  <Label htmlFor="googleSheetsUrl">Google Sheets URL (Fallback)</Label>
                  <Input id="googleSheetsUrl" {...register("googleSheetsUrl")} placeholder="" />
                  <p className="text-xs text-muted-foreground">
                    Used only when no Google Ads account is selected above. Leave the account unset to sync
                    this client's spend &amp; leads from a spreadsheet instead.
                  </p>
                </div>

                <div className="space-y-2 col-span-2">
                  <Label htmlFor="gaPropertyId">GA4 Property ID (Optional)</Label>
                  <Input
                    id="gaPropertyId"
                    {...register("gaPropertyId")}
                    placeholder="e.g. 123456789"
                    inputMode="numeric"
                  />
                  <p className="text-xs text-muted-foreground">
                    Numeric GA4 Property ID (Analytics → Admin → Property details). Enables the SEO / GA4 tab.
                    Grant the service account "Viewer" access first.
                  </p>
                </div>
              </div>

              {watch("googleSheetsUrl") && (
                <>
                  <Separator className="my-4" />
                  <div className="space-y-4">
                    <h3 className="font-semibold text-lg">Google Sheets Configuration</h3>
                    <div className="space-y-2">
                      <Label htmlFor="googleSheetsApiKey">Google Sheets API Key (Optional)</Label>
                      <Input
                        id="googleSheetsApiKey"
                        {...register("googleSheetsApiKey")}
                        type="password"
                        placeholder="Leave blank for public sheets"
                      />
                      <p className="text-xs text-muted-foreground">
                        Only needed for private sheets. Public sheets can be synced without an API key.
                      </p>
                    </div>

                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <h4 className="font-medium">Column Mappings</h4>
                        <Button 
                          type="button" 
                          variant="outline" 
                          size="sm"
                          onClick={() => setEditMappings(!editMappings)}
                        >
                          <Pencil className="h-3 w-3 mr-1" />
                          {editMappings ? "Done" : "Edit"}
                        </Button>
                      </div>
                      
                      {!editMappings ? (
                        <div className="bg-muted/50 rounded-lg p-4 space-y-2 text-sm">
                          <div className="grid grid-cols-2 gap-2">
                            <span className="text-muted-foreground">Date Column:</span>
                            <span className="font-medium">{watch("sheetMappings.dateColumn") || "A"}</span>
                            <span className="text-muted-foreground">Date Format:</span>
                            <span className="font-medium">{watch("sheetMappings.dateFormat") || "dd/mm/yyyy"}</span>
                            <span className="text-muted-foreground">Meta Spend:</span>
                            <span className="font-medium">{watch("sheetMappings.metaSpendColumn") || "B"}</span>
                            <span className="text-muted-foreground">Meta Leads:</span>
                            <span className="font-medium">{watch("sheetMappings.metaLeadsColumn") || "C"}</span>
                            <span className="text-muted-foreground">Google Spend:</span>
                            <span className="font-medium">{watch("sheetMappings.googleSpendColumn") || "E"}</span>
                            <span className="text-muted-foreground">Google Leads:</span>
                            <span className="font-medium">{watch("sheetMappings.googleLeadsColumn") || "F"}</span>
                            <span className="text-muted-foreground">Positive Leads:</span>
                            <span className="font-medium">{watch("sheetMappings.positiveLeadsColumn") || "—"}</span>
                            <span className="text-muted-foreground">Google quality tab:</span>
                            <span className="font-medium">{watch("sheetMappings.googleQualityGid") ? `${watch("sheetMappings.googleQualityGid")} · col ${watch("sheetMappings.googleQualityColumn") || "?"}` : "—"}</span>
                            <span className="text-muted-foreground">Meta quality tab:</span>
                            <span className="font-medium">{watch("sheetMappings.metaQualityGid") ? `${watch("sheetMappings.metaQualityGid")} · col ${watch("sheetMappings.metaQualityColumn") || "?"}` : "—"}</span>
                          </div>
                        </div>
                      ) : (
                        <>
                          <p className="text-sm text-muted-foreground">
                            Enter the column letters (A, B, C, etc.) for each data field in your Google Sheet
                          </p>
                          <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                              <Label htmlFor="dateColumn">Date Column *</Label>
                              <Input
                                id="dateColumn"
                                {...register("sheetMappings.dateColumn")}
                                placeholder="e.g., A"
                                maxLength={2}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor="dateFormat">Date Format</Label>
                              <Select
                                value={watch("sheetMappings.dateFormat") || "dd/mm/yyyy"}
                                onValueChange={(value) => setValue("sheetMappings.dateFormat", value)}
                              >
                                <SelectTrigger>
                                  <SelectValue placeholder="Select format" />
                                </SelectTrigger>
                                <SelectContent>
                                  {DATE_FORMAT_OPTIONS.map((opt) => (
                                    <SelectItem key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor="metaSpendColumn">Meta Spend Column</Label>
                              <Input
                                id="metaSpendColumn"
                                {...register("sheetMappings.metaSpendColumn")}
                                placeholder="e.g., B"
                                maxLength={2}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor="metaLeadsColumn">Meta Leads Column</Label>
                              <Input
                                id="metaLeadsColumn"
                                {...register("sheetMappings.metaLeadsColumn")}
                                placeholder="e.g., C"
                                maxLength={2}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor="googleSpendColumn">Google Spend Column</Label>
                              <Input
                                id="googleSpendColumn"
                                {...register("sheetMappings.googleSpendColumn")}
                                placeholder="e.g., E"
                                maxLength={2}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor="googleLeadsColumn">Google Leads Column</Label>
                              <Input
                                id="googleLeadsColumn"
                                {...register("sheetMappings.googleLeadsColumn")}
                                placeholder="e.g., F"
                                maxLength={2}
                              />
                            </div>
                            <div className="space-y-2 sm:col-span-2 border-t pt-3">
                              <p className="text-sm font-medium">Lead quality tabs (optional)</p>
                              <p className="text-xs text-muted-foreground">
                                If the sheet has one tab of leads per channel with a Quality column, enter the tab's number (the gid at the end of its address) and the Quality column letter. Dates are read from column A.
                              </p>
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor="googleQualityGid">Google leads tab (gid)</Label>
                              <Input id="googleQualityGid" {...register("sheetMappings.googleQualityGid")} placeholder="e.g., 692232117" />
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor="googleQualityColumn">Google Quality column</Label>
                              <Input id="googleQualityColumn" {...register("sheetMappings.googleQualityColumn")} placeholder="e.g., F" maxLength={2} />
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor="metaQualityGid">Meta leads tab (gid)</Label>
                              <Input id="metaQualityGid" {...register("sheetMappings.metaQualityGid")} placeholder="e.g., 146434981" />
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor="metaQualityColumn">Meta Quality column</Label>
                              <Input id="metaQualityColumn" {...register("sheetMappings.metaQualityColumn")} placeholder="e.g., J" maxLength={2} />
                            </div>
                            <div className="space-y-2 sm:col-span-2 border-t pt-3">
                              <Label htmlFor="positiveLeadsColumn">Positive Leads Column (optional)</Label>
                              <Input
                                id="positiveLeadsColumn"
                                {...register("sheetMappings.positiveLeadsColumn")}
                                placeholder="e.g., Q"
                                maxLength={2}
                              />
                              <p className="text-xs text-muted-foreground">
                                Daily positive leads (all channels) from the quality check. Feeds the Positive % and the report's Quality tab.
                              </p>
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="space-y-4">
              <h3 className="font-semibold text-lg">Marketing Activities</h3>
              <p className="text-sm text-muted-foreground">
                Click on existing activities below or type a new one
              </p>

              {/* Available activities as pills */}
              {availableActivities.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {availableActivities.map((activity) => (
                    <Badge
                      key={activity.id}
                      variant="outline"
                      className="cursor-pointer hover:bg-primary hover:text-primary-foreground transition-colors py-1.5 px-3"
                      onClick={() => addActivityFromPill(activity.displayName)}
                    >
                      <Plus className="h-3 w-3 mr-1" />
                      {activity.displayName}
                    </Badge>
                  ))}
                </div>
              )}
              
              {/* Add new activity input */}
              <div className="flex items-center gap-2">
                <Input
                  value={newActivityName}
                  onChange={(e) => setNewActivityName(e.target.value)}
                  placeholder="Type new activity name..."
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addActivity();
                    }
                  }}
                  className="flex-1"
                />
                <Button type="button" onClick={addActivity} size="sm">
                  <Plus className="h-4 w-4 mr-1" />
                  Add
                </Button>
              </div>

              {/* List of activities */}
              {clientActivities.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4 bg-muted/50 rounded-lg">
                  No activities added yet. Type an activity name above to add one.
                </p>
              ) : (
                <div className="space-y-3">
                  {clientActivities.map((activity, index) => (
                    <div key={index} className="flex items-center gap-3 p-3 bg-muted/50 rounded-lg">
                      <div className="flex-1">
                        <p className="font-medium">{activity.name}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Label className="text-xs text-muted-foreground whitespace-nowrap">Target:</Label>
                        <Input
                          type="number"
                          min="0"
                          value={activity.target}
                          onChange={(e) => updateActivityTarget(index, parseInt(e.target.value) || 0)}
                          onWheel={(e) => e.currentTarget.blur()}
                          className="w-20 h-8"
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => removeActivity(index)}
                          className="text-destructive hover:text-destructive h-8 w-8 p-0"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-4">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit">{client ? "Update Client" : "Create Client"}</Button>
            </div>
          </form>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
};
