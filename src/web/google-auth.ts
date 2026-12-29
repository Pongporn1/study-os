import { createHash, createHmac, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import type { StudyOsDb } from "../db/client.js";
import { workspaceMembers, workspaceProfiles } from "../db/schema.js";
import {
  buildSessionSetCookieHeader,
  constantTimeTokenEqual,
  parseCookies,
  sanitizeNextPath,
} from "./auth.js";

const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_ENDPOINT = "https://openidconnect.googleapis.com/v1/userinfo";
const OAUTH_STATE_COOKIE = "study_os_g_oauth";
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const OAUTH_STATE_HMAC_DOMAIN = "study-os-google-web-oauth-v1";

interface SignedOAuthStatePayload {
  state: string;
  verifier: string;
  next: string;
  exp: number;
}

export interface GoogleWebOAuthConfig {
  clientId: string;
  clientSecret: string;
  allowedEmails: string[];
}

function isHttpsRequest(request: Request): boolean {
  const forwardedProto = request.headers.get("x-forwarded-proto");
  if (forwardedProto) {
    return forwardedProto.split(",")[0]?.trim().toLowerCase() === "https";
  }
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

function getCallbackUrl(request: Request): string {
  const url = new URL(request.url);
  const proto = isHttpsRequest(request) ? "https:" : url.protocol;
  const forwardedHost = request.headers.get("x-forwarded-host");
  const host =
    forwardedHost?.split(",")[0]?.trim() ||
    request.headers.get("host")?.trim() ||
    url.host;
  return `${proto}//${host}/api/auth/google/callback`;
}

export function resolveGoogleWebOAuthConfig(
  env?: Record<string, string | undefined>,
): GoogleWebOAuthConfig | null {
  if (!env) return null;
  const clientId = env.GOOGLE_WEB_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_WEB_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return null;
  }
  const allowedEmails = (env.GOOGLE_ALLOWED_EMAILS ?? "")
    .split(/[,\s;]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return { clientId, clientSecret, allowedEmails };
}

export function isGoogleWebLoginConfigured(
  env?: Record<string, string | undefined>,
): boolean {
  return resolveGoogleWebOAuthConfig(env) !== null;
}

function signStatePayload(
  payload: SignedOAuthStatePayload,
  authToken: string,
): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  const sig = createHmac("sha256", authToken)
    .update(`${OAUTH_STATE_HMAC_DOMAIN}:${encoded}`, "utf8")
    .digest("base64url");
  return `${encoded}.${sig}`;
}

function verifyStateCookie(
  rawCookie: string | undefined,
  authToken: string,
  nowMs: number,
): SignedOAuthStatePayload | null {
  if (!rawCookie) return null;
  const dot = rawCookie.indexOf(".");
  if (dot <= 0) return null;
  const encoded = rawCookie.slice(0, dot);
  const providedSig = rawCookie.slice(dot + 1);
  if (!encoded || !providedSig) return null;

  const expectedSig = createHmac("sha256", authToken)
    .update(`${OAUTH_STATE_HMAC_DOMAIN}:${encoded}`, "utf8")
    .digest("base64url");

  if (!constantTimeTokenEqual(providedSig, expectedSig)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    ) as Partial<SignedOAuthStatePayload>;
    if (
      typeof parsed.state !== "string" ||
      typeof parsed.verifier !== "string" ||
      typeof parsed.next !== "string" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }
    if (parsed.exp < nowMs) {
      return null;
    }
    return {
      state: parsed.state,
      verifier: parsed.verifier,
      next: sanitizeNextPath(parsed.next),
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

function buildOAuthStateCookieHeader(request: Request, value: string, maxAgeSec: number): string {
  const attrs = [
    `${OAUTH_STATE_COOKIE}=${value}`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/api/auth/google",
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttpsRequest(request)) {
    attrs.push("Secure");
  }
  return attrs.join("; ");
}

function redirectWithCookies(
  location: string,
  cookies: string[],
): Response {
  const headers = new Headers({
    Location: location,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  for (const c of cookies) {
    headers.append("Set-Cookie", c);
  }
  return new Response(null, { status: 302, headers });
}

export function handleGoogleLoginStart(
  request: Request,
  authToken: string,
  env?: Record<string, string | undefined>,
  now: Date = new Date(),
): Response {
  const config = resolveGoogleWebOAuthConfig(env);
  if (!config) {
    return redirectWithCookies("/login?error=google_not_configured", []);
  }

  const url = new URL(request.url);
  const next = sanitizeNextPath(url.searchParams.get("next") ?? undefined);
  const state = randomBytes(24).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256")
    .update(verifier, "utf8")
    .digest("base64url");

  const cookieVal = signStatePayload(
    { state, verifier, next, exp: now.getTime() + OAUTH_STATE_TTL_MS },
    authToken,
  );

  const authUrl = new URL(GOOGLE_AUTH_ENDPOINT);
  authUrl.searchParams.set("client_id", config.clientId);
  authUrl.searchParams.set("redirect_uri", getCallbackUrl(request));
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "openid email profile");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("code_challenge", challenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("prompt", "select_account");

  return redirectWithCookies(authUrl.toString(), [
    buildOAuthStateCookieHeader(request, cookieVal, 600),
  ]);
}

async function isEmailAuthorizedForWorkspace(
  db: StudyOsDb,
  email: string,
  envAllowedEmails: string[],
): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  if (envAllowedEmails.includes(normalized)) {
    return true;
  }

  // Also allow the workspace owner email or active team/org member emails stored in D1
  const profiles = await db
    .select({ email: workspaceProfiles.email })
    .from(workspaceProfiles);
  for (const p of profiles) {
    if (p.email && p.email.trim().toLowerCase() === normalized) {
      return true;
    }
  }

  const members = await db
    .select({ email: workspaceMembers.email, status: workspaceMembers.status })
    .from(workspaceMembers);
  for (const m of members) {
    if (
      m.email &&
      m.status !== "revoked" &&
      m.email.trim().toLowerCase() === normalized
    ) {
      return true;
    }
  }

  return false;
}

export async function handleGoogleLoginCallback(
  request: Request,
  db: StudyOsDb,
  authToken: string,
  env?: Record<string, string | undefined>,
  deps: { now?: Date; fetchFn?: typeof fetch } = {},
): Promise<Response> {
  const clearStateCookie = buildOAuthStateCookieHeader(request, "", 0);
  const config = resolveGoogleWebOAuthConfig(env);
  if (!config) {
    return redirectWithCookies("/login?error=google_not_configured", [
      clearStateCookie,
    ]);
  }

  const now = deps.now ?? new Date();
  const url = new URL(request.url);
  const oauthErr = url.searchParams.get("error");
  if (oauthErr) {
    return redirectWithCookies("/login?error=google_denied", [
      clearStateCookie,
    ]);
  }

  const code = url.searchParams.get("code")?.trim() ?? "";
  const stateParam = url.searchParams.get("state")?.trim() ?? "";
  const cookies = parseCookies(request.headers.get("cookie"));
  const statePayload = verifyStateCookie(
    cookies.get(OAUTH_STATE_COOKIE),
    authToken,
    now.getTime(),
  );

  if (
    !code ||
    !stateParam ||
    !statePayload ||
    !constantTimeTokenEqual(stateParam, statePayload.state)
  ) {
    return redirectWithCookies("/login?error=google_state_invalid", [
      clearStateCookie,
    ]);
  }

  const rawFetch = deps.fetchFn ?? globalThis.fetch;
  const doFetch: typeof fetch = (input, init) => rawFetch(input, init);

  try {
    const tokenRes = await doFetch(GOOGLE_TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: getCallbackUrl(request),
        grant_type: "authorization_code",
        code_verifier: statePayload.verifier,
      }).toString(),
    });

    if (!tokenRes.ok) {
      return redirectWithCookies("/login?error=google_token_failed", [
        clearStateCookie,
      ]);
    }

    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    const accessToken = tokenJson.access_token;
    if (!accessToken) {
      return redirectWithCookies("/login?error=google_token_failed", [
        clearStateCookie,
      ]);
    }

    const userRes = await doFetch(GOOGLE_USERINFO_ENDPOINT, {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!userRes.ok) {
      return redirectWithCookies("/login?error=google_userinfo_failed", [
        clearStateCookie,
      ]);
    }

    const profile = (await userRes.json()) as {
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };

    const email = profile.email?.trim().toLowerCase() ?? "";
    if (!email || profile.email_verified !== true) {
      return redirectWithCookies("/login?error=google_unverified_email", [
        clearStateCookie,
      ]);
    }

    const allowed = await isEmailAuthorizedForWorkspace(
      db,
      email,
      config.allowedEmails,
    );
    if (!allowed) {
      return redirectWithCookies(
        `/login?error=google_unauthorized&email=${encodeURIComponent(email)}`,
        [clearStateCookie],
      );
    }

    // Best-effort hydrate empty workspace profile email/avatar without overwriting user edits
    try {
      const [wsProfile] = await db
        .select()
        .from(workspaceProfiles)
        .where(eq(workspaceProfiles.id, "default"))
        .limit(1);
      if (wsProfile && !wsProfile.email) {
        await db
          .update(workspaceProfiles)
          .set({
            email,
            avatar_url: wsProfile.avatar_url ?? profile.picture ?? null,
          })
          .where(eq(workspaceProfiles.id, "default"));
      }
    } catch {
      // Never block sign-in if profile table hasn't been initialized yet
    }

    const sessionCookie = buildSessionSetCookieHeader(request, authToken);
    return redirectWithCookies(statePayload.next, [
      clearStateCookie,
      sessionCookie,
    ]);
  } catch {
    return redirectWithCookies("/login?error=google_failed", [
      clearStateCookie,
    ]);
  }
}
