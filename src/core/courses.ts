import { and, asc, desc, eq, ne } from "drizzle-orm";
import type { StudyOsDb } from "../db/client.js";
import {
  courses,
  driveWatchedFolders,
  projects,
  resources,
  sessions,
  tasks,
  type CourseRow,
  type ResourceRow,
  type SessionRow,
  type TaskPriority,
  type TaskStatus,
  type TaskType,
} from "../db/schema.js";
import {
  resolveOwnerId,
  toExternalCourseCode,
  toInternalCourseCode,
} from "./tenant.js";
import {
  BANGKOK_OFFSET,
  BANGKOK_TIMEZONE,
  computeDeadlineMetrics,
  currentBangkokTimeHHMM,
  formatBangkokIso,
  todayBangkokDate,
} from "./time.js";
import {
  archiveTermInputSchema,
  deleteCourseInputSchema,
  getCourseOverviewInputSchema,
  listCoursesInputSchema,
  NotFoundError,
  patchCourseMetaInputSchema,
  upsertCourseInputSchema,
} from "./validators.js";
import type { CoreOptions } from "./agenda.js";

export interface CoursePendingTask {
  id: string;
  project_id: string | null;
  title: string;
  type: TaskType;
  due_at: string | null;
  weight_pct: number | null;
  status: TaskStatus;
  priority: TaskPriority;
  notes: string | null;
  days_remaining: number | null;
  is_overdue: boolean;
}

export interface CourseOverviewResult {
  timezone: string;
  as_of: string;
  course: CourseRow;
  next_class: SessionRow | null;
  pending_tasks: CoursePendingTask[];
  resources: ResourceRow[];
}

function externalizeCourse(row: CourseRow, ownerId: string): CourseRow {
  return {
    ...row,
    code: toExternalCourseCode(row.code, ownerId),
  };
}

export async function getCourseOverview(
  db: StudyOsDb,
  rawInput: unknown,
  options: CoreOptions = {},
): Promise<CourseOverviewResult> {
  const input = getCourseOverviewInputSchema.parse(rawInput);
  const now = options.now ?? new Date();
  const ownerId = resolveOwnerId(options.ownerId);
  const internalCode = toInternalCourseCode(input.course_code, ownerId);
  const today = todayBangkokDate(now);
  const nowTime = currentBangkokTimeHHMM(now);

  const [course] = await db
    .select()
    .from(courses)
    .where(and(eq(courses.owner_id, ownerId), eq(courses.code, internalCode)))
    .limit(1);

  if (!course) {
    throw new NotFoundError(`Course "${input.course_code}" not found`);
  }

  // Strictly select real in-person class sessions (status === 'class')
  const classSessions = await db
    .select()
    .from(sessions)
    .where(
      and(
        eq(sessions.owner_id, ownerId),
        eq(sessions.course_code, internalCode),
        eq(sessions.status, "class"),
      ),
    )
    .orderBy(asc(sessions.date), asc(sessions.start_time));

  const nextClassRaw =
    classSessions.find((s) => {
      if (s.date > today) {
        return true;
      }
      if (s.date === today) {
        return s.end_time === null || s.end_time > nowTime;
      }
      return false;
    }) ?? null;

  const nextClass = nextClassRaw
    ? {
        ...nextClassRaw,
        course_code: toExternalCourseCode(nextClassRaw.course_code, ownerId),
      }
    : null;

  const pendingTaskRows = await db
    .select()
    .from(tasks)
    .where(
      and(
        eq(tasks.owner_id, ownerId),
        eq(tasks.course_code, internalCode),
        ne(tasks.status, "done"),
      ),
    );

  const pendingTasks: CoursePendingTask[] = pendingTaskRows.map((t) => {
    if (!t.due_at) {
      return {
        id: t.id,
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
      project_id: t.project_id,
      title: t.title,
      type: t.type,
      due_at: t.due_at,
      weight_pct: t.weight_pct,
      status: t.status,
      priority: t.priority,
      notes: t.notes,
      days_remaining: metrics.days_remaining,
      is_overdue: metrics.is_overdue,
    };
  });

  pendingTasks.sort((a, b) => {
    if (a.due_at && b.due_at) {
      const diff = Date.parse(a.due_at) - Date.parse(b.due_at);
      return diff !== 0 ? diff : a.id.localeCompare(b.id);
    }
    if (a.due_at) {
      return -1;
    }
    if (b.due_at) {
      return 1;
    }
    return a.id.localeCompare(b.id);
  });

  const courseResources = (
    await db
      .select()
      .from(resources)
      .where(
        and(
          eq(resources.owner_id, ownerId),
          eq(resources.course_code, internalCode),
        ),
      )
      .orderBy(asc(resources.kind), asc(resources.title))
  ).map((r) => ({
    ...r,
    course_code: toExternalCourseCode(r.course_code, ownerId),
  }));

  return {
    timezone: `${BANGKOK_TIMEZONE} (${BANGKOK_OFFSET})`,
    as_of: formatBangkokIso(now),
    course: externalizeCourse(course, ownerId),
    next_class: nextClass,
    pending_tasks: pendingTasks,
    resources: courseResources,
  };
}

export interface CourseListItem extends CourseRow {
  sessions_count: number;
  open_tasks_count: number;
}

export interface ListCoursesResult {
  count: number;
  courses: CourseListItem[];
}

export async function listCourses(
  db: StudyOsDb,
  rawInput: unknown = {},
  options: CoreOptions = {},
): Promise<ListCoursesResult> {
  const input = listCoursesInputSchema.parse(rawInput ?? {});
  const ownerId = resolveOwnerId(options.ownerId);
  const conditions = [eq(courses.owner_id, ownerId)];
  if (input.term) {
    conditions.push(eq(courses.term, input.term));
  }
  if (input.space_kind) {
    conditions.push(eq(courses.space_kind, input.space_kind));
  }
  if (input.include_archived === false) {
    conditions.push(eq(courses.archived, 0));
  }
  const courseRows = await db
    .select()
    .from(courses)
    .where(and(...conditions))
    .orderBy(asc(courses.archived), desc(courses.pinned), asc(courses.code));

  const sessionRows = await db
    .select({ course_code: sessions.course_code })
    .from(sessions)
    .where(eq(sessions.owner_id, ownerId));
  const openTaskRows = await db
    .select({ course_code: tasks.course_code })
    .from(tasks)
    .where(and(eq(tasks.owner_id, ownerId), ne(tasks.status, "done")));

  const sessionCounts = new Map<string, number>();
  for (const s of sessionRows) {
    sessionCounts.set(s.course_code, (sessionCounts.get(s.course_code) ?? 0) + 1);
  }
  const openTaskCounts = new Map<string, number>();
  for (const t of openTaskRows) {
    if (!t.course_code) continue;
    openTaskCounts.set(t.course_code, (openTaskCounts.get(t.course_code) ?? 0) + 1);
  }

  const enriched: CourseListItem[] = courseRows.map((c) => ({
    ...externalizeCourse(c, ownerId),
    sessions_count: sessionCounts.get(c.code) ?? 0,
    open_tasks_count: openTaskCounts.get(c.code) ?? 0,
  }));

  return {
    count: enriched.length,
    courses: enriched,
  };
}

export interface UpsertCourseResult {
  action: "created" | "updated";
  course: CourseRow;
}

export async function upsertCourse(
  db: StudyOsDb,
  rawInput: unknown,
  options: CoreOptions = {},
): Promise<UpsertCourseResult> {
  const input = upsertCourseInputSchema.parse(rawInput);
  const now = options.now ?? new Date();
  const ownerId = resolveOwnerId(options.ownerId);
  const internalCode = toInternalCourseCode(input.code, ownerId);
  const timestamp = formatBangkokIso(now);

  const [existing] = await db
    .select()
    .from(courses)
    .where(and(eq(courses.owner_id, ownerId), eq(courses.code, internalCode)))
    .limit(1);

  if (!existing) {
    const newRow: CourseRow = {
      code: internalCode,
      owner_id: ownerId,
      name: input.name,
      term: input.term,
      space_kind: input.space_kind ?? "course",
      group_name: input.group_name ?? null,
      pinned: input.pinned ? 1 : 0,
      archived: input.archived ? 1 : 0,
      instructor: input.instructor ?? null,
      instructor_email: input.instructor_email ?? null,
      room: input.room ?? null,
      schedule_summary: input.schedule_summary ?? null,
      lms_url: input.lms_url ?? null,
      drive_url: input.drive_url ?? null,
      mine_book_path: input.mine_book_path ?? null,
      updated_at: timestamp,
    };
    await db.insert(courses).values(newRow);
    return { action: "created", course: externalizeCourse(newRow, ownerId) };
  }

  const updatedRow: CourseRow = {
    code: existing.code,
    owner_id: ownerId,
    name: input.name,
    term: input.term,
    space_kind:
      input.space_kind !== undefined ? input.space_kind : existing.space_kind,
    group_name:
      input.group_name !== undefined ? input.group_name : existing.group_name,
    pinned:
      input.pinned !== undefined ? (input.pinned ? 1 : 0) : existing.pinned,
    archived:
      input.archived !== undefined
        ? input.archived
          ? 1
          : 0
        : existing.archived,
    instructor:
      input.instructor !== undefined ? input.instructor : existing.instructor,
    instructor_email:
      input.instructor_email !== undefined
        ? input.instructor_email
        : existing.instructor_email,
    room: input.room !== undefined ? input.room : existing.room,
    schedule_summary:
      input.schedule_summary !== undefined
        ? input.schedule_summary
        : existing.schedule_summary,
    lms_url: input.lms_url !== undefined ? input.lms_url : existing.lms_url,
    drive_url:
      input.drive_url !== undefined ? input.drive_url : existing.drive_url,
    mine_book_path:
      input.mine_book_path !== undefined
        ? input.mine_book_path
        : existing.mine_book_path,
    updated_at: timestamp,
  };

  await db
    .update(courses)
    .set({
      name: updatedRow.name,
      term: updatedRow.term,
      space_kind: updatedRow.space_kind,
      group_name: updatedRow.group_name,
      pinned: updatedRow.pinned,
      archived: updatedRow.archived,
      instructor: updatedRow.instructor,
      instructor_email: updatedRow.instructor_email,
      room: updatedRow.room,
      schedule_summary: updatedRow.schedule_summary,
      lms_url: updatedRow.lms_url,
      drive_url: updatedRow.drive_url,
      mine_book_path: updatedRow.mine_book_path,
      updated_at: updatedRow.updated_at,
    })
    .where(and(eq(courses.owner_id, ownerId), eq(courses.code, existing.code)));

  return { action: "updated", course: externalizeCourse(updatedRow, ownerId) };
}

export async function patchCourseMeta(
  db: StudyOsDb,
  code: string,
  rawInput: unknown,
  options: CoreOptions = {},
): Promise<{ course: CourseRow }> {
  const input = patchCourseMetaInputSchema.parse(rawInput ?? {});
  const now = options.now ?? new Date();
  const ownerId = resolveOwnerId(options.ownerId);
  const internalCode = toInternalCourseCode(code, ownerId);
  const timestamp = formatBangkokIso(now);

  const [existing] = await db
    .select()
    .from(courses)
    .where(and(eq(courses.owner_id, ownerId), eq(courses.code, internalCode)))
    .limit(1);

  if (!existing) {
    throw new NotFoundError(`Course "${code}" not found`);
  }

  const nextArchived =
    input.archived !== undefined ? (input.archived ? 1 : 0) : existing.archived;
  // Auto-unpin when moving to archive so pinned list stays clean
  const nextPinned =
    input.pinned !== undefined
      ? input.pinned
        ? 1
        : 0
      : nextArchived === 1
        ? 0
        : existing.pinned;

  const updatedRow: CourseRow = {
    ...existing,
    name: input.name !== undefined ? input.name : existing.name,
    term: input.term !== undefined ? input.term : existing.term,
    space_kind:
      input.space_kind !== undefined ? input.space_kind : existing.space_kind,
    group_name:
      input.group_name !== undefined ? input.group_name : existing.group_name,
    pinned: nextPinned,
    archived: nextArchived,
    updated_at: timestamp,
  };

  await db
    .update(courses)
    .set({
      name: updatedRow.name,
      term: updatedRow.term,
      space_kind: updatedRow.space_kind,
      group_name: updatedRow.group_name,
      pinned: updatedRow.pinned,
      archived: updatedRow.archived,
      updated_at: updatedRow.updated_at,
    })
    .where(and(eq(courses.owner_id, ownerId), eq(courses.code, existing.code)));

  return { course: externalizeCourse(updatedRow, ownerId) };
}

export async function archiveCoursesByTerm(
  db: StudyOsDb,
  rawInput: unknown,
  options: CoreOptions = {},
): Promise<{ term: string; archived: boolean; updated_count: number }> {
  const input = archiveTermInputSchema.parse(rawInput ?? {});
  const now = options.now ?? new Date();
  const ownerId = resolveOwnerId(options.ownerId);
  const timestamp = formatBangkokIso(now);

  const targets = await db
    .select({ code: courses.code })
    .from(courses)
    .where(and(eq(courses.owner_id, ownerId), eq(courses.term, input.term)));

  if (targets.length > 0) {
    await db
      .update(courses)
      .set({
        archived: input.archived ? 1 : 0,
        ...(input.archived ? { pinned: 0 } : {}),
        updated_at: timestamp,
      })
      .where(and(eq(courses.owner_id, ownerId), eq(courses.term, input.term)));
  }

  return {
    term: input.term,
    archived: input.archived,
    updated_count: targets.length,
  };
}

export interface DeleteCourseResult {
  deleted: true;
  code: string;
  removed_sessions_count: number;
  removed_drive_watches_count: number;
}

export async function deleteCourse(
  db: StudyOsDb,
  rawInput: unknown,
  options: CoreOptions = {},
): Promise<DeleteCourseResult> {
  const input = deleteCourseInputSchema.parse(rawInput);
  const ownerId = resolveOwnerId(options.ownerId);
  const internalCode = toInternalCourseCode(input.code, ownerId);

  const [existing] = await db
    .select()
    .from(courses)
    .where(and(eq(courses.owner_id, ownerId), eq(courses.code, internalCode)))
    .limit(1);

  if (!existing) {
    throw new NotFoundError(`Course "${input.code}" not found`);
  }

  const existingSessions = await db
    .select({ id: sessions.id })
    .from(sessions)
    .where(
      and(eq(sessions.owner_id, ownerId), eq(sessions.course_code, internalCode)),
    );
  const existingWatches = await db
    .select({ id: driveWatchedFolders.id })
    .from(driveWatchedFolders)
    .where(
      and(
        eq(driveWatchedFolders.owner_id, ownerId),
        eq(driveWatchedFolders.course_code, internalCode),
      ),
    );

  await db
    .delete(sessions)
    .where(
      and(eq(sessions.owner_id, ownerId), eq(sessions.course_code, internalCode)),
    );
  await db
    .delete(driveWatchedFolders)
    .where(
      and(
        eq(driveWatchedFolders.owner_id, ownerId),
        eq(driveWatchedFolders.course_code, internalCode),
      ),
    );
  await db
    .update(tasks)
    .set({ course_code: null })
    .where(
      and(eq(tasks.owner_id, ownerId), eq(tasks.course_code, internalCode)),
    );
  await db
    .update(projects)
    .set({ course_code: null })
    .where(
      and(eq(projects.owner_id, ownerId), eq(projects.course_code, internalCode)),
    );
  await db
    .update(resources)
    .set({ course_code: null })
    .where(
      and(
        eq(resources.owner_id, ownerId),
        eq(resources.course_code, internalCode),
      ),
    );
  await db
    .delete(courses)
    .where(and(eq(courses.owner_id, ownerId), eq(courses.code, internalCode)));

  return {
    deleted: true,
    code: input.code,
    removed_sessions_count: existingSessions.length,
    removed_drive_watches_count: existingWatches.length,
  };
}
