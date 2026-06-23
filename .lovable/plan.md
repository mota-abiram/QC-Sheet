
## Goal
Add a "Connect Google" button on each client dashboard that lets agency staff authorize access to that client's Google Analytics 4 + Search Console properties, then display SEO/organic-traffic data on the dashboard.

## Architecture

```text
Client Dashboard ──[Connect Google]──▶ Google OAuth consent
        │                                      │
        │                                      ▼
        │                          Edge fn: google-oauth-callback
        │                            (exchanges code → tokens,
        │                             stores per-client in DB)
        ▼
SEO Section ◀── Edge fn: fetch-seo-data ──▶ GA4 Data API
                  (uses stored refresh token)  Search Console API
```

## Step 1 — Google Cloud setup (user does this once)
You (the user) create one OAuth Client ID in Google Cloud Console with these scopes:
- `https://www.googleapis.com/auth/analytics.readonly`
- `https://www.googleapis.com/auth/webmasters.readonly`

Redirect URI: `https://jppcjdpwcbveptusjhpl.supabase.co/functions/v1/google-oauth-callback`

You provide me: `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` (I'll request via the secrets tool).

## Step 2 — Database
New table `client_google_connections`:
- `client_id` (FK, unique)
- `google_email`, `refresh_token`, `access_token`, `token_expires_at`
- `ga4_property_id` (nullable, picked after connect)
- `gsc_site_url` (nullable, picked after connect)
- `connected_at`, `connected_by_user_id`

RLS: only users with access to the client (reuse `has_client_access`).

## Step 3 — Edge functions
1. **`google-oauth-start`** — returns auth URL with `state = client_id`.
2. **`google-oauth-callback`** — exchanges code, stores tokens, redirects back to `/#/dashboard/{client_id}?google=connected`.
3. **`list-google-properties`** — lists GA4 properties + Search Console sites so user can pick which to attach.
4. **`fetch-seo-data`** — auto-refreshes access token; returns:
   - GA4 organic: sessions, users, new users, bounce rate, avg session duration, conversions, organic landing pages
   - Search Console: clicks, impressions, CTR, avg position, top queries, top pages, by-country, by-device
   - Last 28 days vs prior 28 days deltas

## Step 4 — Frontend
- **`GoogleConnectButton`** in `ClientHeader.tsx` — shows "Connect Google" if not connected; shows email + "Disconnect / Change properties" if connected.
- **`PropertyPickerDialog`** — after connect, lists GA4 properties + GSC sites; user picks.
- **`SeoOverviewSection`** on Dashboard (visible for all client types) with:
  - KPI cards (Clicks, Impressions, CTR, Avg Position, Organic Sessions, Organic Conversions) with WoW deltas
  - Top 10 Queries table
  - Top 10 Landing Pages table
  - Clicks/Impressions trend chart (28d)
  - Country & device breakdown

## Out of scope (flagged honestly)
- **Real SERP keyword rankings 1–100** require SEMrush/Ahrefs (paid). GSC "average position" is the closest free signal and is what we'll show. If you want true rank tracking later, we can wire the existing Semrush connector.

## Technical notes
- Refresh tokens stored encrypted-at-rest by Postgres; never exposed to frontend.
- Token refresh handled inside `fetch-seo-data` before each call.
- Section gracefully shows empty state if not connected — no errors.
- Will request secrets `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` after you approve this plan.

Approve to proceed and I'll start with the DB migration + secrets request.
