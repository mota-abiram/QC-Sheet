// ============================================================
// google-ads-oauth Edge Function
// ============================================================
// Handles the one-time Google OAuth handshakes:
//   ?start=1    Google Ads (MCC)          -> google_ads_settings
//   POST        Google Business Profile   -> google_business_settings
// Both come back to this one redirect URI; the OAuth `state` says which product
// the callback is for. Business Profile may use its own OAuth client.
//
// Business Profile starts with a POST carrying an admin's session, which returns
// the consent URL with a signed `state`; the callback accepts nothing else for it.
//
// GET modes (full-page navigation, not fetch):
//
//   ?clientId=<uuid>
//       -> 302 redirect to Google's consent screen (access_type=offline so we
//          get a refresh token; prompt=consent so we get one every time).
//
//   ?code=<code>&state=<clientId>
//       -> Google's redirect back. Exchanges the code for a refresh token,
//          saves it, then 302s back to APP_BASE_URL with a status flag.
//
// Required function secrets:
//   GOOGLE_ADS_CLIENT_ID
//   GOOGLE_ADS_CLIENT_SECRET
//   GOOGLE_BUSINESS_CLIENT_ID / GOOGLE_BUSINESS_CLIENT_SECRET   (optional)
//   APP_BASE_URL                 e.g. https://trackr.example.com (optional)
//   SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY   (auto-injected)
//
// The redirect URI registered in the Google Cloud OAuth client MUST be exactly:
//   https://<PROJECT_REF>.supabase.co/functions/v1/google-ads-oauth
// ============================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { oauthClient } from "../_shared/google-ads.ts";
import { corsHeaders } from "../_shared/cors.ts";
import { signState, verifyState } from "../_shared/oauth-state.ts";

const GOOGLE_ADS_SCOPE = "https://www.googleapis.com/auth/adwords";
const GOOGLE_BUSINESS_SCOPE = "https://www.googleapis.com/auth/business.manage";

function redirect(location: string): Response {
  return new Response(null, { status: 302, headers: { Location: location } });
}

/** This function's own public URL — used as the OAuth redirect_uri. */
function selfRedirectUri(): string {
  return `${Deno.env.get("SUPABASE_URL")}/functions/v1/google-ads-oauth`;
}

function consentUrl(clientId: string, scope: string, state: string): string {
  const consent = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  consent.searchParams.set("client_id", clientId);
  consent.searchParams.set("redirect_uri", selfRedirectUri());
  consent.searchParams.set("response_type", "code");
  consent.searchParams.set("scope", scope);
  consent.searchParams.set("access_type", "offline");
  consent.searchParams.set("prompt", "select_account consent");
  consent.searchParams.set("state", state);
  return consent.toString();
}

/** Business Profile connect, step 1: give a signed-in admin the consent URL. */
async function startBusinessConnect(req: Request): Promise<Response> {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey);
  const jwt = req.headers.get("Authorization")?.replace(/^Bearer /, "") ?? "";
  const { data: { user } } = await admin.auth.getUser(jwt);
  if (!user) return json({ error: "Sign in first" }, 401);
  const { data: roles } = await admin.from("user_roles").select("role").eq("user_id", user.id);
  if (!roles?.some((r) => r.role === "admin")) return json({ error: "Admins only" }, 403);

  const { clientId } = oauthClient(true);
  if (!clientId) return json({ error: "Google OAuth is not configured" }, 500);
  return json({ url: consentUrl(clientId, GOOGLE_BUSINESS_SCOPE, await signState(serviceKey)) });
}

// Fixed state for Google Ads — a single agency-level connect, not per-client.
const OAUTH_STATE = "mcc";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method === "POST") return startBusinessConnect(req);

  const url = new URL(req.url);
  const start = url.searchParams.get("start"); // "?start=1" begins the handshake
  const code = url.searchParams.get("code");
  const oauthError = url.searchParams.get("error");
  const state = url.searchParams.get("state") ?? "";
  const isGbp = state.startsWith("gbp");
  const appBase = Deno.env.get("APP_BASE_URL")?.replace(/\/+$/, "");
  // Send the user back to the app, or say what happened if its address is not configured.
  const back = (status: string) =>
    appBase
      ? redirect(`${appBase}/#/client-management?${isGbp ? "googleBusiness" : "googleAds"}=${status}`)
      : new Response(
        status === "connected"
          ? "Connected. You can close this tab and go back to the dashboard."
          : `Connection failed (${status}). Close this tab and try again.`,
        { headers: { "Content-Type": "text/plain; charset=utf-8" } },
      );
  const { clientId: googleClientId, clientSecret: googleClientSecret } = oauthClient(isGbp);

  if (!googleClientId || !googleClientSecret) {
    return new Response("Google Ads OAuth is not configured", { status: 500 });
  }

  // --- Mode A: user cancelled / Google returned an error ---
  if (oauthError) {
    return back("error");
  }

  // --- Mode B: start the Google Ads handshake (authorize the MCC once) ---
  if (start && !code) {
    if (start === "gbp") return new Response("Connect Business Profile from the app", { status: 403 });
    return redirect(consentUrl(googleClientId, GOOGLE_ADS_SCOPE, OAUTH_STATE));
  }

  // --- Mode C: OAuth callback ---
  if (code) {
    const stateOk = isGbp
      ? await verifyState(Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, state)
      : state === OAUTH_STATE;
    if (!stateOk) return back("error");

    try {
      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: googleClientId,
          client_secret: googleClientSecret,
          redirect_uri: selfRedirectUri(),
          grant_type: "authorization_code",
        }),
      });

      if (!tokenRes.ok) {
        console.error("Token exchange failed:", await tokenRes.text());
        return back("error");
      }

      const token = await tokenRes.json();
      const refreshToken = token.refresh_token as string | undefined;
      if (!refreshToken) {
        // Happens if the user previously consented and Google withheld a new
        // refresh token. prompt=consent above should prevent this.
        console.error("No refresh_token in response:", token);
        return back("no_refresh_token");
      }

      const supabase = createClient(
        Deno.env.get("SUPABASE_URL")!,
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      );
      const { error } = await supabase
        .from(isGbp ? "google_business_settings" : "google_ads_settings")
        .update({ refresh_token: refreshToken, connected_at: new Date().toISOString() })
        .eq("id", 1);

      if (error) {
        console.error("Failed to store refresh token:", error.message);
        return back("error");
      }

      return back("connected");
    } catch (e) {
      console.error("OAuth callback error:", (e as Error).message);
      return back("error");
    }
  }

  return new Response("Missing 'start' or 'code'", { status: 400 });
});
