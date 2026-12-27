import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { sql } from "drizzle-orm";
import { seedFileSchema } from "../core/validators.js";
import { formatBangkokIso } from "../core/time.js";
import { initDefaultDb, type StudyOsDb } from "./client.js";
import {
  courses,
  driveWatchedFolders,
  projects,
  resources,
  sessions,
  tasks,
  type TaskStatus,
} from "./schema.js";

export interface SeedSummary {
  term: string;
  seeded_at: string;
  processed: {
    courses: number;
    projects: number;
    sessions: number;
    tasks: number;
    resources: number;
    drive_watched_folders: number;
  };
  totals: {
    courses: number;
    projects: number;
    sessions: number;
    tasks: number;
    resources: number;
    drive_watched_folders: number;
  };
}

async function countRows(db: StudyOsDb) {
  const [courseCount] = await db.select({ count: sql<number>`count(*)` }).from(courses);
  const [projectCount] = await db.select({ count: sql<number>`count(*)` }).from(projects);
  const [sessionCount] = await db.select({ count: sql<number>`count(*)` }).from(sessions);
  const [taskCount] = await db.select({ count: sql<number>`count(*)` }).from(tasks);
  const [resourceCount] = await db.select({ count: sql<number>`count(*)` }).from(resources);
  const [driveFolderCount] = await db
    .select({ count: sql<number>`count(*)` })
    .from(driveWatchedFolders);

  return {
    courses: Number(courseCount?.count ?? 0),
    projects: Number(projectCount?.count ?? 0),
    sessions: Number(sessionCount?.count ?? 0),
    tasks: Number(taskCount?.count ?? 0),
    resources: Number(resourceCount?.count ?? 0),
    drive_watched_folders: Number(driveFolderCount?.count ?? 0),
  };
}

/**
 * Idempotently seeds all 5 tables using upsert-on-PK.
 * Safe to invoke repeatedly without creating duplicate records.
 */
export async function seedDatabase(
  db: StudyOsDb,
  rawData: unknown,
  now: Date = new Date(),
): Promise<SeedSummary> {
  const data = seedFileSchema.parse(rawData);
  const timestamp = formatBangkokIso(now);

  for (const c of data.courses) {
    await db
      .insert(courses)
      .values({
        code: c.code,
        name: c.name,
        term: c.term,
        instructor: c.instructor,
        instructor_email: c.instructor_email,
        room: c.room,
        schedule_summary: c.schedule_summary,
        lms_url: c.lms_url,
        drive_url: c.drive_url,
        mine_book_path: c.mine_book_path,
        updated_at: timestamp,
      })
      .onConflictDoUpdate({
        target: courses.code,
        set: {
          name: c.name,
          term: c.term,
          instructor: c.instructor,
          instructor_email: c.instructor_email,
          room: c.room,
          schedule_summary: c.schedule_summary,
          lms_url: c.lms_url,
          drive_url: c.drive_url,
          mine_book_path: c.mine_book_path,
          updated_at: timestamp,
        },
      });
  }

  for (const p of data.projects) {
    await db
      .insert(projects)
      .values({
        id: p.id,
        name: p.name,
        course_code: p.course_code,
        repo_url: p.repo_url,
        status: p.status,
        next_milestone: p.next_milestone,
        notes: p.notes,
        updated_at: timestamp,
      })
      .onConflictDoUpdate({
        target: projects.id,
        set: {
          name: p.name,
          course_code: p.course_code,
          repo_url: p.repo_url,
          status: p.status,
          next_milestone: p.next_milestone,
          notes: p.notes,
          updated_at: timestamp,
        },
      });
  }

  for (const s of data.sessions) {
    await db
      .insert(sessions)
      .values({
        id: s.id,
        course_code: s.course_code,
        session_no: s.session_no,
        date: s.date,
        start_time: s.start_time,
        end_time: s.end_time,
        title: s.title,
        readings: s.readings,
        status: s.status,
        override_note: s.override_note,
        updated_at: timestamp,
      })
      .onConflictDoUpdate({
        target: sessions.id,
        set: {
          course_code: s.course_code,
          session_no: s.session_no,
          date: s.date,
          start_time: s.start_time,
          end_time: s.end_time,
          title: s.title,
          readings: s.readings,
          status: s.status,
          override_note: s.override_note,
          updated_at: timestamp,
        },
      });
  }

  for (const t of data.tasks) {
    await db
      .insert(tasks)
      .values({
        id: t.id,
        course_code: t.course_code,
        project_id: t.project_id,
        title: t.title,
        type: t.type,
        due_at: t.due_at,
        weight_pct: t.weight_pct,
        status: t.status,
        priority: t.priority,
        notes: t.notes,
        updated_at: timestamp,
      })
      .onConflictDoUpdate({
        target: tasks.id,
        // Never revert a task already marked 'done' back to 'todo' during re-seeding
        set: {
          course_code: t.course_code,
          project_id: t.project_id,
          title: t.title,
          type: t.type,
          due_at: t.due_at,
          weight_pct: t.weight_pct,
          status: sql<TaskStatus>`CASE WHEN ${tasks.status} = 'done' THEN 'done' ELSE ${t.status} END`,
          priority: t.priority,
          notes: t.notes,
          updated_at: timestamp,
        },
      });
  }

  for (const r of data.resources) {
    await db
      .insert(resources)
      .values({
        id: r.id,
        course_code: r.course_code,
        project_id: r.project_id,
        title: r.title,
        kind: r.kind,
        url: r.url,
        last_checked_at: r.last_checked_at ?? timestamp,
      })
      .onConflictDoUpdate({
        target: resources.id,
        set: {
          course_code: r.course_code,
          project_id: r.project_id,
          title: r.title,
          kind: r.kind,
          url: r.url,
          last_checked_at: r.last_checked_at ?? timestamp,
        },
      });
  }

  for (const f of data.drive_watched_folders) {
    await db
      .insert(driveWatchedFolders)
      .values({
        id: f.id,
        course_code: f.course_code,
        folder_id: f.folder_id,
        label: f.label,
        known_file_ids_json: JSON.stringify(f.known_file_ids),
        last_checked_at: null,
      })
      .onConflictDoUpdate({
        target: driveWatchedFolders.id,
        // Preserve known_file_ids_json & last_checked_at across idempotent re-seeds
        set: {
          course_code: f.course_code,
          folder_id: f.folder_id,
          label: f.label,
        },
      });
  }

  const totals = await countRows(db);

  return {
    term: data.term,
    seeded_at: timestamp,
    processed: {
      courses: data.courses.length,
      projects: data.projects.length,
      sessions: data.sessions.length,
      tasks: data.tasks.length,
      resources: data.resources.length,
      drive_watched_folders: data.drive_watched_folders.length,
    },
    totals,
  };
}

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const DEFAULT_SEED_FILE = resolve(PROJECT_ROOT, "seeds/2569-2.json");

export async function seedFromFile(
  db: StudyOsDb,
  filePath: string = DEFAULT_SEED_FILE,
  now: Date = new Date(),
): Promise<SeedSummary> {
  const absolutePath = resolve(filePath);
  const content = readFileSync(absolutePath, "utf8");
  const parsed: unknown = JSON.parse(content);
  return seedDatabase(db, parsed, now);
}

const isDirectExecution =
  process.argv[1] !== undefined &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url;

if (isDirectExecution) {
  const customFile = process.argv[2];
  const handle = await initDefaultDb();
  try {
    const summary = await seedFromFile(handle.db, customFile ?? DEFAULT_SEED_FILE);
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    handle.client.close();
  }
}
