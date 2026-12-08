import { useState, useEffect, useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useClientData } from "@/hooks/useClientData";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Plus, Edit, Trash2, ArrowLeft, Search } from "lucide-react";
import { ClientFormDialog } from "@/components/client-management/ClientFormDialog";
import { Client } from "@/types/dashboard";
import { SUPABASE_URL } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { EmptyState } from "@/components/ui/empty-state";

const ClientManagement = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, loading: authLoading, isAdmin, isPodManager, isAccountManager, isTeamLead, isPerformanceTeam, userRoles } = useAuth();
  // A user can create clients if they manage a pod already, OR hold the
  // pod_manager role but haven't been assigned a pod yet (newly onboarded).
  const canCreateClient = isAdmin() || isPodManager() || userRoles.includes('pod_manager');
  const { clients, addClient, updateClient, deleteClient, getClient } = useClientData();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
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

  useEffect(() => {
    if (!authLoading) {
      if (!user) {
        navigate('/login');
      } else if (!canCreateClient && !isAccountManager() && !isTeamLead() && !isPerformanceTeam()) {
        toast.error('Access denied.');
        navigate('/');
      }
    }
  }, [user, authLoading, canCreateClient, isAccountManager, isTeamLead, isPerformanceTeam, navigate]);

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

  // One-time Business Profile authorization, through the same OAuth function
  const connectGoogleBusiness = () => {
    window.location.href = `${SUPABASE_URL}/functions/v1/google-ads-oauth?start=gbp`;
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
      <div className="min-h-screen flex items-center justify-center">
        <LoadingSpinner text="Checking permissions..." size="lg" />
      </div>
    );
  }

  return (
    <div className="min-h-screen app-bg">
      <div className="container mx-auto py-8 px-6">
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-4">
            <Button variant="outline" onClick={() => navigate("/")}>
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back to Home
            </Button>
            <h1 className="text-3xl font-bold">Client Management</h1>
          </div>
          <div className="flex items-center gap-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search clients..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 w-[250px]"
              />
            </div>
            {isAdmin() && (
              <Button variant="outline" onClick={connectGoogleAds}>
                Connect Google Ads
              </Button>
            )}
            {isAdmin() && (
              <Button variant="outline" onClick={connectGoogleBusiness}>
                Connect Business Profile
              </Button>
            )}
            {canCreateClient && (
              <Button onClick={handleAddClient}>
                <Plus className="h-4 w-4 mr-2" />
                Add New Client
              </Button>
            )}
          </div>
        </div>

        <div className="grid gap-4">
          {filteredClients.length === 0 && searchQuery && (
            <EmptyState
              icon={Search}
              title="No clients match your search"
              description={`Nothing found for "${searchQuery}". Try a different name.`}
            />
          )}
          {filteredClients.map((client) => (
            <Card key={client.id} className="transition-shadow duration-200 hover:shadow-md">
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div>
                    <CardTitle>{client.displayName}</CardTitle>
                  </div>
                   <div className="flex gap-2">
                     <Button
                       variant="outline"
                       size="sm"
                       onClick={() => navigate(`/dashboard/${client.id}`)}
                     >
                       View Dashboard
                     </Button>
                     {/* Anyone who can see this client (RLS-scoped list above) can edit it now. */}
                     <Button
                       variant="outline"
                       size="sm"
                       onClick={() => handleEditClient(client)}
                     >
                       <Edit className="h-4 w-4" />
                     </Button>
                     {(isAdmin() || isPodManager()) && (
                       <Button
                         variant="destructive"
                         size="sm"
                         onClick={() => handleDeleteClient(client.id)}
                       >
                         <Trash2 className="h-4 w-4" />
                       </Button>
                     )}
                   </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <p className="text-muted-foreground">Client Name</p>
                    <p className="font-semibold">{client.name}</p>
                  </div>
                  {client.googleSheetsUrl && (
                    <div>
                      <p className="text-muted-foreground">Google Sheets</p>
                      <p className="font-semibold text-xs truncate">Connected</p>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <ClientFormDialog
          open={isDialogOpen}
          onOpenChange={setIsDialogOpen}
          client={editingClient}
          onSave={handleSaveClient}
        />
      </div>
    </div>
  );
};

export default ClientManagement;
