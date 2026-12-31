import { and, asc, eq, gte, isNotNull, lte } from "drizzle-orm";
import type { StudyOsDb } from "../db/client.js";
import {
  courses,
  sessions,
  tasks,
  type SessionRow,
  type SessionStatus,
  type TaskPriority,
  type TaskStatus,
  type TaskType,
} from "../db/schema.js";
import {
  resolveOwnerId,
  scopeEntityId,
  toExternalCourseCode,
  toInternalCourseCode,
} from "./tenant.js";
import {
  BANGKOK_OFFSET,
  BANGKOK_TIMEZONE,
  computeDeadlineMetrics,
  extractBangkokDate,
  formatBangkokIso,
  todayBangkokDate,
} from "./time.js";
import {
  deleteSessionInputSchema,
  getAgendaInputSchema,
  NotFoundError,
  overrideSessionInputSchema,
  upsertSessionInputSchema,
} from "./validators.js";

export interface CoreOptions {
  now?: Date;
  ownerId?: string;
}

export interface AgendaSessionItem {
  id: string;
  course_code: string;
  course_name: string | null;
  room: string | null;
  session_no: number | null;
  date: string;
  start_time: string | null;
  end_time: string | null;
  title: string;
  readings: string | null;
  status: SessionStatus;
  has_class: boolean;
  override_note: string | null;
}

export interface AgendaTaskItem {
  id: string;
  course_code: string | null;
  project_id: string | null;
  title: string;
  type: TaskType;
  due_at: string;
  weight_pct: number | null;
  status: TaskStatus;
  priority: TaskPriority;
  notes: string | null;
  days_remaining: number;
  is_overdue: boolean;
}

export interface AgendaResult {
  timezone: string;
  as_of: string;
  range: {
    from: string;
    to: string;
  };
  has_class: boolean;
  summary: {
    class_count: number;
    non_class_count: number;
    tasks_due_count: number;
  };
  classes: AgendaSessionItem[];
  non_class_sessions: AgendaSessionItem[];
  tasks_due: AgendaTaskItem[];
}

export interface OverrideSessionResult {
  updated_count: number;
  previous_statuses: SessionStatus[];
  session: SessionRow;
  sessions: SessionRow[];
}

function externalizeSession(row: SessionRow, ownerId: string): SessionRow {
  return {
    ...row,
    course_code: toExternalCourseCode(row.course_code, ownerId),
  };
}

/**
 * Only 'class', 'makeup', and 'exam' count as scheduled in-person/attendance sessions.
 * 'no_class' and 'self_study' are explicitly separated and never reported as regular classes.
 */
export function isScheduledClassStatus(status: SessionStatus): boolean {
  return status === "class" || status === "makeup" || status === "exam";
}

export async function getAgenda(
  db: StudyOsDb,
  rawInput: unknown = {},
  options: CoreOptions = {},
): Promise<AgendaResult> {
  const input = getAgendaInputSchema.parse(rawInput ?? {});
  const now = options.now ?? new Date();
  const ownerId = resolveOwnerId(options.ownerId);
  const today = todayBangkokDate(now);

  let fromDate: string;
  let toDate: string;

  if (input.date) {
    fromDate = input.date;
    toDate = input.date;
  } else if (input.from && input.to) {
    fromDate = input.from;
    toDate = input.to;
  } else if (input.from) {
    fromDate = input.from;
    toDate = input.from;
  } else if (input.to) {
    fromDate = today <= input.to ? today : input.to;
    toDate = input.to;
  } else {
    fromDate = today;
    toDate = today;
  }

  const sessionRows = await db
    .select({
      session: sessions,
      course_name: courses.name,
      room: courses.room,
    })
    .from(sessions)
    .leftJoin(courses, eq(sessions.course_code, courses.code))
    .where(
      and(
        eq(sessions.owner_id, ownerId),
        gte(sessions.date, fromDate),
        lte(sessions.date, toDate),
      ),
    )
    .orderBy(asc(sessions.date), asc(sessions.start_time), asc(sessions.course_code));

  const classes: AgendaSessionItem[] = [];
  const nonClassSessions: AgendaSessionItem[] = [];

  for (const row of sessionRows) {
    const s = row.session;
    const hasClass = isScheduledClassStatus(s.status);
    const item: AgendaSessionItem = {
      id: s.id,
      course_code: toExternalCourseCode(s.course_code, ownerId),
      course_name: row.course_name,
      room: row.room,
      session_no: s.session_no,
      date: s.date,
      start_time: s.start_time,
      end_time: s.end_time,
      title: s.title,
      readings: s.readings,
      status: s.status,
      has_class: hasClass,
      override_note: s.override_note,
    };

    if (hasClass) {
      classes.push(item);
    } else {
      nonClassSessions.push(item);
    }
  }

  const allDueTaskRows = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.owner_id, ownerId), isNotNull(tasks.due_at)));

  const tasksDue: AgendaTaskItem[] = [];
  for (const t of allDueTaskRows) {
    if (!t.due_at) {
      continue;
    }
    const dueDateBangkok = extractBangkokDate(t.due_at);
    if (dueDateBangkok >= fromDate && dueDateBangkok <= toDate) {
      const metrics = computeDeadlineMetrics(t.due_at, now);
      tasksDue.push({
        id: t.id,
        course_code: toExternalCourseCode(t.course_code, ownerId),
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
      });
    }
  }

  tasksDue.sort((a, b) => {
    const diff = Date.parse(a.due_at) - Date.parse(b.due_at);
    return diff !== 0 ? diff : a.id.localeCompare(b.id);
  });

  return {
    timezone: `${BANGKOK_TIMEZONE} (${BANGKOK_OFFSET})`,
    as_of: formatBangkokIso(now),
    range: { from: fromDate, to: toDate },
    has_class: classes.length > 0,
    summary: {
      class_count: classes.length,
      non_class_count: nonClassSessions.length,
      tasks_due_count: tasksDue.length,
    },
    classes,
    non_class_sessions: nonClassSessions,
    tasks_due: tasksDue,
  };
}

export async function overrideSession(
  db: StudyOsDb,
  rawInput: unknown,
  options: CoreOptions = {},
): Promise<OverrideSessionResult> {
  const input = overrideSessionInputSchema.parse(rawInput);
  const now = options.now ?? new Date();
  const ownerId = resolveOwnerId(options.ownerId);
  const internalCourseCode = toInternalCourseCode(input.course_code, ownerId);
  const timestamp = formatBangkokIso(now);

  const existing = await db
    .select()
    .from(sessions)
    .where(
      and(
        eq(sessions.owner_id, ownerId),
        eq(sessions.course_code, internalCourseCode),
        eq(sessions.date, input.date),
      ),
    )
    .orderBy(asc(sessions.start_time), asc(sessions.id));

  if (existing.length === 0) {
    throw new NotFoundError(
      `No session found for course "${input.course_code}" on ${input.date}`,
    );
  }

  const previousStatuses = existing.map((s) => s.status);

  await db
    .update(sessions)
    .set({
      status: input.status,
      override_note: input.override_note,
      updated_at: timestamp,
    })
    .where(
      and(
        eq(sessions.owner_id, ownerId),
        eq(sessions.course_code, internalCourseCode),
        eq(sessions.date, input.date),
      ),
    );

  const updated = await db
    .select()
    .from(sessions)
    .where(
      and(
        eq(sessions.owner_id, ownerId),
        eq(sessions.course_code, internalCourseCode),
        eq(sessions.date, input.date),
      ),
    )
    .orderBy(asc(sessions.start_time), asc(sessions.id));

  const externalized = updated.map((r) => externalizeSession(r, ownerId));
  const primary = externalized[0];
  if (!primary) {
    throw new NotFoundError(
      `Updated session could not be reloaded for "${input.course_code}" on ${input.date}`,
    );
  }

  return {
    updated_count: externalized.length,
    previous_statuses: previousStatuses,
    session: primary,
    sessions: externalized,
  };
}

export interface UpsertSessionResult {
  action: "created" | "updated";
  session: SessionRow;
}

export async function upsertSession(
  db: StudyOsDb,
  rawInput: unknown,
  options: CoreOptions = {},
): Promise<UpsertSessionResult> {
  const input = upsertSessionInputSchema.parse(rawInput);
  const now = options.now ?? new Date();
  const ownerId = resolveOwnerId(options.ownerId);
  const internalCourseCode = toInternalCourseCode(input.course_code, ownerId);
  const timestamp = formatBangkokIso(now);

  const [course] = await db
    .select({ code: courses.code })
    .from(courses)
    .where(
      and(eq(courses.owner_id, ownerId), eq(courses.code, internalCourseCode)),
    )
    .limit(1);

  if (!course) {
    throw new NotFoundError(`Course "${input.course_code}" does not exist`);
  }

  const rawSessionId = input.id ?? `${input.course_code}-${input.date}`;
  const sessionId = scopeEntityId(rawSessionId, ownerId);

  const [existing] = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.owner_id, ownerId), eq(sessions.id, sessionId)))
    .limit(1);

  if (!existing) {
    const newRow: SessionRow = {
      id: sessionId,
      owner_id: ownerId,
      course_code: internalCourseCode,
      session_no: input.session_no ?? null,
      date: input.date,
      start_time: input.start_time ?? null,
      end_time: input.end_time ?? null,
      title: input.title,
      readings: input.readings ?? null,
      status: input.status,
      override_note: input.override_note ?? null,
      updated_at: timestamp,
    };
    await db.insert(sessions).values(newRow);
    return { action: "created", session: externalizeSession(newRow, ownerId) };
  }

  const updatedRow: SessionRow = {
    id: existing.id,
    owner_id: ownerId,
    course_code: internalCourseCode,
    session_no:
      input.session_no !== undefined ? input.session_no : existing.session_no,
    date: input.date,
    start_time:
      input.start_time !== undefined ? input.start_time : existing.start_time,
    end_time: input.end_time !== undefined ? input.end_time : existing.end_time,
    title: input.title,
    readings: input.readings !== undefined ? input.readings : existing.readings,
    status: input.status,
    override_note:
      input.override_note !== undefined
        ? input.override_note
        : existing.override_note,
    updated_at: timestamp,
  };

  await db
    .update(sessions)
    .set({
      course_code: updatedRow.course_code,
      session_no: updatedRow.session_no,
      date: updatedRow.date,
      start_time: updatedRow.start_time,
      end_time: updatedRow.end_time,
      title: updatedRow.title,
      readings: updatedRow.readings,
      status: updatedRow.status,
      override_note: updatedRow.override_note,
      updated_at: updatedRow.updated_at,
    })
    .where(and(eq(sessions.owner_id, ownerId), eq(sessions.id, existing.id)));

  return { action: "updated", session: externalizeSession(updatedRow, ownerId) };
}

export interface DeleteSessionResult {
  deleted: true;
  deleted_count: number;
  deleted_ids: string[];
}

export async function deleteSession(
  db: StudyOsDb,
  rawInput: unknown,
  options: CoreOptions = {},
): Promise<DeleteSessionResult> {
  const input = deleteSessionInputSchema.parse(rawInput);
  const ownerId = resolveOwnerId(options.ownerId);

  if (input.id) {
    const [existing] = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(and(eq(sessions.owner_id, ownerId), eq(sessions.id, input.id)))
      .limit(1);
    if (!existing) {
      throw new NotFoundError(`Session "${input.id}" not found`);
    }
    await db
      .delete(sessions)
      .where(and(eq(sessions.owner_id, ownerId), eq(sessions.id, input.id)));
    return { deleted: true, deleted_count: 1, deleted_ids: [input.id] };
  }

  const courseCode = input.course_code!;
  const internalCourseCode = toInternalCourseCode(courseCode, ownerId);
  const date = input.date!;
  const matching = await db
    .select({ id: sessions.id })
    .from(sessions)
    .where(
      and(
        eq(sessions.owner_id, ownerId),
        eq(sessions.course_code, internalCourseCode),
        eq(sessions.date, date),
      ),
    );

  if (matching.length === 0) {
    throw new NotFoundError(
      `No session found for course "${courseCode}" on ${date}`,
    );
  }

  await db
    .delete(sessions)
    .where(
      and(
        eq(sessions.owner_id, ownerId),
        eq(sessions.course_code, internalCourseCode),
        eq(sessions.date, date),
      ),
    );

  return {
    deleted: true,
    deleted_count: matching.length,
    deleted_ids: matching.map((m) => m.id),
  };
}
