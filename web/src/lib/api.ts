import type {
  AgentFeedItem,
  AgentFeedResponse,
  AuthStatusResponse,
  CourseShareDto,
  CoursesResponse,
  IngestDiffReport,
  OverviewResponse,
  ProposalsResponse,
  PublicSharedCourseResponse,
  ResourcePreviewResponse,
  StudyAgent,
  TasksResponse,
  WorkspaceMember,
  WorkspaceProfile,
  WorkspaceSnapshot,
} from "./types";

export class ApiError extends Error {
  public readonly status: number;
  public readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

async function handleResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text.trim()) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = { message: text };
    }
  }
  if (!res.ok) {
    const message =
      typeof data.message === "string"
        ? data.message
        : typeof data.error === "string"
          ? data.error
          : `HTTP ${res.status}`;
    const code = typeof data.error === "string" ? data.error : undefined;
    throw new ApiError(res.status, message, code);
  }
  return data as T;
}

export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(path, {
    method: "GET",
    credentials: "same-origin",
    headers: { Accept: "application/json" },
  });
  return handleResponse<T>(res);
}

export async function apiPost<T = Record<string, unknown>>(
  path: string,
  body: unknown = {},
): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-Requested-With": "XMLHttpRequest",
    },
    body: JSON.stringify(body),
  });
  return handleResponse<T>(res);
}

export async function apiPatch<T = Record<string, unknown>>(
  path: string,
  body: unknown = {},
): Promise<T> {
  const res = await fetch(path, {
    method: "PATCH",
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-Requested-With": "XMLHttpRequest",
    },
    body: JSON.stringify(body),
  });
  return handleResponse<T>(res);
}

export const studyApi = {
  getAuthStatus: () => apiGet<AuthStatusResponse>("/api/auth/status"),
  login: (token: string) =>
    apiPost<{ ok: true; today: string }>("/api/auth/login", { token }),
  logout: () => apiPost<{ ok: true }>("/api/auth/logout", {}),

  getOverview: (week?: string) =>
    apiGet<OverviewResponse>(
      week ? `/api/overview?week=${encodeURIComponent(week)}` : "/api/overview",
    ),
  getTasks: () => apiGet<TasksResponse>("/api/tasks"),
  getCourses: () => apiGet<CoursesResponse>("/api/courses"),
  getProposals: () => apiGet<ProposalsResponse>("/api/proposals"),

  upsertTask: (payload: Record<string, unknown>) =>
    apiPost("/api/tasks", payload),
  toggleTask: (taskId: string) =>
    apiPost<{ task: { id: string; status: string } }>(
      `/api/tasks/${encodeURIComponent(taskId)}/toggle`,
      {},
    ),
  deleteTask: (taskId: string) =>
    apiPost(`/api/tasks/${encodeURIComponent(taskId)}/delete`, {}),

  upsertSession: (payload: Record<string, unknown>) =>
    apiPost("/api/sessions", payload),
  overrideSession: (payload: Record<string, unknown>) =>
    apiPost("/api/sessions/override", payload),
  deleteSession: (id: string) => apiPost("/api/sessions/delete", { id }),

  upsertCourse: (payload: Record<string, unknown>) =>
    apiPost("/api/courses", payload),
  patchCourseMeta: (
    code: string,
    patch: {
      name?: string;
      term?: string;
      space_kind?: "course" | "work" | "project" | "personal";
      group_name?: string | null;
      pinned?: boolean;
      archived?: boolean;
    },
  ) =>
    apiPatch<{ course: Record<string, unknown> }>(
      `/api/courses/${encodeURIComponent(code)}`,
      patch,
    ),
  archiveCoursesByTerm: (term: string, archived: boolean) =>
    apiPost<{ term: string; archived: boolean; updated_count: number }>(
      "/api/courses/archive-term",
      { term, archived },
    ),
  deleteCourse: (code: string) =>
    apiPost(`/api/courses/${encodeURIComponent(code)}/delete`, {}),

  upsertProject: (payload: Record<string, unknown>) =>
    apiPost("/api/projects", payload),
  deleteProject: (id: string) =>
    apiPost(`/api/projects/${encodeURIComponent(id)}/delete`, {}),

  upsertResource: (payload: Record<string, unknown>) =>
    apiPost("/api/resources", { action: "upsert", ...payload }),
  deleteResource: (id: string) =>
    apiPost("/api/resources", { action: "delete", id }),
  getResourcePreview: (id: string) =>
    apiGet<ResourcePreviewResponse>(
      `/api/resources/${encodeURIComponent(id)}/preview`,
    ),

  upsertDriveWatch: (payload: Record<string, unknown>) =>
    apiPost("/api/drive-watches", { action: "upsert", ...payload }),
  deleteDriveWatch: (id: string) =>
    apiPost("/api/drive-watches", { action: "delete", id }),

  reviewProposal: (id: string, action: "approve" | "reject", note?: string) =>
    apiPost<{ status: "applied" | "rejected" }>(
      `/api/proposals/${encodeURIComponent(id)}/${action}`,
      note ? { note } : {},
    ),

  syncCalendar: (dryRun: boolean) =>
    apiPost<{
      dry_run: boolean;
      created: number;
      updated: number;
      deleted: number;
      skipped: number;
      actions?: Array<{ action: string; summary: string }>;
    }>("/api/sync/calendar", { dry_run: dryRun }),

  checkDrive: (dryRun: boolean) =>
    apiPost<{
      dry_run: boolean;
      checked_folders: number;
      total_new_files: number;
      resources_upserted: number;
      notifications_sent: number;
      folders?: Array<{
        course_code: string;
        new_files: Array<{ name: string }>;
      }>;
    }>("/api/sync/drive", { dry_run: dryRun }),

  runMorningNotify: (dryRun: boolean) =>
    apiPost<{
      sent_count: number;
      skipped_duplicate_count: number;
      warnings: string[];
      messages: Array<{ text: string }>;
    }>("/api/notify/run", { mode: "morning", dry_run: dryRun }),

  sendCustomAlert: (payload: {
    title?: string;
    message: string;
    channel: "all" | "telegram" | "discord" | "agent";
    dry_run?: boolean;
  }) =>
    apiPost<{
      sent_count: number;
      warnings: string[];
      text: string;
    }>("/api/notify/send", payload),

  dismissAgentAlert: (dedupeKey: string) =>
    apiPost<{ dismissed: true; dedupe_key: string }>("/api/agent-feed/dismiss", {
      dedupe_key: dedupeKey,
    }),

  getAgentFeed: (limit = 30) =>
    apiGet<AgentFeedResponse>(`/api/agent-feed?limit=${limit}`),

  patchAgentFeedItem: (
    id: string,
    patch: { read?: boolean; starred?: boolean; archived?: boolean },
  ) =>
    apiPatch<{ item: AgentFeedItem; unreadCount: number }>(
      `/api/agent-feed/${encodeURIComponent(id)}`,
      patch,
    ),

  markAllAgentFeedRead: () =>
    apiPost<{ marked_count: number; unreadCount: number }>(
      "/api/agent-feed/mark-all-read",
      {},
    ),

  getPushConfig: () =>
    apiGet<{
      enabled: boolean;
      public_key: string | null;
      subscription_count: number;
    }>("/api/push/config"),

  subscribePush: (payload: {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  }) =>
    apiPost<{ subscribed: true; total_subscriptions: number }>(
      "/api/push/subscribe",
      payload,
    ),

  unsubscribePush: (endpoint: string) =>
    apiPost<{ removed: true; total_subscriptions: number }>(
      "/api/push/unsubscribe",
      { endpoint },
    ),

  testPush: () =>
    apiPost<{
      ok: boolean;
      configured: boolean;
      total: number;
      sent_count: number;
      failed_count: number;
      removed_count: number;
      errors: string[];
    }>("/api/push/test", {}),

  getWorkspace: () => apiGet<WorkspaceSnapshot>("/api/workspace"),
  updateWorkspaceProfile: (patch: Record<string, unknown>) =>
    apiPatch<{ profile: WorkspaceProfile }>("/api/workspace/profile", patch),
  upsertWorkspaceMember: (payload: Record<string, unknown>) =>
    apiPost<{ action: "created" | "updated"; member: WorkspaceMember }>(
      "/api/workspace/members",
      payload,
    ),
  deleteWorkspaceMember: (id: string) =>
    apiPost<{ deleted: true; id: string }>(
      `/api/workspace/members/${encodeURIComponent(id)}/delete`,
      {},
    ),

  getAgents: () => apiGet<{ agents: StudyAgent[] }>("/api/agents"),
  upsertAgent: (payload: Record<string, unknown>) =>
    apiPost<{ action: "created" | "updated"; agent: StudyAgent }>(
      "/api/agents",
      payload,
    ),
  deleteAgent: (id: string) =>
    apiPost<{ deleted: true; id: string }>(
      `/api/agents/${encodeURIComponent(id)}/delete`,
      {},
    ),
  runAgent: (id: string, payload: { title?: string; message?: string } = {}) =>
    apiPost<{ ok: true; feed_item_id: string | null; agent: StudyAgent }>(
      `/api/agents/${encodeURIComponent(id)}/run`,
      payload,
    ),

  uploadIngestFile: (payload: {
    filename: string;
    course_code?: string | null;
    content: string;
  }) =>
    apiPost<{
      proposal: {
        id: string;
        status: string;
        source_ref: string;
        course_code: string | null;
        created_at: string;
      };
      diff_summary: IngestDiffReport;
    }>("/api/ingest/upload", payload),

  updateCourseShare: (
    courseCode: string,
    payload: {
      enabled?: boolean;
      show_resources?: boolean;
      show_sessions?: boolean;
      show_tasks?: boolean;
      custom_note?: string | null;
      regenerate_token?: boolean;
    },
  ) =>
    apiPost<{ share: CourseShareDto }>(
      `/api/courses/${encodeURIComponent(courseCode)}/share`,
      payload,
    ),

  getPublicCourse: (shareToken: string) =>
    apiGet<PublicSharedCourseResponse>(
      `/api/public/courses/${encodeURIComponent(shareToken)}`,
    ),

  getPublicResourcePreview: (shareToken: string, resourceId: string) =>
    apiGet<ResourcePreviewResponse>(
      `/api/public/courses/${encodeURIComponent(shareToken)}/resources/${encodeURIComponent(resourceId)}/preview`,
    ),
};
