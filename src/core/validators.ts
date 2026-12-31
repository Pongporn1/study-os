import { z } from "zod";
import {
  INGEST_SOURCE_KINDS,
  NOTIFICATION_CHANNELS,
  PROJECT_STATUSES,
  PROPOSAL_STATUSES,
  RESOURCE_CATEGORIES,
  RESOURCE_KINDS,
  RESOURCE_ORGANIZERS,
  SESSION_STATUSES,
  SPACE_KINDS,
  SYNC_ENTITY_TYPES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TASK_TYPES,
} from "../db/schema.js";
import {
  isValidDateString,
  isValidIsoDateTimeWithOffset,
  isValidTimeString,
  normalizeToBangkokIso,
} from "./time.js";

export const dateStringSchema = z
  .string()
  .trim()
  .refine(isValidDateString, {
    message: "Expected valid calendar date in YYYY-MM-DD format",
  });

export const timeStringSchema = z
  .string()
  .trim()
  .refine(isValidTimeString, {
    message: "Expected valid 24-hour time in HH:MM format",
  });

export const isoBangkokDateTimeSchema = z
  .string()
  .trim()
  .refine(isValidIsoDateTimeWithOffset, {
    message:
      "Expected valid ISO 8601 datetime with timezone offset (e.g. 2026-12-27T23:59:00+07:00)",
  })
  .transform(normalizeToBangkokIso);

export const nonEmptyIdSchema = z
  .string()
  .trim()
  .min(1, "Identifier must not be empty")
  .max(128, "Identifier is too long");

export const sessionStatusSchema = z.enum(SESSION_STATUSES);
export const taskTypeSchema = z.enum(TASK_TYPES);
export const taskStatusSchema = z.enum(TASK_STATUSES);
export const taskPrioritySchema = z.enum(TASK_PRIORITIES);
export const projectStatusSchema = z.enum(PROJECT_STATUSES);
export const spaceKindSchema = z.enum(SPACE_KINDS);
export const resourceKindSchema = z.enum(RESOURCE_KINDS);
export const syncEntityTypeSchema = z.enum(SYNC_ENTITY_TYPES);
export const notificationChannelSchema = z.enum(NOTIFICATION_CHANNELS);
export const notificationModeSchema = z.enum(["morning", "deadlines"]);
export type NotificationMode = z.infer<typeof notificationModeSchema>;
export const resourceCategorySchema = z.enum(RESOURCE_CATEGORIES);
export const resourceOrganizerSchema = z.enum(RESOURCE_ORGANIZERS);
export const ingestSourceKindSchema = z.enum(INGEST_SOURCE_KINDS);
export const proposalStatusSchema = z.enum(PROPOSAL_STATUSES);

// 1. get_agenda
export const getAgendaInputSchema = z
  .object({
    date: dateStringSchema.optional(),
    from: dateStringSchema.optional(),
    to: dateStringSchema.optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.date && (val.from || val.to)) {
      ctx.addIssue({
        code: "custom",
        path: ["date"],
        message: "Cannot combine 'date' with 'from' or 'to'; use either 'date' or 'from'/'to'",
      });
    }
    if (val.from && val.to && val.from > val.to) {
      ctx.addIssue({
        code: "custom",
        path: ["to"],
        message: "'to' date must be on or after 'from' date",
      });
    }
  });
export type GetAgendaInput = z.input<typeof getAgendaInputSchema>;

// 2. list_deadlines
export const listDeadlinesInputSchema = z
  .object({
    course_code: nonEmptyIdSchema.optional(),
    days_ahead: z.number().int().min(0).max(3650).default(30),
    include_done: z.boolean().default(false),
  })
  .strict();
export type ListDeadlinesInput = z.input<typeof listDeadlinesInputSchema>;

// 3. upsert_task (id is optional — auto-generated on create if omitted)
export const upsertTaskInputSchema = z
  .object({
    id: nonEmptyIdSchema.optional(),
    title: z.string().trim().min(1, "Title must not be empty").max(300),
    type: taskTypeSchema,
    status: taskStatusSchema.default("todo"),
    priority: taskPrioritySchema.optional(),
    course_code: nonEmptyIdSchema.nullable().optional(),
    project_id: nonEmptyIdSchema.nullable().optional(),
    due_at: isoBangkokDateTimeSchema.nullable().optional(),
    weight_pct: z.number().min(0).max(100).nullable().optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .strict();
export type UpsertTaskInput = z.input<typeof upsertTaskInputSchema>;

// 4. override_session
export const overrideSessionInputSchema = z
  .object({
    course_code: nonEmptyIdSchema,
    date: dateStringSchema,
    status: sessionStatusSchema,
    override_note: z.string().trim().min(1, "override_note must not be empty").max(1000),
  })
  .strict();
export type OverrideSessionInput = z.input<typeof overrideSessionInputSchema>;

// 5. get_course_overview
export const getCourseOverviewInputSchema = z
  .object({
    course_code: nonEmptyIdSchema,
  })
  .strict();
export type GetCourseOverviewInput = z.input<typeof getCourseOverviewInputSchema>;

// 6. list_projects
export const listProjectsInputSchema = z
  .object({
    status: projectStatusSchema.optional(),
  })
  .strict();
export type ListProjectsInput = z.input<typeof listProjectsInputSchema>;

// 7. sync_calendar
export const syncCalendarInputSchema = z
  .object({
    dry_run: z.boolean().default(true),
  })
  .strict();
export type SyncCalendarInput = z.input<typeof syncCalendarInputSchema>;

// 8. run_notifications
export const runNotificationsInputSchema = z
  .object({
    mode: notificationModeSchema,
    date: dateStringSchema.optional(),
    dry_run: z.boolean().default(true),
  })
  .strict();
export type RunNotificationsInput = z.input<typeof runNotificationsInputSchema>;

// CLI helpers
export const markTaskDoneInputSchema = z
  .object({
    task_id: nonEmptyIdSchema,
  })
  .strict();

// Full-management CRUD & custom notification schemas
export const listCoursesInputSchema = z
  .object({
    term: z.string().trim().min(1).max(64).optional(),
    space_kind: spaceKindSchema.optional(),
    include_archived: z.boolean().optional(),
  })
  .strict();

export const upsertCourseInputSchema = z
  .object({
    code: nonEmptyIdSchema,
    name: z.string().trim().min(1, "Course name must not be empty").max(200),
    term: z.string().trim().min(1, "Term must not be empty").max(64),
    space_kind: spaceKindSchema.optional(),
    group_name: z.string().trim().max(120).nullable().optional(),
    pinned: z.boolean().optional(),
    archived: z.boolean().optional(),
    instructor: z.string().trim().max(200).nullable().optional(),
    instructor_email: z.string().trim().max(200).nullable().optional(),
    room: z.string().trim().max(120).nullable().optional(),
    schedule_summary: z.string().trim().max(500).nullable().optional(),
    lms_url: z.string().trim().max(1000).nullable().optional(),
    drive_url: z.string().trim().max(1000).nullable().optional(),
    mine_book_path: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

export const patchCourseMetaInputSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    term: z.string().trim().min(1).max(64).optional(),
    space_kind: spaceKindSchema.optional(),
    group_name: z.string().trim().max(120).nullable().optional(),
    pinned: z.boolean().optional(),
    archived: z.boolean().optional(),
  })
  .strict();

export const archiveTermInputSchema = z
  .object({
    term: z.string().trim().min(1).max(64),
    archived: z.boolean().default(true),
  })
  .strict();

export const deleteCourseInputSchema = z
  .object({
    code: nonEmptyIdSchema,
  })
  .strict();

export const upsertSessionInputSchema = z
  .object({
    id: nonEmptyIdSchema.optional(),
    course_code: nonEmptyIdSchema,
    session_no: z.number().int().positive().nullable().optional(),
    date: dateStringSchema,
    start_time: timeStringSchema.nullable().optional(),
    end_time: timeStringSchema.nullable().optional(),
    title: z.string().trim().min(1, "Session title must not be empty").max(300),
    readings: z.string().trim().max(1000).nullable().optional(),
    status: sessionStatusSchema.default("class"),
    override_note: z.string().trim().max(1000).nullable().optional(),
  })
  .strict();

export const deleteSessionInputSchema = z
  .object({
    id: nonEmptyIdSchema.optional(),
    course_code: nonEmptyIdSchema.optional(),
    date: dateStringSchema.optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    const hasId = Boolean(val.id);
    const hasCourseDate = Boolean(val.course_code && val.date);
    if (!hasId && !hasCourseDate) {
      ctx.addIssue({
        code: "custom",
        path: ["id"],
        message: "Provide either 'id' or both 'course_code' and 'date'",
      });
    }
  });

export const listTasksInputSchema = z
  .object({
    course_code: nonEmptyIdSchema.optional(),
    project_id: nonEmptyIdSchema.optional(),
    status: taskStatusSchema.optional(),
    type: taskTypeSchema.optional(),
    priority: taskPrioritySchema.optional(),
    query: z.string().trim().max(200).optional(),
    include_done: z.boolean().default(false),
  })
  .strict();

export const deleteTaskInputSchema = z
  .object({
    id: nonEmptyIdSchema,
  })
  .strict();

export const upsertProjectInputSchema = z
  .object({
    id: nonEmptyIdSchema.optional(),
    name: z.string().trim().min(1, "Project name must not be empty").max(200),
    course_code: nonEmptyIdSchema.nullable().optional(),
    repo_url: z.string().trim().max(1000).nullable().optional(),
    status: projectStatusSchema.optional(),
    next_milestone: z.string().trim().max(500).nullable().optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .strict();

export const deleteProjectInputSchema = z
  .object({
    id: nonEmptyIdSchema,
  })
  .strict();

export const bulkOrganizeResourceFileSchema = z
  .object({
    id: nonEmptyIdSchema.optional(),
    drive_file_id: z.string().trim().min(1).max(200).nullable().optional(),
    title: z.string().trim().min(1).max(300),
    url: z.string().trim().min(1).max(2000),
    kind: resourceKindSchema.optional(),
    category: resourceCategorySchema.optional(),
    subfolder: z.string().trim().max(300).nullable().optional(),
    summary: z.string().trim().max(600).nullable().optional(),
    tags: z.array(z.string().trim().min(1).max(48)).max(10).optional(),
    mime_type: z.string().trim().max(160).nullable().optional(),
    file_size: z.number().int().min(0).nullable().optional(),
    modified_at: z.string().trim().max(64).nullable().optional(),
  })
  .strict();

export const manageResourcesInputSchema = z
  .object({
    action: z.enum(["list", "upsert", "delete", "bulk_organize"]),
    id: nonEmptyIdSchema.optional(),
    course_code: nonEmptyIdSchema.nullable().optional(),
    project_id: nonEmptyIdSchema.nullable().optional(),
    title: z.string().trim().min(1).max(300).optional(),
    kind: resourceKindSchema.optional(),
    category: resourceCategorySchema.optional(),
    url: z.string().trim().min(1).max(2000).optional(),
    subfolder: z.string().trim().max(300).nullable().optional(),
    summary: z.string().trim().max(600).nullable().optional(),
    tags: z.array(z.string().trim().min(1).max(48)).max(10).optional(),
    mime_type: z.string().trim().max(160).nullable().optional(),
    file_size: z.number().int().min(0).nullable().optional(),
    drive_file_id: z.string().trim().min(1).max(200).nullable().optional(),
    modified_at: z.string().trim().max(64).nullable().optional(),
    organized_by: resourceOrganizerSchema.optional(),
    files: z.array(bulkOrganizeResourceFileSchema).max(200).optional(),
    replace_drive_catalog: z.boolean().optional(),
    notify_feed: z.boolean().optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.action === "upsert") {
      if (!val.title) {
        ctx.addIssue({ code: "custom", path: ["title"], message: "title is required for upsert" });
      }
      if (!val.kind) {
        ctx.addIssue({ code: "custom", path: ["kind"], message: "kind is required for upsert" });
      }
      if (!val.url) {
        ctx.addIssue({ code: "custom", path: ["url"], message: "url is required for upsert" });
      }
    }
    if (val.action === "delete" && !val.id) {
      ctx.addIssue({ code: "custom", path: ["id"], message: "id is required for delete" });
    }
    if (val.action === "bulk_organize") {
      if (!val.course_code) {
        ctx.addIssue({
          code: "custom",
          path: ["course_code"],
          message: "course_code is required for bulk_organize",
        });
      }
      if (!val.files || val.files.length === 0) {
        ctx.addIssue({
          code: "custom",
          path: ["files"],
          message: "files array with at least 1 item is required for bulk_organize",
        });
      }
    }
  });

export const manageDriveWatchesInputSchema = z
  .object({
    action: z.enum(["list", "upsert", "delete"]),
    id: nonEmptyIdSchema.optional(),
    course_code: nonEmptyIdSchema.optional(),
    folder_id: z.string().trim().min(1).max(256).optional(),
    label: z.string().trim().min(1).max(256).optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.action === "upsert") {
      if (!val.course_code) {
        ctx.addIssue({ code: "custom", path: ["course_code"], message: "course_code is required for upsert" });
      }
      if (!val.folder_id) {
        ctx.addIssue({ code: "custom", path: ["folder_id"], message: "folder_id is required for upsert" });
      }
      if (!val.label) {
        ctx.addIssue({ code: "custom", path: ["label"], message: "label is required for upsert" });
      }
    }
    if (val.action === "delete" && !val.id) {
      ctx.addIssue({ code: "custom", path: ["id"], message: "id is required for delete" });
    }
  });

export const listProposalsInputSchema = z
  .object({
    status: proposalStatusSchema.optional(),
    limit: z.number().int().min(1).max(100).default(20),
  })
  .strict();

export const notificationReferenceSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    url: z.string().trim().min(1).max(2000).optional(),
    kind: z.string().trim().min(1).max(40).optional(),
    note: z.string().trim().min(1).max(200).optional(),
  })
  .strict();

export const sendCustomNotificationInputSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    message: z.string().trim().min(1, "Message must not be empty").max(2000),
    channel: z.enum(["all", "telegram", "discord", "agent"]).default("all"),
    dry_run: z.boolean().default(false),
    references: z.array(notificationReferenceSchema).max(10).optional(),
  })
  .strict();

// Seed JSON validation schema
export const seedCourseSchema = z
  .object({
    code: nonEmptyIdSchema,
    name: z.string().trim().min(1),
    term: z.string().trim().min(1),
    instructor: z.string().trim().nullable().optional().default(null),
    instructor_email: z.string().trim().nullable().optional().default(null),
    room: z.string().trim().nullable().optional().default(null),
    schedule_summary: z.string().trim().nullable().optional().default(null),
    lms_url: z.string().trim().nullable().optional().default(null),
    drive_url: z.string().trim().nullable().optional().default(null),
    mine_book_path: z.string().trim().nullable().optional().default(null),
  })
  .strict();

export const seedProjectSchema = z
  .object({
    id: nonEmptyIdSchema,
    name: z.string().trim().min(1),
    course_code: nonEmptyIdSchema.nullable().optional().default(null),
    repo_url: z.string().trim().nullable().optional().default(null),
    status: projectStatusSchema.optional().default("active"),
    next_milestone: z.string().trim().nullable().optional().default(null),
    notes: z.string().trim().nullable().optional().default(null),
  })
  .strict();

export const seedSessionSchema = z
  .object({
    id: nonEmptyIdSchema,
    course_code: nonEmptyIdSchema,
    session_no: z.number().int().positive().nullable().optional().default(null),
    date: dateStringSchema,
    start_time: timeStringSchema.nullable().optional().default(null),
    end_time: timeStringSchema.nullable().optional().default(null),
    title: z.string().trim().min(1),
    readings: z.string().trim().nullable().optional().default(null),
    status: sessionStatusSchema,
    override_note: z.string().trim().nullable().optional().default(null),
  })
  .strict();

export const seedTaskSchema = z
  .object({
    id: nonEmptyIdSchema,
    course_code: nonEmptyIdSchema.nullable().optional().default(null),
    project_id: nonEmptyIdSchema.nullable().optional().default(null),
    title: z.string().trim().min(1),
    type: taskTypeSchema,
    due_at: isoBangkokDateTimeSchema.nullable().optional().default(null),
    weight_pct: z.number().min(0).max(100).nullable().optional().default(null),
    status: taskStatusSchema.optional().default("todo"),
    priority: taskPrioritySchema.optional().default("medium"),
    notes: z.string().trim().nullable().optional().default(null),
  })
  .strict();

export const seedResourceSchema = z
  .object({
    id: nonEmptyIdSchema,
    course_code: nonEmptyIdSchema.nullable().optional().default(null),
    project_id: nonEmptyIdSchema.nullable().optional().default(null),
    title: z.string().trim().min(1),
    kind: resourceKindSchema,
    url: z.string().trim().min(1),
    last_checked_at: isoBangkokDateTimeSchema.nullable().optional().default(null),
  })
  .strict();

export const seedDriveWatchedFolderSchema = z
  .object({
    id: nonEmptyIdSchema,
    course_code: nonEmptyIdSchema,
    folder_id: z.string().trim().min(1),
    label: z.string().trim().min(1),
    known_file_ids: z.array(z.string().trim().min(1)).optional().default([]),
  })
  .strict();

export const seedFileSchema = z
  .object({
    term: z.string().trim().min(1),
    courses: z.array(seedCourseSchema),
    projects: z.array(seedProjectSchema).optional().default([]),
    sessions: z.array(seedSessionSchema).optional().default([]),
    tasks: z.array(seedTaskSchema).optional().default([]),
    resources: z.array(seedResourceSchema).optional().default([]),
    drive_watched_folders: z
      .array(seedDriveWatchedFolderSchema)
      .optional()
      .default([]),
  })
  .strict();
export type SeedFileData = z.infer<typeof seedFileSchema>;

export class NotFoundError extends Error {
  public readonly code = "NOT_FOUND";
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

export class ConflictError extends Error {
  public readonly code = "CONFLICT";
  constructor(message: string) {
    super(message);
    this.name = "ConflictError";
  }
}
