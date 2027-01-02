import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { OWNER_USER_ID } from "../core/tenant.js";

export const SESSION_COOKIE_NAME = "study_os_session";
const SESSION_MAX_AGE_SECONDS = 14 * 24 * 60 * 60; // 14 days
const SESSION_HMAC_DOMAIN_V1 = "study-os-web-session-v1";
const SESSION_HMAC_DOMAIN_V2 = "study-os-web-session-v2";

export type SessionRole = "owner" | "user";
export type LoginProvider = "google" | "token" | "bearer";

export interface SessionPrincipal {
  ownerId: string;
  role: SessionRole;
  email: string | null;
  name: string | null;
  avatarUrl: string | null;
  authMethod: "bearer" | "cookie";
  loginProvider: LoginProvider;
}

export interface SessionCookiePayloadInput {
  ownerId?: string;
  role?: SessionRole;
  email?: string | null;
  name?: string | null;
  avatarUrl?: string | null;
  loginProvider?: "google" | "token";
}

interface SignedSessionV2Claims {
  v: 2;
  uid: string;
  role: SessionRole;
  email: string | null;
  name: string | null;
  pic: string | null;
  prov: "google" | "token";
  iat: number;
  exp: number;
}

function sha256(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/**
 * Constant-time token comparison using SHA-256 + crypto.timingSafeEqual.
 */
export function constantTimeTokenEqual(
  provided: string,
  expected: string,
): boolean {
  if (!provided || !expected) {
    return false;
  }
  return timingSafeEqual(sha256(provided), sha256(expected));
}

/**
 * Legacy v1 deterministic cookie value (kept ONLY for test assertions proving v1 cookies are rejected).
 */
export function deriveSessionCookieValue(authToken: string): string {
  return createHmac("sha256", authToken)
    .update(SESSION_HMAC_DOMAIN_V1, "utf8")
    .digest("hex");
}

function signSessionV2(
  claims: SignedSessionV2Claims,
  authToken: string,
): string {
  const encoded = Buffer.from(JSON.stringify(claims), "utf8").toString(
    "base64url",
  );
  const sig = createHmac("sha256", authToken)
    .update(`${SESSION_HMAC_DOMAIN_V2}:${encoded}`, "utf8")
    .digest("base64url");
  return `v2.${encoded}.${sig}`;
}

export function createSignedSessionCookieValue(
  authToken: string,
  input: SessionCookiePayloadInput = {},
  now: Date = new Date(),
): string {
  const nowSec = Math.floor(now.getTime() / 1000);
  const ownerId = input.ownerId?.trim() || OWNER_USER_ID;
  const role: SessionRole =
    input.role ?? (ownerId === OWNER_USER_ID ? "owner" : "user");
  const claims: SignedSessionV2Claims = {
    v: 2,
    uid: ownerId,
    role,
    email: input.email?.trim().toLowerCase() || null,
    name: input.name?.trim().slice(0, 120) || null,
    pic: input.avatarUrl?.trim().slice(0, 500) || null,
    prov: input.loginProvider ?? "token",
    iat: nowSec,
    exp: nowSec + SESSION_MAX_AGE_SECONDS,
  };
  return signSessionV2(claims, authToken);
}

export function parseCookies(
  cookieHeader: string | null | undefined,
): Map<string, string> {
  const cookies = new Map<string, string>();
  if (!cookieHeader) {
    return cookies;
  }
  for (const part of cookieHeader.split(";")) {
    const eqIndex = part.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }
    const name = part.slice(0, eqIndex).trim();
    const value = part.slice(eqIndex + 1).trim();
    if (name) {
      cookies.set(name, value);
    }
  }
  return cookies;
}

export function isValidBearerHeader(
  authHeader: string | null | undefined,
  expectedToken: string,
): boolean {
  if (!authHeader) {
    return false;
  }
  const prefix = "Bearer ";
  if (!authHeader.startsWith(prefix)) {
    return false;
  }
  const provided = authHeader.slice(prefix.length).trim();
  return constantTimeTokenEqual(provided, expectedToken);
}

/**
 * Strictly verifies signed expiring v2 session cookies.
 * Legacy v1 static hex cookies are REJECTED immediately to revoke all pre-upgrade sessions.
 */
export function verifySessionCookie(
  cookieHeader: string | null | undefined,
  expectedToken: string,
  now: Date = new Date(),
): SessionPrincipal | null {
  const cookies = parseCookies(cookieHeader);
  const raw = cookies.get(SESSION_COOKIE_NAME);
  if (!raw || !raw.startsWith("v2.")) {
    return null;
  }
  const parts = raw.split(".");
  if (parts.length !== 3) {
    return null;
  }
  const encoded = parts[1];
  const providedSig = parts[2];
  if (!encoded || !providedSig) {
    return null;
  }

  const expectedSig = createHmac("sha256", expectedToken)
    .update(`${SESSION_HMAC_DOMAIN_V2}:${encoded}`, "utf8")
    .digest("base64url");
  if (!constantTimeTokenEqual(providedSig, expectedSig)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    ) as Partial<SignedSessionV2Claims>;
    const nowSec = Math.floor(now.getTime() / 1000);
    if (
      parsed.v !== 2 ||
      typeof parsed.uid !== "string" ||
      !parsed.uid.trim() ||
      (parsed.role !== "owner" && parsed.role !== "user") ||
      typeof parsed.exp !== "number" ||
      parsed.exp <= nowSec
    ) {
      return null;
    }

    // Defense-in-depth: prevent role/uid mismatch
    if (parsed.role === "owner" && parsed.uid !== OWNER_USER_ID) {
      return null;
    }
    if (parsed.role === "user" && parsed.uid === OWNER_USER_ID) {
      return null;
    }

    return {
      ownerId: parsed.uid,
      role: parsed.role,
      email: typeof parsed.email === "string" ? parsed.email : null,
      name: typeof parsed.name === "string" ? parsed.name : null,
      avatarUrl: typeof parsed.pic === "string" ? parsed.pic : null,
      authMethod: "cookie",
      loginProvider: parsed.prov === "google" ? "google" : "token",
    };
  } catch {
    return null;
  }
}

export function isValidSessionCookie(
  cookieHeader: string | null | undefined,
  expectedToken: string,
  now: Date = new Date(),
): boolean {
  return verifySessionCookie(cookieHeader, expectedToken, now) !== null;
}

/**
 * Only returns true when the cookie belongs to the primary workspace owner.
 * Used to guard owner-only surfaces like MCP OAuth 2.1 consent.
 */
export function isOwnerSessionCookie(
  cookieHeader: string | null | undefined,
  expectedToken: string,
  now: Date = new Date(),
): boolean {
  const principal = verifySessionCookie(cookieHeader, expectedToken, now);
  return (
    principal !== null &&
    principal.role === "owner" &&
    principal.ownerId === OWNER_USER_ID
  );
}

export type AuthMethod = "bearer" | "cookie" | "none";

export function authenticateRequest(
  headers: Headers,
  expectedToken: string,
  now: Date = new Date(),
): SessionPrincipal | null {
  if (isValidBearerHeader(headers.get("authorization"), expectedToken)) {
    return {
      ownerId: OWNER_USER_ID,
      role: "owner",
      email: null,
      name: null,
      avatarUrl: null,
      authMethod: "bearer",
      loginProvider: "bearer",
    };
  }
  return verifySessionCookie(headers.get("cookie"), expectedToken, now);
}

export function authenticateHeaders(
  headers: Headers,
  expectedToken: string,
  now: Date = new Date(),
): AuthMethod {
  const principal = authenticateRequest(headers, expectedToken, now);
  return principal ? principal.authMethod : "none";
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

export function buildSessionSetCookieHeader(
  request: Request,
  authToken: string,
  principalInput: SessionCookiePayloadInput = {},
  now: Date = new Date(),
): string {
  const value = createSignedSessionCookieValue(authToken, principalInput, now);
  const attrs = [
    `${SESSION_COOKIE_NAME}=${value}`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/",
    `Max-Age=${SESSION_MAX_AGE_SECONDS}`,
  ];
  if (isHttpsRequest(request)) {
    attrs.push("Secure");
  }
  return attrs.join("; ");
}

export function buildLogoutSetCookieHeader(request: Request): string {
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/",
    "Max-Age=0",
  ];
  if (isHttpsRequest(request)) {
    attrs.push("Secure");
  }
  return attrs.join("; ");
}

function getExpectedHost(request: Request): string | null {
  const forwardedHost = request.headers.get("x-forwarded-host");
  if (forwardedHost && forwardedHost.trim()) {
    return forwardedHost.split(",")[0]?.trim().toLowerCase() ?? null;
  }
  const hostHeader = request.headers.get("host");
  if (hostHeader && hostHeader.trim()) {
    return hostHeader.trim().toLowerCase();
  }
  try {
    return new URL(request.url).host.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Verifies Origin / Referer / Sec-Fetch-Site on state-changing POST/PATCH requests
 * to defend cookie-authenticated endpoints against CSRF.
 */
export function isCsrfOriginAllowed(request: Request): boolean {
  const expectedHost = getExpectedHost(request);
  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  const fetchSite = request.headers.get("sec-fetch-site");

  const normalizedFetchSite = fetchSite?.trim().toLowerCase() ?? null;
  if (normalizedFetchSite) {
    if (
      normalizedFetchSite !== "same-origin" &&
      normalizedFetchSite !== "same-site" &&
      normalizedFetchSite !== "none"
    ) {
      return false;
    }
  }

  if (origin && origin.trim()) {
    const trimmedOrigin = origin.trim();
    if (trimmedOrigin.toLowerCase() === "null") {
      return normalizedFetchSite === "same-origin";
    }
    if (!expectedHost) {
      return false;
    }
    try {
      const originHost = new URL(trimmedOrigin).host.toLowerCase();
      return originHost === expectedHost;
    } catch {
      return false;
    }
  }

  if (referer && referer.trim()) {
    if (!expectedHost) {
      return false;
    }
    try {
      const refererHost = new URL(referer).host.toLowerCase();
      return refererHost === expectedHost;
    } catch {
      return false;
    }
  }

  // If browser explicitly asserts same-origin without Origin/Referer (e.g. stripped by proxy)
  if (normalizedFetchSite === "same-origin") {
    return true;
  }

  // Allow non-browser Bearer API clients and requests carrying a non-simple custom header
  // (cross-origin HTML forms / simple fetches cannot attach Authorization or X-Requested-With).
  const auth = request.headers.get("authorization");
  if (auth && /^bearer\s+\S+/i.test(auth.trim())) {
    return true;
  }
  const xRequestedWith = request.headers.get("x-requested-with");
  if (xRequestedWith && xRequestedWith.trim().length > 0) {
    return true;
  }

  return false;
}

/**
 * Sanitizes redirect target so /login?next=... cannot cause an open redirect.
 */
export function sanitizeNextPath(rawNext: string | undefined): string {
  if (!rawNext) {
    return "/";
  }
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return "/";
  }
  return trimmed;
}

// Lightweight per-isolate login brute-force throttle for static token form
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 10;
const LOGIN_MAX_TRACKED_IPS = 500;
const loginFailuresByIp = new Map<string, { count: number; resetAt: number }>();

function getClientIpKey(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip")?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "local"
  );
}

export function isLoginRateLimited(request: Request, nowMs: number): boolean {
  const key = getClientIpKey(request);
  const entry = loginFailuresByIp.get(key);
  if (!entry) return false;
  if (entry.resetAt <= nowMs) {
    loginFailuresByIp.delete(key);
    return false;
  }
  return entry.count >= LOGIN_MAX_FAILURES;
}

export function recordLoginFailure(request: Request, nowMs: number): void {
  const key = getClientIpKey(request);
  const existing = loginFailuresByIp.get(key);
  if (!existing || existing.resetAt <= nowMs) {
    // Refresh insertion order on new/expired window
    loginFailuresByIp.delete(key);
    loginFailuresByIp.set(key, { count: 1, resetAt: nowMs + LOGIN_WINDOW_MS });
  } else {
    existing.count += 1;
  }
  // Keep map strictly bounded even under distributed brute-force (>500 IPs within window)
  if (loginFailuresByIp.size > LOGIN_MAX_TRACKED_IPS) {
    for (const [k, v] of loginFailuresByIp) {
      if (v.resetAt <= nowMs) loginFailuresByIp.delete(k);
    }
    while (loginFailuresByIp.size > LOGIN_MAX_TRACKED_IPS) {
      const oldestKey = loginFailuresByIp.keys().next().value;
      if (oldestKey === undefined) break;
      loginFailuresByIp.delete(oldestKey);
    }
  }
}

export function clearLoginFailures(request: Request): void {
  loginFailuresByIp.delete(getClientIpKey(request));
}

export function getLoginFailureTrackerSize(): number {
  return loginFailuresByIp.size;
}

export function resetLoginFailureTracker(): void {
  loginFailuresByIp.clear();
}
