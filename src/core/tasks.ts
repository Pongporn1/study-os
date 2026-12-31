import { randomBytes } from "node:crypto";
import { and, eq, isNotNull, ne, type SQL } from "drizzle-orm";
import type { StudyOsDb } from "../db/client.js";
import {
  courses,
  projects,
  tasks,
  type TaskPriority,
  type TaskRow,
  type TaskStatus,
  type TaskType,
} from "../db/schema.js";
import {
  resolveOwnerId,
  scopeEntityId,
  toExternalCourseCode,
  toInternalCourseCode,
  toInternalCourseCodeNullable,
} from "./tenant.js";
import {
  BANGKOK_OFFSET,
  BANGKOK_TIMEZONE,
  computeDeadlineMetrics,
  formatBangkokIso,
  todayBangkokDate,
} from "./time.js";
import {
  deleteTaskInputSchema,
  listDeadlinesInputSchema,
  listTasksInputSchema,
  markTaskDoneInputSchema,
  NotFoundError,
  upsertTaskInputSchema,
} from "./validators.js";
import type { CoreOptions } from "./agenda.js";

export interface DeadlineTaskItem {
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
  updated_at: string;
  days_remaining: number;
  is_overdue: boolean;
}

export interface ListDeadlinesResult {
  timezone: string;
  as_of: string;
  days_ahead: number;
  course_code: string | null;
  include_done: boolean;
  count: number;
  overdue_count: number;
  tasks: DeadlineTaskItem[];
}

export interface UpsertTaskResult {
  action: "created" | "updated";
  task: TaskRow;
}

function externalizeTask(row: TaskRow, ownerId: string): TaskRow {
  return {
    ...row,
    course_code: toExternalCourseCode(row.course_code, ownerId),
  };
}

export async function listDeadlines(
  db: StudyOsDb,
  rawInput: unknown = {},
  options: CoreOptions = {},
): Promise<ListDeadlinesResult> {
  const input = listDeadlinesInputSchema.parse(rawInput ?? {});
  const now = options.now ?? new Date();
  const ownerId = resolveOwnerId(options.ownerId);

  const conditions: SQL[] = [
    eq(tasks.owner_id, ownerId),
    isNotNull(tasks.due_at),
  ];
  if (input.course_code) {
    conditions.push(
      eq(tasks.course_code, toInternalCourseCode(input.course_code, ownerId)),
    );
  }
  if (!input.include_done) {
    conditions.push(ne(tasks.status, "done"));
  }

  const rows = await db
    .select()
    .from(tasks)
    .where(and(...conditions));

  const items: DeadlineTaskItem[] = [];
  for (const row of rows) {
    if (!row.due_at) {
      continue;
    }
    const metrics = computeDeadlineMetrics(row.due_at, now);
    if (metrics.days_remaining <= input.days_ahead) {
      items.push({
        id: row.id,
        course_code: toExternalCourseCode(row.course_code, ownerId),
        project_id: row.project_id,
        title: row.title,
        type: row.type,
        due_at: row.due_at,
        weight_pct: row.weight_pct,
        status: row.status,
        priority: row.priority,
        notes: row.notes,
        updated_at: row.updated_at,
        days_remaining: metrics.days_remaining,
        is_overdue: metrics.is_overdue,
      });
    }
  }

  items.sort((a, b) => {
    const diff = Date.parse(a.due_at) - Date.parse(b.due_at);
    return diff !== 0 ? diff : a.id.localeCompare(b.id);
  });

  const overdueCount = items.filter((item) => item.is_overdue).length;

  return {
    timezone: `${BANGKOK_TIMEZONE} (${BANGKOK_OFFSET})`,
    as_of: formatBangkokIso(now),
    days_ahead: input.days_ahead,
    course_code: input.course_code ?? null,
    include_done: input.include_done,
    count: items.length,
    overdue_count: overdueCount,
    tasks: items,
  };
}

export async function upsertTask(
  db: StudyOsDb,
  rawInput: unknown,
  options: CoreOptions = {},
): Promise<UpsertTaskResult> {
  const input = upsertTaskInputSchema.parse(rawInput);
  const now = options.now ?? new Date();
  const ownerId = resolveOwnerId(options.ownerId);
  const timestamp = formatBangkokIso(now);

  const internalCourseCode =
    input.course_code === undefined
      ? undefined
      : toInternalCourseCodeNullable(input.course_code, ownerId);

  if (typeof internalCourseCode === "string") {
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
  }

  if (typeof input.project_id === "string") {
    const [project] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(
        and(eq(projects.owner_id, ownerId), eq(projects.id, input.project_id)),
      )
      .limit(1);
    if (!project) {
      throw new NotFoundError(`Project "${input.project_id}" does not exist`);
    }
  }

  const rawTaskId =
    input.id ??
    `${input.course_code ?? input.project_id ?? input.type}-${todayBangkokDate(now).replace(/-/g, "")}-${randomBytes(3).toString("hex")}`;
  const taskId = scopeEntityId(rawTaskId, ownerId);

  const [existing] = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.owner_id, ownerId), eq(tasks.id, taskId)))
    .limit(1);

  if (!existing) {
    const newRow: TaskRow = {
      id: taskId,
      owner_id: ownerId,
      title: input.title,
      type: input.type,
      status: input.status,
      priority: input.priority ?? "medium",
      course_code: internalCourseCode ?? null,
      project_id: input.project_id ?? null,
      due_at: input.due_at ?? null,
      weight_pct: input.weight_pct ?? null,
      notes: input.notes ?? null,
      updated_at: timestamp,
    };

    await db.insert(tasks).values(newRow);
    return { action: "created", task: externalizeTask(newRow, ownerId) };
  }

  const updatedRow: TaskRow = {
    id: existing.id,
    owner_id: ownerId,
    title: input.title,
    type: input.type,
    status: input.status,
    priority: input.priority !== undefined ? input.priority : existing.priority,
    course_code:
      internalCourseCode !== undefined
        ? internalCourseCode
        : existing.course_code,
    project_id:
      input.project_id !== undefined ? input.project_id : existing.project_id,
    due_at: input.due_at !== undefined ? input.due_at : existing.due_at,
    weight_pct:
      input.weight_pct !== undefined ? input.weight_pct : existing.weight_pct,
    notes: input.notes !== undefined ? input.notes : existing.notes,
    updated_at: timestamp,
  };

  await db
    .update(tasks)
    .set({
      title: updatedRow.title,
      type: updatedRow.type,
      status: updatedRow.status,
      priority: updatedRow.priority,
      course_code: updatedRow.course_code,
      project_id: updatedRow.project_id,
      due_at: updatedRow.due_at,
      weight_pct: updatedRow.weight_pct,
      notes: updatedRow.notes,
      updated_at: updatedRow.updated_at,
    })
    .where(and(eq(tasks.owner_id, ownerId), eq(tasks.id, existing.id)));

  return { action: "updated", task: externalizeTask(updatedRow, ownerId) };
}

export async function markTaskDone(
  db: StudyOsDb,
  rawInput: unknown,
  options: CoreOptions = {},
): Promise<TaskRow> {
  const input = markTaskDoneInputSchema.parse(rawInput);
  const now = options.now ?? new Date();
  const ownerId = resolveOwnerId(options.ownerId);
  const timestamp = formatBangkokIso(now);

  const [existing] = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.owner_id, ownerId), eq(tasks.id, input.task_id)))
    .limit(1);

  if (!existing) {
    throw new NotFoundError(`Task "${input.task_id}" not found`);
  }

  await db
    .update(tasks)
    .set({
      status: "done",
      updated_at: timestamp,
    })
    .where(and(eq(tasks.owner_id, ownerId), eq(tasks.id, input.task_id)));

  return externalizeTask(
    {
      ...existing,
      status: "done",
      updated_at: timestamp,
    },
    ownerId,
  );
}

/**
 * Toggles a task between 'done' and 'todo' deterministically in Asia/Bangkok (+07:00).
 */
export async function toggleTaskStatus(
  db: StudyOsDb,
  rawInput: unknown,
  options: CoreOptions = {},
): Promise<TaskRow> {
  const input = markTaskDoneInputSchema.parse(rawInput);
  const now = options.now ?? new Date();
  const ownerId = resolveOwnerId(options.ownerId);
  const timestamp = formatBangkokIso(now);

  const [existing] = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.owner_id, ownerId), eq(tasks.id, input.task_id)))
    .limit(1);

  if (!existing) {
    throw new NotFoundError(`Task "${input.task_id}" not found`);
  }

  const nextStatus: TaskStatus = existing.status === "done" ? "todo" : "done";

  await db
    .update(tasks)
    .set({
      status: nextStatus,
      updated_at: timestamp,
    })
    .where(and(eq(tasks.owner_id, ownerId), eq(tasks.id, input.task_id)));

  return externalizeTask(
    {
      ...existing,
      status: nextStatus,
      updated_at: timestamp,
    },
    ownerId,
  );
}

export interface TaskOverviewItem extends TaskRow {
  days_remaining: number | null;
  ms_remaining: number | null;
  is_overdue: boolean;
}

/**
 * Lists all tasks (including tasks with or without due_at) with deterministic countdown metrics.
 */
export async function listAllTasks(
  db: StudyOsDb,
  filter: { course_code?: string; project_only?: boolean } = {},
  options: CoreOptions = {},
): Promise<TaskOverviewItem[]> {
  const now = options.now ?? new Date();
  const ownerId = resolveOwnerId(options.ownerId);
  const nowMs = now.getTime();

  const rows = filter.course_code
    ? await db
        .select()
        .from(tasks)
        .where(
          and(
            eq(tasks.owner_id, ownerId),
            eq(tasks.course_code, toInternalCourseCode(filter.course_code, ownerId)),
          ),
        )
    : await db.select().from(tasks).where(eq(tasks.owner_id, ownerId));

  const filtered = filter.project_only
    ? rows.filter((r) => r.project_id !== null)
    : rows;

  const items: TaskOverviewItem[] = filtered.map((rawRow) => {
    const row = externalizeTask(rawRow, ownerId);
    if (!row.due_at) {
      return {
        ...row,
        days_remaining: null,
        ms_remaining: null,
        is_overdue: false,
      };
    }
    const metrics = computeDeadlineMetrics(row.due_at, now);
    return {
      ...row,
      days_remaining: metrics.days_remaining,
      ms_remaining: Date.parse(row.due_at) - nowMs,
      is_overdue: metrics.is_overdue,
    };
  });

  items.sort((a, b) => {
    if (a.due_at && b.due_at) {
      const diff = Date.parse(a.due_at) - Date.parse(b.due_at);
      return diff !== 0 ? diff : a.id.localeCompare(b.id);
    }
    if (a.due_at) return -1;
    if (b.due_at) return 1;
    return a.id.localeCompare(b.id);
  });

  return items;
}

export interface ListTasksResult {
  timezone: string;
  as_of: string;
  count: number;
  tasks: TaskOverviewItem[];
}

export async function queryTasks(
  db: StudyOsDb,
  rawInput: unknown = {},
  options: CoreOptions = {},
): Promise<ListTasksResult> {
  const input = listTasksInputSchema.parse(rawInput ?? {});
  const now = options.now ?? new Date();
  const ownerId = resolveOwnerId(options.ownerId);
  const nowMs = now.getTime();

  const conditions: SQL[] = [eq(tasks.owner_id, ownerId)];
  if (input.course_code) {
    conditions.push(
      eq(tasks.course_code, toInternalCourseCode(input.course_code, ownerId)),
    );
  }
  if (input.project_id) {
    conditions.push(eq(tasks.project_id, input.project_id));
  }
  if (input.status) {
    conditions.push(eq(tasks.status, input.status));
  } else if (!input.include_done) {
    conditions.push(ne(tasks.status, "done"));
  }
  if (input.type) {
    conditions.push(eq(tasks.type, input.type));
  }
  if (input.priority) {
    conditions.push(eq(tasks.priority, input.priority));
  }

  const rows = await db
    .select()
    .from(tasks)
    .where(and(...conditions));

  const keyword = input.query?.toLowerCase();
  const matched = keyword
    ? rows.filter(
        (r) =>
          r.title.toLowerCase().includes(keyword) ||
          r.id.toLowerCase().includes(keyword) ||
          (r.notes?.toLowerCase().includes(keyword) ?? false),
      )
    : rows;

  const items: TaskOverviewItem[] = matched.map((rawRow) => {
    const row = externalizeTask(rawRow, ownerId);
    if (!row.due_at) {
      return {
        ...row,
        days_remaining: null,
        ms_remaining: null,
        is_overdue: false,
      };
    }
    const metrics = computeDeadlineMetrics(row.due_at, now);
    return {
      ...row,
      days_remaining: metrics.days_remaining,
      ms_remaining: Date.parse(row.due_at) - nowMs,
      is_overdue: metrics.is_overdue,
    };
  });

  items.sort((a, b) => {
    if (a.due_at && b.due_at) {
      const diff = Date.parse(a.due_at) - Date.parse(b.due_at);
      return diff !== 0 ? diff : a.id.localeCompare(b.id);
    }
    if (a.due_at) return -1;
    if (b.due_at) return 1;
    return a.id.localeCompare(b.id);
  });

  return {
    timezone: `${BANGKOK_TIMEZONE} (${BANGKOK_OFFSET})`,
    as_of: formatBangkokIso(now),
    count: items.length,
    tasks: items,
  };
}

export interface DeleteTaskResult {
  deleted: true;
  task: TaskRow;
}

export async function deleteTask(
  db: StudyOsDb,
  rawInput: unknown,
  options: CoreOptions = {},
): Promise<DeleteTaskResult> {
  const input = deleteTaskInputSchema.parse(rawInput);
  const ownerId = resolveOwnerId(options.ownerId);

  const [existing] = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.owner_id, ownerId), eq(tasks.id, input.id)))
    .limit(1);

  if (!existing) {
    throw new NotFoundError(`Task "${input.id}" not found`);
  }

  await db
    .delete(tasks)
    .where(and(eq(tasks.owner_id, ownerId), eq(tasks.id, input.id)));
  return { deleted: true, task: externalizeTask(existing, ownerId) };
}
