import { z } from "zod";
import {
  dateStringSchema,
  ingestSourceKindSchema,
  isoBangkokDateTimeSchema,
  nonEmptyIdSchema,
  resourceKindSchema,
  sessionStatusSchema,
  taskPrioritySchema,
  taskStatusSchema,
  taskTypeSchema,
  timeStringSchema,
} from "../core/validators.js";

export const ingestCourseSchema = z
  .object({
    code: nonEmptyIdSchema,
    name: z.string().trim().min(1).max(300),
    term: z.string().trim().min(1).max(64),
    instructor: z.string().trim().max(200).nullable().optional(),
    instructor_email: z.string().trim().max(200).nullable().optional(),
    room: z.string().trim().max(120).nullable().optional(),
    schedule_summary: z.string().trim().max(300).nullable().optional(),
    lms_url: z.string().trim().max(500).nullable().optional(),
    drive_url: z.string().trim().max(500).nullable().optional(),
    mine_book_path: z.string().trim().max(300).nullable().optional(),
  })
  .strict();
export type IngestCourseInput = z.infer<typeof ingestCourseSchema>;

export const ingestSessionSchema = z
  .object({
    id: nonEmptyIdSchema,
    course_code: nonEmptyIdSchema,
    session_no: z.number().int().positive().nullable().optional(),
    date: dateStringSchema,
    start_time: timeStringSchema.nullable().optional(),
    end_time: timeStringSchema.nullable().optional(),
    title: z.string().trim().min(1).max(400),
    readings: z.string().trim().max(1000).nullable().optional(),
    status: sessionStatusSchema.optional().default("class"),
    override_note: z.string().trim().max(1000).nullable().optional(),
  })
  .strict();
export type IngestSessionInput = z.infer<typeof ingestSessionSchema>;

export const ingestTaskSchema = z
  .object({
    id: nonEmptyIdSchema,
    course_code: nonEmptyIdSchema.nullable().optional(),
    project_id: nonEmptyIdSchema.nullable().optional(),
    title: z.string().trim().min(1).max(300),
    type: taskTypeSchema,
    due_at: isoBangkokDateTimeSchema.nullable().optional(),
    weight_pct: z.number().min(0).max(100).nullable().optional(),
    status: taskStatusSchema.optional().default("todo"),
    priority: taskPrioritySchema.optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .strict();
export type IngestTaskInput = z.infer<typeof ingestTaskSchema>;

export const ingestResourceSchema = z
  .object({
    id: nonEmptyIdSchema,
    course_code: nonEmptyIdSchema.nullable().optional(),
    project_id: nonEmptyIdSchema.nullable().optional(),
    title: z.string().trim().min(1).max(300),
    kind: resourceKindSchema,
    url: z.string().trim().min(1).max(1000),
    last_checked_at: isoBangkokDateTimeSchema.nullable().optional(),
  })
  .strict();
export type IngestResourceInput = z.infer<typeof ingestResourceSchema>;

export const IngestPayloadSchema = z
  .object({
    courses: z.array(ingestCourseSchema).optional().default([]),
    sessions: z.array(ingestSessionSchema).optional().default([]),
    tasks: z.array(ingestTaskSchema).optional().default([]),
    resources: z.array(ingestResourceSchema).optional().default([]),
  })
  .strict()
  .superRefine((val, ctx) => {
    const total =
      val.courses.length +
      val.sessions.length +
      val.tasks.length +
      val.resources.length;
    if (total === 0) {
      ctx.addIssue({
        code: "custom",
        message:
          "Ingest payload must contain at least one course, session, task, or resource",
      });
    }
  });
export type IngestPayload = z.infer<typeof IngestPayloadSchema>;
export type IngestPayloadInput = z.input<typeof IngestPayloadSchema>;

export const proposeIngestInputSchema = z
  .object({
    source_kind: ingestSourceKindSchema,
    source_ref: z.string().trim().min(1, "source_ref is required").max(500),
    course_code: nonEmptyIdSchema.nullable().optional(),
    payload: IngestPayloadSchema,
  })
  .strict();
export type ProposeIngestInput = z.input<typeof proposeIngestInputSchema>;

export const reviewActionSchema = z.enum(["approve", "reject"]);
export type ReviewAction = z.infer<typeof reviewActionSchema>;

export const reviewProposalInputSchema = z
  .object({
    proposal_id: nonEmptyIdSchema,
    action: reviewActionSchema,
    note: z.string().trim().max(1000).optional(),
  })
  .strict();
export type ReviewProposalInput = z.input<typeof reviewProposalInputSchema>;

export const checkDriveUpdatesInputSchema = z
  .object({
    course_code: nonEmptyIdSchema.optional(),
    dry_run: z.boolean().default(true),
  })
  .strict();
export type CheckDriveUpdatesInput = z.input<typeof checkDriveUpdatesInputSchema>;
