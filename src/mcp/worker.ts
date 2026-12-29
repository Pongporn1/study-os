import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { createD1Db } from "../db/d1-client.js";
import type { StudyOsDb } from "../db/types.js";
import { createWebDb } from "../db/web-client.js";
import { currentBangkokTimeHHMM, formatBangkokIso } from "../core/time.js";
import { runNotifications } from "../notify/runner.js";
import { syncGoogleCalendar } from "../sync/google-calendar.js";
import { checkDriveUpdates } from "../sync/google-drive.js";
import {
  buildMcpWwwAuthenticateHeader,
  handleMcpOAuthRequest,
  isValidMcpAuthorization,
} from "./oauth.js";
import {
  createHealthResponse,
  createJsonResponse,
  handleWebRequest,
  type WebRouterOptions,
} from "../web/routes.js";
import { createStudyOsMcpServer } from "./tools.js";

export const CRON_UNIFIED = "30 */3 * * *"; // 07:30 +07:00 & every 3h (1 cron slot)
export const CRON_MORNING = "30 0 * * *"; // 07:30 Asia/Bangkok (+07:00)
export const CRON_PERIODIC = "0 */3 * * *"; // Every 3 hours UTC

const MCP_CORS_HEADERS: Readonly<Record<string, string>> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers":
    "Mcp-Session-Id, MCP-Protocol-Version, WWW-Authenticate",
  "Access-Control-Max-Age": "86400",
};

function withMcpCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(MCP_CORS_HEADERS)) {
    headers.set(k, v);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function normalizeMcpAcceptHeader(request: Request): Request {
  const accept = request.headers.get("accept");
  if (
    accept &&
    accept.includes("application/json") &&
    accept.includes("text/event-stream")
  ) {
    return request;
  }
  // Allow clients (e.g. Gemini Custom MCP / curl) sending Accept: application/json, */*, or omitting Accept
  if (!accept || accept.includes("*/*") || accept.includes("application/json")) {
    const headers = new Headers(request.headers);
    headers.set("accept", "application/json, text/event-stream");
    return new Request(request, { headers });
  }
  return request;
}

function isBangkokMorningWindow(now: Date): boolean {
  const hhmm = currentBangkokTimeHHMM(now);
  return hhmm >= "07:00" && hhmm < "08:30";
}

export interface WorkerEnv {
  DB?: D1Database;
  ASSETS?: Fetcher;
  DB_URL?: string;
  DB_AUTH_TOKEN?: string;
  MCP_AUTH_TOKEN: string;
  MCP_OAUTH_CLIENT_ID?: string;
  MCP_OAUTH_CLIENT_SECRET?: string;
  TZ?: string;
  SYNC_SELF_STUDY_AS_EVENT?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_REFRESH_TOKEN?: string;
  GOOGLE_CALENDAR_ID?: string;
  GOOGLE_WEB_CLIENT_ID?: string;
  GOOGLE_WEB_CLIENT_SECRET?: string;
  GOOGLE_ALLOWED_EMAILS?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  DISCORD_WEBHOOK_URL?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
}

const workerTokenSchema = z.object({
  MCP_AUTH_TOKEN: z
    .string()
    .trim()
    .min(1, "Worker secret MCP_AUTH_TOKEN is required"),
});

export interface WorkerDbConnection {
  db: StudyOsDb;
  close?: () => void;
}

export interface WorkerHandlerDeps {
  dbFactory?: (env: WorkerEnv) => WorkerDbConnection;
  nowProvider?: () => Date;
  fetchFn?: typeof fetch;
  syncCalendarDeps?: WebRouterOptions["syncCalendarDeps"];
  driveCheckDeps?: WebRouterOptions["driveCheckDeps"];
}

function toProcessEnvRecord(
  env: WorkerEnv,
): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(env)) {
    if (typeof v === "string") {
      out[k] = v;
    }
  }
  return out;
}

function hasGoogleOAuthSecrets(env: WorkerEnv): boolean {
  return Boolean(
    env.GOOGLE_CLIENT_ID?.trim() &&
      env.GOOGLE_CLIENT_SECRET?.trim() &&
      env.GOOGLE_REFRESH_TOKEN?.trim(),
  );
}

function defaultDbFactory(env: WorkerEnv): WorkerDbConnection {
  if (env.DB) {
    return { db: createD1Db(env.DB) };
  }
  if (env.DB_URL?.trim()) {
    const handle = createWebDb(env.DB_URL, env.DB_AUTH_TOKEN);
    return {
      db: handle.db,
      close: () => handle.client.close(),
    };
  }
  throw new Error(
    "Neither Cloudflare D1 binding (env.DB) nor remote DB_URL is configured",
  );
}

export interface ScheduledRunSummary {
  cron: string;
  ran_at: string;
  steps: Record<string, unknown>;
}

/**
 * Executes Cloudflare Cron Trigger workflows deterministically in Asia/Bangkok (+07:00):
 * - "30 0 * * *" (07:30 +07:00): Calendar Sync + Morning Digest + Drive Check
 * - "0 *\/3 * * *" (Every 3h): Deadline 24h/3h Alerts + Drive Check
 */
export async function runScheduledJob(
  cron: string,
  env: WorkerEnv,
  deps: WorkerHandlerDeps = {},
): Promise<ScheduledRunSummary> {
  const dbFactory = deps.dbFactory ?? defaultDbFactory;
  const now = (deps.nowProvider ?? (() => new Date()))();
  const envRecord = toProcessEnvRecord(env);
  const googleConfigured = hasGoogleOAuthSecrets(env);
  const steps: Record<string, unknown> = {};

  const conn = dbFactory(env);
  try {
    const runMorning =
      cron === CRON_MORNING ||
      (cron === CRON_UNIFIED && isBangkokMorningWindow(now));

    if (runMorning) {
      if (googleConfigured || deps.syncCalendarDeps?.calendarClient) {
        try {
          const syncRes = await syncGoogleCalendar(conn.db, {
            dryRun: false,
            env: envRecord,
            now,
            fetchFn: deps.fetchFn,
            ...deps.syncCalendarDeps,
          });
          steps.sync_calendar = {
            created: syncRes.created,
            updated: syncRes.updated,
            deleted: syncRes.deleted,
            skipped: syncRes.skipped,
          };
        } catch (error) {
          steps.sync_calendar = {
            error: error instanceof Error ? error.message : String(error),
          };
        }
      } else {
        steps.sync_calendar = { skipped: "google_oauth_not_configured" };
      }

      try {
        const morningRes = await runNotifications(
          conn.db,
          { mode: "morning", dry_run: false },
          { now, env: envRecord, fetchFn: deps.fetchFn },
        );
        steps.notify_morning = {
          sent_count: morningRes.sent_count,
          skipped_duplicate_count: morningRes.skipped_duplicate_count,
          warnings: morningRes.warnings,
        };
      } catch (error) {
        steps.notify_morning = {
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }

    if (cron !== CRON_MORNING) {
      try {
        const deadlineRes = await runNotifications(
          conn.db,
          { mode: "deadlines", dry_run: false },
          { now, env: envRecord, fetchFn: deps.fetchFn },
        );
        steps.notify_deadlines = {
          messages_count: deadlineRes.messages.length,
          sent_count: deadlineRes.sent_count,
          skipped_duplicate_count: deadlineRes.skipped_duplicate_count,
          warnings: deadlineRes.warnings,
        };
      } catch (error) {
        steps.notify_deadlines = {
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }

    if (googleConfigured || deps.driveCheckDeps?.driveClient) {
      try {
        const driveRes = await checkDriveUpdates(
          conn.db,
          { dry_run: false },
          {
            now,
            env: envRecord,
            fetchFn: deps.fetchFn,
            ...deps.driveCheckDeps,
          },
        );
        steps.drive_check = {
          checked_folders: driveRes.checked_folders,
          total_new_files: driveRes.total_new_files,
          resources_upserted: driveRes.resources_upserted,
          notifications_sent: driveRes.notifications_sent,
        };
      } catch (error) {
        steps.drive_check = {
          error: error instanceof Error ? error.message : String(error),
        };
      }
    } else {
      steps.drive_check = { skipped: "google_oauth_not_configured" };
    }
  } finally {
    conn.close?.();
  }

  const summary: ScheduledRunSummary = {
    cron,
    ran_at: formatBangkokIso(now),
    steps,
  };
  console.log(JSON.stringify({ event: "study_os_scheduled", ...summary }));
  return summary;
}

/**
 * Builds the Cloudflare Workers entrypoint (`fetch` + `scheduled`).
 * Uses Cloudflare D1 (`env.DB`) as primary database and zero module-level env/DB state.
 */
export function createWorkerHandler(deps: WorkerHandlerDeps = {}) {
  const dbFactory = deps.dbFactory ?? defaultDbFactory;
  const nowProvider = deps.nowProvider ?? (() => new Date());

  return {
    async fetch(request: Request, env: WorkerEnv): Promise<Response> {
      const url = new URL(request.url);
      const now = nowProvider();

      // 1. Fast liveness health check (no DB round-trip required)
      if (url.pathname === "/health") {
        if (request.method.toUpperCase() !== "GET") {
          return createJsonResponse(405, { error: "METHOD_NOT_ALLOWED" });
        }
        return createHealthResponse(now);
      }

      const tokenResult = workerTokenSchema.safeParse({
        MCP_AUTH_TOKEN: env.MCP_AUTH_TOKEN,
      });
      if (!tokenResult.success) {
        return createJsonResponse(500, {
          error: "SERVER_MISCONFIGURED",
          message: tokenResult.error.issues.map((i) => i.message).join("; "),
        });
      }

      const authToken = tokenResult.data.MCP_AUTH_TOKEN;
      const envRecord = toProcessEnvRecord(env);

      // 2. MCP OAuth 2.1 Discovery, Dynamic Client Registration, Authorize & Token endpoints
      const oauthDbRef: { conn: WorkerDbConnection | null } = { conn: null };
      try {
        const oauthResponse = await handleMcpOAuthRequest(request, {
          authToken,
          now,
          getDb: () => {
            if (!oauthDbRef.conn) {
              oauthDbRef.conn = dbFactory(env);
            }
            return oauthDbRef.conn.db;
          },
          fetchFn: deps.fetchFn,
          staticClientId: env.MCP_OAUTH_CLIENT_ID?.trim() || undefined,
          staticClientSecret: env.MCP_OAUTH_CLIENT_SECRET?.trim() || undefined,
        });
        if (oauthResponse) {
          return oauthResponse;
        }
      } finally {
        oauthDbRef.conn?.close?.();
      }

      // 3. Streamable HTTP MCP endpoint (/mcp) — CORS preflight + stateless WebStandard transport
      if (url.pathname === "/mcp") {
        const method = request.method.toUpperCase();

        // CORS preflight (no Authorization header sent by browser/remote MCP clients)
        if (method === "OPTIONS") {
          return new Response(null, {
            status: 204,
            headers: MCP_CORS_HEADERS,
          });
        }

        if (
          !isValidMcpAuthorization(
            request.headers.get("authorization"),
            authToken,
            url.origin,
            now,
          )
        ) {
          return createJsonResponse(
            401,
            {
              error: "UNAUTHORIZED",
              message: "Missing or invalid Bearer token",
            },
            {
              ...MCP_CORS_HEADERS,
              "WWW-Authenticate": buildMcpWwwAuthenticateHeader(url.origin),
            },
          );
        }

        if (method === "DELETE") {
          return new Response(null, {
            status: 204,
            headers: MCP_CORS_HEADERS,
          });
        }

        if (method !== "POST") {
          return createJsonResponse(
            405,
            {
              jsonrpc: "2.0",
              error: {
                code: -32000,
                message:
                  "Method not allowed. Stateless Streamable HTTP MCP accepts POST /mcp.",
              },
              id: null,
            },
            {
              ...MCP_CORS_HEADERS,
              Allow: "POST, DELETE, OPTIONS",
            },
          );
        }

        const conn = dbFactory(env);
        const mcpServer = createStudyOsMcpServer(conn.db, () => ({
          now,
          env: envRecord,
          fetchFn: deps.fetchFn,
        }));
        const transport = new WebStandardStreamableHTTPServerTransport({
          sessionIdGenerator: undefined,
          enableJsonResponse: true,
        });

        try {
          await mcpServer.connect(transport);
          const normalizedReq = normalizeMcpAcceptHeader(request);
          const mcpResponse = await transport.handleRequest(normalizedReq);
          return withMcpCors(mcpResponse);
        } catch (error) {
          return createJsonResponse(
            500,
            {
              jsonrpc: "2.0",
              error: {
                code: -32603,
                message:
                  error instanceof Error
                    ? error.message
                    : "Internal Worker MCP error",
              },
              id: null,
            },
            MCP_CORS_HEADERS,
          );
        } finally {
          await transport.close();
          await mcpServer.close();
          conn.close?.();
        }
      }

      // 3. Shared Web Dashboard & JSON API routes (/, /tasks, /proposals, /login, /api/*)
      const conn = dbFactory(env);
      try {
        const webResponse = await handleWebRequest(request, {
          db: conn.db,
          authToken,
          nowProvider: () => now,
          env: envRecord,
          fetchFn: deps.fetchFn,
          syncCalendarDeps: deps.syncCalendarDeps,
          driveCheckDeps: deps.driveCheckDeps,
        });

        if (webResponse) {
          return webResponse;
        }

        return createJsonResponse(404, {
          error: "NOT_FOUND",
          message: `Route "${url.pathname}" not found`,
        });
      } finally {
        conn.close?.();
      }
    },

    async scheduled(
      controller: ScheduledController,
      env: WorkerEnv,
      ctx: ExecutionContext,
    ): Promise<void> {
      ctx.waitUntil(runScheduledJob(controller.cron, env, deps));
    },
  };
}

export default createWorkerHandler();
