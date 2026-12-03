// integration-api: read-only data for the Digital Mojo Workspace Unified Dashboard.
// Uses the service role inside, behind its own key. Columns are listed explicitly.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { handle, type Db } from "./handler.ts";

function unwrap<T>({ data, error }: { data: T; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data;
}

// deno-lint-ignore no-explicit-any
function database(db: any): Db {
  const inMonth = (table: string, columns: string, id: string, month: number, year: number) =>
    db.from(table).select(columns).eq("client_id", id).eq("month", month).eq("year", year);

  return {
    lastSync: async () => {
      const rows = unwrap(await db.from("daily_performance").select("date").order("date", { ascending: false }).limit(1)) as { date: string }[];
      return rows[0]?.date ?? null;
    },
    clients: async () => unwrap(await db.from("clients").select("id,name,display_name,client_type").order("name")),
    client: async (id) =>
      unwrap(await db.from("clients").select("id,name,display_name,client_type,meta_ad_account_id").eq("id", id).maybeSingle()),
    scope: async (id, month, year) =>
      unwrap(
        await inMonth("client_scopes", "total_scope,daily_budget,google_leads,meta_leads,site_visit_target,manual_site_visits,client_rating", id, month, year)
          .maybeSingle(),
      ),
    performance: async (id, month, year) =>
      unwrap(await inMonth("daily_performance", "date,google_spend,meta_spend,google_leads,meta_leads", id, month, year)),
    siteVisits: async (id, month, year) => unwrap(await inMonth("weekly_meetings", "site_visits_actual", id, month, year)),
    ga: async (id, from, to) =>
      unwrap(
        await db.from("daily_metrics").select("date,sessions,users,organic_sessions,bounce_rate").eq("client_id", id).gte("date", from).lte("date", to),
      ),
    content: async (id, month, year) => {
      const targets = unwrap(await db.from("client_activity_types").select("activity_type_id,target_count").eq("client_id", id)) as {
        activity_type_id: string; target_count: number;
      }[];
      if (!targets.length) return [];
      const [types, entries] = await Promise.all([
        db.from("activity_types").select("id,name,display_name").in("id", targets.map((t) => t.activity_type_id)),
        inMonth("marketing_activity_entries", "activity_type_id,count", id, month, year),
      ]);
      const byId = new Map((unwrap(types) as { id: string; name: string; display_name: string }[]).map((t) => [t.id, t]));
      const rows = unwrap(entries) as { activity_type_id: string; count: number }[];
      return targets.map((t) => ({
        activity: byId.get(t.activity_type_id)?.display_name ?? "Activity",
        name: byId.get(t.activity_type_id)?.name,
        target: t.target_count || 0,
        delivered: rows.filter((r) => r.activity_type_id === t.activity_type_id).reduce((s, r) => s + (r.count || 0), 0),
      }));
    },
    reportUrl: async (id, month, year) => {
      const rows = unwrap(await inMonth("monthly_snapshots", "pdf_url", id, month, year).limit(1)) as { pdf_url: string }[];
      return rows[0]?.pdf_url ?? null;
    },
    person: async (by) => {
      const query = db.from("profiles").select("id,full_name");
      // ilike gives a case-insensitive exact match once wildcards are escaped
      const filtered = by.id ? query.eq("id", by.id) : query.ilike("email", by.email!.replace(/[\\%_]/g, "\\$&"));
      const rows = unwrap(await filtered.limit(1)) as { id: string; full_name: string | null }[];
      return rows[0] ?? null;
    },
    tasks: async (userId, date) =>
      unwrap(
        await db
          .from("daily_tasks")
          .select("id,client_id,task_description,category,is_completed,carried_forward_from")
          .eq("assigned_user_id", userId)
          .eq("task_date", date)
          .order("created_at"),
      ),
    clientNames: async (ids) => {
      const rows = unwrap(await db.from("clients").select("id,display_name,name").in("id", ids)) as {
        id: string; display_name: string | null; name: string;
      }[];
      return Object.fromEntries(rows.map((r) => [r.id, r.display_name || r.name]));
    },
  };
}

Deno.serve((request) => {
  const client = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return handle(request, database(client), Deno.env.get("INTEGRATION_API_KEY"));
});
