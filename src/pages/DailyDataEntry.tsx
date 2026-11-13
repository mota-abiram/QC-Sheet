import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useClientData } from "@/hooks/useClientData";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ArrowLeft, Plus } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { MarketingActivity } from "@/types/dashboard";
import { useAuth } from "@/hooks/useAuth";
import { Skeleton } from "@/components/ui/skeleton";
import { Navbar } from "@/components/Navbar";

const DailyDataEntry = () => {
  const { clientId } = useParams();
  const navigate = useNavigate();
  const { getClient, loading: clientsLoading } = useClientData();
  const { toast } = useToast();
  const { loading: authLoading, isAdmin, isPerformanceTeam, isTeamLead, isPodManager } = useAuth();
  const client = clientId ? getClient(clientId) : null;

  // Matches the daily_performance RLS policy — account managers and other
  // roles with client access can view the dashboard but can't write
  // performance data, so this page isn't for them even if they land on the URL.
  useEffect(() => {
    if (!authLoading && !(isAdmin() || isPerformanceTeam() || isTeamLead() || isPodManager())) {
      toast({ title: "Access denied", description: "You don't have permission to add daily data.", variant: "destructive" });
      navigate(clientId ? `/dashboard/${clientId}` : "/");
    }
  }, [authLoading, isAdmin, isPerformanceTeam, isTeamLead, isPodManager, clientId, navigate, toast]);

  const [formData, setFormData] = useState({
    date: new Date().toISOString().split('T')[0],
    googleSpend: 0,
    googleLeads: 0,
    googleCPL: 0,
    metaSpend: 0,
    metaLeads: 0,
    metaCPL: 0,
    averageCPL: 0,
  });

  const [marketingData, setMarketingData] = useState<MarketingActivity>({
    fbInsta: 0,
    linkedinBlogs: 0,
    whatsappBlast: 0,
    emailMarketing: 0,
    website: 0,
    youtube: 0,
    adroll: 0,
  });

  const [existingData, setExistingData] = useState<any[]>([]);

  useEffect(() => {
    if (clientId) {
      fetchExistingData();
    }
  }, [clientId]);

  const fetchExistingData = async () => {
    if (!clientId) return;

    const { data, error } = await supabase
      .from('daily_performance')
      .select('*')
      .eq('client_id', clientId)
      .order('date', { ascending: false })
      .limit(20);

    if (!error && data) {
      setExistingData(data);
    }
  };

  if (clientsLoading) {
    return (
      <div className="min-h-screen app-bg flex flex-col">
        <Navbar />
        <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
          <div className="bg-white dark:bg-[#17161D] rounded-card border border-hairline dark:border-[#2D2B35] p-6 sm:p-8 shadow-level1 space-y-4 animate-pulse">
            <Skeleton className="h-6 w-48 rounded" />
            <Skeleton className="h-4 w-72 rounded" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4">
              <Skeleton className="h-11 rounded-field" />
              <Skeleton className="h-11 rounded-field" />
              <Skeleton className="h-11 rounded-field" />
              <Skeleton className="h-11 rounded-field" />
            </div>
            <Skeleton className="h-10 w-36 rounded-full" />
          </div>
        </main>
      </div>
    );
  }

  if (!client) {
    return (
      <div className="min-h-screen app-bg flex items-center justify-center">
        <Card>
          <CardHeader>
            <CardTitle>Client Not Found</CardTitle>
            <CardDescription>The requested client could not be found.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => navigate("/")}>Go to Home</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const handleChange = (field: string, value: string) => {
    const numValue = parseFloat(value) || 0;
    setFormData(prev => {
      const updated = { ...prev, [field]: numValue };

      // Auto-calculate CPLs
      if (field === 'googleSpend' || field === 'googleLeads') {
        updated.googleCPL = updated.googleLeads > 0
          ? Math.round(updated.googleSpend / updated.googleLeads)
          : 0;
      }
      if (field === 'metaSpend' || field === 'metaLeads') {
        updated.metaCPL = updated.metaLeads > 0
          ? Math.round(updated.metaSpend / updated.metaLeads)
          : 0;
      }

      // Calculate average CPL
      const totalSpend = updated.googleSpend + updated.metaSpend;
      const totalLeads = updated.googleLeads + updated.metaLeads;
      updated.averageCPL = totalLeads > 0
        ? Math.round(totalSpend / totalLeads)
        : 0;

      return updated;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!clientId) return;

    const date = new Date(formData.date);
    const month = date.getMonth() + 1;
    const year = date.getFullYear();

    try {
      // Save performance data
      const { data: existing } = await supabase
        .from('daily_performance')
        .select('id')
        .eq('client_id', clientId)
        .eq('date', formData.date)
        .maybeSingle();

      if (existing) {
        const { error } = await supabase
          .from('daily_performance')
          .update({
            google_spend: formData.googleSpend,
            google_leads: formData.googleLeads,
            google_cpl: formData.googleCPL,
            meta_spend: formData.metaSpend,
            meta_leads: formData.metaLeads,
            meta_cpl: formData.metaCPL,
            average_cpl: formData.averageCPL,
          })
          .eq('id', existing.id);

        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('daily_performance')
          .insert({
            client_id: clientId,
            date: formData.date,
            month,
            year,
            google_spend: formData.googleSpend,
            google_leads: formData.googleLeads,
            google_cpl: formData.googleCPL,
            meta_spend: formData.metaSpend,
            meta_leads: formData.metaLeads,
            meta_cpl: formData.metaCPL,
            average_cpl: formData.averageCPL,
          });

        if (error) throw error;
      }

      // Save marketing activities data
      const { data: existingActivity } = await supabase
        .from('marketing_activities')
        .select('id')
        .eq('client_id', clientId)
        .eq('date', formData.date)
        .maybeSingle();

      if (existingActivity) {
        const { error } = await supabase
          .from('marketing_activities')
          .update({
            fb_insta: marketingData.fbInsta,
            linkedin_blogs: marketingData.linkedinBlogs,
            whatsapp_blast: marketingData.whatsappBlast,
            email_marketing: marketingData.emailMarketing,
            website: marketingData.website,
            youtube: marketingData.youtube,
            adroll: marketingData.adroll,
          })
          .eq('id', existingActivity.id);

        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('marketing_activities')
          .insert({
            client_id: clientId,
            date: formData.date,
            month,
            year,
            fb_insta: marketingData.fbInsta,
            linkedin_blogs: marketingData.linkedinBlogs,
            whatsapp_blast: marketingData.whatsappBlast,
            email_marketing: marketingData.emailMarketing,
            website: marketingData.website,
            youtube: marketingData.youtube,
            adroll: marketingData.adroll,
          });

        if (error) throw error;
      }

      toast({
        title: "Data Saved",
        description: `All data for ${formData.date} has been saved successfully.`,
      });

      // Reset forms
      setFormData({
        date: new Date().toISOString().split('T')[0],
        googleSpend: 0,
        googleLeads: 0,
        googleCPL: 0,
        metaSpend: 0,
        metaLeads: 0,
        metaCPL: 0,
        averageCPL: 0,
      });

      setMarketingData({
        fbInsta: 0,
        linkedinBlogs: 0,
        whatsappBlast: 0,
        emailMarketing: 0,
        website: 0,
        youtube: 0,
        adroll: 0,
      });

      fetchExistingData();
    } catch (error) {
      console.error('Error saving data:', error);
      toast({
        title: "Error",
        description: "Failed to save data. Please try again.",
        variant: "destructive",
      });
    }
  };

  return (
    <div className="min-h-screen app-bg flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Editorial Header Banner */}
        <div className="bg-white rounded-card border border-hairline p-6 sm:p-8 shadow-level1 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-gold" />
              <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-neutralx-secondary">
                Manual Performance Entry
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold font-display tracking-tight text-ink">
              Daily Data Entry · {client?.displayName}
            </h1>
            <p className="text-sm text-neutralx-secondary">
              Input verified daily ad spends, leads, and marketing activity outputs.
            </p>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate(`/dashboard/${clientId}`)}
            className="h-10 px-5 rounded-full font-semibold shrink-0"
          >
            <ArrowLeft className="h-4 w-4 mr-1.5" />
            Back to Dashboard
          </Button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Daily Performance Data</CardTitle>
              <CardDescription>
                Enter daily spend and leads data. CPL will be calculated automatically.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="date">Date</Label>
                <Input
                  id="date"
                  type="date"
                  value={formData.date}
                  onChange={(e) => setFormData(prev => ({ ...prev, date: e.target.value }))}
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="googleSpend">Google Spend (₹)</Label>
                  <Input
                    id="googleSpend"
                    type="number"
                    value={formData.googleSpend || ''}
                    onChange={(e) => handleChange('googleSpend', e.target.value)}
                    onWheel={(e) => e.currentTarget.blur()}
                    placeholder="0"
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="googleLeads">Google Leads</Label>
                  <Input
                    id="googleLeads"
                    type="number"
                    value={formData.googleLeads || ''}
                    onChange={(e) => handleChange('googleLeads', e.target.value)}
                    onWheel={(e) => e.currentTarget.blur()}
                    placeholder="0"
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="metaSpend">Meta Spend (₹)</Label>
                  <Input
                    id="metaSpend"
                    type="number"
                    value={formData.metaSpend || ''}
                    onChange={(e) => handleChange('metaSpend', e.target.value)}
                    onWheel={(e) => e.currentTarget.blur()}
                    placeholder="0"
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="metaLeads">Meta Leads</Label>
                  <Input
                    id="metaLeads"
                    type="number"
                    value={formData.metaLeads || ''}
                    onChange={(e) => handleChange('metaLeads', e.target.value)}
                    onWheel={(e) => e.currentTarget.blur()}
                    placeholder="0"
                    required
                  />
                </div>
              </div>

              <div className="bg-muted p-4 rounded-md space-y-2">
                <h4 className="font-medium">Auto-calculated CPL:</h4>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-sm">
                  <div>
                    <p className="text-muted-foreground">Google CPL</p>
                    <p className="font-semibold">₹{formData.googleCPL}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Meta CPL</p>
                    <p className="font-semibold">₹{formData.metaCPL}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Total Spend</p>
                    <p className="font-semibold">₹{(formData.googleSpend + formData.metaSpend).toLocaleString()}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Total Leads</p>
                    <p className="font-semibold">{formData.googleLeads + formData.metaLeads}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Average Spend</p>
                    <p className="font-semibold">₹{formData.averageCPL}</p>
                  </div>
                </div>
              </div>

            </CardContent>
          </Card>

          {client?.enabledActivities && (
            <Card>
              <CardHeader>
                <CardTitle>Marketing Activities</CardTitle>
                <CardDescription>
                  Enter the count of marketing activities for this date.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-4">
                  {client.enabledActivities.fbInsta && (
                    <div className="space-y-2">
                      <Label htmlFor="fbInsta">FB & Instagram</Label>
                      <Input
                        id="fbInsta"
                        type="number"
                        min="0"
                        value={marketingData.fbInsta || ''}
                        onChange={(e) => setMarketingData(prev => ({ ...prev, fbInsta: parseInt(e.target.value) || 0 }))}
                        onWheel={(e) => e.currentTarget.blur()}
                        placeholder="0"
                      />
                    </div>
                  )}
                  {client.enabledActivities.linkedinBlogs && (
                    <div className="space-y-2">
                      <Label htmlFor="linkedinBlogs">LinkedIn Blogs</Label>
                      <Input
                        id="linkedinBlogs"
                        type="number"
                        min="0"
                        value={marketingData.linkedinBlogs || ''}
                        onChange={(e) => setMarketingData(prev => ({ ...prev, linkedinBlogs: parseInt(e.target.value) || 0 }))}
                        onWheel={(e) => e.currentTarget.blur()}
                        placeholder="0"
                      />
                    </div>
                  )}
                  {client.enabledActivities.whatsappBlast && (
                    <div className="space-y-2">
                      <Label htmlFor="whatsappBlast">WhatsApp Blast</Label>
                      <Input
                        id="whatsappBlast"
                        type="number"
                        min="0"
                        value={marketingData.whatsappBlast || ''}
                        onChange={(e) => setMarketingData(prev => ({ ...prev, whatsappBlast: parseInt(e.target.value) || 0 }))}
                        onWheel={(e) => e.currentTarget.blur()}
                        placeholder="0"
                      />
                    </div>
                  )}
                  {client.enabledActivities.emailMarketing && (
                    <div className="space-y-2">
                      <Label htmlFor="emailMarketing">Email Marketing</Label>
                      <Input
                        id="emailMarketing"
                        type="number"
                        min="0"
                        value={marketingData.emailMarketing || ''}
                        onChange={(e) => setMarketingData(prev => ({ ...prev, emailMarketing: parseInt(e.target.value) || 0 }))}
                        onWheel={(e) => e.currentTarget.blur()}
                        placeholder="0"
                      />
                    </div>
                  )}
                  {client.enabledActivities.website && (
                    <div className="space-y-2">
                      <Label htmlFor="website">Website</Label>
                      <Input
                        id="website"
                        type="number"
                        min="0"
                        value={marketingData.website || ''}
                        onChange={(e) => setMarketingData(prev => ({ ...prev, website: parseInt(e.target.value) || 0 }))}
                        onWheel={(e) => e.currentTarget.blur()}
                        placeholder="0"
                      />
                    </div>
                  )}
                  {client.enabledActivities.youtube && (
                    <div className="space-y-2">
                      <Label htmlFor="youtube">YouTube</Label>
                      <Input
                        id="youtube"
                        type="number"
                        min="0"
                        value={marketingData.youtube || ''}
                        onChange={(e) => setMarketingData(prev => ({ ...prev, youtube: parseInt(e.target.value) || 0 }))}
                        onWheel={(e) => e.currentTarget.blur()}
                        placeholder="0"
                      />
                    </div>
                  )}
                  {client.enabledActivities.adroll && (
                    <div className="space-y-2">
                      <Label htmlFor="adroll">AdRoll</Label>
                      <Input
                        id="adroll"
                        type="number"
                        min="0"
                        value={marketingData.adroll || ''}
                        onChange={(e) => setMarketingData(prev => ({ ...prev, adroll: parseInt(e.target.value) || 0 }))}
                        onWheel={(e) => e.currentTarget.blur()}
                        placeholder="0"
                      />
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          <Button type="submit" size="lg" className="w-full">
            <Plus className="h-4 w-4 mr-2" />
            Save All Data
          </Button>
        </form>

        <div className="grid lg:grid-cols-1 gap-6 mt-6">

          <Card>
            <CardHeader>
              <CardTitle>Recent Entries</CardTitle>
              <CardDescription>
                Last 20 data entries
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-2 max-h-[500px] overflow-y-auto">
                {existingData.map((perf) => (
                  <div
                    key={perf.id}
                    className="border rounded-md p-3 hover:bg-muted/50 transition-colors"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-medium">{perf.date}</span>
                      <span className="text-sm text-muted-foreground">
                        Avg Spend: ₹{Number(perf.average_cpl)}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
                      <div>
                        <span className="text-muted-foreground">Google: </span>
                        <span>₹{Number(perf.google_spend).toLocaleString()} / {perf.google_leads} leads</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Meta: </span>
                        <span>₹{Number(perf.meta_spend).toLocaleString()} / {perf.meta_leads} leads</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground font-semibold">Total: </span>
                        <span className="font-semibold">₹{(Number(perf.google_spend) + Number(perf.meta_spend)).toLocaleString()} / {perf.google_leads + perf.meta_leads} leads</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
};

export default DailyDataEntry;
