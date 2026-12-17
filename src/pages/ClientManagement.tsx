import { useState, useEffect, useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useClientData } from "@/hooks/useClientData";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Plus, Edit, Trash2, ArrowLeft, Search, FileSpreadsheet, ExternalLink, Building2 } from "lucide-react";
import { ClientFormDialog } from "@/components/client-management/ClientFormDialog";
import { BulkLinkMetaPagesDialog } from "@/components/client-management/BulkLinkMetaPagesDialog";
import { Client } from "@/types/dashboard";
import { supabase, SUPABASE_URL } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { ClientCardSkeleton, PageHeaderSkeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { Navbar } from "@/components/Navbar";

const ClientManagement = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, loading: authLoading, isAdmin, isPodManager, isAccountManager, isTeamLead, isPerformanceTeam, userRoles } = useAuth();
  // A user can create clients if they manage a pod already, OR hold the
  // pod_manager role but haven't been assigned a pod yet (newly onboarded).
  const canCreateClient = isAdmin() || isPodManager() || userRoles.includes('pod_manager');
  const { clients, addClient, updateClient, deleteClient, getClient, refetch, loading: clientsLoading } = useClientData();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isBulkLinkOpen, setIsBulkLinkOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  // Handle edit query param from dashboard
  useEffect(() => {
    const editId = searchParams.get("edit");
    if (editId && clients.length > 0) {
      const clientToEdit = getClient(editId);
      if (clientToEdit) {
        setEditingClient(clientToEdit);
        setIsDialogOpen(true);
        setSearchParams({});
      }
    }
  }, [searchParams, clients, getClient, setSearchParams]);

  // Surface the result of the Business Profile OAuth handshake (?googleBusiness=<status>).
  useEffect(() => {
    const status = searchParams.get("googleBusiness");
    if (!status) return;
    if (status === "connected") {
      toast.success("Google Business Profile connected");
    } else if (status === "no_refresh_token") {
      toast.error("Google did not return a refresh token. Remove app access at myaccount.google.com and try again.");
    } else {
      toast.error("Failed to connect Google Business Profile");
    }
    searchParams.delete("googleBusiness");
    setSearchParams(searchParams, { replace: true });
  }, [searchParams, setSearchParams]);

  // Surface the result of the Google Ads OAuth handshake (?googleAds=<status>).
  useEffect(() => {
    const status = searchParams.get("googleAds");
    if (!status) return;
    if (status === "connected") {
      toast.success("Google Ads account connected");
    } else if (status === "no_refresh_token") {
      toast.error("Google did not return a refresh token. Remove app access at myaccount.google.com and try again.");
    } else {
      toast.error("Failed to connect Google Ads account");
    }
    searchParams.delete("googleAds");
    setSearchParams(searchParams, { replace: true });
  }, [searchParams, setSearchParams]);

  const userCanAccess = canCreateClient || isAccountManager() || isTeamLead() || isPerformanceTeam();

  useEffect(() => {
    if (!authLoading) {
      if (!user) {
        navigate('/login');
      } else if (!userCanAccess) {
        toast.error('Access denied.');
        navigate('/');
      }
    }
  }, [user, authLoading, userCanAccess, navigate]);

  const filteredClients = useMemo(() => {
    if (!searchQuery.trim()) return clients;
    return clients.filter((c) =>
      c.displayName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.name.toLowerCase().includes(searchQuery.toLowerCase())
    );
  }, [clients, searchQuery]);

  const handleAddClient = () => {
    setEditingClient(null);
    setIsDialogOpen(true);
  };

  // One-time MCC authorization: opens Google's consent screen. On return the
  // edge function stores the MCC refresh token and redirects to ?googleAds=...
  const connectGoogleAds = () => {
    window.location.href = `${SUPABASE_URL}/functions/v1/google-ads-oauth?start=1`;
  };

  // One-time Business Profile authorization, through the same OAuth function.
  // The function checks this admin's session before handing out the consent URL.
  const connectGoogleBusiness = async () => {
    const { data, error } = await supabase.functions.invoke("google-ads-oauth");
    if (error || !data?.url) {
      toast.error(error?.message || "Could not start the Google connection");
      return;
    }
    window.location.href = data.url;
  };

  const handleEditClient = (client: Client) => {
    setEditingClient(client);
    setIsDialogOpen(true);
  };

  const handleSaveClient = async (client: Client) => {
    try {
      if (editingClient) {
        await updateClient(client.id, client);
        toast.success("Client updated successfully");
      } else {
        await addClient(client);
        toast.success("Client added successfully");
      }
      setIsDialogOpen(false);
      setEditingClient(null);
    } catch (error: any) {
      console.error('Error saving client:', error);
      toast.error('Failed to save client: ' + (error?.message || 'Unknown error'));
    }
  };

  const handleDeleteClient = async (clientId: string) => {
    if (confirm("Are you sure you want to delete this client?")) {
      try {
        await deleteClient(clientId);
      } catch (error) {
        console.error('Error deleting client:', error);
        alert('Failed to delete client. Please try again.');
      }
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen app-bg flex flex-col">
        <Navbar />
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8">
          <PageHeaderSkeleton />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <ClientCardSkeleton key={i} />
            ))}
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen app-bg flex flex-col">
      <Navbar onAddClient={canCreateClient ? handleAddClient : undefined} />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8">
        {/* Editorial Page Header */}
        <div className="bg-white rounded-card border border-hairline p-6 sm:p-8 shadow-level1 mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-gold" />
              <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-neutralx-secondary">
                Configuration
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold font-display tracking-tight text-ink flex items-center gap-2.5">
              <Building2 className="h-6 w-6 text-gold shrink-0" />
              Client Directory & Integrations
            </h1>
            <p className="text-sm text-neutralx-secondary">
              Manage client portfolio profiles, connected Google Ads, Meta Ad accounts, and sheets.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-neutralx-secondary" />
              <Input
                placeholder="Search clients..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10 w-[240px] h-10 rounded-full text-xs"
              />
            </div>
            {isAdmin() && (
              <Button variant="outline" size="sm" onClick={connectGoogleAds} className="h-10 px-4 rounded-full font-semibold">
                Connect Google Ads
              </Button>
            )}
            {isAdmin() && (
              <Button variant="outline" onClick={connectGoogleBusiness}>
                Connect Business Profile
              </Button>
            )}
            {(isAdmin() || isPodManager()) && (
              <Button variant="outline" size="sm" onClick={() => setIsBulkLinkOpen(true)} className="h-10 px-4 rounded-full font-semibold">
                Link Meta Pages
              </Button>
            )}
            {canCreateClient && (
              <Button onClick={handleAddClient} size="sm" className="h-10 px-5 rounded-full bg-gold text-ink font-semibold hover:bg-gold-bright shadow-level1">
                <Plus className="h-4 w-4 mr-1.5" />
                Add Client
              </Button>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {clientsLoading ? (
            Array.from({ length: 6 }).map((_, i) => (
              <ClientCardSkeleton key={i} />
            ))
          ) : filteredClients.length === 0 && searchQuery ? (
            <div className="col-span-full">
              <EmptyState
                icon={Search}
                title="No clients match your search"
                description={`Nothing found for "${searchQuery}". Try a different name.`}
              />
            </div>
          ) : filteredClients.length === 0 ? (
            <div className="col-span-full">
              <EmptyState
                icon={Building2}
                title="No clients found"
                description="Add your first client to start configuring integrations."
              />
            </div>
          ) : (
            filteredClients.map((client) => (
            <div
              key={client.id}
              className="bg-white rounded-card border border-hairline p-5 shadow-level1 hover:shadow-level2 transition-all flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="min-w-0">
                    <h3 className="font-display font-bold text-base text-ink truncate">
                      {client.displayName}
                    </h3>
                    <p className="text-xs text-neutralx-secondary truncate font-mono mt-0.5">
                      {client.name}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="w-8 h-8 rounded-full text-neutralx-secondary hover:text-ink hover:bg-hover"
                      onClick={() => handleEditClient(client)}
                      title="Edit Client"
                    >
                      <Edit className="h-3.5 w-3.5" />
                    </Button>
                    {(isAdmin() || isPodManager()) && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="w-8 h-8 rounded-full text-neutralx-secondary hover:text-danger hover:bg-danger-tint"
                        onClick={() => handleDeleteClient(client.id)}
                        title="Delete Client"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>

                {/* Connection Status Badges */}
                <div className="flex flex-wrap gap-2 pt-2 border-t border-hairline/60 mb-4">
                  {client.googleSheetsUrl ? (
                    <span className="badge-success text-[11px]">
                      <FileSpreadsheet className="h-3 w-3 mr-1" />
                      Sheets Linked
                    </span>
                  ) : (
                    <span className="badge-info text-[11px]">No Sheets</span>
                  )}
                  {client.metaAdAccountId && (
                    <span className="badge-gold text-[11px]">Meta Active</span>
                  )}
                  {client.googleAdsCustomerId && (
                    <span className="badge-gold text-[11px]">Google Ads</span>
                  )}
                </div>
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate(`/dashboard/${client.id}`)}
                className="w-full h-9 rounded-full font-semibold text-xs hover:bg-gold hover:text-ink hover:border-gold transition-colors"
              >
                <span>View Dashboard</span>
                <ExternalLink className="h-3 w-3 ml-1.5 opacity-60" />
              </Button>
            </div>
          )))}
        </div>

        <BulkLinkMetaPagesDialog
          open={isBulkLinkOpen}
          onOpenChange={setIsBulkLinkOpen}
          clients={clients}
          onSaved={() => { refetch(); }}
        />

        <ClientFormDialog
          open={isDialogOpen}
          onOpenChange={setIsDialogOpen}
          client={editingClient}
          onSave={handleSaveClient}
        />
      </main>
    </div>
  );
};

export default ClientManagement;
