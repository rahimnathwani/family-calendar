import { AuthorizationError, type AuthRequest } from "@cloudflare/workers-oauth-provider";
import { resolveFamilyConfig } from "./config";
import type { AuthProps, Env } from "./types";

const OAUTH_STATE_PREFIX = "oauth_state:";
const OAUTH_STATE_TTL_SECONDS = 600;

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function htmlPage(title: string, heading: string, body: string, status = 200): Response {
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f8fafc; color: #0f172a; margin: 0; padding: 2rem; display: flex; min-height: 100vh; align-items: center; justify-content: center; }
    .card { max-width: 28rem; width: 100%; background: #fff; border: 1px solid #e2e8f0; border-radius: 1rem; padding: 2rem; box-shadow: 0 10px 25px -5px rgba(15, 23, 42, 0.08); }
    h1 { margin: 0 0 0.75rem; font-size: 1.25rem; }
    p { margin: 0.5rem 0 0; line-height: 1.5; color: #475569; }
    code { background: #f1f5f9; padding: 0.125rem 0.375rem; border-radius: 0.25rem; font-size: 0.875rem; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${escapeHtml(heading)}</h1>
    <p>${body}</p>
  </div>
</body>
</html>`;
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

function randomStateHex(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function parseAllowedEmails(raw: string | undefined): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function resolveActorLabel(
  email: string,
  name: string | undefined,
  env: Partial<Env>,
): string {
  const config = resolveFamilyConfig(env);
  const lower = email.toLowerCase();
  const parent1Email = (env.PARENT1_EMAIL || env.DADDY_EMAIL)?.trim().toLowerCase();
  const parent2Email = (env.PARENT2_EMAIL || env.MOMMY_EMAIL)?.trim().toLowerCase();
  if (parent1Email && lower === parent1Email) {
    return config.parent1Name;
  }
  if (parent2Email && lower === parent2Email) {
    return config.parent2Name;
  }
  if (name && name.trim()) {
    return name.trim().split(/\s+/)[0];
  }
  return lower;
}

export async function handleAuthorize(
  request: Request,
  env: Env,
): Promise<Response> {
  if (!env.OAUTH_PROVIDER) {
    return new Response("OAuth provider helper not initialized", { status: 500 });
  }
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return htmlPage(
      "Configuration Required",
      "Google OAuth is not configured",
      "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET Worker secrets before connecting Claude.",
      500,
    );
  }

  let oauthRequest: AuthRequest;
  try {
    oauthRequest = await env.OAUTH_PROVIDER.parseAuthRequest(request);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      if (err.redirectUri) {
        const redirect = new URL(err.redirectUri);
        redirect.searchParams.set("error", err.code);
        if (err.description) {
          redirect.searchParams.set("error_description", err.description);
        }
        if (err.state) redirect.searchParams.set("state", err.state);
        return Response.redirect(redirect.toString(), 302);
      }
      return htmlPage("OAuth Error", "Invalid Authorization Request", escapeHtml(err.description), 400);
    }
    throw err;
  }

  const state = randomStateHex();
  await env.OAUTH_KV.put(
    `${OAUTH_STATE_PREFIX}${state}`,
    JSON.stringify(oauthRequest),
    { expirationTtl: OAUTH_STATE_TTL_SECONDS },
  );

  const origin = new URL(request.url).origin;
  const googleAuthUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  googleAuthUrl.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  googleAuthUrl.searchParams.set("redirect_uri", `${origin}/callback`);
  googleAuthUrl.searchParams.set("response_type", "code");
  googleAuthUrl.searchParams.set("scope", "openid email profile");
  googleAuthUrl.searchParams.set("state", state);
  googleAuthUrl.searchParams.set("prompt", "select_account");

  return Response.redirect(googleAuthUrl.toString(), 302);
}

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GoogleUserInfo {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  given_name?: string;
}

export async function handleCallback(
  request: Request,
  env: Env,
): Promise<Response> {
  if (!env.OAUTH_PROVIDER) {
    return new Response("OAuth provider helper not initialized", { status: 500 });
  }

  const url = new URL(request.url);
  const googleError = url.searchParams.get("error");
  if (googleError) {
    return htmlPage(
      "Sign-in Cancelled",
      "Google sign-in did not complete",
      `Google returned: <code>${escapeHtml(googleError)}</code>. You can close this window and try connecting again.`,
      400,
    );
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) {
    return htmlPage(
      "Invalid Callback",
      "Missing authorization parameters",
      "Expected <code>code</code> and <code>state</code> parameters from Google.",
      400,
    );
  }

  const stateKey = `${OAUTH_STATE_PREFIX}${state}`;
  const storedRaw = await env.OAUTH_KV.get(stateKey);
  await env.OAUTH_KV.delete(stateKey);

  if (!storedRaw) {
    return htmlPage(
      "Session Expired",
      "Sign-in session expired",
      "Please return to Claude and start the connection again.",
      400,
    );
  }

  const oauthRequest = JSON.parse(storedRaw) as AuthRequest;
  const origin = url.origin;

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: `${origin}/callback`,
      grant_type: "authorization_code",
    }),
  });

  if (!tokenRes.ok) {
    return htmlPage(
      "Authentication Failed",
      "Could not complete Google sign-in",
      "Failed to exchange the authorization code with Google. Please try again.",
      502,
    );
  }

  const tokenJson = (await tokenRes.json()) as GoogleTokenResponse;
  if (!tokenJson.access_token) {
    return htmlPage(
      "Authentication Failed",
      "Missing Google access token",
      escapeHtml(tokenJson.error_description ?? "Google did not return an access token."),
      502,
    );
  }

  const userRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });

  if (!userRes.ok) {
    return htmlPage(
      "Authentication Failed",
      "Could not load Google profile",
      "Failed to verify your Google account email.",
      502,
    );
  }

  const userinfo = (await userRes.json()) as GoogleUserInfo;
  const email = userinfo.email?.trim().toLowerCase();
  if (!email || userinfo.email_verified !== true) {
    return htmlPage(
      "Unverified Email",
      "Verified Google email required",
      "Your Google account must have a verified email address to access the Family Calendar.",
      403,
    );
  }

  const allowed = parseAllowedEmails(env.ALLOWED_EMAILS);
  if (allowed.size === 0 || !allowed.has(email)) {
    return htmlPage(
      "Access Denied",
      "This account is not authorized",
      `<code>${escapeHtml(email)}</code> is not on the Family Calendar allowlist. Sign in with an authorized Google account.`,
      403,
    );
  }

  const actorLabel = resolveActorLabel(email, userinfo.name ?? userinfo.given_name, env);
  const props: AuthProps = {
    email,
    name: userinfo.name?.trim() || actorLabel,
    actorLabel,
  };

  // OAuthProvider uses ':' as a token separator internally, so ensure userId never contains ':'.
  const safeUserId = email.replace(/:/g, "_");

  const { redirectTo } = await env.OAUTH_PROVIDER.completeAuthorization({
    request: oauthRequest,
    userId: safeUserId,
    metadata: { label: actorLabel },
    scope: oauthRequest.scope,
    props,
  });

  return Response.redirect(redirectTo, 302);
}
