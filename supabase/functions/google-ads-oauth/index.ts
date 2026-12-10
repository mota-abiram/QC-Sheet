// ============================================================
// google-ads-oauth Edge Function
// ============================================================
// Handles the one-time Google OAuth handshakes:
//   ?start=1    Google Ads (MCC)          -> google_ads_settings
//   ?start=gbp  Google Business Profile   -> google_business_settings
// Both use the same OAuth client and this one redirect URI; the OAuth
// `state` says which product the callback is for.
//
// Two GET modes (this endpoint is opened via full-page navigation, not fetch):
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
//   APP_BASE_URL                 e.g. https://trackr.example.com
//   SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY   (auto-injected)
//
// The redirect URI registered in the Google Cloud OAuth client MUST be exactly:
//   https://<PROJECT_REF>.supabase.co/functions/v1/google-ads-oauth
// ============================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const GOOGLE_ADS_SCOPE = "https://www.googleapis.com/auth/adwords";
const GOOGLE_BUSINESS_SCOPE = "https://www.googleapis.com/auth/business.manage";

function redirect(location: string): Response {
  return new Response(null, { status: 302, headers: { Location: location } });
}

/** This function's own public URL — used as the OAuth redirect_uri. */
function selfRedirectUri(): string {
  return `${Deno.env.get("SUPABASE_URL")}/functions/v1/google-ads-oauth`;
}

// Fixed state values — each is a single agency-level connect, not per-client.
const OAUTH_STATE = "mcc";
const GBP_STATE = "gbp";

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const start = url.searchParams.get("start"); // "?start=1" begins the handshake
  const code = url.searchParams.get("code");
  const oauthError = url.searchParams.get("error");
  const isGbp = start === "gbp" || url.searchParams.get("state") === GBP_STATE;
  // Where to send the user back, and under which query flag
  const back = (status: string) => `${appBase}/clients?${isGbp ? "googleBusiness" : "googleAds"}=${status}`;

  const appBase = Deno.env.get("APP_BASE_URL") ?? "/";
  const googleClientId = Deno.env.get("GOOGLE_ADS_CLIENT_ID");
  const googleClientSecret = Deno.env.get("GOOGLE_ADS_CLIENT_SECRET");

  if (!googleClientId || !googleClientSecret) {
    return new Response("Google Ads OAuth is not configured", { status: 500 });
  }

  // --- Mode A: user cancelled / Google returned an error ---
  if (oauthError) {
    return redirect(back("error"));
  }

  // --- Mode B: start the handshake (authorize the MCC once) ---
  if (start && !code) {
    const consent = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    consent.searchParams.set("client_id", googleClientId);
    consent.searchParams.set("redirect_uri", selfRedirectUri());
    consent.searchParams.set("response_type", "code");
    consent.searchParams.set("scope", isGbp ? GOOGLE_BUSINESS_SCOPE : GOOGLE_ADS_SCOPE);
    consent.searchParams.set("access_type", "offline");
    consent.searchParams.set("prompt", "consent");
    consent.searchParams.set("state", isGbp ? GBP_STATE : OAUTH_STATE);
    return redirect(consent.toString());
  }

  // --- Mode C: OAuth callback ---
  if (code) {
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
        return redirect(back("error"));
      }

      const token = await tokenRes.json();
      const refreshToken = token.refresh_token as string | undefined;
      if (!refreshToken) {
        // Happens if the user previously consented and Google withheld a new
        // refresh token. prompt=consent above should prevent this.
        console.error("No refresh_token in response:", token);
        return redirect(back("no_refresh_token"));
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
        return redirect(back("error"));
      }

      return redirect(back("connected"));
    } catch (e) {
      console.error("OAuth callback error:", (e as Error).message);
      return redirect(back("error"));
    }
  }

  return new Response("Missing 'start' or 'code'", { status: 400 });
});
