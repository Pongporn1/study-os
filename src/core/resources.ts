import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, isNotNull, type SQL } from "drizzle-orm";
import type { StudyOsDb } from "../db/client.js";
import {
  courses,
  driveWatchedFolders,
  ingestProposals,
  projects,
  resources,
  type DriveWatchedFolderRow,
  type IngestProposalRow,
  type ResourceCategory,
  type ResourceKind,
  type ResourceOrganizer,
  type ResourceRow,
} from "../db/schema.js";
import type { CoreOptions } from "./agenda.js";
import { createAgentFeedItem } from "./agent-feed.js";
import {
  resolveOwnerId,
  scopeEntityId,
  toExternalCourseCode,
  toInternalCourseCode,
  toInternalCourseCodeNullable,
} from "./tenant.js";
import { formatBangkokIso } from "./time.js";
import {
  listProposalsInputSchema,
  manageDriveWatchesInputSchema,
  manageResourcesInputSchema,
  NotFoundError,
} from "./validators.js";

function externalizeResource(row: ResourceRow, ownerId: string): ResourceRow {
  return {
    ...row,
    course_code: toExternalCourseCode(row.course_code, ownerId),
  };
}

function externalizeWatch(
  row: DriveWatchedFolderRow,
  ownerId: string,
): DriveWatchedFolderRow {
  return {
    ...row,
    course_code: toExternalCourseCode(row.course_code, ownerId),
  };
}

export function inferResourceCategory(
  title: string,
  kind?: ResourceKind,
  mimeType?: string | null,
): ResourceCategory {
  const lower = title.toLowerCase();
  const mime = (mimeType ?? "").toLowerCase();

  if (
    kind === "drive_folder" ||
    mime === "application/vnd.google-apps.folder"
  ) {
    return "folder";
  }
  if (kind === "repo") return "project";
  if (kind === "mine_note") return "notes";
  if (
    mime.startsWith("video/") ||
    /\.(mp4|mov|mkv|webm|avi)$/i.test(lower) ||
    lower.includes("วิดีโอ") ||
    lower.includes("recording")
  ) {
    return "recording";
  }
  if (
    kind === "syllabus" ||
    lower.includes("syllabus") ||
    lower.includes("outline") ||
    lower.includes("lms") ||
    lower.includes("mango") ||
    lower.includes("intro")
  ) {
    return "syllabus";
  }
  if (
    lower.includes("midterm") ||
    lower.includes("final") ||
    lower.includes("exam") ||
    lower.includes("quiz") ||
    lower.includes("สอบ")
  ) {
    return "exam_prep";
  }
  if (
    lower.includes("assignment") ||
    lower.includes("homework") ||
    lower.includes("ส่งงาน") ||
    lower.includes("แบบฝึกหัด") ||
    /\b(hw|lab|cp)\s*\d/i.test(lower)
  ) {
    return "homework";
  }
  if (
    lower.includes("lecture") ||
    lower.includes("slide") ||
    /\.(pptx|ppt|key)$/i.test(lower) ||
    mime.includes("presentation") ||
    /\bl\d+/i.test(lower)
  ) {
    return "lecture_slides";
  }
  if (
    lower.includes("note") ||
    lower.includes("สรุป") ||
    lower.endsWith(".txt") ||
    lower.endsWith(".md")
  ) {
    return "notes";
  }
  return "handout";
}

export function inferResourceKindFromCategory(
  category: ResourceCategory,
  url: string,
): ResourceKind {
  if (category === "folder" || url.includes("/drive/folders/")) {
    return "drive_folder";
  }
  if (category === "syllabus") return "syllabus";
  if (category === "project" || url.includes("github.com")) return "repo";
  if (category === "notes" && !/^https?:\/\//i.test(url)) return "mine_note";
  return "handout";
}

export type ManageResourcesResult =
  | { action: "list"; count: number; resources: ResourceRow[] }
  | { action: "created" | "updated"; resource: ResourceRow }
  | { action: "deleted"; resource: ResourceRow }
  | {
      action: "bulk_organized";
      course_code: string;
      created: number;
      updated: number;
      removed: number;
      total_course_resources: number;
      categories: Record<string, number>;
      resources: ResourceRow[];
    };

export async function manageResources(
  db: StudyOsDb,
  rawInput: unknown,
  options: CoreOptions = {},
): Promise<ManageResourcesResult> {
  const input = manageResourcesInputSchema.parse(rawInput);
  const now = options.now ?? new Date();
  const ownerId = resolveOwnerId(options.ownerId);
  const timestamp = formatBangkokIso(now);

  if (input.action === "list") {
    const conditions: SQL[] = [eq(resources.owner_id, ownerId)];
    if (typeof input.course_code === "string") {
      conditions.push(
        eq(resources.course_code, toInternalCourseCode(input.course_code, ownerId)),
      );
    }
    if (typeof input.project_id === "string") {
      conditions.push(eq(resources.project_id, input.project_id));
    }
    if (input.kind) {
      conditions.push(eq(resources.kind, input.kind));
    }
    if (input.category) {
      conditions.push(eq(resources.category, input.category));
    }
    const rows = await db
      .select()
      .from(resources)
      .where(and(...conditions))
      .orderBy(asc(resources.category), asc(resources.title));

    return {
      action: "list",
      count: rows.length,
      resources: rows.map((r) => externalizeResource(r, ownerId)),
    };
  }

  if (input.action === "delete") {
    const id = input.id!;
    const [existing] = await db
      .select()
      .from(resources)
      .where(and(eq(resources.owner_id, ownerId), eq(resources.id, id)))
      .limit(1);
    if (!existing) {
      throw new NotFoundError(`Resource "${id}" not found`);
    }
    await db
      .delete(resources)
      .where(and(eq(resources.owner_id, ownerId), eq(resources.id, id)));
    return { action: "deleted", resource: externalizeResource(existing, ownerId) };
  }

  if (input.action === "bulk_organize") {
    const courseCode = input.course_code!;
    const internalCourseCode = toInternalCourseCode(courseCode, ownerId);
    const [course] = await db
      .select()
      .from(courses)
      .where(
        and(eq(courses.owner_id, ownerId), eq(courses.code, internalCourseCode)),
      )
      .limit(1);
    if (!course) {
      throw new NotFoundError(`Course "${courseCode}" does not exist`);
    }

    const organizer: ResourceOrganizer = input.organized_by ?? "gemini_mcp";
    const incomingFiles = input.files ?? [];
    const seenDriveIds = new Set<string>();
    let created = 0;
    let updated = 0;

    for (const f of incomingFiles) {
      const driveFileId = f.drive_file_id ?? null;
      if (driveFileId) seenDriveIds.add(driveFileId);

      const category: ResourceCategory =
        f.category ?? inferResourceCategory(f.title, f.kind, f.mime_type);
      const kind: ResourceKind =
        f.kind ?? inferResourceKindFromCategory(category, f.url);
      const rawResourceId =
        f.id ??
        (driveFileId
          ? `drive-${driveFileId}`
          : `res-${courseCode}-${randomBytes(4).toString("hex")}`);
      const resourceId = scopeEntityId(rawResourceId, ownerId);

      // Match existing within THIS owner only
      let [existing] = await db
        .select()
        .from(resources)
        .where(and(eq(resources.owner_id, ownerId), eq(resources.id, resourceId)))
        .limit(1);
      if (!existing && driveFileId) {
        [existing] = await db
          .select()
          .from(resources)
          .where(
            and(
              eq(resources.owner_id, ownerId),
              eq(resources.course_code, internalCourseCode),
              eq(resources.drive_file_id, driveFileId),
            ),
          )
          .limit(1);
      }

      const tagsJson =
        f.tags !== undefined
          ? JSON.stringify(f.tags)
          : existing?.tags_json ?? "[]";

      if (!existing) {
        const row: ResourceRow = {
          id: resourceId,
          owner_id: ownerId,
          course_code: internalCourseCode,
          project_id: input.project_id ?? null,
          title: f.title,
          kind,
          url: f.url,
          last_checked_at: timestamp,
          category,
          subfolder: f.subfolder ?? null,
          summary: f.summary ?? null,
          tags_json: tagsJson,
          mime_type: f.mime_type ?? null,
          file_size: f.file_size ?? null,
          drive_file_id: driveFileId,
          modified_at: f.modified_at ?? null,
          organized_by: organizer,
        };
        await db.insert(resources).values(row);
        created += 1;
      } else {
        await db
          .update(resources)
          .set({
            course_code: internalCourseCode,
            title: f.title,
            kind,
            url: f.url,
            last_checked_at: timestamp,
            category,
            subfolder:
              f.subfolder !== undefined ? f.subfolder : existing.subfolder,
            summary: f.summary !== undefined ? f.summary : existing.summary,
            tags_json: tagsJson,
            mime_type:
              f.mime_type !== undefined ? f.mime_type : existing.mime_type,
            file_size:
              f.file_size !== undefined ? f.file_size : existing.file_size,
            drive_file_id: driveFileId ?? existing.drive_file_id,
            modified_at:
              f.modified_at !== undefined
                ? f.modified_at
                : existing.modified_at,
            organized_by: organizer,
          })
          .where(
            and(eq(resources.owner_id, ownerId), eq(resources.id, existing.id)),
          );
        updated += 1;
      }
    }

    let removed = 0;
    if (input.replace_drive_catalog && seenDriveIds.size > 0) {
      const existingDriveRows = await db
        .select()
        .from(resources)
        .where(
          and(
            eq(resources.owner_id, ownerId),
            eq(resources.course_code, internalCourseCode),
            isNotNull(resources.drive_file_id),
          ),
        );
      for (const row of existingDriveRows) {
        if (row.drive_file_id && !seenDriveIds.has(row.drive_file_id)) {
          await db
            .delete(resources)
            .where(and(eq(resources.owner_id, ownerId), eq(resources.id, row.id)));
          removed += 1;
        }
      }
    }

    const courseRows = (
      await db
        .select()
        .from(resources)
        .where(
          and(
            eq(resources.owner_id, ownerId),
            eq(resources.course_code, internalCourseCode),
          ),
        )
        .orderBy(asc(resources.category), asc(resources.title))
    ).map((r) => externalizeResource(r, ownerId));

    const categories: Record<string, number> = {};
    for (const r of courseRows) {
      categories[r.category] = (categories[r.category] ?? 0) + 1;
    }

    if (input.notify_feed !== false && created + updated > 0) {
      const summaryLines = [
        `จัดระเบียบไฟล์จาก Google Drive สำหรับวิชา ${courseCode} ${course.name} เรียบร้อยแล้ว`,
        `• เพิ่มใหม่: ${created} ไฟล์ · อัปเดต: ${updated} ไฟล์${removed > 0 ? ` · ลบไฟล์เก่าออก: ${removed} ไฟล์` : ""}`,
        `• รวมเอกสารทั้งหมดในวิชานี้: ${courseRows.length} รายการ`,
      ].join("\n");

      await createAgentFeedItem(
        db,
        {
          source: organizer === "drive_sync" ? "drive" : "mcp",
          title: `จัดระเบียบคลังไฟล์วิชา ${courseCode} (${courseRows.length} ไฟล์)`,
          body: `เพิ่ม ${created} · อัปเดต ${updated} ไฟล์จาก Google Drive พร้อมจัดหมวดหมู่เรียบร้อย`,
          full_body: summaryLines,
          course_code: courseCode,
          target_tab: "courses",
          meta: {
            tool: "manage_resources:bulk_organize",
            course_code: courseCode,
            organized_by: organizer,
            references: course.drive_url
              ? [
                  {
                    title: `Google Drive — ${courseCode} ${course.name}`,
                    url: course.drive_url,
                    kind: "drive_folder",
                  },
                ]
              : [],
          },
        },
        { now, ownerId },
      );
    }

    return {
      action: "bulk_organized",
      course_code: courseCode,
      created,
      updated,
      removed,
      total_course_resources: courseRows.length,
      categories,
      resources: courseRows,
    };
  }

  // Single Upsert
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

  const rawResourceId =
    input.id ??
    (input.drive_file_id
      ? `drive-${input.drive_file_id}`
      : `res-${input.course_code ?? input.project_id ?? input.kind}-${randomBytes(4).toString("hex")}`);
  const resourceId = scopeEntityId(rawResourceId, ownerId);

  const [existing] = await db
    .select()
    .from(resources)
    .where(and(eq(resources.owner_id, ownerId), eq(resources.id, resourceId)))
    .limit(1);

  const category: ResourceCategory =
    input.category ??
    existing?.category ??
    inferResourceCategory(input.title!, input.kind, input.mime_type);

  const tagsJson =
    input.tags !== undefined
      ? JSON.stringify(input.tags)
      : existing?.tags_json ?? "[]";

  if (!existing) {
    const newRow: ResourceRow = {
      id: resourceId,
      owner_id: ownerId,
      course_code: internalCourseCode ?? null,
      project_id: input.project_id ?? null,
      title: input.title!,
      kind: input.kind!,
      url: input.url!,
      last_checked_at: timestamp,
      category,
      subfolder: input.subfolder ?? null,
      summary: input.summary ?? null,
      tags_json: tagsJson,
      mime_type: input.mime_type ?? null,
      file_size: input.file_size ?? null,
      drive_file_id: input.drive_file_id ?? null,
      modified_at: input.modified_at ?? null,
      organized_by: input.organized_by ?? "manual",
    };
    await db.insert(resources).values(newRow);
    return { action: "created", resource: externalizeResource(newRow, ownerId) };
  }

  const updatedRow: ResourceRow = {
    id: existing.id,
    owner_id: ownerId,
    course_code:
      internalCourseCode !== undefined
        ? internalCourseCode
        : existing.course_code,
    project_id:
      input.project_id !== undefined ? input.project_id : existing.project_id,
    title: input.title!,
    kind: input.kind!,
    url: input.url!,
    last_checked_at: timestamp,
    category,
    subfolder:
      input.subfolder !== undefined ? input.subfolder : existing.subfolder,
    summary: input.summary !== undefined ? input.summary : existing.summary,
    tags_json: tagsJson,
    mime_type:
      input.mime_type !== undefined ? input.mime_type : existing.mime_type,
    file_size:
      input.file_size !== undefined ? input.file_size : existing.file_size,
    drive_file_id:
      input.drive_file_id !== undefined
        ? input.drive_file_id
        : existing.drive_file_id,
    modified_at:
      input.modified_at !== undefined
        ? input.modified_at
        : existing.modified_at,
    organized_by: input.organized_by ?? existing.organized_by,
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
      category: updatedRow.category,
      subfolder: updatedRow.subfolder,
      summary: updatedRow.summary,
      tags_json: updatedRow.tags_json,
      mime_type: updatedRow.mime_type,
      file_size: updatedRow.file_size,
      drive_file_id: updatedRow.drive_file_id,
      modified_at: updatedRow.modified_at,
      organized_by: updatedRow.organized_by,
    })
    .where(and(eq(resources.owner_id, ownerId), eq(resources.id, existing.id)));

  return { action: "updated", resource: externalizeResource(updatedRow, ownerId) };
}

export type ManageDriveWatchesResult =
  | { action: "list"; count: number; folders: DriveWatchedFolderRow[] }
  | { action: "created" | "updated"; folder: DriveWatchedFolderRow }
  | { action: "deleted"; folder: DriveWatchedFolderRow };

export async function manageDriveWatches(
  db: StudyOsDb,
  rawInput: unknown,
  options: CoreOptions = {},
): Promise<ManageDriveWatchesResult> {
  const input = manageDriveWatchesInputSchema.parse(rawInput);
  const ownerId = resolveOwnerId(options.ownerId);

  if (input.action === "list") {
    const rows = input.course_code
      ? await db
          .select()
          .from(driveWatchedFolders)
          .where(
            and(
              eq(driveWatchedFolders.owner_id, ownerId),
              eq(
                driveWatchedFolders.course_code,
                toInternalCourseCode(input.course_code, ownerId),
              ),
            ),
          )
          .orderBy(asc(driveWatchedFolders.id))
      : await db
          .select()
          .from(driveWatchedFolders)
          .where(eq(driveWatchedFolders.owner_id, ownerId))
          .orderBy(asc(driveWatchedFolders.id));
    return {
      action: "list",
      count: rows.length,
      folders: rows.map((f) => externalizeWatch(f, ownerId)),
    };
  }

  if (input.action === "delete") {
    const id = input.id!;
    const [existing] = await db
      .select()
      .from(driveWatchedFolders)
      .where(
        and(
          eq(driveWatchedFolders.owner_id, ownerId),
          eq(driveWatchedFolders.id, id),
        ),
      )
      .limit(1);
    if (!existing) {
      throw new NotFoundError(`Watched Drive folder "${id}" not found`);
    }
    await db
      .delete(driveWatchedFolders)
      .where(
        and(
          eq(driveWatchedFolders.owner_id, ownerId),
          eq(driveWatchedFolders.id, id),
        ),
      );
    return { action: "deleted", folder: externalizeWatch(existing, ownerId) };
  }

  // Upsert
  const courseCode = input.course_code!;
  const internalCourseCode = toInternalCourseCode(courseCode, ownerId);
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

  const rawWatchId =
    input.id ?? `${courseCode}-drive-${randomBytes(3).toString("hex")}`;
  const watchId = scopeEntityId(rawWatchId, ownerId);

  const [existing] = await db
    .select()
    .from(driveWatchedFolders)
    .where(
      and(
        eq(driveWatchedFolders.owner_id, ownerId),
        eq(driveWatchedFolders.id, watchId),
      ),
    )
    .limit(1);

  if (!existing) {
    const newRow: DriveWatchedFolderRow = {
      id: watchId,
      owner_id: ownerId,
      course_code: internalCourseCode,
      folder_id: input.folder_id!,
      label: input.label!,
      known_file_ids_json: "[]",
      last_checked_at: null,
    };
    await db.insert(driveWatchedFolders).values(newRow);
    return { action: "created", folder: externalizeWatch(newRow, ownerId) };
  }

  const updatedRow: DriveWatchedFolderRow = {
    ...existing,
    course_code: internalCourseCode,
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
    .where(
      and(
        eq(driveWatchedFolders.owner_id, ownerId),
        eq(driveWatchedFolders.id, existing.id),
      ),
    );

  return { action: "updated", folder: externalizeWatch(updatedRow, ownerId) };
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
  options: CoreOptions = {},
): Promise<ListProposalsResult> {
  const input = listProposalsInputSchema.parse(rawInput ?? {});
  const ownerId = resolveOwnerId(options.ownerId);
  const rows = input.status
    ? await db
        .select()
        .from(ingestProposals)
        .where(
          and(
            eq(ingestProposals.owner_id, ownerId),
            eq(ingestProposals.status, input.status),
          ),
        )
        .orderBy(desc(ingestProposals.created_at))
        .limit(input.limit)
    : await db
        .select()
        .from(ingestProposals)
        .where(eq(ingestProposals.owner_id, ownerId))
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
        course_code: toExternalCourseCode(r.course_code, ownerId),
        status: r.status,
        created_at: r.created_at,
        decided_at: r.decided_at,
        decision_note: r.decision_note,
        diff_summary: diffSummary,
      };
    }),
  };
}
