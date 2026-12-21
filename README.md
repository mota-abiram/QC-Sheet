# trackr

An internal client-performance dashboard for a digital marketing agency. It pulls
each client's ad spend, leads and analytics into one place, tracks them against the
budget and lead targets agreed in the client's scope, and gives the team the daily
workflow around that — data entry, task assignment, POD meetings, and client reports.

Built with Vite + React + TypeScript, shadcn/ui + Tailwind, TanStack Query, and
Supabase (Postgres + Auth + Edge Functions) as the backend.

---

## Tech stack

| Layer | Used |
|---|---|
| Frontend | React 18, TypeScript, Vite, React Router |
| UI | Tailwind CSS, shadcn/ui (Radix), lucide-react, Recharts |
| Data and forms | TanStack Query, React Hook Form, Zod |
| Exports | jsPDF, jspdf-autotable, ExcelJS |
| Backend | Supabase: Postgres with Row Level Security, Auth, Deno Edge Functions, pg_cron |
| Integrations | Google Ads API, Meta Marketing and Pages APIs, GA4 Data API, Google Business Profile, Google Sheets, Resend (email), SpendFlow (ad funds) |

## What problem it solves

Before trackr, per-client performance lived in spreadsheets: one sheet per client,
manually updated, with no shared view of who is overspending, who is short on leads,
or which client has run out of ad funds. trackr replaces that with:

- **One source of truth per client** — scope (monthly budget, split across Google/Meta,
  target leads, target CPL) stored once and used everywhere.
- **Automatic data ingestion** — spend and leads come straight from the Google Ads API
  and Meta Marketing API, with the old Google Sheets sync as a per-platform fallback.
- **Pacing at a glance** — how much of the month's budget is spent vs. how much of the
  month has elapsed, projected month-end spend and leads, CPL vs. target.
- **Team workflow** — PODs (small cross-functional teams), daily task matrices,
  weekly meeting notes, and emailed task assignments.

---

## Core concepts

| Concept | Meaning |
|---|---|
| **Client** | An agency client. Has a display name, a client type (`performance`, `social_media`, or `both`), assigned team members, and optional links to a Google Ads account, a Meta ad account, a GA4 property, and a Google Sheet. |
| **Scope** | The monthly commercial agreement: total scope value, daily budget, Google/Meta budget split, target leads and CPL per platform, content deliverable targets, client rating. Editable from the dashboard. |
| **Daily performance** | One row per client per day: Google spend/leads, Meta spend/leads, derived CPLs. Synced automatically or entered by hand. |
| **Marketing activities** | Non-ad deliverables (FB/Instagram posts, LinkedIn blogs, WhatsApp blasts, email campaigns, website work, YouTube, AdRoll, plus custom activity types) counted against monthly targets. |
| **POD** | A team unit that owns a set of clients, with a manager, members, a daily task board and weekly meeting notes. |

---

## Roles and access

Auth is Supabase Auth (email + password); there is no self-signup — an admin creates
users. Roles come from the `user_roles` table:

- **admin** — full access: all clients, user management, activity types, PODs, integrations.
- **pod_manager** — admin-equivalent CRUD, but scoped to the clients in the PODs they manage. Can create clients and assign themselves.
- **team_lead** — elevated read/edit across their clients.
- **account_manager** / **performance_team** — see and update the clients they're assigned to.

Row Level Security in Postgres enforces this server-side (`has_client_access`), so a
user only ever receives rows for the clients they're entitled to. Per-member client
visibility can be narrowed further inside a POD.

---

## Screens and how they're used

Routes are hash-based (`/#/...`), and everything except `/login` requires a session.

### Client list — `/`
The landing page. A card or list view of every client the user can see, each showing
budget status, lead status and rating. Supports filtering by budget status, lead status,
rating and POD; sorting; and pinning frequently checked clients (stored in localStorage).

*Used by:* everyone, as the morning triage view — "which of my clients are off-pace today?"

### Client dashboard — `/dashboard/:clientId`
The main screen. A month selector at the top, then three tabs:

- **Performance** — metric cards (amount spent, amount left, % spent vs. % of month
  elapsed, over/under spend, total and average CPL, leads achieved vs. target, projected
  month-end spend and leads), a platform breakdown for Google vs. Meta, trend charts, and
  a day-by-day performance table.
- **Marketing** — deliverables done vs. targeted for each enabled activity, with charts.
- **SEO / GA4** — Google Analytics 4 metrics for the client's property, synced daily,
  with an admin backfill button.

The header also carries:
- **Edit Scope** — change budgets, targets and rating inline.
- **Funds alert** — a red *Alert* button per platform when the client's ad account has
  fewer than 5 days of funding runway left, fed by a read-only feed from the separate
  budget-tracker app. Clicking it opens the budget tracker.
- **Download report** — a PDF (jsPDF) monthly report for the client.
- **WhatsApp share** — formats the month's headline numbers as a message and opens
  WhatsApp Web (or the app on mobile) so an account manager can send an update.
- **Sync status bar** — when each platform last synced and whether it failed.

*Used by:* account managers for client check-ins and reporting; performance marketers
for pacing decisions; leadership for a fast health read.

### Daily data entry — `/daily-data/:clientId`
Manual entry of a day's Google/Meta spend and leads, plus marketing activity counts,
with a list of recent entries. This is the fallback for clients whose ad accounts aren't
connected to the APIs yet, and the place to record manual figures (e.g. Hotstar spend,
which has no public API, and manual site visits).

### Client management — `/client-management`
Create and edit clients: display name, client type, team assignments, enabled activities,
default content targets, and the integration IDs — Google Ads account, Meta ad account,
GA4 Property ID, Google Sheet URL and column mappings. Ad accounts are picked from
dropdowns populated from the agency's Google MCC and Meta Business Portfolios.

### Activity management — `/activity-management`
Three views: activities grouped **by activity type**, grouped **by client**, and (admins
only) **manage** — defining the catalogue of activity types available to assign.

### POD management — `/pod-management`
- **PODs** — create PODs, set a manager, add members, assign clients, and narrow which
  clients each member sees.
- **Daily** — a client × team-member task matrix. Type a task into a cell to assign it;
  mentions are supported. Assignments can be emailed out, individually or as one
  consolidated daily report per person.
- **Meetings** — weekly meeting notes per POD.

### User management — `/user-management`
Admin (and pod manager, within their pod) screen to create users, set their role, and
manage existing accounts. Runs through the `manage-users` Edge Function using the
service-role key, so no admin credentials touch the browser.

---

## Data flow

```
Google Ads API ─┐
Meta Ads API   ─┤→ Edge Functions (cron) → daily_performance ─┐
Google Sheets  ─┘                                             ├→ React app (TanStack Query)
GA4 Data API ────→ daily-sync (cron)     → daily_metrics    ──┘
Manual entry ────────────────────────────→ daily_performance
```

Ingestion is **per platform and per client**. If a client's Google Ads account is
connected, Google numbers come from the API; if Meta isn't connected yet, Meta numbers
keep coming from that client's spreadsheet. Nothing breaks when only half is wired up.

### Edge Functions (`supabase/functions/`)

| Function | Purpose |
|---|---|
| `sync-google-ads` | Pulls spend + conversions per client from the Google Ads API. |
| `sync-meta-ads` | Same for the Meta Marketing API. |
| `sync-sheet-data` | Legacy/fallback ingestion from each client's Google Sheet, with configurable column and date-format mappings. |
| `daily-sync` | GA4 → `daily_metrics`, run nightly by pg_cron. |
| `ga4-backfill` | Admin-triggered 30-day GA4 backfill for one client. |
| `google-ads-oauth`, `list-google-ads-accounts`, `list-meta-ads-accounts` | OAuth handshake and account pickers for the client form. |
| `fetch-meta-creatives` | Pulls creative assets for a Meta account. |
| `check-ad-currencies` | Flags accounts whose currency doesn't match expectations. |
| `generate-monthly-report` | Assembles the monthly report payload for PDF download. |
| `send-task-email` | Sends single task assignments or a consolidated daily task report. |
| `manage-users` | Privileged user create/update/delete. |
| `sync-meta-posts`, `fetch-meta-posts` | Count the posts published in a month on a client's Facebook Page and Instagram account. |
| `list-meta-pages`, `list-gbp-locations` | Pickers for Facebook Pages, Instagram accounts and Business Profile locations. |
| `gbp-report` | Google Business Profile numbers for the Local SEO tab. |
| `campaign-report` | Read-only campaign-level data for monthly reports. |
| `sync-lead-quality` | Stores positive-lead counts from the quality ratings in a client's Google Sheet. |
| `ga4-range-summary` | GA4 totals for a chosen date range. |
| `client-funds` | Proxies a client's ad funds from SpendFlow, keeping the API key server-side. |
| `integration-api` | Read-only, key-protected data for another internal dashboard. |

All writes happen inside Edge Functions using the service-role key (bypassing RLS);
the browser client has read/limited-write access only, governed by RLS policies.

Scheduling is done with `pg_cron` inside Postgres (see the `*_schedule_sync.sql`
migrations), calling the functions with a shared `SYNC_SECRET` bearer token.

---

## Project layout

```
src/
  pages/               route-level screens (Index, Dashboard, DailyDataEntry, …)
  components/
    dashboard/         metric cards, charts, tables, scope dialog, SEO tab, report button
    client-management/ client create/edit form
    pod-management/    task matrix, meeting sections, assignee pickers
    activity-management/
    ui/                shadcn/ui primitives
  hooks/               data hooks (useClientData, useMonthlyData, useAuth, useSyncStatus, …)
  utils/calculations.ts  all pacing/projection math and formatters
  types/dashboard.ts   Client, ClientScope, DailyPerformance, CalculatedMetrics
  integrations/supabase/  generated client + types
supabase/
  migrations/          schema, RLS policies, cron schedules
  functions/           Deno Edge Functions
```

Key derived metrics (`src/utils/calculations.ts`): amount spent/left, % spent vs. %
of month elapsed, over/under spend, total and average CPL, leads vs. target, and
straight-line projections for month-end spend and leads.

---

## Running locally

Requires Node.js (or Bun) and a Supabase project.

```sh
npm install
npm run dev        # Vite dev server with HMR
npm run build      # production build to dist/
npm run lint
```

Environment (`.env`):

```
VITE_SUPABASE_URL=...
VITE_SUPABASE_PROJECT_ID=...
VITE_SUPABASE_PUBLISHABLE_KEY=...
VITE_FUNDS_RUNWAY_URL=...        # optional; defaults to the hosted runway endpoint
```

Backend secrets (`GA4_SERVICE_ACCOUNT`, `SYNC_SECRET`, Google Ads and Meta credentials,
the email provider key) are set with `supabase secrets set` and never reach the browser.

Applying schema changes and deploying functions:

```sh
supabase link --project-ref <project-ref>
supabase db push
supabase functions deploy <function-name>
supabase gen types typescript --linked > src/integrations/supabase/types.ts
```

---

## Further reading

- [GA4_SEO_MERGE.md](GA4_SEO_MERGE.md) — how the GA4/SEO tab works, and how to connect a client's GA4 property.
- [META_GOOGLE_ADS_INTEGRATION.md](META_GOOGLE_ADS_INTEGRATION.md) — user-facing guide to connecting Google Ads and Meta accounts, and what happens when they aren't connected.
