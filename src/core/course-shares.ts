import { randomBytes } from "node:crypto";
import { and, asc, eq, ne } from "drizzle-orm";
import { z } from "zod";
import type { StudyOsDb } from "../db/client.js";
import {
  courses,
  courseShares,
  resources,
  sessions,
  tasks,
  workspaceProfiles,
  type CourseShareRow,
  type ResourceRow,
  type SessionRow,
} from "../db/schema.js";
import type { CoreOptions } from "./agenda.js";
import {
  isPrimaryOwner,
  resolveOwnerId,
  toExternalCourseCode,
  toInternalCourseCode,
  workspaceProfileIdForOwner,
} from "./tenant.js";
import {
  BANGKOK_OFFSET,
  BANGKOK_TIMEZONE,
  computeDeadlineMetrics,
  formatBangkokIso,
  todayBangkokDate,
} from "./time.js";
import { NotFoundError } from "./validators.js";

export const upsertCourseShareSchema = z
  .object({
    enabled: z.boolean().optional(),
    show_resources: z.boolean().optional(),
    show_sessions: z.boolean().optional(),
    show_tasks: z.boolean().optional(),
    custom_note: z.string().trim().max(500).nullable().optional(),
    regenerate_token: z.boolean().optional(),
  })
  .strict();

export interface CourseShareDto {
  course_code: string;
  share_token: string;
  enabled: boolean;
  show_resources: boolean;
  show_sessions: boolean;
  show_tasks: boolean;
  custom_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface PublicCourseTaskDto {
  id: string;
  course_code: string | null;
  project_id: string | null;
  title: string;
  type: string;
  due_at: string | null;
  weight_pct: number | null;
  status: string;
  priority: string;
  notes: string | null;
  days_remaining: number | null;
  is_overdue: boolean;
}

export interface PublicSharedCoursePayload {
  timezone: string;
  as_of: string;
  today: string;
  workspace_name: string;
  owner_display_name: string;
  share: {
    share_token: string;
    show_resources: boolean;
    show_sessions: boolean;
    show_tasks: boolean;
    custom_note: string | null;
    updated_at: string;
  };
  course: {
    code: string;
    name: string;
    term: string;
    instructor: string | null;
    room: string | null;
    schedule_summary: string | null;
    lms_url: string | null;
    drive_url: string | null;
    updated_at: string;
    open_tasks_count: number;
    sessions_count: number;
  };
  resources: ResourceRow[];
  sessions: SessionRow[];
  tasks: PublicCourseTaskDto[];
}

function toDto(row: CourseShareRow, ownerId: string): CourseShareDto {
  return {
    course_code: toExternalCourseCode(row.course_code, ownerId),
    share_token: row.share_token,
    enabled: row.enabled === 1,
    show_resources: row.show_resources === 1,
    show_sessions: row.show_sessions === 1,
    show_tasks: row.show_tasks === 1,
    custom_note: row.custom_note,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function generateShareToken(): string {
  return `cs_${randomBytes(15).toString("base64url")}`;
}

export async function listCourseShares(
  db: StudyOsDb,
  options: CoreOptions = {},
): Promise<CourseShareDto[]> {
  const ownerId = resolveOwnerId(options.ownerId);
  try {
    const rows = await db
      .select()
      .from(courseShares)
      .where(eq(courseShares.owner_id, ownerId))
      .orderBy(asc(courseShares.course_code));
    return rows.map((r) => toDto(r, ownerId));
  } catch {
    return [];
  }
}

export async function upsertCourseShare(
  db: StudyOsDb,
  courseCode: string,
  rawInput: unknown,
  options: CoreOptions = {},
): Promise<CourseShareDto> {
  const input = upsertCourseShareSchema.parse(rawInput ?? {});
  const now = options.now ?? new Date();
  const ownerId = resolveOwnerId(options.ownerId);
  const internalCourseCode = toInternalCourseCode(courseCode, ownerId);
  const timestamp = formatBangkokIso(now);

  const [course] = await db
    .select({ code: courses.code })
    .from(courses)
    .where(
      and(eq(courses.owner_id, ownerId), eq(courses.code, internalCourseCode)),
    )
    .limit(1);
  if (!course) {
    throw new NotFoundError(`Course "${courseCode}" does not exist`);
  }

  const [existing] = await db
    .select()
    .from(courseShares)
    .where(
      and(
        eq(courseShares.owner_id, ownerId),
        eq(courseShares.course_code, internalCourseCode),
      ),
    )
    .limit(1);

  if (!existing) {
    const row: CourseShareRow = {
      course_code: internalCourseCode,
      owner_id: ownerId,
      share_token: generateShareToken(),
      enabled: input.enabled === false ? 0 : 1,
      show_resources: input.show_resources === false ? 0 : 1,
      show_sessions: input.show_sessions === false ? 0 : 1,
      show_tasks: input.show_tasks === false ? 0 : 1,
      custom_note: input.custom_note ?? null,
      created_at: timestamp,
      updated_at: timestamp,
    };
    await db.insert(courseShares).values(row);
    return toDto(row, ownerId);
  }

  const nextRow: CourseShareRow = {
    course_code: existing.course_code,
    owner_id: ownerId,
    share_token: input.regenerate_token
      ? generateShareToken()
      : existing.share_token,
    enabled:
      input.enabled !== undefined ? (input.enabled ? 1 : 0) : existing.enabled,
    show_resources:
      input.show_resources !== undefined
        ? input.show_resources
          ? 1
          : 0
        : existing.show_resources,
    show_sessions:
      input.show_sessions !== undefined
        ? input.show_sessions
          ? 1
          : 0
        : existing.show_sessions,
    show_tasks:
      input.show_tasks !== undefined
        ? input.show_tasks
          ? 1
          : 0
        : existing.show_tasks,
    custom_note:
      input.custom_note !== undefined
        ? input.custom_note
        : existing.custom_note,
    created_at: existing.created_at,
    updated_at: timestamp,
  };

  await db
    .update(courseShares)
    .set({
      share_token: nextRow.share_token,
      enabled: nextRow.enabled,
      show_resources: nextRow.show_resources,
      show_sessions: nextRow.show_sessions,
      show_tasks: nextRow.show_tasks,
      custom_note: nextRow.custom_note,
      updated_at: nextRow.updated_at,
    })
    .where(
      and(
        eq(courseShares.owner_id, ownerId),
        eq(courseShares.course_code, existing.course_code),
      ),
    );

  return toDto(nextRow, ownerId);
}

/**
 * Public (unauthenticated) read-only lookup for a shared course link.
 * Strict privacy guarantees:
 * - Only returns courses with `enabled = 1` matching exact `share_token`
 * - Scopes all child rows strictly to `share.owner_id`
 * - Excludes local machine paths (`mine_note` resources & `mine_book_path`)
 * - Excludes personal timed reminders (`type = 'reminder'`)
 * - Excludes instructor private email and workspace secrets
 */
export async function getPublicSharedCourse(
  db: StudyOsDb,
  shareToken: string,
  options: CoreOptions = {},
): Promise<PublicSharedCoursePayload> {
  const cleanToken = shareToken.trim();
  if (!cleanToken) {
    throw new NotFoundError("Shared course link not found");
  }

  const [share] = await db
    .select()
    .from(courseShares)
    .where(
      and(eq(courseShares.share_token, cleanToken), eq(courseShares.enabled, 1)),
    )
    .limit(1);

  if (!share) {
    throw new NotFoundError("Shared course link is invalid or disabled");
  }

  const shareOwnerId = resolveOwnerId(share.owner_id);

  const [course] = await db
    .select()
    .from(courses)
    .where(
      and(eq(courses.owner_id, shareOwnerId), eq(courses.code, share.course_code)),
    )
    .limit(1);

  if (!course) {
    throw new NotFoundError("Shared course no longer exists");
  }

  const now = options.now ?? new Date();
  const today = todayBangkokDate(now);
  const asOf = formatBangkokIso(now);
  const externalCode = toExternalCourseCode(course.code, shareOwnerId);

  const [wsProfile] = await db
    .select({
      workspace_name: workspaceProfiles.workspace_name,
      display_name: workspaceProfiles.display_name,
    })
    .from(workspaceProfiles)
    .where(eq(workspaceProfiles.id, workspaceProfileIdForOwner(shareOwnerId)))
    .limit(1);

  const publicResources = share.show_resources
    ? (
        await db
          .select()
          .from(resources)
          .where(
            and(
              eq(resources.owner_id, shareOwnerId),
              eq(resources.course_code, course.code),
            ),
          )
          .orderBy(asc(resources.category), asc(resources.title))
      )
        .filter((r) => r.kind !== "mine_note")
        .map((r) => ({
          ...r,
          course_code: toExternalCourseCode(r.course_code, shareOwnerId),
        }))
    : [];

  const publicSessions = share.show_sessions
    ? (
        await db
          .select()
          .from(sessions)
          .where(
            and(
              eq(sessions.owner_id, shareOwnerId),
              eq(sessions.course_code, course.code),
            ),
          )
          .orderBy(asc(sessions.date), asc(sessions.start_time))
      ).map((s) => ({
        ...s,
        course_code: toExternalCourseCode(s.course_code, shareOwnerId),
      }))
    : [];

  const rawCourseTasks = share.show_tasks
    ? await db
        .select()
        .from(tasks)
        .where(
          and(
            eq(tasks.owner_id, shareOwnerId),
            eq(tasks.course_code, course.code),
            ne(tasks.type, "reminder"),
          ),
        )
    : [];

  const publicTasks: PublicCourseTaskDto[] = rawCourseTasks
    .map((t) => {
      const extCourseCode = toExternalCourseCode(t.course_code, shareOwnerId);
      if (!t.due_at) {
        return {
          id: t.id,
          course_code: extCourseCode,
          project_id: t.project_id,
          title: t.title,
          type: t.type,
          due_at: null,
          weight_pct: t.weight_pct,
          status: t.status,
          priority: t.priority,
          notes: t.notes,
          days_remaining: null,
          is_overdue: false,
        };
      }
      const metrics = computeDeadlineMetrics(t.due_at, now);
      return {
        id: t.id,
        course_code: extCourseCode,
        project_id: t.project_id,
        title: t.title,
        type: t.type,
        due_at: t.due_at,
        weight_pct: t.weight_pct,
        status: t.status,
        priority: t.priority,
        notes: t.notes,
        days_remaining: metrics.days_remaining,
        is_overdue: t.status !== "done" && metrics.is_overdue,
      };
    })
    .sort((a, b) => {
      if (a.due_at && b.due_at) {
        return Date.parse(a.due_at) - Date.parse(b.due_at);
      }
      if (a.due_at) return -1;
      if (b.due_at) return 1;
      return a.id.localeCompare(b.id);
    });

  return {
    timezone: `${BANGKOK_TIMEZONE} (${BANGKOK_OFFSET})`,
    as_of: asOf,
    today,
    workspace_name: wsProfile?.workspace_name ?? "StudyOS",
    owner_display_name: wsProfile?.display_name ?? "StudyOS",
    share: {
      share_token: share.share_token,
      show_resources: share.show_resources === 1,
      show_sessions: share.show_sessions === 1,
      show_tasks: share.show_tasks === 1,
      custom_note: share.custom_note,
      updated_at: share.updated_at,
    },
    course: {
      code: externalCode,
      name: course.name,
      term: course.term,
      instructor: course.instructor,
      room: course.room,
      schedule_summary: course.schedule_summary,
      lms_url: course.lms_url,
      drive_url: course.drive_url,
      updated_at: course.updated_at,
      open_tasks_count: publicTasks.filter((t) => t.status !== "done").length,
      sessions_count: publicSessions.length,
    },
    resources: publicResources,
    sessions: publicSessions,
    tasks: publicTasks,
  };
}

export interface ResolvedPublicSharedResource {
  resource: ResourceRow;
  ownerId: string;
  isPrimaryOwnerShare: boolean;
}

/**
 * Resolves a single resource strictly scoped to an active public share link
 * with `enabled = 1` and `show_resources = 1`.
 * Rejects resources from other courses, disabled/rotated shares, and private `mine_note` rows.
 */
export async function resolvePublicSharedResource(
  db: StudyOsDb,
  shareToken: string,
  resourceId: string,
): Promise<ResolvedPublicSharedResource> {
  const cleanToken = shareToken.trim();
  const cleanResourceId = resourceId.trim();
  if (!cleanToken || !cleanResourceId) {
    throw new NotFoundError("Shared resource not found");
  }

  const [share] = await db
    .select()
    .from(courseShares)
    .where(
      and(
        eq(courseShares.share_token, cleanToken),
        eq(courseShares.enabled, 1),
        eq(courseShares.show_resources, 1),
      ),
    )
    .limit(1);

  if (!share) {
    throw new NotFoundError("Shared course link is invalid or disabled");
  }

  const shareOwnerId = resolveOwnerId(share.owner_id);
  const [resRow] = await db
    .select()
    .from(resources)
    .where(
      and(
        eq(resources.owner_id, shareOwnerId),
        eq(resources.course_code, share.course_code),
        eq(resources.id, cleanResourceId),
        ne(resources.kind, "mine_note"),
      ),
    )
    .limit(1);

  if (!resRow) {
    throw new NotFoundError(`Shared resource "${cleanResourceId}" not found`);
  }

  return {
    resource: resRow,
    ownerId: shareOwnerId,
    isPrimaryOwnerShare: isPrimaryOwner(shareOwnerId),
  };
}
