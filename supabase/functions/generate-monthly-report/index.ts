import { authorizeSyncRequest } from "../_shared/sync-auth.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.76.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface MonthlyData {
  client: any;
  scope: any;
  dailyPerformance: any[];
  marketingActivities: Record<string, any>;
  metrics: any;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const auth = await authorizeSyncRequest(req);
  if (!auth.ok) {
    return new Response(JSON.stringify({ success: false, error: auth.error }), {
      status: auth.status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const { clientId, month, year } = await req.json();

    if (!clientId || !month || !year) {
      throw new Error('Missing required parameters: clientId, month, year');
    }

    console.log(`Generating report for client ${clientId}, ${month}/${year}`);

    // Fetch all data needed for the report
    const { data: client, error: clientError } = await supabase
      .from('clients')
      .select('*')
      .eq('id', clientId)
      .single();

    if (clientError) throw clientError;

    const { data: scope, error: scopeError } = await supabase
      .from('client_scopes')
      .select('*')
      .eq('client_id', clientId)
      .eq('month', month)
      .eq('year', year)
      .single();

    if (scopeError) throw scopeError;

    const { data: dailyPerformance, error: perfError } = await supabase
      .from('daily_performance')
      .select('*')
      .eq('client_id', clientId)
      .eq('month', month)
      .eq('year', year)
      .order('date', { ascending: true });

    if (perfError) throw perfError;

    const { data: marketingActivitiesData, error: activitiesError } = await supabase
      .from('marketing_activities')
      .select('*')
      .eq('client_id', clientId)
      .eq('month', month)
      .eq('year', year)
      .order('date', { ascending: true });

    if (activitiesError) throw activitiesError;

    // Transform marketing activities to match expected format
    const marketingActivities: Record<string, any> = {};
    marketingActivitiesData.forEach((activity: any) => {
      marketingActivities[activity.date] = activity;
    });

    // Calculate metrics (simplified version)
    const totalSpent = dailyPerformance.reduce((sum: number, day: any) => 
      sum + (day.google_spend || 0) + (day.meta_spend || 0), 0);
    const totalLeads = dailyPerformance.reduce((sum: number, day: any) => 
      sum + (day.google_leads || 0) + (day.meta_leads || 0), 0);

    const snapshotData: MonthlyData = {
      client,
      scope,
      dailyPerformance: dailyPerformance || [],
      marketingActivities,
      metrics: {
        totalSpent,
        totalLeads,
        averageCPL: totalLeads > 0 ? totalSpent / totalLeads : 0,
      }
    };

    // Generate PDF URL (filename)
    const fileName = `${client.name}_${year}_${month}.pdf`;
    const pdfUrl = `${Deno.env.get('SUPABASE_URL')}/storage/v1/object/public/monthly-reports/${fileName}`;

    // Store snapshot in database
    const { error: snapshotError } = await supabase
      .from('monthly_snapshots')
      .upsert({
        client_id: clientId,
        month,
        year,
        pdf_url: pdfUrl,
        snapshot_data: snapshotData,
      }, {
        onConflict: 'client_id,month,year'
      });

    if (snapshotError) throw snapshotError;

    console.log(`Report generated successfully for ${client.display_name}`);

    return new Response(
      JSON.stringify({ 
        success: true, 
        message: 'Report generated successfully',
        pdfUrl 
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Error generating report:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { 
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  }
});
