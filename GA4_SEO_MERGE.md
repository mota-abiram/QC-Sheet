# GA4 / SEO Dashboard — merged into trackr

The standalone "GA4 Multi-Client Analytics Dashboard" is now part of trackr. Each
client gets an **SEO / GA4** tab on its dashboard (`/dashboard/:clientId`) showing
Google Analytics 4 metrics, synced daily.

## How it fits trackr

- GA4 data attaches to trackr's existing **UUID `clients`** table (not a separate
  clients table). The client's numeric **GA4 Property ID** lives in
  `clients.ga_property_id` (set via **Edit Client**).
- Metrics land in **`daily_metrics`** (one row per client per day) and sync runs are
  logged in **`sync_logs`**.
- **Access** reuses trackr's model: the SEO tab is visible to whoever can already see
  the client (`has_client_access` — admins, team leads, assigned staff). No new logins.
- **Writes** happen only in Edge Functions running with the service-role key (they
  bypass RLS); authenticated users get read-only access.

## What was added

| Area | Files |
|---|---|
| Schema + RLS | `supabase/migrations/20260622120000_ga4_seo_merge.sql` |
| Daily cron | `supabase/migrations/20260622120001_ga4_schedule_sync.sql` |
| GA4 client (Deno) | `supabase/functions/_shared/ga4.ts`, `_shared/cors.ts` |
| Sync function | `supabase/functions/daily-sync/` (scheduled + manual backfill) |
| Backfill function | `supabase/functions/ga4-backfill/` (admin, per-client, 30 days) |
| UI | `src/components/dashboard/SeoAnalyticsTab.tsx`, `src/hooks/useGa4Metrics.ts`, SEO tab in `src/pages/Dashboard.tsx` |
| Client form | GA4 Property ID field in `ClientFormDialog.tsx` (+ `useClientData`, `types/dashboard.ts`) |

## Deploy (run these once — they touch your hosted Supabase + Google)

The frontend is already wired; these steps light up the backend. Your service-account
key is at `../SEO/backend/ga4-key.json` (referred to below as `<KEY_JSON>`).

```bash
# from the project root, with the Supabase CLI logged in
supabase link --project-ref jppcjdpwcbveptusjhpl   # the project_id in supabase/config.toml
supabase db push                                    # applies the two new migrations

# server-side secrets (never shipped to the browser)
supabase secrets set GA4_SERVICE_ACCOUNT="$(cat ../SEO/backend/ga4-key.json)"
supabase secrets set SYNC_SECRET="$(openssl rand -base64 32)"   # save this value

supabase functions deploy daily-sync   --no-verify-jwt
supabase functions deploy ga4-backfill  --no-verify-jwt
```

Then create the two Vault secrets the cron job reads (run in the Supabase SQL editor),
using the **same SYNC_SECRET** you set above:

```sql
select vault.create_secret('https://jppcjdpwcbveptusjhpl.supabase.co/functions/v1', 'ga4_functions_url');
select vault.create_secret('<SYNC_SECRET>',                                          'ga4_sync_secret');
```

## Connect a client to GA4

1. In Google Analytics → **Admin → Property Access Management**, add the service-account
   email (from `ga4-key.json` → `client_email`) as **Viewer** on the property.
2. In trackr, open the client → **Edit Client** → set **GA4 Property ID** (numeric, e.g.
   `123456789` — *not* the `G-XXXX` Measurement ID) → save.
3. Open the client's **SEO / GA4** tab → **Backfill** to pull the last 30 days now.
   After that, the daily cron (05:00 UTC) keeps it current.

## Notes / known follow-ups

- `clients.ga_property_id` already existed in the generated Supabase types but had no
  migration; `20260622120000_ga4_seo_merge.sql` adds it idempotently (`IF NOT EXISTS`)
  so the schema is reproducible.
- `daily_metrics` / `sync_logs` aren't in `src/integrations/supabase/types.ts` yet
  (the hook uses a loosely-typed client). Regenerate types after `db push` with:
  `supabase gen types typescript --linked > src/integrations/supabase/types.ts`.
- The original SEO app's "client logins" model was intentionally **not** ported —
  trackr uses team-based access. Adding client-facing logins later means a new role +
  `profiles.client_id` + RLS additions.
