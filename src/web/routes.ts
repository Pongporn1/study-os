import { randomBytes } from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import { z, ZodError } from "zod";
import type { StudyOsDb } from "../db/client.js";
import {
  courses,
  ingestProposals,
  notificationLogs,
  pushSubscriptions,
  resources,
  sessions,
  type ResourceRow,
} from "../db/schema.js";
import {
  deleteSession,
  overrideSession,
  upsertSession,
} from "../core/agenda.js";
import {
  agentFeedSourceSchema,
  archiveAgentFeedByDedupeKey,
  listAgentFeed,
  markAllAgentFeedRead,
  updateAgentFeedItem,
} from "../core/agent-feed.js";
import {
  archiveCoursesByTerm,
  deleteCourse,
  getCourseOverview,
  listCourses,
  patchCourseMeta,
  upsertCourse,
} from "../core/courses.js";
import {
  getPublicSharedCourse,
  listCourseShares,
  resolvePublicSharedResource,
  upsertCourseShare,
} from "../core/course-shares.js";
import { getDashboardOverview } from "../core/dashboard.js";
import {
  deleteProject,
  listProjects,
  upsertProject,
} from "../core/projects.js";
import {
  listProposalsSummary,
  manageDriveWatches,
  manageResources,
} from "../core/resources.js";
import {
  deleteTask,
  listAllTasks,
  toggleTaskStatus,
  upsertTask,
} from "../core/tasks.js";
import { toExternalCourseCode } from "../core/tenant.js";
import {
  BANGKOK_OFFSET,
  BANGKOK_TIMEZONE,
  formatBangkokIso,
  todayBangkokDate,
} from "../core/time.js";
import {
  ConflictError,
  dateStringSchema,
  isoBangkokDateTimeSchema,
  nonEmptyIdSchema,
  NotFoundError,
  proposalStatusSchema,
  syncCalendarInputSchema,
  taskPrioritySchema,
  taskStatusSchema,
  taskTypeSchema,
} from "../core/validators.js";
import {
  deleteStudyAgent,
  deleteWorkspaceMember,
  ensureDefaultAgents,
  getWorkspaceSnapshot,
  runStudyAgentNow,
  updateWorkspaceProfile,
  upsertStudyAgent,
  upsertWorkspaceMember,
} from "../core/workspace.js";
import { listProposals, proposeIngest, reviewProposal } from "../ingest/apply.js";
import { checkDriveUpdatesInputSchema } from "../ingest/schema.js";
import {
  runNotifications,
  sendCustomNotification,
} from "../notify/runner.js";
import {
  broadcastWebPush,
  removePushSubscription,
  resolveVapidFromEnv,
  upsertPushSubscription,
} from "../notify/web-push.js";
import {
  syncGoogleCalendar,
  type SyncCalendarOptions,
} from "../sync/google-calendar.js";
import {
  checkDriveUpdates,
  createGoogleDriveClientFromEnv,
  extractDriveFileId,
  type CheckDriveUpdatesDeps,
} from "../sync/google-drive.js";
import {
  authenticateRequest,
  buildLogoutSetCookieHeader,
  buildSessionSetCookieHeader,
  clearLoginFailures,
  constantTimeTokenEqual,
  isCsrfOriginAllowed,
  isLoginRateLimited,
  recordLoginFailure,
  sanitizeNextPath,
} from "./auth.js";
import {
  handleGoogleLoginCallback,
  handleGoogleLoginStart,
  isGoogleWebLoginConfigured,
} from "./google-auth.js";
import {
  renderCoursesHubPage,
  renderLoginPage,
  renderProposalsPage,
  renderTasksPage,
  renderWeekPage,
} from "./pages.js";
import { handlePwaAssetRequest } from "./pwa.js";

const MAX_BODY_BYTES = 256 * 1024;

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "same-origin",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; form-action 'self'; frame-ancestors 'none'",
};

const loginBodySchema = z.object({
  token: z.string().min(1, "Token is required"),
  next: z.string().optional(),
});

const webCreateTaskSchema = z
  .object({
    id: nonEmptyIdSchema.optional(),
    title: z.string().trim().min(1, "Title is required").max(300),
    type: taskTypeSchema.default("assignment"),
    status: taskStatusSchema.default("todo"),
    priority: taskPrioritySchema.default("medium"),
    course_code: nonEmptyIdSchema.nullable().optional(),
    project_id: nonEmptyIdSchema.nullable().optional(),
    due_at: isoBangkokDateTimeSchema.nullable().optional(),
    weight_pct: z.number().min(0).max(100).nullable().optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .strict();

const reviewBodySchema = z
  .object({
    note: z.string().trim().max(1000).optional(),
  })
  .strict();

const proposalsTabSchema = z.enum(["pending", "history"]).default("pending");
const hubTabSchema = z.enum(["courses", "projects", "resources"]).default("courses");

class PayloadTooLargeError extends Error {
  constructor() {
    super("Request body exceeds maximum allowed size");
    this.name = "PayloadTooLargeError";
  }
}

export function createHtmlResponse(
  status: number,
  html: string,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(html, {
    status,
    headers: {
      ...SECURITY_HEADERS,
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

export function createJsonResponse(
  status: number,
  body: unknown,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...SECURITY_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

export function createRedirectResponse(
  status: 302 | 303,
  location: string,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(null, {
    status,
    headers: {
      ...SECURITY_HEADERS,
      Location: location,
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

export function createHealthResponse(now: Date = new Date()): Response {
  return createJsonResponse(200, {
    status: "ok",
    service: "study-os",
    timezone: `${BANGKOK_TIMEZONE} (${BANGKOK_OFFSET})`,
    timestamp: formatBangkokIso(now),
  });
}

async function readBoundedText(request: Request): Promise<string> {
  const declared = request.headers.get("content-length");
  if (declared && Number(declared) > MAX_BODY_BYTES) {
    throw new PayloadTooLargeError();
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) {
    throw new PayloadTooLargeError();
  }
  return text;
}

async function parseJsonBody(request: Request): Promise<unknown> {
  const raw = (await readBoundedText(request)).trim();
  if (!raw) {
    return {};
  }
  return JSON.parse(raw) as unknown;
}

async function parseLoginBody(
  request: Request,
): Promise<{ data: unknown; isJson: boolean }> {
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  const raw = await readBoundedText(request);
  if (contentType.includes("application/json")) {
    return {
      data: raw.trim() ? (JSON.parse(raw) as unknown) : {},
      isJson: true,
    };
  }
  const params = new URLSearchParams(raw);
  return {
    data: {
      token: params.get("token") ?? "",
      next: params.get("next") ?? undefined,
    },
    isJson: false,
  };
}

function createApiErrorResponse(error: unknown): Response {
  if (error instanceof PayloadTooLargeError) {
    return createJsonResponse(413, {
      error: "PAYLOAD_TOO_LARGE",
      message: error.message,
    });
  }
  if (error instanceof ZodError) {
    return createJsonResponse(400, {
      error: "VALIDATION_ERROR",
      message: error.issues
        .map((i) => `${i.path.join(".") || "input"}: ${i.message}`)
        .join("; "),
      issues: error.issues.map((i) => ({
        path: i.path.join("."),
        message: i.message,
      })),
    });
  }
  if (error instanceof SyntaxError) {
    return createJsonResponse(400, {
      error: "INVALID_JSON",
      message: "Request body is not valid JSON",
    });
  }
  if (error instanceof NotFoundError) {
    return createJsonResponse(404, {
      error: error.code,
      message: error.message,
    });
  }
  if (error instanceof ConflictError) {
    return createJsonResponse(409, {
      error: error.code,
      message: error.message,
    });
  }
  return createJsonResponse(500, {
    error: "INTERNAL_ERROR",
    message: error instanceof Error ? error.message : String(error),
  });
}

async function getPendingProposalsCount(
  db: StudyOsDb,
  ownerId: string,
): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)` })
    .from(ingestProposals)
    .where(
      and(
        eq(ingestProposals.owner_id, ownerId),
        eq(ingestProposals.status, "pending"),
      ),
    );
  return Number(row?.count ?? 0);
}

function generateQuickTaskId(courseCode: string | null | undefined): string {
  const prefix = courseCode ? `${courseCode}-` : "task-";
  return `${prefix}${randomBytes(3).toString("hex")}`;
}

export interface WebRouterOptions {
  db: StudyOsDb;
  authToken: string;
  nowProvider?: () => Date;
  env?: Record<string, string | undefined>;
  fetchFn?: typeof fetch;
  syncCalendarDeps?: Omit<SyncCalendarOptions, "dryRun" | "now">;
  driveCheckDeps?: Omit<CheckDriveUpdatesDeps, "now">;
}

/**
 * Web-Standard Request/Response router shared by both Node (`http.ts`) and Cloudflare Workers (`worker.ts`).
 * Handles `/health`, `/login`, `/logout`, `/`, `/tasks`, `/proposals`, and `/api/*`.
 * Returns `null` if the pathname is not handled (caller returns 404).
 */
function hasServerDriveOAuth(options: WebRouterOptions): boolean {
  return Boolean(
    options.driveCheckDeps?.driveClient ||
      (options.env?.GOOGLE_CLIENT_ID?.trim() &&
        options.env?.GOOGLE_CLIENT_SECRET?.trim() &&
        options.env?.GOOGLE_REFRESH_TOKEN?.trim()),
  );
}

function getServerDriveClient(options: WebRouterOptions) {
  return (
    options.driveCheckDeps?.driveClient ??
    createGoogleDriveClientFromEnv(options.env, options.fetchFn)
  );
}

async function buildResourcePreviewResponse(
  resRow: ResourceRow,
  params: {
    canUseServerDrive: boolean;
    mediaUrl: string;
    options: WebRouterOptions;
  },
): Promise<Response> {
  const { canUseServerDrive, mediaUrl, options } = params;
  const fileId = extractDriveFileId(resRow.drive_file_id, resRow.url);
  const lowerTitle = resRow.title.toLowerCase();
  const lowerMime = (resRow.mime_type ?? "").toLowerCase();
  const isFolder =
    resRow.kind === "drive_folder" ||
    lowerMime === "application/vnd.google-apps.folder" ||
    resRow.url.includes("/drive/folders/");

  if (isFolder && fileId) {
    let folderItems: Array<{
      id: string;
      name: string;
      mimeType: string;
      modifiedTime: string;
      webViewLink: string;
      size: number | null;
    }> = [];
    if (canUseServerDrive) {
      try {
        const listed = await getServerDriveClient(options).listFolderFiles(
          fileId,
        );
        folderItems = listed.map((f) => ({
          id: f.id,
          name: f.name,
          mimeType: f.mimeType,
          modifiedTime: f.modifiedTime,
          webViewLink: f.webViewLink,
          size: f.size ?? null,
        }));
      } catch {
        // Fall back to empty live list (UI still links to Drive folder)
      }
    }
    return createJsonResponse(200, {
      id: resRow.id,
      title: resRow.title,
      mode: "folder" as const,
      file_id: fileId,
      url: resRow.url,
      mime_type: resRow.mime_type,
      items: folderItems,
    });
  }

  const isMarkdown =
    lowerTitle.endsWith(".md") ||
    lowerTitle.endsWith(".markdown") ||
    lowerMime === "text/markdown" ||
    lowerMime === "text/x-markdown" ||
    lowerMime === "application/vnd.google-apps.document";
  const isPlainText =
    isMarkdown ||
    lowerMime.startsWith("text/") ||
    lowerMime === "application/json" ||
    /\.(txt|json|csv|log|ts|tsx|js|jsx|py|sql|yaml|yml|xml|html|css)$/i.test(
      lowerTitle,
    );

  if (fileId && isPlainText && canUseServerDrive) {
    try {
      const client = getServerDriveClient(options);
      if (client.readFileText) {
        const data = await client.readFileText(fileId, resRow.mime_type);
        return createJsonResponse(200, {
          id: resRow.id,
          title: resRow.title,
          mode: isMarkdown ? ("markdown" as const) : ("text" as const),
          file_id: fileId,
          url: resRow.url,
          mime_type: resRow.mime_type,
          content: data.text,
          truncated: data.truncated,
          byte_length: data.byteLength,
        });
      }
    } catch {
      // Fall through to Google Drive iframe preview if raw media fetch fails
    }
  }

  if (fileId) {
    const embedUrl = resRow.url.includes("docs.google.com/document/d/")
      ? `https://docs.google.com/document/d/${encodeURIComponent(fileId)}/preview`
      : resRow.url.includes("docs.google.com/spreadsheets/d/")
        ? `https://docs.google.com/spreadsheets/d/${encodeURIComponent(fileId)}/preview`
        : resRow.url.includes("docs.google.com/presentation/d/")
          ? `https://docs.google.com/presentation/d/${encodeURIComponent(fileId)}/preview`
          : `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`;

    const isVideo =
      lowerMime.startsWith("video/") ||
      /\.(mp4|mov|webm|m4v|mkv)$/i.test(lowerTitle);
    const isImage =
      lowerMime.startsWith("image/") ||
      /\.(png|jpg|jpeg|webp|gif)$/i.test(lowerTitle);
    const isPdf =
      lowerMime === "application/pdf" || lowerTitle.endsWith(".pdf");
    const isDocx =
      lowerMime ===
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
      lowerTitle.endsWith(".docx");

    if (canUseServerDrive && (isVideo || isImage || isPdf || isDocx)) {
      return createJsonResponse(200, {
        id: resRow.id,
        title: resRow.title,
        mode: isVideo
          ? ("video" as const)
          : isImage
            ? ("image" as const)
            : isPdf
              ? ("pdf" as const)
              : ("docx" as const),
        file_id: fileId,
        url: resRow.url,
        media_url: mediaUrl,
        embed_url: embedUrl,
        mime_type: resRow.mime_type,
      });
    }

    return createJsonResponse(200, {
      id: resRow.id,
      title: resRow.title,
      mode: isPdf
        ? ("pdf" as const)
        : isDocx
          ? ("docx" as const)
          : ("embed" as const),
      file_id: fileId,
      url: resRow.url,
      embed_url: embedUrl,
      mime_type: resRow.mime_type,
    });
  }

  return createJsonResponse(200, {
    id: resRow.id,
    title: resRow.title,
    mode: "external" as const,
    file_id: null,
    url: resRow.url,
    mime_type: resRow.mime_type,
    summary: resRow.summary,
  });
}

async function streamResourceMediaResponse(
  request: Request,
  url: URL,
  resRow: ResourceRow,
  options: WebRouterOptions,
): Promise<Response> {
  const fileId = extractDriveFileId(resRow.drive_file_id, resRow.url);
  if (!fileId) {
    return createJsonResponse(400, {
      error: "NOT_A_DRIVE_FILE",
      message: "Resource does not reference a Google Drive file",
    });
  }

  const client = getServerDriveClient(options);
  if (!client.streamFileMedia) {
    return createJsonResponse(501, {
      error: "NOT_IMPLEMENTED",
      message: "Drive media streaming is unavailable",
    });
  }

  const upstream = await client.streamFileMedia(
    fileId,
    request.headers.get("range"),
  );

  if (!upstream.ok && upstream.status !== 206) {
    return createJsonResponse(upstream.status === 404 ? 404 : 502, {
      error: "UPSTREAM_DRIVE_ERROR",
      message: `Google Drive returned HTTP ${upstream.status}`,
    });
  }

  const lowerTitle = resRow.title.toLowerCase();
  const fallbackType = lowerTitle.endsWith(".mp4")
    ? "video/mp4"
    : lowerTitle.endsWith(".webm")
      ? "video/webm"
      : lowerTitle.endsWith(".pdf")
        ? "application/pdf"
        : lowerTitle.endsWith(".docx")
          ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          : lowerTitle.endsWith(".doc")
            ? "application/msword"
            : lowerTitle.endsWith(".png")
              ? "image/png"
              : lowerTitle.endsWith(".jpg") || lowerTitle.endsWith(".jpeg")
                ? "image/jpeg"
                : resRow.mime_type || "application/octet-stream";

  const upstreamType = upstream.headers.get("content-type");
  const resolvedContentType =
    upstreamType && upstreamType !== "application/octet-stream"
      ? upstreamType
      : resRow.mime_type || fallbackType;

  // Defend against Same-Origin XSS when Google Drive hosts scriptable documents (.html/.svg/.xml/.js)
  const mimeEssence =
    resolvedContentType.split(";")[0]?.trim().toLowerCase() ||
    "application/octet-stream";
  const isActiveContentType =
    mimeEssence === "text/html" ||
    mimeEssence === "application/xhtml+xml" ||
    mimeEssence === "image/svg+xml" ||
    mimeEssence === "application/xml" ||
    mimeEssence === "text/xml" ||
    mimeEssence === "text/javascript" ||
    mimeEssence === "application/javascript" ||
    mimeEssence === "application/x-javascript" ||
    mimeEssence === "application/ecmascript" ||
    /\.(?:html?|xhtml|svgz?|xml|m?js)$/i.test(lowerTitle);

  const contentType = isActiveContentType
    ? "application/octet-stream"
    : resolvedContentType;

  const wantsDownload =
    url.searchParams.get("download") === "1" || isActiveContentType;
  const safeRawName =
    resRow.title.replace(/[\r\n"\\/:*?<>|]+/g, "_").trim() || "document";
  const asciiName = safeRawName.replace(/[^\x20-\x7e]/g, "_") || "document";
  const contentDisposition = wantsDownload
    ? `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(safeRawName)}`
    : "inline";

  const mediaCsp = isActiveContentType
    ? "default-src 'none'; script-src 'none'; sandbox; frame-ancestors 'self'"
    : "default-src 'none'; script-src 'none'; media-src 'self'; img-src 'self'; object-src 'self'; frame-ancestors 'self'";

  const outHeaders = new Headers({
    "Content-Type": contentType,
    "Content-Disposition": contentDisposition,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=300",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Content-Security-Policy": mediaCsp,
    "Referrer-Policy": "same-origin",
  });

  for (const h of ["content-length", "content-range", "etag"]) {
    const val = upstream.headers.get(h);
    if (val) outHeaders.set(h, val);
  }

  if (request.method.toUpperCase() === "HEAD") {
    void upstream.body?.cancel();
    return new Response(null, {
      status: upstream.status,
      headers: outHeaders,
    });
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers: outHeaders,
  });
}

export async function handleWebRequest(
  request: Request,
  options: WebRouterOptions,
): Promise<Response | null> {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  const pathname = url.pathname;
  const now = (options.nowProvider ?? (() => new Date()))();
  const today = todayBangkokDate(now);

  // --- Health check (shared across Node & Cloudflare Workers) ---
  if (pathname === "/health") {
    if (method !== "GET") {
      return createJsonResponse(405, { error: "METHOD_NOT_ALLOWED" });
    }
    return createHealthResponse(now);
  }

  // --- Public PWA Manifest, Apple Touch Icon, and Favicons (must be public for iOS Add to Home Screen) ---
  const pwaAsset = handlePwaAssetRequest(request);
  if (pwaAsset) {
    return pwaAsset;
  }

  // --- Auth routes: /login & /logout ---
  if (pathname === "/login") {
    if (method === "GET") {
      const next = sanitizeNextPath(url.searchParams.get("next") ?? undefined);
      const session = authenticateRequest(request.headers, options.authToken, now);
      if (session) {
        return createRedirectResponse(302, next);
      }
      return createHtmlResponse(
        200,
        renderLoginPage({ next, todayLabel: today }),
      );
    }

    if (method === "POST") {
      if (!isCsrfOriginAllowed(request)) {
        return createJsonResponse(403, {
          error: "CSRF_FORBIDDEN",
          message: "Cross-origin POST rejected",
        });
      }

      if (isLoginRateLimited(request, now.getTime())) {
        const wantsJson =
          (request.headers.get("content-type") ?? "").includes("application/json") ||
          (request.headers.get("accept") ?? "").includes("application/json");
        if (wantsJson) {
          return createJsonResponse(429, {
            error: "TOO_MANY_REQUESTS",
            message: "Too many failed login attempts. Please wait and try again.",
          });
        }
        return createHtmlResponse(
          429,
          renderLoginPage({
            next: "/",
            errorMessage: "ลองใส่ Token ผิดหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่",
            todayLabel: today,
          }),
        );
      }

      try {
        const { data, isJson } = await parseLoginBody(request);
        const parsed = loginBodySchema.safeParse(data);
        const rawNext = parsed.success ? parsed.data.next : undefined;
        const next = sanitizeNextPath(rawNext);

        if (
          !parsed.success ||
          !constantTimeTokenEqual(parsed.data.token, options.authToken)
        ) {
          recordLoginFailure(request, now.getTime());
          if (
            isJson ||
            (request.headers.get("accept") ?? "").includes("application/json")
          ) {
            return createJsonResponse(401, {
              error: "UNAUTHORIZED",
              message: "Invalid authentication token",
            });
          }
          return createHtmlResponse(
            401,
            renderLoginPage({
              next,
              errorMessage: "Token ไม่ถูกต้อง กรุณาลองใหม่",
              todayLabel: today,
            }),
          );
        }

        clearLoginFailures(request);
        const setCookie = buildSessionSetCookieHeader(
          request,
          options.authToken,
          { loginProvider: "token" },
          now,
        );
        if (isJson) {
          return createJsonResponse(
            200,
            { ok: true, redirect: next },
            { "Set-Cookie": setCookie },
          );
        }
        return createRedirectResponse(303, next, { "Set-Cookie": setCookie });
      } catch (error) {
        return createApiErrorResponse(error);
      }
    }

    return createJsonResponse(405, { error: "METHOD_NOT_ALLOWED" });
  }

  if (pathname === "/logout") {
    if (method !== "POST") {
      return createJsonResponse(405, { error: "METHOD_NOT_ALLOWED" });
    }
    if (!isCsrfOriginAllowed(request)) {
      return createJsonResponse(403, { error: "CSRF_FORBIDDEN" });
    }
    return createRedirectResponse(303, "/login", {
      "Set-Cookie": buildLogoutSetCookieHeader(request),
    });
  }

  // --- SSR HTML pages (require authentication; otherwise 302 -> /login) ---
  if (
    pathname === "/" ||
    pathname === "/tasks" ||
    pathname === "/courses" ||
    pathname === "/proposals"
  ) {
    if (method !== "GET") {
      return createJsonResponse(405, { error: "METHOD_NOT_ALLOWED" });
    }

    const session = authenticateRequest(request.headers, options.authToken, now);
    if (!session) {
      const nextParam = encodeURIComponent(`${pathname}${url.search}`);
      return createRedirectResponse(302, `/login?next=${nextParam}`);
    }
    const ownerId = session.ownerId;

    try {
      if (pathname === "/") {
        const rawWeek = url.searchParams.get("week");
        const anchorDate = rawWeek ? dateStringSchema.parse(rawWeek) : today;
        const overview = await getDashboardOverview(
          options.db,
          { anchorDate },
          { now, ownerId },
        );
        return createHtmlResponse(200, renderWeekPage(overview));
      }

      const pendingProposalsCount = await getPendingProposalsCount(
        options.db,
        ownerId,
      );

      if (pathname === "/tasks") {
        const rawCourse = url.searchParams.get("course");
        const activeCourse = rawCourse
          ? nonEmptyIdSchema.parse(rawCourse)
          : null;
        const viewProjects = url.searchParams.get("view") === "projects";
        const viewReminders = url.searchParams.get("view") === "reminders";

        const [rawCourseRows, projectRes, taskItems] = await Promise.all([
          options.db
            .select()
            .from(courses)
            .where(eq(courses.owner_id, ownerId))
            .orderBy(asc(courses.code)),
          listProjects(options.db, {}, { ownerId }),
          listAllTasks(
            options.db,
            {
              course_code: activeCourse ?? undefined,
              project_only: viewProjects,
            },
            { now, ownerId },
          ),
        ]);
        const courseRows = rawCourseRows.map((c) => ({
          ...c,
          code: toExternalCourseCode(c.code, ownerId),
        }));

        const filteredTasks = viewReminders
          ? taskItems.filter((t) => t.type === "reminder")
          : taskItems;

        return createHtmlResponse(
          200,
          renderTasksPage({
            tasks: filteredTasks,
            courses: courseRows,
            projects: projectRes.projects,
            activeCourse,
            viewProjects,
            viewReminders,
            today,
            pendingProposalsCount,
          }),
        );
      }

      if (pathname === "/courses") {
        const tab = hubTabSchema.parse(url.searchParams.get("tab") ?? undefined);
        const [courseList, projectList, resourceRes, watchRes] =
          await Promise.all([
            listCourses(options.db, {}, { ownerId }),
            listProjects(options.db, {}, { ownerId }),
            manageResources(options.db, { action: "list" }, { now, ownerId }),
            manageDriveWatches(options.db, { action: "list" }, { ownerId }),
          ]);

        return createHtmlResponse(
          200,
          renderCoursesHubPage({
            tab,
            courses: courseList.courses,
            projects: projectList.projects,
            resources: resourceRes.action === "list" ? resourceRes.resources : [],
            driveWatches: watchRes.action === "list" ? watchRes.folders : [],
            today,
            pendingProposalsCount,
          }),
        );
      }

      const tab = proposalsTabSchema.parse(
        url.searchParams.get("tab") ?? undefined,
      );
      const proposals = await listProposals(options.db, undefined, { ownerId });
      return createHtmlResponse(
        200,
        renderProposalsPage({ proposals, tab, today, pendingProposalsCount }),
      );
    } catch (error) {
      return createApiErrorResponse(error);
    }
  }

  // --- JSON API routes (/api/*) ---
  if (pathname.startsWith("/api/")) {
    // Public auth status & SPA login/logout endpoints (do not leak user data)
    if (pathname === "/api/auth/status") {
      if (method !== "GET") {
        return createJsonResponse(405, { error: "METHOD_NOT_ALLOWED" });
      }
      const session = authenticateRequest(request.headers, options.authToken, now);
      return createJsonResponse(200, {
        authenticated: session !== null,
        user: session
          ? {
              id: session.ownerId,
              role: session.role,
              email: session.email,
              name: session.name,
              avatar_url: session.avatarUrl,
              auth_method: session.loginProvider,
            }
          : null,
        today,
        timezone: `${BANGKOK_TIMEZONE} (${BANGKOK_OFFSET})`,
        google_login_enabled: isGoogleWebLoginConfigured(options.env),
      });
    }

    if (pathname === "/api/auth/google/start") {
      if (method !== "GET") {
        return createJsonResponse(405, { error: "METHOD_NOT_ALLOWED" });
      }
      return handleGoogleLoginStart(
        request,
        options.authToken,
        options.env,
        now,
      );
    }

    if (pathname === "/api/auth/google/callback") {
      if (method !== "GET") {
        return createJsonResponse(405, { error: "METHOD_NOT_ALLOWED" });
      }
      return handleGoogleLoginCallback(
        request,
        options.db,
        options.authToken,
        options.env,
        { now, fetchFn: options.fetchFn },
      );
    }

    // Public read-only shared course endpoint (no authentication required; strictly token-gated)
    const publicCourseMatch = /^\/api\/public\/courses\/([^/]+)$/.exec(pathname);
    if (publicCourseMatch && publicCourseMatch[1]) {
      if (method !== "GET") {
        return createJsonResponse(405, { error: "METHOD_NOT_ALLOWED" });
      }
      try {
        const shareToken = decodeURIComponent(publicCourseMatch[1]);
        const payload = await getPublicSharedCourse(options.db, shareToken, {
          now,
        });
        return createJsonResponse(200, payload);
      } catch (error) {
        return createApiErrorResponse(error);
      }
    }

    // Public share-scoped resource preview (no login required; strictly scoped to enabled share + course + non-private resource)
    const publicResourcePreviewMatch =
      /^\/api\/public\/courses\/([^/]+)\/resources\/([^/]+)\/preview$/.exec(
        pathname,
      );
    if (
      publicResourcePreviewMatch &&
      publicResourcePreviewMatch[1] &&
      publicResourcePreviewMatch[2]
    ) {
      if (method !== "GET") {
        return createJsonResponse(405, { error: "METHOD_NOT_ALLOWED" });
      }
      try {
        const shareToken = decodeURIComponent(publicResourcePreviewMatch[1]);
        const resourceId = decodeURIComponent(publicResourcePreviewMatch[2]);
        const resolved = await resolvePublicSharedResource(
          options.db,
          shareToken,
          resourceId,
        );
        const canUseServerDrive =
          resolved.isPrimaryOwnerShare && hasServerDriveOAuth(options);
        const mediaUrl = `/api/public/courses/${encodeURIComponent(shareToken)}/resources/${encodeURIComponent(resolved.resource.id)}/media`;
        return await buildResourcePreviewResponse(resolved.resource, {
          canUseServerDrive,
          mediaUrl,
          options,
        });
      } catch (error) {
        return createApiErrorResponse(error);
      }
    }

    // Public share-scoped Range media streaming proxy (videos, PDFs, Word .docx, images in shared course)
    const publicResourceMediaMatch =
      /^\/api\/public\/courses\/([^/]+)\/resources\/([^/]+)\/media$/.exec(
        pathname,
      );
    if (
      publicResourceMediaMatch &&
      publicResourceMediaMatch[1] &&
      publicResourceMediaMatch[2]
    ) {
      if (method !== "GET" && method !== "HEAD") {
        return createJsonResponse(405, { error: "METHOD_NOT_ALLOWED" });
      }
      try {
        const shareToken = decodeURIComponent(publicResourceMediaMatch[1]);
        const resourceId = decodeURIComponent(publicResourceMediaMatch[2]);
        const resolved = await resolvePublicSharedResource(
          options.db,
          shareToken,
          resourceId,
        );
        if (!resolved.isPrimaryOwnerShare || !hasServerDriveOAuth(options)) {
          return createJsonResponse(403, {
            error: "FORBIDDEN",
            message: "Direct media streaming is not available for this shared course",
          });
        }
        return await streamResourceMediaResponse(
          request,
          url,
          resolved.resource,
          options,
        );
      } catch (error) {
        return createApiErrorResponse(error);
      }
    }

    if (pathname === "/api/auth/login") {
      if (method !== "POST") {
        return createJsonResponse(405, { error: "METHOD_NOT_ALLOWED" });
      }
      if (!isCsrfOriginAllowed(request)) {
        return createJsonResponse(403, {
          error: "CSRF_FORBIDDEN",
          message: "Cross-origin POST rejected",
        });
      }
      if (isLoginRateLimited(request, now.getTime())) {
        return createJsonResponse(429, {
          error: "TOO_MANY_REQUESTS",
          message: "Too many failed login attempts. Please wait and try again.",
        });
      }
      try {
        const raw = await parseJsonBody(request);
        const parsed = loginBodySchema.safeParse(raw);
        if (
          !parsed.success ||
          !constantTimeTokenEqual(parsed.data.token, options.authToken)
        ) {
          recordLoginFailure(request, now.getTime());
          return createJsonResponse(401, {
            error: "UNAUTHORIZED",
            message: "Invalid authentication token",
          });
        }
        clearLoginFailures(request);
        return createJsonResponse(
          200,
          { ok: true, today },
          {
            "Set-Cookie": buildSessionSetCookieHeader(
              request,
              options.authToken,
              { loginProvider: "token" },
              now,
            ),
          },
        );
      } catch (error) {
        return createApiErrorResponse(error);
      }
    }

    if (pathname === "/api/auth/logout") {
      if (method !== "POST") {
        return createJsonResponse(405, { error: "METHOD_NOT_ALLOWED" });
      }
      if (!isCsrfOriginAllowed(request)) {
        return createJsonResponse(403, {
          error: "CSRF_FORBIDDEN",
          message: "Cross-origin POST rejected",
        });
      }
      return createJsonResponse(
        200,
        { ok: true },
        { "Set-Cookie": buildLogoutSetCookieHeader(request) },
      );
    }

    const session = authenticateRequest(request.headers, options.authToken, now);
    if (!session) {
      return createJsonResponse(
        401,
        { error: "UNAUTHORIZED", message: "Authentication required" },
        { "WWW-Authenticate": 'Bearer realm="study-os"' },
      );
    }
    const ownerId = session.ownerId;
    const isOwner = session.role === "owner";
    const userDefaults = {
      displayName: session.name,
      email: session.email,
      avatarUrl: session.avatarUrl,
    };

    // Range-aware streaming proxy for owner's Google Drive videos, PDFs & images
    // (avoids third-party cookie failures in Google Drive's iframe player)
    const resourceMediaMatch = /^\/api\/resources\/([^/]+)\/media$/.exec(
      pathname,
    );
    if (resourceMediaMatch && resourceMediaMatch[1]) {
      if (method !== "GET" && method !== "HEAD") {
        return createJsonResponse(405, { error: "METHOD_NOT_ALLOWED" });
      }
      if (!isOwner) {
        return createJsonResponse(403, {
          error: "FORBIDDEN",
          message: "Only the workspace owner can stream server Google Drive media",
        });
      }
      try {
        const resourceId = decodeURIComponent(resourceMediaMatch[1]);
        const [resRow] = await options.db
          .select()
          .from(resources)
          .where(
            and(eq(resources.owner_id, ownerId), eq(resources.id, resourceId)),
          )
          .limit(1);
        if (!resRow) {
          throw new NotFoundError(`Resource "${resourceId}" not found`);
        }

        return await streamResourceMediaResponse(request, url, resRow, options);
      } catch (error) {
        return createApiErrorResponse(error);
      }
    }

    if (method === "GET") {
      try {
        const timezone = `${BANGKOK_TIMEZONE} (${BANGKOK_OFFSET})`;
        const asOf = formatBangkokIso(now);

        if (pathname === "/api/overview") {
          const rawWeek = url.searchParams.get("week");
          const anchorDate = rawWeek ? dateStringSchema.parse(rawWeek) : today;
          const overview = await getDashboardOverview(
            options.db,
            { anchorDate },
            { now, ownerId },
          );
          const exams = overview.all_tasks.filter((t) => t.type === "exam");
          const nearestExam =
            overview.upcoming_exams.find((t) => !t.is_overdue) ??
            overview.upcoming_exams[0] ??
            null;

          return createJsonResponse(200, {
            timezone,
            as_of: asOf,
            today: overview.today,
            now_time: overview.now_time,
            week: overview.week,
            agenda: overview.agenda,
            calendar_days: overview.calendar_days,
            next_session: overview.next_session,
            courses: overview.courses,
            projects: overview.projects,
            all_tasks: overview.all_tasks,
            exams,
            upcoming_exams: overview.upcoming_exams,
            task_stats: overview.task_stats,
            sync_telemetry: overview.sync_telemetry,
            agent_alerts: overview.agent_alerts,
            kpi: {
              week_class_count: overview.agenda.summary.class_count,
              week_non_class_count: overview.agenda.summary.non_class_count,
              urgent_tasks_count: overview.task_stats.urgent,
              open_tasks_count: overview.task_stats.open,
              done_tasks_count: overview.task_stats.done,
              pending_proposals_count: overview.pending_proposals_count,
              nearest_exam: nearestExam,
            },
          });
        }

        if (pathname === "/api/tasks") {
          const rawCourse = url.searchParams.get("course");
          const activeCourse = rawCourse
            ? nonEmptyIdSchema.parse(rawCourse)
            : undefined;
          const projectOnly = url.searchParams.get("project_only") === "true";
          const rawType = url.searchParams.get("type");
          const filterType = rawType ? taskTypeSchema.parse(rawType) : undefined;

          const [courseList, projectList, taskItems] = await Promise.all([
            listCourses(options.db, {}, { ownerId }),
            listProjects(options.db, {}, { ownerId }),
            listAllTasks(
              options.db,
              { course_code: activeCourse, project_only: projectOnly },
              { now, ownerId },
            ),
          ]);

          const filtered = filterType
            ? taskItems.filter((t) => t.type === filterType)
            : taskItems;

          return createJsonResponse(200, {
            timezone,
            as_of: asOf,
            today,
            count: filtered.length,
            tasks: filtered,
            courses: courseList.courses,
            projects: projectList.projects,
          });
        }

        if (pathname === "/api/courses") {
          const rawTerm = url.searchParams.get("term");
          const [
            courseList,
            projectList,
            resourceRes,
            watchRes,
            rawSessions,
            allTasksRes,
            shares,
          ] = await Promise.all([
            listCourses(
              options.db,
              rawTerm ? { term: rawTerm } : {},
              { ownerId },
            ),
            listProjects(options.db, {}, { ownerId }),
            manageResources(options.db, { action: "list" }, { now, ownerId }),
            manageDriveWatches(options.db, { action: "list" }, { ownerId }),
            options.db
              .select()
              .from(sessions)
              .where(eq(sessions.owner_id, ownerId))
              .orderBy(asc(sessions.date), asc(sessions.start_time)),
            listAllTasks(options.db, {}, { now, ownerId }),
            listCourseShares(options.db, { ownerId }),
          ]);
          const allSessions = rawSessions.map((s) => ({
            ...s,
            course_code: toExternalCourseCode(s.course_code, ownerId),
          }));

          return createJsonResponse(200, {
            timezone,
            as_of: asOf,
            today,
            courses: courseList.courses,
            projects: projectList.projects,
            resources:
              resourceRes.action === "list" ? resourceRes.resources : [],
            drive_watches: watchRes.action === "list" ? watchRes.folders : [],
            sessions: allSessions,
            tasks: allTasksRes,
            course_shares: shares,
          });
        }

        const courseDetailMatch = /^\/api\/courses\/([^/]+)$/.exec(pathname);
        if (courseDetailMatch && courseDetailMatch[1]) {
          const code = decodeURIComponent(courseDetailMatch[1]);
          const overview = await getCourseOverview(
            options.db,
            { course_code: code },
            { now, ownerId },
          );
          return createJsonResponse(200, overview);
        }

        const resourcePreviewMatch = /^\/api\/resources\/([^/]+)\/preview$/.exec(
          pathname,
        );
        if (resourcePreviewMatch && resourcePreviewMatch[1]) {
          const resourceId = decodeURIComponent(resourcePreviewMatch[1]);
          const [resRow] = await options.db
            .select()
            .from(resources)
            .where(
              and(
                eq(resources.owner_id, ownerId),
                eq(resources.id, resourceId),
              ),
            )
            .limit(1);

          if (!resRow) {
            throw new NotFoundError(`Resource "${resourceId}" not found`);
          }

          const canUseServerDrive = isOwner && hasServerDriveOAuth(options);
          const mediaUrl = `/api/resources/${encodeURIComponent(resRow.id)}/media`;
          return await buildResourcePreviewResponse(resRow, {
            canUseServerDrive,
            mediaUrl,
            options,
          });
        }

        if (pathname === "/api/proposals") {
          const rawStatus = url.searchParams.get("status");
          const status = rawStatus
            ? proposalStatusSchema.parse(rawStatus)
            : undefined;
          const summary = await listProposalsSummary(
            options.db,
            {
              ...(status ? { status } : {}),
              limit: 100,
            },
            { ownerId },
          );
          const pendingCount =
            status === "pending"
              ? summary.count
              : summary.proposals.filter((p) => p.status === "pending").length;

          return createJsonResponse(200, {
            timezone,
            as_of: asOf,
            today,
            count: summary.count,
            pending_count: pendingCount,
            proposals: summary.proposals,
          });
        }

        if (pathname === "/api/push/config") {
          const vapid = resolveVapidFromEnv(options.env);
          const subs = await options.db
            .select({ endpoint: pushSubscriptions.endpoint })
            .from(pushSubscriptions)
            .where(eq(pushSubscriptions.owner_id, ownerId));
          return createJsonResponse(200, {
            enabled: Boolean(vapid),
            public_key: vapid?.publicKey ?? null,
            subscription_count: subs.length,
          });
        }

        if (pathname === "/api/workspace") {
          const snap = await getWorkspaceSnapshot(options.db, {
            now,
            ownerId,
            userDefaults,
          });
          return createJsonResponse(200, snap);
        }

        if (pathname === "/api/agents") {
          const agents = await ensureDefaultAgents(options.db, now, ownerId);
          return createJsonResponse(200, { agents });
        }

        if (pathname === "/api/agent-feed") {
          const rawLimit = url.searchParams.get("limit");
          const parsedLimit = rawLimit ? Number(rawLimit) : 20;
          const limit = Number.isFinite(parsedLimit) ? parsedLimit : 20;
          const rawSource = url.searchParams.get("source");
          const source = rawSource
            ? agentFeedSourceSchema.parse(rawSource)
            : undefined;
          const includeArchived =
            url.searchParams.get("include_archived") === "true" ||
            url.searchParams.get("archived") === "true";

          const feed = await listAgentFeed(options.db, {
            limit,
            ...(source ? { source } : {}),
            include_archived: includeArchived,
            ownerId,
          });
          return createJsonResponse(200, {
            timezone,
            as_of: asOf,
            ...feed,
          });
        }

        return createJsonResponse(404, {
          error: "NOT_FOUND",
          message: `API route "${pathname}" not found`,
        });
      } catch (error) {
        return createApiErrorResponse(error);
      }
    }

    if (method !== "POST" && method !== "PATCH") {
      return createJsonResponse(405, { error: "METHOD_NOT_ALLOWED" });
    }

    if (session.authMethod === "cookie" && !isCsrfOriginAllowed(request)) {
      return createJsonResponse(403, {
        error: "CSRF_FORBIDDEN",
        message: "Cross-origin write rejected",
      });
    }

    try {
      if (method === "PATCH") {
        if (pathname === "/api/workspace/profile") {
          const profile = await updateWorkspaceProfile(
            options.db,
            await parseJsonBody(request),
            { now, ownerId, userDefaults },
          );
          return createJsonResponse(200, { profile });
        }
        const feedPatchMatch = /^\/api\/agent-feed\/([^/]+)$/.exec(pathname);
        if (feedPatchMatch && feedPatchMatch[1]) {
          const id = decodeURIComponent(feedPatchMatch[1]);
          const result = await updateAgentFeedItem(
            options.db,
            id,
            await parseJsonBody(request),
            { now, ownerId },
          );
          return createJsonResponse(200, result);
        }
        const coursePatchMatch = /^\/api\/courses\/([^/]+)$/.exec(pathname);
        if (coursePatchMatch && coursePatchMatch[1]) {
          const code = decodeURIComponent(coursePatchMatch[1]);
          const result = await patchCourseMeta(
            options.db,
            code,
            await parseJsonBody(request),
            { now, ownerId },
          );
          return createJsonResponse(200, result);
        }
        return createJsonResponse(404, {
          error: "NOT_FOUND",
          message: `API route "${pathname}" not found`,
        });
      }
      if (pathname === "/api/tasks") {
        const raw = await parseJsonBody(request);
        const parsed = webCreateTaskSchema.parse(raw);
        const taskId = parsed.id ?? generateQuickTaskId(parsed.course_code);
        const result = await upsertTask(
          options.db,
          {
            id: taskId,
            title: parsed.title,
            type: parsed.type,
            status: parsed.status,
            priority: parsed.priority,
            course_code: parsed.course_code,
            project_id: parsed.project_id,
            due_at: parsed.due_at,
            weight_pct: parsed.weight_pct,
            notes: parsed.notes,
          },
          { now, ownerId },
        );
        return createJsonResponse(
          result.action === "created" ? 201 : 200,
          result,
        );
      }

      const toggleMatch = /^\/api\/tasks\/([^/]+)\/toggle$/.exec(pathname);
      if (toggleMatch && toggleMatch[1]) {
        const taskId = decodeURIComponent(toggleMatch[1]);
        const updated = await toggleTaskStatus(
          options.db,
          { task_id: taskId },
          { now, ownerId },
        );
        return createJsonResponse(200, { task: updated });
      }

      const deleteTaskMatch = /^\/api\/tasks\/([^/]+)\/delete$/.exec(pathname);
      if (deleteTaskMatch && deleteTaskMatch[1]) {
        const taskId = decodeURIComponent(deleteTaskMatch[1]);
        const deleted = await deleteTask(
          options.db,
          { id: taskId },
          { ownerId },
        );
        return createJsonResponse(200, deleted);
      }

      if (pathname === "/api/sessions") {
        const result = await upsertSession(
          options.db,
          await parseJsonBody(request),
          { now, ownerId },
        );
        return createJsonResponse(
          result.action === "created" ? 201 : 200,
          result,
        );
      }

      if (pathname === "/api/sessions/override") {
        const result = await overrideSession(
          options.db,
          await parseJsonBody(request),
          { now, ownerId },
        );
        return createJsonResponse(200, result);
      }

      if (pathname === "/api/sessions/delete") {
        const result = await deleteSession(
          options.db,
          await parseJsonBody(request),
          { ownerId },
        );
        return createJsonResponse(200, result);
      }

      if (pathname === "/api/courses") {
        const result = await upsertCourse(
          options.db,
          await parseJsonBody(request),
          { now, ownerId },
        );
        return createJsonResponse(
          result.action === "created" ? 201 : 200,
          result,
        );
      }

      if (pathname === "/api/courses/archive-term") {
        const result = await archiveCoursesByTerm(
          options.db,
          await parseJsonBody(request),
          { now, ownerId },
        );
        return createJsonResponse(200, result);
      }

      const deleteCourseMatch = /^\/api\/courses\/([^/]+)\/delete$/.exec(
        pathname,
      );
      if (deleteCourseMatch && deleteCourseMatch[1]) {
        const code = decodeURIComponent(deleteCourseMatch[1]);
        const result = await deleteCourse(options.db, { code }, { ownerId });
        return createJsonResponse(200, result);
      }

      const shareCourseMatch = /^\/api\/courses\/([^/]+)\/share$/.exec(
        pathname,
      );
      if (shareCourseMatch && shareCourseMatch[1]) {
        const code = decodeURIComponent(shareCourseMatch[1]);
        const share = await upsertCourseShare(
          options.db,
          code,
          await parseJsonBody(request),
          { now, ownerId },
        );
        return createJsonResponse(200, { share });
      }

      if (pathname === "/api/projects") {
        const result = await upsertProject(
          options.db,
          await parseJsonBody(request),
          { now, ownerId },
        );
        return createJsonResponse(
          result.action === "created" ? 201 : 200,
          result,
        );
      }

      const deleteProjectMatch = /^\/api\/projects\/([^/]+)\/delete$/.exec(
        pathname,
      );
      if (deleteProjectMatch && deleteProjectMatch[1]) {
        const id = decodeURIComponent(deleteProjectMatch[1]);
        const result = await deleteProject(options.db, { id }, { ownerId });
        return createJsonResponse(200, result);
      }

      if (pathname === "/api/resources") {
        const result = await manageResources(
          options.db,
          await parseJsonBody(request),
          { now, ownerId },
        );
        return createJsonResponse(
          result.action === "created" ? 201 : 200,
          result,
        );
      }

      if (pathname === "/api/drive-watches") {
        const result = await manageDriveWatches(
          options.db,
          await parseJsonBody(request),
          { ownerId },
        );
        return createJsonResponse(
          result.action === "created" ? 201 : 200,
          result,
        );
      }

      if (pathname === "/api/notify/run") {
        if (!isOwner) {
          return createJsonResponse(403, {
            error: "FORBIDDEN",
            message: "Only the workspace owner can run server notification jobs",
          });
        }
        const result = await runNotifications(
          options.db,
          await parseJsonBody(request),
          { now, ownerId, env: options.env },
        );
        return createJsonResponse(200, result);
      }

      if (pathname === "/api/notify/send") {
        const result = await sendCustomNotification(
          options.db,
          await parseJsonBody(request),
          { now, ownerId, env: options.env },
        );
        return createJsonResponse(200, result);
      }

      if (pathname === "/api/agent-feed/mark-all-read") {
        const res = await markAllAgentFeedRead(options.db, { now, ownerId });
        return createJsonResponse(200, res);
      }

      if (pathname === "/api/agent-feed/dismiss") {
        const body = z
          .object({ dedupe_key: z.string().trim().min(1).max(300) })
          .strict()
          .parse(await parseJsonBody(request));
        await options.db
          .delete(notificationLogs)
          .where(
            and(
              eq(notificationLogs.owner_id, ownerId),
              eq(notificationLogs.dedupe_key, body.dedupe_key),
            ),
          );
        await archiveAgentFeedByDedupeKey(options.db, body.dedupe_key, {
          ownerId,
        });
        return createJsonResponse(200, {
          dismissed: true,
          dedupe_key: body.dedupe_key,
        });
      }

      if (pathname === "/api/push/subscribe") {
        const body = z
          .object({
            endpoint: z
              .string()
              .trim()
              .url()
              .refine((u) => u.startsWith("https://"), {
                message: "Push endpoint must be HTTPS",
              }),
            keys: z.object({
              p256dh: z.string().trim().min(20).max(200),
              auth: z.string().trim().min(10).max(100),
            }),
          })
          .parse(await parseJsonBody(request));
        const saved = await upsertPushSubscription(
          options.db,
          {
            endpoint: body.endpoint,
            p256dh: body.keys.p256dh,
            auth: body.keys.auth,
            user_agent: request.headers.get("user-agent")?.slice(0, 200) ?? null,
          },
          now,
          ownerId,
        );
        return createJsonResponse(200, {
          subscribed: true,
          total_subscriptions: saved.total_subscriptions,
        });
      }

      if (pathname === "/api/push/unsubscribe") {
        const body = z
          .object({
            endpoint: z.string().trim().url(),
          })
          .parse(await parseJsonBody(request));
        const res = await removePushSubscription(
          options.db,
          body.endpoint,
          ownerId,
        );
        return createJsonResponse(200, res);
      }

      if (pathname === "/api/push/test") {
        const res = await broadcastWebPush(
          options.db,
          {
            title: "🔔 StudyOS แจ้งเตือนมือถือพร้อมแล้ว!",
            body: "แจ้งเตือนจาก Gemini MCP และ Cron จะเด้งขึ้นหน้าจอมือถือของคุณโดยตรงครับ",
            url: "/",
            tag: `study-os-test-${now.getTime()}`,
          },
          { env: options.env, now, ownerId },
        );
        return createJsonResponse(200, {
          ok: res.sent_count > 0,
          ...res,
        });
      }

      const proposalMatch =
        /^\/api\/proposals\/([^/]+)\/(approve|reject)$/.exec(pathname);
      if (proposalMatch && proposalMatch[1] && proposalMatch[2]) {
        const proposalId = decodeURIComponent(proposalMatch[1]);
        const action = proposalMatch[2] as "approve" | "reject";
        const body = reviewBodySchema.parse(await parseJsonBody(request));
        const result = await reviewProposal(
          options.db,
          {
            proposal_id: proposalId,
            action,
            ...(body.note !== undefined ? { note: body.note } : {}),
          },
          { now, ownerId },
        );
        return createJsonResponse(200, result);
      }

      if (pathname === "/api/workspace/members") {
        const result = await upsertWorkspaceMember(
          options.db,
          await parseJsonBody(request),
          { now, ownerId },
        );
        return createJsonResponse(
          result.action === "created" ? 201 : 200,
          result,
        );
      }

      const deleteMemberMatch = /^\/api\/workspace\/members\/([^/]+)\/delete$/.exec(
        pathname,
      );
      if (deleteMemberMatch && deleteMemberMatch[1]) {
        const id = decodeURIComponent(deleteMemberMatch[1]);
        const result = await deleteWorkspaceMember(options.db, id, { ownerId });
        return createJsonResponse(200, result);
      }

      if (pathname === "/api/agents") {
        const result = await upsertStudyAgent(
          options.db,
          await parseJsonBody(request),
          { now, ownerId },
        );
        return createJsonResponse(
          result.action === "created" ? 201 : 200,
          result,
        );
      }

      const deleteAgentMatch = /^\/api\/agents\/([^/]+)\/delete$/.exec(pathname);
      if (deleteAgentMatch && deleteAgentMatch[1]) {
        const id = decodeURIComponent(deleteAgentMatch[1]);
        const result = await deleteStudyAgent(options.db, id, { ownerId });
        return createJsonResponse(200, result);
      }

      const runAgentMatch = /^\/api\/agents\/([^/]+)\/run$/.exec(pathname);
      if (runAgentMatch && runAgentMatch[1]) {
        const id = decodeURIComponent(runAgentMatch[1]);
        const result = await runStudyAgentNow(
          options.db,
          id,
          await parseJsonBody(request),
          { now, ownerId, env: options.env },
        );
        return createJsonResponse(200, result);
      }

      if (pathname === "/api/ingest/upload") {
        const body = z
          .object({
            filename: z.string().trim().min(1).max(200),
            course_code: z.string().trim().max(40).nullable().optional(),
            content: z.string().min(1).max(200_000),
          })
          .parse(await parseJsonBody(request));

        let payload: Record<string, unknown> | null = null;
        const trimmed = body.content.trim();
        if (body.filename.toLowerCase().endsWith(".json") || trimmed.startsWith("{")) {
          try {
            const parsed = JSON.parse(trimmed) as unknown;
            if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
              payload = parsed as Record<string, unknown>;
            }
          } catch {
            // Fall back to plain-text task extraction below
          }
        }

        if (!payload) {
          const lines = trimmed
            .split(/\r?\n/)
            .map((l) => l.replace(/^[-*•\d.)\s]+/, "").trim())
            .filter((l) => l.length >= 3)
            .slice(0, 15);
          if (lines.length === 0) {
            return createJsonResponse(400, {
              error: "EMPTY_UPLOAD",
              message: "ไม่พบรายการที่นำเข้าได้ในไฟล์นี้",
            });
          }
          payload = {
            tasks: lines.map((line, idx) => ({
              id: `upload-${now.getTime()}-${idx + 1}`,
              course_code: body.course_code ?? null,
              title: line.slice(0, 180),
              type: "assignment",
              status: "todo",
              notes: `นำเข้าจากไฟล์ ${body.filename}`,
            })),
          };
        }

        const result = await proposeIngest(
          options.db,
          {
            source_kind: "text",
            source_ref: body.filename,
            course_code: body.course_code ?? null,
            payload,
          },
          { now, ownerId },
        );
        return createJsonResponse(201, {
          proposal: {
            id: result.proposal_id,
            status: result.status,
            source_ref: result.source_ref,
            course_code: result.course_code,
            created_at: result.created_at,
          },
          diff_summary: result.diff_summary,
        });
      }

      if (pathname === "/api/sync/calendar") {
        if (!isOwner) {
          return createJsonResponse(403, {
            error: "FORBIDDEN",
            message: "Only the workspace owner can sync the server Google Calendar",
          });
        }
        const parsed = syncCalendarInputSchema.parse(
          await parseJsonBody(request),
        );
        const result = await syncGoogleCalendar(options.db, {
          env: options.env,
          ...options.syncCalendarDeps,
          dryRun: parsed.dry_run,
          now,
        });
        return createJsonResponse(200, result);
      }

      if (pathname === "/api/sync/drive") {
        if (!isOwner) {
          return createJsonResponse(403, {
            error: "FORBIDDEN",
            message: "Only the workspace owner can sync server Google Drive watches",
          });
        }
        const parsed = checkDriveUpdatesInputSchema.parse(
          await parseJsonBody(request),
        );
        const result = await checkDriveUpdates(options.db, parsed, {
          env: options.env,
          ...options.driveCheckDeps,
          now,
        });
        return createJsonResponse(200, result);
      }

      return createJsonResponse(404, {
        error: "NOT_FOUND",
        message: `API route "${pathname}" not found`,
      });
    } catch (error) {
      return createApiErrorResponse(error);
    }
  }

  return null;
}
