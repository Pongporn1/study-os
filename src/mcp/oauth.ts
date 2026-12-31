import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { formatBangkokIso, todayBangkokDate } from "../core/time.js";
import { oauthClients } from "../db/schema.js";
import type { StudyOsDb } from "../db/types.js";
import {
  buildSessionSetCookieHeader,
  constantTimeTokenEqual,
  isCsrfOriginAllowed,
  isOwnerSessionCookie,
  parseCookies,
} from "../web/auth.js";
import { escapeHtml, renderLayout } from "../web/layout.js";

const OAUTH_TX_COOKIE_NAME = "study_os_oauth_tx";
const OAUTH_TX_TTL_SECONDS = 10 * 60; // 10 minutes
const AUTH_CODE_TTL_SECONDS = 3 * 60; // 3 minutes
const ACCESS_TOKEN_TTL_SECONDS = 60 * 60; // 1 hour
const REFRESH_TOKEN_TTL_SECONDS = 90 * 24 * 60 * 60; // 90 days
const DEFAULT_SCOPE = "mcp:tools";
const MAX_METADATA_BYTES = 16 * 1024;

const DOMAIN_DCR_ID = "study-os-oauth-dcr-id-v1";
const DOMAIN_DCR_SECRET = "study-os-oauth-dcr-secret-v1";
const DOMAIN_TX = "study-os-oauth-tx-v1";
const DOMAIN_AUTH_CODE = "study-os-oauth-code-v1";
const DOMAIN_ACCESS_TOKEN = "study-os-oauth-access-v1";
const DOMAIN_REFRESH_TOKEN = "study-os-oauth-refresh-v1";

const OAUTH_CORS_HEADERS: Readonly<Record<string, string>> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept",
  "Access-Control-Max-Age": "86400",
};

const OAUTH_AUTH_METHODS = [
  "none",
  "client_secret_post",
  "client_secret_basic",
] as const;
type OAuthAuthMethod = (typeof OAUTH_AUTH_METHODS)[number];

const dcrClientPayloadSchema = z.object({
  r: z.array(z.string().min(1)).min(1).max(10),
  n: z.string().min(1).max(80),
  m: z.enum(OAUTH_AUTH_METHODS),
  iat: z.number().int().positive(),
});
type DcrClientPayload = z.infer<typeof dcrClientPayloadSchema>;

const redirectUrisJsonSchema = z.array(z.string().min(1)).min(1).max(20);

const oauthTxPayloadSchema = z.object({
  cid: z.string().min(1),
  cn: z.string().min(1).max(256),
  r: z.string().min(1).max(2048),
  cc: z.string().min(43).max(256).optional(),
  st: z.string().max(8192).optional(),
  sc: z.string().min(1).max(1024),
  aud: z.string().min(1),
  nonce: z.string().min(16).max(128),
  exp: z.number().int().positive(),
});

const authCodePayloadSchema = z.object({
  typ: z.literal("ac"),
  cid: z.string().min(1),
  r: z.string().min(1).max(2048),
  cc: z.string().min(43).max(256).optional(),
  sc: z.string().min(1).max(1024),
  aud: z.string().min(1),
  jti: z.string().min(16),
  exp: z.number().int().positive(),
});

const oauthTokenPayloadSchema = z.object({
  typ: z.enum(["at", "rt"]),
  sub: z.literal("owner"),
  cid: z.string().min(1),
  aud: z.string().min(1),
  sc: z.string().min(1).max(1024),
  iat: z.number().int().positive(),
  exp: z.number().int().positive(),
});

const dcrRequestSchema = z.object({
  client_name: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v.slice(0, 80) : undefined)),
  redirect_uris: z.array(z.string().trim().min(1)).min(1).max(10),
  grant_types: z.array(z.string().trim().min(1)).optional(),
  response_types: z.array(z.string().trim().min(1)).optional(),
  token_endpoint_auth_method: z.enum(OAUTH_AUTH_METHODS).optional(),
});

const clientMetadataDocumentSchema = z.object({
  client_id: z.string().url(),
  client_name: z.string().trim().min(1).max(120).optional(),
  redirect_uris: z.array(z.string().trim().min(1)).min(1).max(20),
  token_endpoint_auth_method: z.enum(OAUTH_AUTH_METHODS).optional(),
});

const pkceChallengeSchema = z
  .string()
  .min(43)
  .max(128)
  .regex(/^[A-Za-z0-9\-_]+$/);

const pkceVerifierSchema = z
  .string()
  .min(43)
  .max(128)
  .regex(/^[A-Za-z0-9\-._~]+$/);

export interface McpOAuthOptions {
  authToken: string;
  now: Date;
  getDb?: () => StudyOsDb;
  fetchFn?: typeof fetch;
  staticClientId?: string;
  staticClientSecret?: string;
}

interface ResolvedClient {
  clientId: string;
  clientName: string;
  redirectUris: readonly string[];
  authMethod: OAuthAuthMethod;
  expectedSecret: string | null;
  expectedSecretHash: string | null;
}

function logOAuthEvent(event: string, data: Record<string, unknown>): void {
  console.log(JSON.stringify({ event, ...data }));
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function deriveKey(authToken: string, domain: string): Buffer {
  return createHmac("sha256", authToken).update(domain, "utf8").digest();
}

function constantTimeBufferEqual(a: Buffer, b: Buffer): boolean {
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}

function signCompactToken(
  prefix: string,
  payload: unknown,
  authToken: string,
  domain: string,
): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  const signingInput = `${prefix}.${encoded}`;
  const sig = createHmac("sha256", deriveKey(authToken, domain))
    .update(signingInput, "utf8")
    .digest("base64url");
  return `${signingInput}.${sig}`;
}

function verifyCompactToken<T>(
  raw: string,
  expectedPrefix: string,
  authToken: string,
  domain: string,
  schema: z.ZodType<T>,
): T | null {
  const parts = raw.split(".");
  if (parts.length !== 3) {
    return null;
  }
  const [prefix, encoded, providedSig] = parts;
  if (!prefix || !encoded || !providedSig || prefix !== expectedPrefix) {
    return null;
  }
  const signingInput = `${prefix}.${encoded}`;
  const expectedSig = createHmac("sha256", deriveKey(authToken, domain))
    .update(signingInput, "utf8")
    .digest();
  const providedSigBuf = Buffer.from(providedSig, "base64url");
  if (!constantTimeBufferEqual(providedSigBuf, expectedSig)) {
    return null;
  }
  try {
    const parsedJson: unknown = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    );
    const result = schema.safeParse(parsedJson);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

function deriveDcrClientSecret(clientId: string, authToken: string): string {
  const mac = createHmac("sha256", deriveKey(authToken, DOMAIN_DCR_SECRET))
    .update(clientId, "utf8")
    .digest("base64url");
  return `dcs.${mac}`;
}

function computePkceS256(verifier: string): string {
  return createHash("sha256").update(verifier, "ascii").digest("base64url");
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

function buildTxCookieHeader(
  request: Request,
  nonce: string,
  maxAgeSeconds: number,
): string {
  const attrs = [
    `${OAUTH_TX_COOKIE_NAME}=${nonce}`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/oauth/authorize",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isHttpsRequest(request)) {
    attrs.push("Secure");
  }
  return attrs.join("; ");
}

function isLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === "localhost" || lower === "127.0.0.1" || lower === "[::1]";
}

export function isAllowedRedirectUri(raw: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  if (parsed.hash || parsed.username || parsed.password) {
    return false;
  }
  if (parsed.protocol === "https:") {
    return parsed.hostname.length > 0;
  }
  if (parsed.protocol === "http:") {
    return isLoopbackHost(parsed.hostname);
  }
  return false;
}

function isSafeClientMetadataUrl(raw: string, serverOrigin: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") {
    return false;
  }
  if (parsed.origin === serverOrigin) {
    return false;
  }
  if (!parsed.pathname || parsed.pathname === "/") {
    return false;
  }
  if (parsed.username || parsed.password || parsed.hash) {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  if (
    isLoopbackHost(host) ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.startsWith("[") ||
    /^[\d.]+$/.test(host)
  ) {
    return false;
  }
  return true;
}

function normalizeResourceAudience(
  rawResource: string | null | undefined,
  origin: string,
): string | null {
  const canonicalMcp = `${origin}/mcp`;
  if (!rawResource || !rawResource.trim()) {
    return canonicalMcp;
  }
  let parsed: URL;
  try {
    parsed = new URL(rawResource.trim());
  } catch {
    return null;
  }
  const normalizedPath = parsed.pathname.replace(/\/+$/, "");
  const normalized = `${parsed.origin}${normalizedPath}`;
  if (normalized === canonicalMcp || normalized === origin) {
    return canonicalMcp;
  }
  return null;
}

function oauthJsonResponse(
  status: number,
  body: unknown,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      Pragma: "no-cache",
      ...OAUTH_CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function oauthHtmlResponse(
  status: number,
  html: string,
  extraHeaders: HeadersInit = {},
): Response {
  const headers = new Headers(extraHeaders);
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "same-origin");
  headers.set(
    "Content-Security-Policy",
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; frame-ancestors 'none'; base-uri 'none'",
  );
  return new Response(html, { status, headers });
}

function redirectWithOAuthError(
  redirectUri: string,
  error: string,
  description: string,
  state?: string,
  extraHeaders?: HeadersInit,
): Response {
  const target = new URL(redirectUri);
  target.searchParams.set("error", error);
  target.searchParams.set("error_description", description);
  if (state) {
    target.searchParams.set("state", state);
  }
  const headers = new Headers(extraHeaders);
  headers.set("Location", target.toString());
  headers.set("Cache-Control", "no-store");
  return new Response(null, { status: 302, headers });
}

async function resolveClient(
  clientId: string,
  options: McpOAuthOptions,
  serverOrigin: string,
): Promise<ResolvedClient | null> {
  // 1. D1/SQLite-backed short DCR client (`sos_<24hex>`)
  if (clientId.startsWith("sos_") && options.getDb) {
    const db = options.getDb();
    const [row] = await db
      .select()
      .from(oauthClients)
      .where(eq(oauthClients.client_id, clientId))
      .limit(1);
    if (!row) {
      return null;
    }
    const redirectsParsed = redirectUrisJsonSchema.safeParse(
      JSON.parse(row.redirect_uris_json) as unknown,
    );
    const methodParsed = z
      .enum(OAUTH_AUTH_METHODS)
      .safeParse(row.token_endpoint_auth_method);
    if (
      !redirectsParsed.success ||
      !methodParsed.success ||
      !redirectsParsed.data.every(isAllowedRedirectUri)
    ) {
      return null;
    }
    return {
      clientId: row.client_id,
      clientName: row.client_name,
      redirectUris: redirectsParsed.data,
      authMethod: methodParsed.data,
      expectedSecret: null,
      expectedSecretHash: row.client_secret_hash,
    };
  }

  // 2. Stateless HMAC DCR token fallback (`dcr.<payload>.<sig>`)
  if (clientId.startsWith("dcr.")) {
    const payload = verifyCompactToken<DcrClientPayload>(
      clientId,
      "dcr",
      options.authToken,
      DOMAIN_DCR_ID,
      dcrClientPayloadSchema,
    );
    if (!payload) {
      return null;
    }
    if (!payload.r.every(isAllowedRedirectUri)) {
      return null;
    }
    return {
      clientId,
      clientName: payload.n,
      redirectUris: payload.r,
      authMethod: payload.m,
      expectedSecret:
        payload.m === "none"
          ? null
          : deriveDcrClientSecret(clientId, options.authToken),
      expectedSecretHash: null,
    };
  }

  // 3. Optional static pre-configured client credentials via Worker secrets
  if (
    options.staticClientId &&
    constantTimeTokenEqual(clientId, options.staticClientId)
  ) {
    return {
      clientId: options.staticClientId,
      clientName: "Configured MCP Client",
      redirectUris: [],
      authMethod: options.staticClientSecret ? "client_secret_post" : "none",
      expectedSecret: options.staticClientSecret ?? null,
      expectedSecretHash: null,
    };
  }

  // 4. MCP Client ID Metadata Document (HTTPS URL client_id)
  if (isSafeClientMetadataUrl(clientId, serverOrigin)) {
    const fetchFn = options.fetchFn ?? fetch;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetchFn(clientId, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!res.ok) {
        return null;
      }
      const rawText = await res.text();
      if (rawText.length > MAX_METADATA_BYTES) {
        return null;
      }
      const parsed = clientMetadataDocumentSchema.safeParse(
        JSON.parse(rawText) as unknown,
      );
      if (!parsed.success || parsed.data.client_id !== clientId) {
        return null;
      }
      const validRedirects = parsed.data.redirect_uris.filter(
        isAllowedRedirectUri,
      );
      if (validRedirects.length === 0) {
        return null;
      }
      return {
        clientId,
        clientName: parsed.data.client_name ?? new URL(clientId).hostname,
        redirectUris: validRedirects,
        authMethod: parsed.data.token_endpoint_auth_method ?? "none",
        expectedSecret: null,
        expectedSecretHash: null,
      };
    } catch {
      return null;
    }
  }

  return null;
}

function isClientSecretValid(
  client: ResolvedClient,
  providedSecret: string,
): boolean {
  if (client.authMethod === "none") {
    return true;
  }
  if (!providedSecret) {
    return false;
  }
  if (client.expectedSecretHash) {
    return constantTimeTokenEqual(
      sha256Hex(providedSecret),
      client.expectedSecretHash,
    );
  }
  if (client.expectedSecret) {
    return constantTimeTokenEqual(providedSecret, client.expectedSecret);
  }
  return false;
}

function isRedirectAllowedForClient(
  client: ResolvedClient,
  redirectUri: string,
): boolean {
  if (!isAllowedRedirectUri(redirectUri)) {
    return false;
  }
  if (client.redirectUris.length > 0) {
    return client.redirectUris.includes(redirectUri);
  }
  const parsed = new URL(redirectUri);
  return (
    (parsed.protocol === "https:" &&
      (parsed.hostname === "oauth-redirect.googleusercontent.com" ||
        parsed.hostname === "vertexaisearch.cloud.google.com")) ||
    (parsed.protocol === "http:" && isLoopbackHost(parsed.hostname))
  );
}

function renderOAuthErrorPage(
  title: string,
  message: string,
  now: Date,
): string {
  const bodyHtml = `
<div class="panel">
  <div class="panel-head">
    <span class="panel-title">${escapeHtml(title)}</span>
  </div>
  <div class="panel-body">
    <p class="muted" style="margin:0">${escapeHtml(message)}</p>
  </div>
</div>`;

  return renderLayout({
    title,
    activeTab: "none",
    pendingProposalsCount: 0,
    todayLabel: todayBangkokDate(now),
    authenticated: false,
    bodyHtml,
  });
}

function renderConsentPage(params: {
  clientName: string;
  redirectHost: string;
  scope: string;
  oauthTx: string;
  alreadySignedIn: boolean;
  errorMessage?: string;
  now: Date;
}): string {
  const errorBanner = params.errorMessage
    ? `<div class="notice-box notice-danger">${escapeHtml(params.errorMessage)}</div>`
    : "";

  const authBlock = params.alreadySignedIn
    ? `<div class="notice-box notice-ok">ลงชื่อเข้าใช้ StudyOS แล้ว — กดอนุญาตเพื่อเชื่อมต่อได้ทันที</div>`
    : `<label class="field" style="margin:12px 0">
        <span>MCP_AUTH_TOKEN</span>
        <input type="password" name="token" autocomplete="current-password" placeholder="กรอก MCP_AUTH_TOKEN ของ StudyOS" required autofocus>
      </label>`;

  const bodyHtml = `
<div class="panel">
  <div class="panel-head">
    <span class="panel-title">อนุญาตเชื่อมต่อ StudyOS MCP</span>
    <span class="badge badge-class">OAuth 2.1</span>
  </div>
  <div class="panel-body">
    <p class="muted" style="margin:0 0 12px">
      แอป <strong>${escapeHtml(params.clientName)}</strong> ขอสิทธิ์เชื่อมต่อกับ StudyOS MCP Server ของคุณ
    </p>
    <div style="padding:12px;border-radius:var(--radius-sm);background:var(--surface-2);margin-bottom:12px">
      <div class="small muted">Callback host</div>
      <div class="mono" style="margin-bottom:8px">${escapeHtml(params.redirectHost)}</div>
      <div class="small muted">สิทธิ์ที่ขอ (Scope)</div>
      <div class="mono">${escapeHtml(params.scope)}</div>
      <div class="small muted" style="margin-top:6px">เข้าถึงและจัดการตารางเรียน, เดดไลน์, โปรเจกต์, วิชา และการแจ้งเตือน (24 MCP tools)</div>
    </div>
    ${errorBanner}
    <form method="POST" action="/oauth/authorize">
      <input type="hidden" name="oauth_tx" value="${escapeHtml(params.oauthTx)}">
      ${authBlock}
      <div class="action-row">
        <button type="submit" name="decision" value="deny" class="btn" formnovalidate>ยกเลิก</button>
        <button type="submit" name="decision" value="allow" class="btn btn-primary">${params.alreadySignedIn ? "อนุญาต (Allow)" : "ยืนยันและอนุญาต"}</button>
      </div>
    </form>
  </div>
</div>`;

  return renderLayout({
    title: "อนุญาตเชื่อมต่อ MCP",
    activeTab: "none",
    pendingProposalsCount: 0,
    todayLabel: todayBangkokDate(params.now),
    authenticated: false,
    bodyHtml,
  });
}

function parseBasicAuthHeader(
  header: string | null,
): { clientId: string; clientSecret: string } | null {
  if (!header) {
    return null;
  }
  const match = header.match(/^Basic\s+(.+)$/i);
  if (!match?.[1]) {
    return null;
  }
  try {
    const decoded = Buffer.from(match[1].trim(), "base64").toString("utf8");
    const colonIdx = decoded.indexOf(":");
    if (colonIdx <= 0) {
      return null;
    }
    const rawId = decoded.slice(0, colonIdx);
    const rawSecret = decoded.slice(colonIdx + 1);
    const decodeFormPart = (v: string): string => {
      try {
        return decodeURIComponent(v.replace(/\+/g, "%20"));
      } catch {
        return v;
      }
    };
    return {
      clientId: decodeFormPart(rawId),
      clientSecret: decodeFormPart(rawSecret),
    };
  } catch {
    return null;
  }
}

async function parseTokenRequestParams(
  request: Request,
): Promise<Record<string, string> | null> {
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  const rawBody = await request.text();
  if (rawBody.length > 64 * 1024) {
    return null;
  }
  if (contentType.includes("application/json")) {
    try {
      const parsed: unknown = JSON.parse(rawBody);
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        return null;
      }
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === "string") {
          out[k] = v;
        }
      }
      return out;
    } catch {
      return null;
    }
  }
  const params = new URLSearchParams(rawBody);
  const out: Record<string, string> = {};
  for (const [k, v] of params.entries()) {
    out[k] = v;
  }
  return out;
}

/**
 * Builds RFC 9728 WWW-Authenticate header pointing MCP clients to Protected Resource Metadata.
 */
export function buildMcpWwwAuthenticateHeader(origin: string): string {
  return `Bearer realm="study-os", resource_metadata="${origin}/.well-known/oauth-protected-resource", scope="${DEFAULT_SCOPE}"`;
}

/**
 * Verifies an OAuth 2.1 access token (`at.<payload>.<sig>`) bound to this Worker origin.
 */
export function verifyOAuthAccessToken(
  token: string,
  authToken: string,
  origin: string,
  now: Date,
): boolean {
  const payload = verifyCompactToken(
    token,
    "at",
    authToken,
    DOMAIN_ACCESS_TOKEN,
    oauthTokenPayloadSchema,
  );
  if (!payload || payload.typ !== "at") {
    return false;
  }
  const nowSec = Math.floor(now.getTime() / 1000);
  if (payload.exp <= nowSec) {
    return false;
  }
  const normalizedAud = normalizeResourceAudience(payload.aud, origin);
  return normalizedAud !== null;
}

/**
 * Accepts EITHER the static MCP_AUTH_TOKEN (Antigravity / OpenCode / CLI)
 * OR a valid OAuth 2.1 access token issued by StudyOS (Gemini Custom MCP).
 */
export function isValidMcpAuthorization(
  authHeader: string | null | undefined,
  authToken: string,
  origin: string,
  now: Date,
): boolean {
  if (!authHeader) {
    return false;
  }
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match?.[1]) {
    return false;
  }
  const provided = match[1].trim();
  if (!provided) {
    return false;
  }
  if (constantTimeTokenEqual(provided, authToken)) {
    return true;
  }
  if (provided.startsWith("at.")) {
    return verifyOAuthAccessToken(provided, authToken, origin, now);
  }
  return false;
}

/**
 * Handles MCP OAuth 2.1 discovery, Dynamic Client Registration, Authorization, and Token routes.
 * Returns `null` if the request path is not an OAuth/discovery route.
 */
export async function handleMcpOAuthRequest(
  request: Request,
  options: McpOAuthOptions,
): Promise<Response | null> {
  const url = new URL(request.url);
  const origin = url.origin;
  const pathname = url.pathname;
  const method = request.method.toUpperCase();
  const nowSec = Math.floor(options.now.getTime() / 1000);

  // 1. RFC 9728 Protected Resource Metadata (both root & path-suffixed)
  if (
    pathname === "/.well-known/oauth-protected-resource" ||
    pathname === "/.well-known/oauth-protected-resource/mcp"
  ) {
    if (method === "OPTIONS") {
      return new Response(null, { status: 204, headers: OAUTH_CORS_HEADERS });
    }
    if (method !== "GET") {
      return oauthJsonResponse(405, { error: "method_not_allowed" });
    }
    return oauthJsonResponse(200, {
      resource: `${origin}/mcp`,
      authorization_servers: [origin],
      bearer_methods_supported: ["header"],
      scopes_supported: [DEFAULT_SCOPE],
      resource_name: "StudyOS MCP",
    });
  }

  // 2. RFC 8414 Authorization Server Metadata (+ OIDC discovery fallback)
  if (
    pathname === "/.well-known/oauth-authorization-server" ||
    pathname === "/.well-known/oauth-authorization-server/mcp" ||
    pathname === "/.well-known/openid-configuration"
  ) {
    if (method === "OPTIONS") {
      return new Response(null, { status: 204, headers: OAUTH_CORS_HEADERS });
    }
    if (method !== "GET") {
      return oauthJsonResponse(405, { error: "method_not_allowed" });
    }
    return oauthJsonResponse(200, {
      issuer: origin,
      authorization_endpoint: `${origin}/oauth/authorize`,
      token_endpoint: `${origin}/oauth/token`,
      registration_endpoint: `${origin}/oauth/register`,
      response_types_supported: ["code"],
      response_modes_supported: ["query"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      token_endpoint_auth_methods_supported: [...OAUTH_AUTH_METHODS],
      code_challenge_methods_supported: ["S256"],
      scopes_supported: [DEFAULT_SCOPE],
      client_id_metadata_document_supported: true,
    });
  }

  // 3. RFC 7591 Dynamic Client Registration (short DB-backed client_id; RFC default client_secret_basic)
  if (pathname === "/oauth/register") {
    if (method === "OPTIONS") {
      return new Response(null, { status: 204, headers: OAUTH_CORS_HEADERS });
    }
    if (method !== "POST") {
      return oauthJsonResponse(405, { error: "method_not_allowed" });
    }

    let rawJson: unknown;
    try {
      rawJson = await request.json();
    } catch {
      logOAuthEvent("oauth_register_error", { reason: "invalid_json" });
      return oauthJsonResponse(400, {
        error: "invalid_client_metadata",
        error_description: "Request body must be valid JSON",
      });
    }

    const parsed = dcrRequestSchema.safeParse(rawJson);
    if (!parsed.success) {
      logOAuthEvent("oauth_register_error", {
        reason: "schema_validation_failed",
        issues: parsed.error.issues.map((i) => `${i.path.join(".")}:${i.message}`),
      });
      return oauthJsonResponse(400, {
        error: "invalid_client_metadata",
        error_description: parsed.error.issues.map((i) => i.message).join("; "),
      });
    }

    const invalidRedirect = parsed.data.redirect_uris.find(
      (uri) => !isAllowedRedirectUri(uri),
    );
    if (invalidRedirect) {
      logOAuthEvent("oauth_register_error", {
        reason: "invalid_redirect_uri",
      });
      return oauthJsonResponse(400, {
        error: "invalid_redirect_uri",
        error_description:
          "redirect_uris must be valid HTTPS URLs (or localhost HTTP for local dev)",
      });
    }

    // RFC 7591 Section 2 default when omitted is client_secret_basic
    const authMethod: OAuthAuthMethod =
      parsed.data.token_endpoint_auth_method ?? "client_secret_basic";
    const clientName = parsed.data.client_name ?? "MCP Client";

    let clientId: string;
    let clientSecret: string | undefined;

    if (options.getDb) {
      clientId = `sos_${randomBytes(12).toString("hex")}`;
      if (authMethod !== "none") {
        clientSecret = `ssec_${randomBytes(24).toString("hex")}`;
      }
      const db = options.getDb();
      await db.insert(oauthClients).values({
        client_id: clientId,
        client_name: clientName,
        redirect_uris_json: JSON.stringify(parsed.data.redirect_uris),
        token_endpoint_auth_method: authMethod,
        client_secret_hash: clientSecret ? sha256Hex(clientSecret) : null,
        created_at: formatBangkokIso(options.now),
      });
    } else {
      const payload: DcrClientPayload = {
        r: parsed.data.redirect_uris,
        n: clientName,
        m: authMethod,
        iat: nowSec,
      };
      clientId = signCompactToken(
        "dcr",
        payload,
        options.authToken,
        DOMAIN_DCR_ID,
      );
      if (authMethod !== "none") {
        clientSecret = deriveDcrClientSecret(clientId, options.authToken);
      }
    }

    logOAuthEvent("oauth_register_ok", {
      client_id_prefix: clientId.slice(0, 8),
      client_id_len: clientId.length,
      client_name: clientName,
      requested_auth_method: parsed.data.token_endpoint_auth_method ?? "omitted",
      issued_auth_method: authMethod,
      redirect_hosts: parsed.data.redirect_uris.map((u) => new URL(u).host),
      redirect_count: parsed.data.redirect_uris.length,
    });

    const responseBody: Record<string, unknown> = {
      client_id: clientId,
      client_id_issued_at: nowSec,
      client_name: clientName,
      redirect_uris: parsed.data.redirect_uris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: authMethod,
    };

    if (clientSecret) {
      responseBody.client_secret = clientSecret;
      responseBody.client_secret_expires_at = 0;
    }

    return oauthJsonResponse(201, responseBody);
  }

  // 4. OAuth 2.1 Authorization Endpoint (GET consent screen + POST approve/deny)
  if (pathname === "/oauth/authorize") {
    if (method === "GET") {
      const clientId = url.searchParams.get("client_id")?.trim() ?? "";
      const redirectUri = url.searchParams.get("redirect_uri")?.trim() ?? "";
      const responseType = url.searchParams.get("response_type")?.trim() ?? "";
      const codeChallenge = url.searchParams.get("code_challenge")?.trim() ?? "";
      const codeChallengeMethod =
        url.searchParams.get("code_challenge_method")?.trim() ?? "";
      const state = url.searchParams.get("state")?.trim() || undefined;
      const scope = url.searchParams.get("scope")?.trim() || DEFAULT_SCOPE;
      const resource = url.searchParams.get("resource")?.trim() || undefined;

      // Validate client_id and redirect_uri FIRST (never redirect errors to unverified redirect_uri)
      const client = clientId
        ? await resolveClient(clientId, options, origin)
        : null;
      if (!client || !isRedirectAllowedForClient(client, redirectUri)) {
        logOAuthEvent("oauth_authorize_rejected", {
          reason: !client ? "unknown_client" : "disallowed_redirect",
          client_id_prefix: clientId.slice(0, 8),
        });
        return oauthHtmlResponse(
          400,
          renderOAuthErrorPage(
            "Invalid OAuth Request",
            "Unrecognized client_id or unauthorized redirect_uri.",
            options.now,
          ),
        );
      }

      if (responseType !== "code") {
        logOAuthEvent("oauth_authorize_error", {
          reason: "unsupported_response_type",
          response_type: responseType,
        });
        return redirectWithOAuthError(
          redirectUri,
          "unsupported_response_type",
          "Only response_type=code is supported",
          state,
        );
      }

      // PKCE S256 is mandatory for public clients and whenever code_challenge is provided.
      // Confidential clients (authenticated via client_secret) may omit PKCE if their IdP proxy does not send it.
      const hasPkce = codeChallenge.length > 0;
      if (client.authMethod === "none" && !hasPkce) {
        logOAuthEvent("oauth_authorize_error", {
          reason: "pkce_required_for_public_client",
        });
        return redirectWithOAuthError(
          redirectUri,
          "invalid_request",
          "PKCE with code_challenge_method=S256 is required for public clients",
          state,
        );
      }

      if (
        hasPkce &&
        (codeChallengeMethod !== "S256" ||
          !pkceChallengeSchema.safeParse(codeChallenge).success)
      ) {
        logOAuthEvent("oauth_authorize_error", {
          reason: "invalid_pkce_challenge",
          code_challenge_method: codeChallengeMethod,
        });
        return redirectWithOAuthError(
          redirectUri,
          "invalid_request",
          "Only PKCE code_challenge_method=S256 is supported",
          state,
        );
      }

      const audience = normalizeResourceAudience(resource, origin);
      if (!audience) {
        logOAuthEvent("oauth_authorize_error", {
          reason: "invalid_target",
        });
        return redirectWithOAuthError(
          redirectUri,
          "invalid_target",
          "Requested resource does not match this MCP server",
          state,
        );
      }

      const nonce = randomBytes(16).toString("hex");
      const oauthTx = signCompactToken(
        "otx",
        {
          cid: client.clientId,
          cn: client.clientName,
          r: redirectUri,
          ...(hasPkce ? { cc: codeChallenge } : {}),
          ...(state ? { st: state } : {}),
          sc: scope.slice(0, 1024),
          aud: audience,
          nonce,
          exp: nowSec + OAUTH_TX_TTL_SECONDS,
        },
        options.authToken,
        DOMAIN_TX,
      );

      const alreadySignedIn = isOwnerSessionCookie(
        request.headers.get("cookie"),
        options.authToken,
        options.now,
      );

      logOAuthEvent("oauth_authorize_screen", {
        client_name: client.clientName,
        auth_method: client.authMethod,
        has_pkce: hasPkce,
        already_signed_in: alreadySignedIn,
        redirect_host: new URL(redirectUri).host,
      });

      const html = renderConsentPage({
        clientName: client.clientName,
        redirectHost: new URL(redirectUri).host,
        scope,
        oauthTx,
        alreadySignedIn,
        now: options.now,
      });

      return oauthHtmlResponse(200, html, {
        "Set-Cookie": buildTxCookieHeader(request, nonce, OAUTH_TX_TTL_SECONDS),
      });
    }

    if (method === "POST") {
      if (!isCsrfOriginAllowed(request)) {
        return oauthHtmlResponse(
          403,
          renderOAuthErrorPage(
            "Forbidden",
            "Cross-origin authorization form submission is blocked.",
            options.now,
          ),
        );
      }

      const form = new URLSearchParams(await request.text());
      const rawTx = form.get("oauth_tx")?.trim() ?? "";
      const decision = form.get("decision")?.trim() ?? "";
      const submittedToken = form.get("token")?.trim() ?? "";

      const tx = verifyCompactToken(
        rawTx,
        "otx",
        options.authToken,
        DOMAIN_TX,
        oauthTxPayloadSchema,
      );
      const cookies = parseCookies(request.headers.get("cookie"));
      const cookieNonce = cookies.get(OAUTH_TX_COOKIE_NAME) ?? "";

      if (
        !tx ||
        tx.exp <= nowSec ||
        !constantTimeTokenEqual(cookieNonce, tx.nonce)
      ) {
        logOAuthEvent("oauth_authorize_post_error", {
          reason: !tx ? "invalid_tx" : tx.exp <= nowSec ? "expired_tx" : "nonce_mismatch",
        });
        return oauthHtmlResponse(
          400,
          renderOAuthErrorPage(
            "Authorization Session Expired",
            "คำขออนุญาตหมดอายุหรือไม่ถูกต้อง กรุณากลับไปเริ่มเชื่อมต่อจาก Gemini ใหม่อีกครั้ง",
            options.now,
          ),
        );
      }

      const clearTxCookie = buildTxCookieHeader(request, "", 0);

      if (decision === "deny") {
        logOAuthEvent("oauth_authorize_denied", {
          client_name: tx.cn,
        });
        return redirectWithOAuthError(
          tx.r,
          "access_denied",
          "User denied the authorization request",
          tx.st,
          { "Set-Cookie": clearTxCookie },
        );
      }

      const hasValidSession = isOwnerSessionCookie(
        request.headers.get("cookie"),
        options.authToken,
        options.now,
      );
      const hasValidTokenInput =
        submittedToken.length > 0 &&
        constantTimeTokenEqual(submittedToken, options.authToken);

      if (!hasValidSession && !hasValidTokenInput) {
        const html = renderConsentPage({
          clientName: tx.cn,
          redirectHost: new URL(tx.r).host,
          scope: tx.sc,
          oauthTx: rawTx,
          alreadySignedIn: false,
          errorMessage: "MCP_AUTH_TOKEN ไม่ถูกต้อง กรุณาลองใหม่",
          now: options.now,
        });
        return oauthHtmlResponse(401, html);
      }

      const code = signCompactToken(
        "ac",
        {
          typ: "ac" as const,
          cid: tx.cid,
          r: tx.r,
          ...(tx.cc ? { cc: tx.cc } : {}),
          sc: tx.sc,
          aud: tx.aud,
          jti: randomBytes(16).toString("hex"),
          exp: nowSec + AUTH_CODE_TTL_SECONDS,
        },
        options.authToken,
        DOMAIN_AUTH_CODE,
      );

      logOAuthEvent("oauth_authorize_approved", {
        client_name: tx.cn,
        redirect_host: new URL(tx.r).host,
        has_pkce: Boolean(tx.cc),
      });

      const callbackUrl = new URL(tx.r);
      callbackUrl.searchParams.set("code", code);
      if (tx.st) {
        callbackUrl.searchParams.set("state", tx.st);
      }

      const headers = new Headers();
      headers.set("Location", callbackUrl.toString());
      headers.set("Cache-Control", "no-store");
      headers.append("Set-Cookie", clearTxCookie);
      if (hasValidTokenInput && !hasValidSession) {
        headers.append(
          "Set-Cookie",
          buildSessionSetCookieHeader(
            request,
            options.authToken,
            { loginProvider: "token" },
            options.now,
          ),
        );
      }
      return new Response(null, { status: 302, headers });
    }

    return oauthJsonResponse(405, { error: "method_not_allowed" });
  }

  // 5. OAuth 2.1 Token Endpoint (authorization_code + refresh_token)
  if (pathname === "/oauth/token") {
    if (method === "OPTIONS") {
      return new Response(null, { status: 204, headers: OAUTH_CORS_HEADERS });
    }
    if (method !== "POST") {
      return oauthJsonResponse(405, { error: "method_not_allowed" });
    }

    const params = await parseTokenRequestParams(request);
    if (!params) {
      logOAuthEvent("oauth_token_error", { reason: "malformed_body" });
      return oauthJsonResponse(400, {
        error: "invalid_request",
        error_description: "Malformed token request body",
      });
    }

    const basicAuth = parseBasicAuthHeader(
      request.headers.get("authorization"),
    );
    const providedClientId =
      basicAuth?.clientId ?? params.client_id?.trim() ?? "";
    const providedClientSecret =
      basicAuth?.clientSecret ?? params.client_secret?.trim() ?? "";
    const grantType = params.grant_type?.trim() ?? "";

    const verifyClientAuth = async (
      clientId: string,
    ): Promise<{ ok: boolean; client?: ResolvedClient; error?: Response }> => {
      const client = await resolveClient(clientId, options, origin);
      if (!client) {
        logOAuthEvent("oauth_token_error", {
          grant_type: grantType,
          reason: "unknown_client",
        });
        return {
          ok: false,
          error: oauthJsonResponse(401, {
            error: "invalid_client",
            error_description: "Unknown or invalid client_id",
          }),
        };
      }
      if (!isClientSecretValid(client, providedClientSecret)) {
        logOAuthEvent("oauth_token_error", {
          grant_type: grantType,
          reason: "invalid_client_secret",
          auth_method: client.authMethod,
          had_basic_auth: Boolean(basicAuth),
        });
        return {
          ok: false,
          error: oauthJsonResponse(401, {
            error: "invalid_client",
            error_description: "Invalid client_secret",
          }),
        };
      }
      return { ok: true, client };
    };

    if (grantType === "authorization_code") {
      const code = params.code?.trim() ?? "";
      const redirectUri = params.redirect_uri?.trim() ?? "";
      const codeVerifier = params.code_verifier?.trim() ?? "";
      const resource = params.resource?.trim() || undefined;

      if (!code || !redirectUri) {
        logOAuthEvent("oauth_token_error", {
          grant_type: grantType,
          reason: "missing_code_or_redirect",
        });
        return oauthJsonResponse(400, {
          error: "invalid_request",
          error_description: "code and redirect_uri are required",
        });
      }

      const codePayload = verifyCompactToken(
        code,
        "ac",
        options.authToken,
        DOMAIN_AUTH_CODE,
        authCodePayloadSchema,
      );
      if (!codePayload || codePayload.exp <= nowSec) {
        logOAuthEvent("oauth_token_error", {
          grant_type: grantType,
          reason: !codePayload ? "invalid_code" : "expired_code",
        });
        return oauthJsonResponse(400, {
          error: "invalid_grant",
          error_description: "Authorization code is invalid or expired",
        });
      }

      if (
        providedClientId &&
        !constantTimeTokenEqual(providedClientId, codePayload.cid)
      ) {
        logOAuthEvent("oauth_token_error", {
          grant_type: grantType,
          reason: "client_id_mismatch",
        });
        return oauthJsonResponse(400, {
          error: "invalid_grant",
          error_description: "client_id does not match authorization code",
        });
      }

      const clientCheck = await verifyClientAuth(codePayload.cid);
      if (!clientCheck.ok || !clientCheck.client) {
        return (
          clientCheck.error ??
          oauthJsonResponse(401, { error: "invalid_client" })
        );
      }

      if (redirectUri !== codePayload.r) {
        logOAuthEvent("oauth_token_error", {
          grant_type: grantType,
          reason: "redirect_uri_mismatch",
        });
        return oauthJsonResponse(400, {
          error: "invalid_grant",
          error_description: "redirect_uri mismatch",
        });
      }

      if (codePayload.cc) {
        if (!codeVerifier || !pkceVerifierSchema.safeParse(codeVerifier).success) {
          logOAuthEvent("oauth_token_error", {
            grant_type: grantType,
            reason: "missing_or_invalid_code_verifier",
          });
          return oauthJsonResponse(400, {
            error: "invalid_grant",
            error_description: "Invalid or missing PKCE code_verifier",
          });
        }
        const computedChallenge = computePkceS256(codeVerifier);
        if (!constantTimeTokenEqual(computedChallenge, codePayload.cc)) {
          logOAuthEvent("oauth_token_error", {
            grant_type: grantType,
            reason: "pkce_mismatch",
          });
          return oauthJsonResponse(400, {
            error: "invalid_grant",
            error_description: "PKCE code_verifier verification failed",
          });
        }
      } else if (clientCheck.client.authMethod === "none") {
        return oauthJsonResponse(400, {
          error: "invalid_grant",
          error_description: "PKCE is required for public clients",
        });
      }

      if (resource) {
        const normalizedAud = normalizeResourceAudience(resource, origin);
        if (!normalizedAud || normalizedAud !== codePayload.aud) {
          logOAuthEvent("oauth_token_error", {
            grant_type: grantType,
            reason: "resource_mismatch",
          });
          return oauthJsonResponse(400, {
            error: "invalid_target",
            error_description: "Resource mismatch",
          });
        }
      }

      const accessToken = signCompactToken(
        "at",
        {
          typ: "at" as const,
          sub: "owner" as const,
          cid: codePayload.cid,
          aud: codePayload.aud,
          sc: codePayload.sc,
          iat: nowSec,
          exp: nowSec + ACCESS_TOKEN_TTL_SECONDS,
        },
        options.authToken,
        DOMAIN_ACCESS_TOKEN,
      );

      const refreshToken = signCompactToken(
        "rt",
        {
          typ: "rt" as const,
          sub: "owner" as const,
          cid: codePayload.cid,
          aud: codePayload.aud,
          sc: codePayload.sc,
          iat: nowSec,
          exp: nowSec + REFRESH_TOKEN_TTL_SECONDS,
        },
        options.authToken,
        DOMAIN_REFRESH_TOKEN,
      );

      logOAuthEvent("oauth_token_issued", {
        grant_type: grantType,
        client_name: clientCheck.client.clientName,
        auth_method: clientCheck.client.authMethod,
      });

      return oauthJsonResponse(200, {
        access_token: accessToken,
        token_type: "Bearer",
        expires_in: ACCESS_TOKEN_TTL_SECONDS,
        refresh_token: refreshToken,
        scope: codePayload.sc,
      });
    }

    if (grantType === "refresh_token") {
      const rawRefresh = params.refresh_token?.trim() ?? "";
      if (!rawRefresh) {
        return oauthJsonResponse(400, {
          error: "invalid_request",
          error_description: "refresh_token is required",
        });
      }

      const rtPayload = verifyCompactToken(
        rawRefresh,
        "rt",
        options.authToken,
        DOMAIN_REFRESH_TOKEN,
        oauthTokenPayloadSchema,
      );
      if (!rtPayload || rtPayload.typ !== "rt" || rtPayload.exp <= nowSec) {
        logOAuthEvent("oauth_token_error", {
          grant_type: grantType,
          reason: "invalid_or_expired_refresh_token",
        });
        return oauthJsonResponse(400, {
          error: "invalid_grant",
          error_description: "Refresh token is invalid or expired",
        });
      }

      if (
        providedClientId &&
        !constantTimeTokenEqual(providedClientId, rtPayload.cid)
      ) {
        return oauthJsonResponse(400, {
          error: "invalid_grant",
          error_description: "client_id does not match refresh token",
        });
      }

      const clientCheck = await verifyClientAuth(rtPayload.cid);
      if (!clientCheck.ok) {
        return (
          clientCheck.error ??
          oauthJsonResponse(401, { error: "invalid_client" })
        );
      }

      const accessToken = signCompactToken(
        "at",
        {
          typ: "at" as const,
          sub: "owner" as const,
          cid: rtPayload.cid,
          aud: rtPayload.aud,
          sc: rtPayload.sc,
          iat: nowSec,
          exp: nowSec + ACCESS_TOKEN_TTL_SECONDS,
        },
        options.authToken,
        DOMAIN_ACCESS_TOKEN,
      );

      const nextRefreshToken = signCompactToken(
        "rt",
        {
          typ: "rt" as const,
          sub: "owner" as const,
          cid: rtPayload.cid,
          aud: rtPayload.aud,
          sc: rtPayload.sc,
          iat: nowSec,
          exp: nowSec + REFRESH_TOKEN_TTL_SECONDS,
        },
        options.authToken,
        DOMAIN_REFRESH_TOKEN,
      );

      logOAuthEvent("oauth_token_issued", {
        grant_type: grantType,
      });

      return oauthJsonResponse(200, {
        access_token: accessToken,
        token_type: "Bearer",
        expires_in: ACCESS_TOKEN_TTL_SECONDS,
        refresh_token: nextRefreshToken,
        scope: rtPayload.sc,
      });
    }

    logOAuthEvent("oauth_token_error", {
      grant_type: grantType,
      reason: "unsupported_grant_type",
    });
    return oauthJsonResponse(400, {
      error: "unsupported_grant_type",
      error_description:
        "Only authorization_code and refresh_token grant types are supported",
    });
  }

  return null;
}
