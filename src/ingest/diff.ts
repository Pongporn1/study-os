import { eq } from "drizzle-orm";
import type { StudyOsDb } from "../db/client.js";
import {
  courses,
  resources,
  sessions,
  tasks,
  type CourseRow,
  type ResourceRow,
  type SessionRow,
  type TaskRow,
} from "../db/schema.js";
import {
  resolveOwnerId,
  scopeEntityId,
  toExternalCourseCode,
  toInternalCourseCode,
} from "../core/tenant.js";
import type { IngestPayload } from "./schema.js";

export type DiffEntityType = "course" | "session" | "task" | "resource";
export type DiffOperation = "create" | "update" | "unchanged";

export interface FieldChange {
  field: string;
  before: string | number | null;
  after: string | number | null;
}

export interface DiffEntry {
  entity_type: DiffEntityType;
  entity_id: string;
  operation: DiffOperation;
  label: string;
  changes: FieldChange[];
  flags: string[];
}

export interface IngestDiffReport {
  counts: {
    create: number;
    update: number;
    unchanged: number;
    protected_done_status: number;
  };
  entries: DiffEntry[];
}

function compareField(
  changes: FieldChange[],
  field: string,
  before: string | number | null,
  after: string | number | null | undefined,
): void {
  if (after === undefined) {
    return;
  }
  if (before !== after) {
    changes.push({ field, before, after });
  }
}

/**
 * Pure read-only comparison of a validated IngestPayload against current DB rows.
 * Enforces the safety rule: existing tasks with status === 'done' are NEVER
 * reverted to a non-done status by syllabus ingestion (flagged `protected_done_status`).
 */
export async function computeIngestDiff(
  db: StudyOsDb,
  payload: IngestPayload,
  ownerIdInput?: string,
): Promise<IngestDiffReport> {
  const ownerId = resolveOwnerId(ownerIdInput);

  const existingCourses = new Map<string, CourseRow>();
  if (payload.courses.length > 0) {
    for (const row of await db
      .select()
      .from(courses)
      .where(eq(courses.owner_id, ownerId))) {
      existingCourses.set(row.code, row);
    }
  }

  const existingSessions = new Map<string, SessionRow>();
  if (payload.sessions.length > 0) {
    for (const row of await db
      .select()
      .from(sessions)
      .where(eq(sessions.owner_id, ownerId))) {
      existingSessions.set(row.id, row);
    }
  }

  const existingTasks = new Map<string, TaskRow>();
  if (payload.tasks.length > 0) {
    for (const row of await db
      .select()
      .from(tasks)
      .where(eq(tasks.owner_id, ownerId))) {
      existingTasks.set(row.id, row);
    }
  }

  const existingResources = new Map<string, ResourceRow>();
  if (payload.resources.length > 0) {
    for (const row of await db
      .select()
      .from(resources)
      .where(eq(resources.owner_id, ownerId))) {
      existingResources.set(row.id, row);
    }
  }

  const entries: DiffEntry[] = [];
  let createCount = 0;
  let updateCount = 0;
  let unchangedCount = 0;
  let protectedDoneCount = 0;

  // 1. Courses
  for (const c of payload.courses) {
    const existing = existingCourses.get(toInternalCourseCode(c.code, ownerId));
    if (!existing) {
      createCount++;
      entries.push({
        entity_type: "course",
        entity_id: c.code,
        operation: "create",
        label: `${c.code} ${c.name}`,
        changes: [],
        flags: [],
      });
      continue;
    }

    const changes: FieldChange[] = [];
    compareField(changes, "name", existing.name, c.name);
    compareField(changes, "term", existing.term, c.term);
    compareField(changes, "instructor", existing.instructor, c.instructor);
    compareField(
      changes,
      "instructor_email",
      existing.instructor_email,
      c.instructor_email,
    );
    compareField(changes, "room", existing.room, c.room);
    compareField(
      changes,
      "schedule_summary",
      existing.schedule_summary,
      c.schedule_summary,
    );
    compareField(changes, "lms_url", existing.lms_url, c.lms_url);
    compareField(changes, "drive_url", existing.drive_url, c.drive_url);
    compareField(
      changes,
      "mine_book_path",
      existing.mine_book_path,
      c.mine_book_path,
    );

    if (changes.length > 0) {
      updateCount++;
      entries.push({
        entity_type: "course",
        entity_id: c.code,
        operation: "update",
        label: `${c.code} ${c.name}`,
        changes,
        flags: [],
      });
    } else {
      unchangedCount++;
      entries.push({
        entity_type: "course",
        entity_id: c.code,
        operation: "unchanged",
        label: `${c.code} ${c.name}`,
        changes: [],
        flags: [],
      });
    }
  }

  // 2. Sessions
  for (const s of payload.sessions) {
    const existing = existingSessions.get(scopeEntityId(s.id, ownerId));
    if (!existing) {
      createCount++;
      entries.push({
        entity_type: "session",
        entity_id: s.id,
        operation: "create",
        label: `[${s.course_code}] ${s.date} ${s.title}`,
        changes: [],
        flags: [],
      });
      continue;
    }

    const changes: FieldChange[] = [];
    compareField(
      changes,
      "course_code",
      toExternalCourseCode(existing.course_code, ownerId),
      s.course_code,
    );
    compareField(changes, "session_no", existing.session_no, s.session_no);
    compareField(changes, "date", existing.date, s.date);
    compareField(changes, "start_time", existing.start_time, s.start_time);
    compareField(changes, "end_time", existing.end_time, s.end_time);
    compareField(changes, "title", existing.title, s.title);
    compareField(changes, "readings", existing.readings, s.readings);
    compareField(changes, "status", existing.status, s.status);
    compareField(
      changes,
      "override_note",
      existing.override_note,
      s.override_note,
    );

    if (changes.length > 0) {
      updateCount++;
      entries.push({
        entity_type: "session",
        entity_id: s.id,
        operation: "update",
        label: `[${s.course_code}] ${s.date} ${s.title}`,
        changes,
        flags: [],
      });
    } else {
      unchangedCount++;
      entries.push({
        entity_type: "session",
        entity_id: s.id,
        operation: "unchanged",
        label: `[${s.course_code}] ${s.date} ${s.title}`,
        changes: [],
        flags: [],
      });
    }
  }

  // 3. Tasks (with protected_done_status guard!)
  for (const t of payload.tasks) {
    const existing = existingTasks.get(scopeEntityId(t.id, ownerId));
    if (!existing) {
      createCount++;
      entries.push({
        entity_type: "task",
        entity_id: t.id,
        operation: "create",
        label: `${t.course_code ? `[${t.course_code}] ` : ""}${t.title}`,
        changes: [],
        flags: [],
      });
      continue;
    }

    const changes: FieldChange[] = [];
    const flags: string[] = [];

    compareField(
      changes,
      "course_code",
      toExternalCourseCode(existing.course_code, ownerId),
      t.course_code,
    );
    compareField(changes, "project_id", existing.project_id, t.project_id);
    compareField(changes, "title", existing.title, t.title);
    compareField(changes, "type", existing.type, t.type);
    compareField(changes, "due_at", existing.due_at, t.due_at);
    compareField(changes, "weight_pct", existing.weight_pct, t.weight_pct);
    compareField(changes, "priority", existing.priority, t.priority);
    compareField(changes, "notes", existing.notes, t.notes);

    if (existing.status === "done" && t.status !== "done") {
      flags.push("protected_done_status");
      protectedDoneCount++;
    } else {
      compareField(changes, "status", existing.status, t.status);
    }

    if (changes.length > 0) {
      updateCount++;
      entries.push({
        entity_type: "task",
        entity_id: t.id,
        operation: "update",
        label: `${t.course_code ? `[${t.course_code}] ` : ""}${t.title}`,
        changes,
        flags,
      });
    } else {
      unchangedCount++;
      entries.push({
        entity_type: "task",
        entity_id: t.id,
        operation: "unchanged",
        label: `${t.course_code ? `[${t.course_code}] ` : ""}${t.title}`,
        changes: [],
        flags,
      });
    }
  }

  // 4. Resources
  for (const r of payload.resources) {
    const existing = existingResources.get(scopeEntityId(r.id, ownerId));
    if (!existing) {
      createCount++;
      entries.push({
        entity_type: "resource",
        entity_id: r.id,
        operation: "create",
        label: `${r.title} (${r.kind})`,
        changes: [],
        flags: [],
      });
      continue;
    }

    const changes: FieldChange[] = [];
    compareField(
      changes,
      "course_code",
      toExternalCourseCode(existing.course_code, ownerId),
      r.course_code,
    );
    compareField(changes, "project_id", existing.project_id, r.project_id);
    compareField(changes, "title", existing.title, r.title);
    compareField(changes, "kind", existing.kind, r.kind);
    compareField(changes, "url", existing.url, r.url);

    if (changes.length > 0) {
      updateCount++;
      entries.push({
        entity_type: "resource",
        entity_id: r.id,
        operation: "update",
        label: `${r.title} (${r.kind})`,
        changes,
        flags: [],
      });
    } else {
      unchangedCount++;
      entries.push({
        entity_type: "resource",
        entity_id: r.id,
        operation: "unchanged",
        label: `${r.title} (${r.kind})`,
        changes: [],
        flags: [],
      });
    }
  }

  return {
    counts: {
      create: createCount,
      update: updateCount,
      unchanged: unchangedCount,
      protected_done_status: protectedDoneCount,
    },
    entries,
  };
}

export function formatDiffPreview(
  proposalId: string,
  sourceRef: string,
  diff: IngestDiffReport,
): string {
  const lines: string[] = [
    `Proposal ${proposalId} (${sourceRef})`,
    `Diff: create=${diff.counts.create} | update=${diff.counts.update} | unchanged=${diff.counts.unchanged} | protected_done_status=${diff.counts.protected_done_status}`,
  ];

  for (const entry of diff.entries) {
    const flagSuffix =
      entry.flags.length > 0 ? ` [FLAGS: ${entry.flags.join(", ")}]` : "";
    lines.push(
      `  - [${entry.operation.toUpperCase()}] ${entry.entity_type}:${entry.entity_id} — ${entry.label}${flagSuffix}`,
    );
    for (const ch of entry.changes) {
      lines.push(
        `      ${ch.field}: ${JSON.stringify(ch.before)} -> ${JSON.stringify(ch.after)}`,
      );
    }
  }

  return lines.join("\n");
}
