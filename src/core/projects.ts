import { randomBytes } from "node:crypto";
import { and, asc, eq, isNotNull, ne } from "drizzle-orm";
import type { StudyOsDb } from "../db/client.js";
import {
  courses,
  projects,
  resources,
  tasks,
  type ProjectRow,
} from "../db/schema.js";
import type { CoreOptions } from "./agenda.js";
import { formatBangkokIso } from "./time.js";
import {
  deleteProjectInputSchema,
  listProjectsInputSchema,
  NotFoundError,
  upsertProjectInputSchema,
} from "./validators.js";

export interface ProjectWithOpenTasks extends ProjectRow {
  open_tasks_count: number;
}

export interface ListProjectsResult {
  count: number;
  projects: ProjectWithOpenTasks[];
}

export async function listProjects(
  db: StudyOsDb,
  rawInput: unknown = {},
): Promise<ListProjectsResult> {
  const input = listProjectsInputSchema.parse(rawInput ?? {});

  const projectRows = input.status
    ? await db
        .select()
        .from(projects)
        .where(eq(projects.status, input.status))
        .orderBy(asc(projects.name))
    : await db.select().from(projects).orderBy(asc(projects.name));

  const openTaskRows = await db
    .select({ project_id: tasks.project_id })
    .from(tasks)
    .where(and(isNotNull(tasks.project_id), ne(tasks.status, "done")));

  const openCounts = new Map<string, number>();
  for (const row of openTaskRows) {
    if (!row.project_id) {
      continue;
    }
    openCounts.set(row.project_id, (openCounts.get(row.project_id) ?? 0) + 1);
  }

  const enriched: ProjectWithOpenTasks[] = projectRows.map((p) => ({
    ...p,
    open_tasks_count: openCounts.get(p.id) ?? 0,
  }));

  return {
    count: enriched.length,
    projects: enriched,
  };
}

function slugifyId(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  return base || `proj_${randomBytes(4).toString("hex")}`;
}

export interface UpsertProjectResult {
  action: "created" | "updated";
  project: ProjectRow;
}

export async function upsertProject(
  db: StudyOsDb,
  rawInput: unknown,
  options: CoreOptions = {},
): Promise<UpsertProjectResult> {
  const input = upsertProjectInputSchema.parse(rawInput);
  const now = options.now ?? new Date();
  const timestamp = formatBangkokIso(now);

  if (typeof input.course_code === "string") {
    const [course] = await db
      .select({ code: courses.code })
      .from(courses)
      .where(eq(courses.code, input.course_code))
      .limit(1);
    if (!course) {
      throw new NotFoundError(`Course "${input.course_code}" does not exist`);
    }
  }

  const projectId = input.id ?? slugifyId(input.name);
  const [existing] = await db
    .select()
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);

  if (!existing) {
    const newRow: ProjectRow = {
      id: projectId,
      name: input.name,
      course_code: input.course_code ?? null,
      repo_url: input.repo_url ?? null,
      status: input.status ?? "active",
      next_milestone: input.next_milestone ?? null,
      notes: input.notes ?? null,
      updated_at: timestamp,
    };
    await db.insert(projects).values(newRow);
    return { action: "created", project: newRow };
  }

  const updatedRow: ProjectRow = {
    id: existing.id,
    name: input.name,
    course_code:
      input.course_code !== undefined ? input.course_code : existing.course_code,
    repo_url: input.repo_url !== undefined ? input.repo_url : existing.repo_url,
    status: input.status !== undefined ? input.status : existing.status,
    next_milestone:
      input.next_milestone !== undefined
        ? input.next_milestone
        : existing.next_milestone,
    notes: input.notes !== undefined ? input.notes : existing.notes,
    updated_at: timestamp,
  };

  await db
    .update(projects)
    .set({
      name: updatedRow.name,
      course_code: updatedRow.course_code,
      repo_url: updatedRow.repo_url,
      status: updatedRow.status,
      next_milestone: updatedRow.next_milestone,
      notes: updatedRow.notes,
      updated_at: updatedRow.updated_at,
    })
    .where(eq(projects.id, existing.id));

  return { action: "updated", project: updatedRow };
}

export interface DeleteProjectResult {
  deleted: true;
  project: ProjectRow;
}

export async function deleteProject(
  db: StudyOsDb,
  rawInput: unknown,
): Promise<DeleteProjectResult> {
  const input = deleteProjectInputSchema.parse(rawInput);

  const [existing] = await db
    .select()
    .from(projects)
    .where(eq(projects.id, input.id))
    .limit(1);

  if (!existing) {
    throw new NotFoundError(`Project "${input.id}" not found`);
  }

  await db
    .update(tasks)
    .set({ project_id: null })
    .where(eq(tasks.project_id, input.id));
  await db
    .update(resources)
    .set({ project_id: null })
    .where(eq(resources.project_id, input.id));
  await db.delete(projects).where(eq(projects.id, input.id));

  return { deleted: true, project: existing };
}
