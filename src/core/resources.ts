import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, type SQL } from "drizzle-orm";
import type { StudyOsDb } from "../db/client.js";
import {
  courses,
  driveWatchedFolders,
  ingestProposals,
  projects,
  resources,
  type DriveWatchedFolderRow,
  type IngestProposalRow,
  type ResourceRow,
} from "../db/schema.js";
import type { CoreOptions } from "./agenda.js";
import { formatBangkokIso } from "./time.js";
import {
  listProposalsInputSchema,
  manageDriveWatchesInputSchema,
  manageResourcesInputSchema,
  NotFoundError,
} from "./validators.js";

export type ManageResourcesResult =
  | { action: "list"; count: number; resources: ResourceRow[] }
  | { action: "created" | "updated"; resource: ResourceRow }
  | { action: "deleted"; resource: ResourceRow };

export async function manageResources(
  db: StudyOsDb,
  rawInput: unknown,
  options: CoreOptions = {},
): Promise<ManageResourcesResult> {
  const input = manageResourcesInputSchema.parse(rawInput);
  const now = options.now ?? new Date();
  const timestamp = formatBangkokIso(now);

  if (input.action === "list") {
    const conditions: SQL[] = [];
    if (typeof input.course_code === "string") {
      conditions.push(eq(resources.course_code, input.course_code));
    }
    if (typeof input.project_id === "string") {
      conditions.push(eq(resources.project_id, input.project_id));
    }
    if (input.kind) {
      conditions.push(eq(resources.kind, input.kind));
    }
    const rows =
      conditions.length > 0
        ? await db
            .select()
            .from(resources)
            .where(and(...conditions))
            .orderBy(asc(resources.kind), asc(resources.title))
        : await db
            .select()
            .from(resources)
            .orderBy(asc(resources.kind), asc(resources.title));

    return { action: "list", count: rows.length, resources: rows };
  }

  if (input.action === "delete") {
    const id = input.id!;
    const [existing] = await db
      .select()
      .from(resources)
      .where(eq(resources.id, id))
      .limit(1);
    if (!existing) {
      throw new NotFoundError(`Resource "${id}" not found`);
    }
    await db.delete(resources).where(eq(resources.id, id));
    return { action: "deleted", resource: existing };
  }

  // Upsert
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
  if (typeof input.project_id === "string") {
    const [project] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.id, input.project_id))
      .limit(1);
    if (!project) {
      throw new NotFoundError(`Project "${input.project_id}" does not exist`);
    }
  }

  const resourceId =
    input.id ??
    `res-${input.course_code ?? input.project_id ?? input.kind}-${randomBytes(4).toString("hex")}`;

  const [existing] = await db
    .select()
    .from(resources)
    .where(eq(resources.id, resourceId))
    .limit(1);

  if (!existing) {
    const newRow: ResourceRow = {
      id: resourceId,
      course_code: input.course_code ?? null,
      project_id: input.project_id ?? null,
      title: input.title!,
      kind: input.kind!,
      url: input.url!,
      last_checked_at: timestamp,
    };
    await db.insert(resources).values(newRow);
    return { action: "created", resource: newRow };
  }

  const updatedRow: ResourceRow = {
    id: existing.id,
    course_code:
      input.course_code !== undefined ? input.course_code : existing.course_code,
    project_id:
      input.project_id !== undefined ? input.project_id : existing.project_id,
    title: input.title!,
    kind: input.kind!,
    url: input.url!,
    last_checked_at: timestamp,
  };

  await db
    .update(resources)
    .set({
      course_code: updatedRow.course_code,
      project_id: updatedRow.project_id,
      title: updatedRow.title,
      kind: updatedRow.kind,
      url: updatedRow.url,
      last_checked_at: updatedRow.last_checked_at,
    })
    .where(eq(resources.id, existing.id));

  return { action: "updated", resource: updatedRow };
}

export type ManageDriveWatchesResult =
  | { action: "list"; count: number; folders: DriveWatchedFolderRow[] }
  | { action: "created" | "updated"; folder: DriveWatchedFolderRow }
  | { action: "deleted"; folder: DriveWatchedFolderRow };

export async function manageDriveWatches(
  db: StudyOsDb,
  rawInput: unknown,
): Promise<ManageDriveWatchesResult> {
  const input = manageDriveWatchesInputSchema.parse(rawInput);

  if (input.action === "list") {
    const rows = input.course_code
      ? await db
          .select()
          .from(driveWatchedFolders)
          .where(eq(driveWatchedFolders.course_code, input.course_code))
          .orderBy(asc(driveWatchedFolders.id))
      : await db
          .select()
          .from(driveWatchedFolders)
          .orderBy(asc(driveWatchedFolders.id));
    return { action: "list", count: rows.length, folders: rows };
  }

  if (input.action === "delete") {
    const id = input.id!;
    const [existing] = await db
      .select()
      .from(driveWatchedFolders)
      .where(eq(driveWatchedFolders.id, id))
      .limit(1);
    if (!existing) {
      throw new NotFoundError(`Watched Drive folder "${id}" not found`);
    }
    await db
      .delete(driveWatchedFolders)
      .where(eq(driveWatchedFolders.id, id));
    return { action: "deleted", folder: existing };
  }

  // Upsert
  const courseCode = input.course_code!;
  const [course] = await db
    .select({ code: courses.code })
    .from(courses)
    .where(eq(courses.code, courseCode))
    .limit(1);
  if (!course) {
    throw new NotFoundError(`Course "${courseCode}" does not exist`);
  }

  const watchId =
    input.id ?? `${courseCode}-drive-${randomBytes(3).toString("hex")}`;

  const [existing] = await db
    .select()
    .from(driveWatchedFolders)
    .where(eq(driveWatchedFolders.id, watchId))
    .limit(1);

  if (!existing) {
    const newRow: DriveWatchedFolderRow = {
      id: watchId,
      course_code: courseCode,
      folder_id: input.folder_id!,
      label: input.label!,
      known_file_ids_json: "[]",
      last_checked_at: null,
    };
    await db.insert(driveWatchedFolders).values(newRow);
    return { action: "created", folder: newRow };
  }

  const updatedRow: DriveWatchedFolderRow = {
    ...existing,
    course_code: courseCode,
    folder_id: input.folder_id!,
    label: input.label!,
  };
  await db
    .update(driveWatchedFolders)
    .set({
      course_code: updatedRow.course_code,
      folder_id: updatedRow.folder_id,
      label: updatedRow.label,
    })
    .where(eq(driveWatchedFolders.id, existing.id));

  return { action: "updated", folder: updatedRow };
}

export interface ListProposalsResult {
  count: number;
  proposals: Array<{
    id: string;
    source_kind: IngestProposalRow["source_kind"];
    source_ref: string;
    course_code: string | null;
    status: IngestProposalRow["status"];
    created_at: string;
    decided_at: string | null;
    decision_note: string | null;
    diff_summary: unknown;
  }>;
}

export async function listProposalsSummary(
  db: StudyOsDb,
  rawInput: unknown = {},
): Promise<ListProposalsResult> {
  const input = listProposalsInputSchema.parse(rawInput ?? {});
  const rows = input.status
    ? await db
        .select()
        .from(ingestProposals)
        .where(eq(ingestProposals.status, input.status))
        .orderBy(desc(ingestProposals.created_at))
        .limit(input.limit)
    : await db
        .select()
        .from(ingestProposals)
        .orderBy(desc(ingestProposals.created_at))
        .limit(input.limit);

  return {
    count: rows.length,
    proposals: rows.map((r) => {
      let diffSummary: unknown = null;
      try {
        diffSummary = JSON.parse(r.diff_summary_json) as unknown;
      } catch {
        diffSummary = null;
      }
      return {
        id: r.id,
        source_kind: r.source_kind,
        source_ref: r.source_ref,
        course_code: r.course_code,
        status: r.status,
        created_at: r.created_at,
        decided_at: r.decided_at,
        decision_note: r.decision_note,
        diff_summary: diffSummary,
      };
    }),
  };
}
