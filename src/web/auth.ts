import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE_NAME = "study_os_session";
const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days
const SESSION_HMAC_DOMAIN = "study-os-web-session-v1";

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
 * Derives a deterministic session cookie value via HMAC-SHA256 so the raw secret
 * is never placed directly inside the cookie string.
 */
export function deriveSessionCookieValue(authToken: string): string {
  return createHmac("sha256", authToken)
    .update(SESSION_HMAC_DOMAIN, "utf8")
    .digest("hex");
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

export function isValidSessionCookie(
  cookieHeader: string | null | undefined,
  expectedToken: string,
): boolean {
  const cookies = parseCookies(cookieHeader);
  const raw = cookies.get(SESSION_COOKIE_NAME);
  if (!raw) {
    return false;
  }
  const expectedCookie = deriveSessionCookieValue(expectedToken);
  return constantTimeTokenEqual(raw, expectedCookie);
}

export type AuthMethod = "bearer" | "cookie" | "none";

export function authenticateHeaders(
  headers: Headers,
  expectedToken: string,
): AuthMethod {
  if (isValidBearerHeader(headers.get("authorization"), expectedToken)) {
    return "bearer";
  }
  if (isValidSessionCookie(headers.get("cookie"), expectedToken)) {
    return "cookie";
  }
  return "none";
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
): string {
  const value = deriveSessionCookieValue(authToken);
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
 * Verifies Origin / Referer / Sec-Fetch-Site on state-changing POST requests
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

  return true;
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
