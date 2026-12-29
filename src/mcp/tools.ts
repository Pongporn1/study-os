import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z, ZodError } from "zod";
import type { StudyOsDb } from "../db/client.js";
import {
  INGEST_SOURCE_KINDS,
  PROJECT_STATUSES,
  RESOURCE_CATEGORIES,
  RESOURCE_KINDS,
  RESOURCE_ORGANIZERS,
  SESSION_STATUSES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TASK_TYPES,
} from "../db/schema.js";
import {
  deleteSession,
  getAgenda,
  overrideSession,
  upsertSession,
  type CoreOptions,
} from "../core/agenda.js";
import {
  deleteCourse,
  getCourseOverview,
  listCourses,
  upsertCourse,
} from "../core/courses.js";
import {
  deleteProject,
  listProjects,
  upsertProject,
} from "../core/projects.js";
import {
  listProposalsSummary,
  manageDriveWatches,
  manageResources,
} from "../core/resources.js";
import {
  deleteTask,
  listDeadlines,
  queryTasks,
  upsertTask,
} from "../core/tasks.js";
import {
  ConflictError,
  NotFoundError,
  notificationModeSchema,
  syncCalendarInputSchema,
} from "../core/validators.js";
import { syncGoogleCalendar } from "../sync/google-calendar.js";
import { checkDriveUpdates } from "../sync/google-drive.js";
import {
  runNotifications,
  sendCustomNotification,
} from "../notify/runner.js";
import { proposeIngest, reviewProposal } from "../ingest/apply.js";
import { reviewActionSchema } from "../ingest/schema.js";

function toJsonResult(data: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(data),
      },
    ],
  };
}

function toErrorResult(error: unknown) {
  if (error instanceof ZodError) {
    return {
      isError: true as const,
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            error: "VALIDATION_ERROR",
            issues: error.issues.map((issue) => ({
              path: issue.path.join("."),
              message: issue.message,
            })),
          }),
        },
      ],
    };
  }

  if (error instanceof NotFoundError || error instanceof ConflictError) {
    return {
      isError: true as const,
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            error: error.code,
            message: error.message,
          }),
        },
      ],
    };
  }

  return {
    isError: true as const,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify({
          error: "INTERNAL_ERROR",
          message: error instanceof Error ? error.message : String(error),
        }),
      },
    ],
  };
}

export interface McpRuntimeOptions extends CoreOptions {
  env?: Record<string, string | undefined>;
  fetchFn?: typeof fetch;
}

export function createStudyOsMcpServer(
  db: StudyOsDb,
  optionsProvider: () => McpRuntimeOptions = () => ({}),
): McpServer {
  const server = new McpServer({
    name: "study-os",
    version: "0.1.0",
  });

  // 1. get_agenda
  server.registerTool(
    "get_agenda",
    {
      title: "Get Academic Agenda",
      description:
        "Returns classes, non-class/self-study notices, and due tasks for a date or date range in Asia/Bangkok (+07:00). Defaults to today (+07:00). Clearly separates regular classes (has_class=true) from no_class and self_study sessions.",
      inputSchema: {
        date: z
          .string()
          .optional()
          .describe("Single date in YYYY-MM-DD (Asia/Bangkok). Omit to default to today."),
        from: z
          .string()
          .optional()
          .describe("Range start date in YYYY-MM-DD (do not combine with date)."),
        to: z
          .string()
          .optional()
          .describe("Range end date in YYYY-MM-DD (do not combine with date)."),
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = await getAgenda(db, args, optionsProvider());
        return toJsonResult(result);
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  // 2. list_deadlines
  server.registerTool(
    "list_deadlines",
    {
      title: "List Upcoming & Overdue Deadlines",
      description:
        "Returns tasks with due dates sorted ascending by due_at, with deterministic days_remaining and is_overdue calculated in Asia/Bangkok (+07:00).",
      inputSchema: {
        course_code: z
          .string()
          .optional()
          .describe("Optional course code filter (e.g. '261449')."),
        days_ahead: z
          .number()
          .int()
          .min(0)
          .max(3650)
          .optional()
          .describe("Number of days ahead to include (default 30). Overdue tasks are always included."),
        include_done: z
          .boolean()
          .optional()
          .describe("Whether to include completed tasks (default false)."),
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = await listDeadlines(db, args, optionsProvider());
        return toJsonResult(result);
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  // 3. upsert_task
  server.registerTool(
    "upsert_task",
    {
      title: "Create or Update Task / Reminder",
      description:
        "Creates a new task or timed reminder (type='reminder'), or updates an existing task by id (including marking status='done'). Omitting id auto-generates one on create. Tasks/reminders with due_at automatically trigger 24h/3h alerts and Google Calendar reminders.",
      inputSchema: {
        id: z
          .string()
          .optional()
          .describe("Unique task identifier (e.g. '261449-a1'). Omit to auto-generate when creating a new task or reminder."),
        title: z.string().describe("Task or reminder title."),
        type: z
          .enum(TASK_TYPES)
          .describe("Task category: assignment | homework | quiz | exam | project | reading | reminder."),
        status: z
          .enum(TASK_STATUSES)
          .optional()
          .describe("Current task status (defaults to 'todo'). Use 'done' to mark completed."),
        priority: z
          .enum(TASK_PRIORITIES)
          .optional()
          .describe("Task priority (defaults to 'medium' on create)."),
        course_code: z
          .string()
          .nullable()
          .optional()
          .describe("Optional linked course code."),
        project_id: z
          .string()
          .nullable()
          .optional()
          .describe("Optional linked project id."),
        due_at: z
          .string()
          .nullable()
          .optional()
          .describe("Due/reminder datetime in ISO 8601 with offset, e.g. '2026-12-27T23:59:00+07:00'."),
        weight_pct: z
          .number()
          .min(0)
          .max(100)
          .nullable()
          .optional()
          .describe("Optional grade weight percentage (0-100)."),
        notes: z
          .string()
          .nullable()
          .optional()
          .describe("Optional notes."),
      },
      annotations: {
        readOnlyHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = await upsertTask(db, args, optionsProvider());
        return toJsonResult(result);
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  // 4. override_session
  server.registerTool(
    "override_session",
    {
      title: "Override Session Status",
      description:
        "Updates the status and override_note of an existing course session on a given date without deleting the original record.",
      inputSchema: {
        course_code: z.string().describe("Course code (e.g. '261449')."),
        date: z.string().describe("Session date in YYYY-MM-DD."),
        status: z.enum(SESSION_STATUSES).describe("New session status."),
        override_note: z.string().describe("Reason or note for the status override."),
      },
      annotations: {
        readOnlyHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = await overrideSession(db, args, optionsProvider());
        return toJsonResult(result);
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  // 5. get_course_overview
  server.registerTool(
    "get_course_overview",
    {
      title: "Get Course Overview",
      description:
        "Returns course metadata, the next real class session (status='class'), pending tasks, and all linked resources.",
      inputSchema: {
        course_code: z.string().describe("Course code (e.g. '261306')."),
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = await getCourseOverview(db, args, optionsProvider());
        return toJsonResult(result);
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  // 6. list_projects
  server.registerTool(
    "list_projects",
    {
      title: "List Projects",
      description:
        "Returns projects (optionally filtered by status) along with open_tasks_count for each project.",
      inputSchema: {
        status: z
          .enum(PROJECT_STATUSES)
          .optional()
          .describe("Optional project status filter: active | paused | done."),
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = await listProjects(db, args);
        return toJsonResult(result);
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  // 7. sync_calendar
  server.registerTool(
    "sync_calendar",
    {
      title: "Sync StudyOS to Google Calendar (One-Way)",
      description:
        "One-way sync from StudyOS DB to Google Calendar. Never touches calendar events outside calendar_sync_map. Safe by default: dry_run defaults to true and returns a diff summary { created, updated, deleted, skipped, actions }.",
      inputSchema: {
        dry_run: z
          .boolean()
          .optional()
          .describe("When true (default), previews sync diff without calling Google Calendar API or modifying calendar_sync_map."),
      },
      annotations: {
        readOnlyHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        const parsed = syncCalendarInputSchema.parse(args ?? {});
        const opts = optionsProvider();
        const result = await syncGoogleCalendar(db, {
          dryRun: parsed.dry_run,
          now: opts.now,
          env: opts.env,
          fetchFn: opts.fetchFn,
        });
        return toJsonResult(result);
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  // 8. run_notifications
  server.registerTool(
    "run_notifications",
    {
      title: "Run Deterministic Notifications (Telegram / Discord)",
      description:
        "Builds and optionally sends concise Thai notifications for morning digest or upcoming deadlines (24h/3h) with deduplication via notification_logs. Safe by default: dry_run defaults to true.",
      inputSchema: {
        mode: notificationModeSchema.describe(
          "Notification mode: 'morning' (today classes, 72h tasks, nearest exam) or 'deadlines' (24h and 3h alerts).",
        ),
        date: z
          .string()
          .optional()
          .describe("Optional YYYY-MM-DD target date (Asia/Bangkok) for previewing morning digest."),
        dry_run: z
          .boolean()
          .optional()
          .describe("When true (default), renders messages and checks deduplication without sending HTTP requests."),
      },
      annotations: {
        readOnlyHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        const opts = optionsProvider();
        const result = await runNotifications(db, args, {
          now: opts.now,
          env: opts.env,
          fetchFn: opts.fetchFn,
        });
        return toJsonResult(result);
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  // 9. propose_ingest
  server.registerTool(
    "propose_ingest",
    {
      title: "Propose Syllabus / Schedule Ingest (Human-in-the-Loop)",
      description:
        "Stages extracted courses/sessions/tasks/resources into ingest_proposals (status='pending') and returns a detailed before->after diff preview. NEVER writes directly to main tables until approved via review_proposal.",
      inputSchema: {
        source_kind: z
          .enum(INGEST_SOURCE_KINDS)
          .describe("Source type: syllabus_pdf | syllabus_image | text | drive_watch."),
        source_ref: z
          .string()
          .describe("Filename, document title, or URL of the source."),
        course_code: z
          .string()
          .nullable()
          .optional()
          .describe("Optional course code associated with this proposal."),
        payload: z
          .object({
            courses: z
              .array(
                z.object({
                  code: z.string(),
                  name: z.string(),
                  term: z.string(),
                  instructor: z.string().nullable().optional(),
                  instructor_email: z.string().nullable().optional(),
                  room: z.string().nullable().optional(),
                  schedule_summary: z.string().nullable().optional(),
                  lms_url: z.string().nullable().optional(),
                  drive_url: z.string().nullable().optional(),
                  mine_book_path: z.string().nullable().optional(),
                }),
              )
              .optional(),
            sessions: z
              .array(
                z.object({
                  id: z.string(),
                  course_code: z.string(),
                  session_no: z.number().int().nullable().optional(),
                  date: z.string(),
                  start_time: z.string().nullable().optional(),
                  end_time: z.string().nullable().optional(),
                  title: z.string(),
                  readings: z.string().nullable().optional(),
                  status: z.enum(SESSION_STATUSES).optional(),
                  override_note: z.string().nullable().optional(),
                }),
              )
              .optional(),
            tasks: z
              .array(
                z.object({
                  id: z.string(),
                  course_code: z.string().nullable().optional(),
                  project_id: z.string().nullable().optional(),
                  title: z.string(),
                  type: z.enum(TASK_TYPES),
                  due_at: z.string().nullable().optional(),
                  weight_pct: z.number().nullable().optional(),
                  status: z.enum(TASK_STATUSES).optional(),
                  priority: z.enum(TASK_PRIORITIES).optional(),
                  notes: z.string().nullable().optional(),
                }),
              )
              .optional(),
            resources: z
              .array(
                z.object({
                  id: z.string(),
                  course_code: z.string().nullable().optional(),
                  project_id: z.string().nullable().optional(),
                  title: z.string(),
                  kind: z.enum(RESOURCE_KINDS),
                  url: z.string(),
                  last_checked_at: z.string().nullable().optional(),
                }),
              )
              .optional(),
          })
          .describe("Structured ingest payload containing courses, sessions, tasks, and/or resources."),
      },
      annotations: {
        readOnlyHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = await proposeIngest(db, args, optionsProvider());
        return toJsonResult(result);
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  // 10. review_proposal
  server.registerTool(
    "review_proposal",
    {
      title: "Approve or Reject Ingest Proposal",
      description:
        "Human-in-the-loop review gate. 'approve' atomically applies the staged proposal into core tables in a single DB transaction (protecting tasks already marked done) and marks status='applied'. 'reject' marks status='rejected' without touching core tables.",
      inputSchema: {
        proposal_id: z.string().describe("Proposal ID (e.g. 'prop_20261227_a1b2')."),
        action: reviewActionSchema.describe("Review decision: 'approve' or 'reject'."),
        note: z.string().optional().describe("Optional decision note."),
      },
      annotations: {
        readOnlyHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = await reviewProposal(db, args, optionsProvider());
        return toJsonResult(result);
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  // 11. check_drive_updates
  server.registerTool(
    "check_drive_updates",
    {
      title: "Check Google Drive Watched Folders",
      description:
        "Checks watched Google Drive folders for new files. Safe by default: dry_run defaults to true (lists new files without updating DB or sending notifications). When dry_run=false, records new resources and notifies Telegram/Discord with dedupe key drive:<file_id>.",
      inputSchema: {
        course_code: z
          .string()
          .optional()
          .describe("Optional course code filter (e.g. '261306')."),
        dry_run: z
          .boolean()
          .optional()
          .describe("When true (default), previews new files without DB writes or notifications."),
      },
      annotations: {
        readOnlyHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        const opts = optionsProvider();
        const result = await checkDriveUpdates(db, args ?? {}, {
          now: opts.now,
          env: opts.env,
          fetchFn: opts.fetchFn,
        });
        return toJsonResult(result);
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  // 12. list_tasks
  server.registerTool(
    "list_tasks",
    {
      title: "List & Search All Tasks / Reminders",
      description:
        "Lists and searches all tasks and reminders (including items without due_at). Filter by course_code, project_id, status, type, priority, keyword query, or include_done.",
      inputSchema: {
        course_code: z.string().optional().describe("Optional course code filter."),
        project_id: z.string().optional().describe("Optional project ID filter."),
        status: z.enum(TASK_STATUSES).optional().describe("Filter by exact status."),
        type: z.enum(TASK_TYPES).optional().describe("Filter by task type (including 'reminder')."),
        priority: z.enum(TASK_PRIORITIES).optional().describe("Filter by priority."),
        query: z.string().optional().describe("Case-insensitive keyword search across title, id, and notes."),
        include_done: z.boolean().optional().describe("Include completed tasks (default false unless status='done')."),
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = await queryTasks(db, args ?? {}, optionsProvider());
        return toJsonResult(result);
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  // 13. delete_task
  server.registerTool(
    "delete_task",
    {
      title: "Delete Task or Reminder",
      description: "Permanently deletes a task or reminder from StudyOS by its id.",
      inputSchema: {
        id: z.string().describe("Task or reminder ID to delete."),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = await deleteTask(db, args);
        return toJsonResult(result);
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  // 14. list_courses
  server.registerTool(
    "list_courses",
    {
      title: "List All Courses",
      description:
        "Lists all courses in StudyOS (optionally filtered by term, e.g. '2/2569') along with session counts and open task counts.",
      inputSchema: {
        term: z.string().optional().describe("Optional academic term filter (e.g. '2/2569')."),
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = await listCourses(db, args ?? {});
        return toJsonResult(result);
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  // 15. upsert_course
  server.registerTool(
    "upsert_course",
    {
      title: "Create or Update Course",
      description:
        "Creates a new course or updates an existing course by code (preserving omitted optional fields on update).",
      inputSchema: {
        code: z.string().describe("Course code (e.g. '261306')."),
        name: z.string().describe("Course name."),
        term: z.string().describe("Academic term (e.g. '2/2569')."),
        instructor: z.string().nullable().optional().describe("Instructor name."),
        instructor_email: z.string().nullable().optional().describe("Instructor email."),
        room: z.string().nullable().optional().describe("Classroom / location."),
        schedule_summary: z.string().nullable().optional().describe("Schedule summary text."),
        lms_url: z.string().nullable().optional().describe("LMS / Mango course URL."),
        drive_url: z.string().nullable().optional().describe("Google Drive folder URL."),
        mine_book_path: z.string().nullable().optional().describe("Local MINE notes path."),
      },
      annotations: {
        readOnlyHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = await upsertCourse(db, args, optionsProvider());
        return toJsonResult(result);
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  // 16. delete_course
  server.registerTool(
    "delete_course",
    {
      title: "Delete Course",
      description:
        "Deletes a course by code, removing its sessions and Drive watches while keeping linked tasks/projects/resources intact with course_code set to null.",
      inputSchema: {
        code: z.string().describe("Course code to delete."),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = await deleteCourse(db, args);
        return toJsonResult(result);
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  // 17. upsert_session
  server.registerTool(
    "upsert_session",
    {
      title: "Create or Update Class / Exam / Makeup Session",
      description:
        "Creates a new session or updates an existing session (class, makeup, exam, self_study, or no_class) including date, time, title, readings, and note. If id is omitted, defaults to '<course_code>-<date>'.",
      inputSchema: {
        id: z.string().optional().describe("Optional session ID (defaults to '<course_code>-<date>')."),
        course_code: z.string().describe("Existing course code."),
        date: z.string().describe("Session date in YYYY-MM-DD (Asia/Bangkok)."),
        title: z.string().describe("Session topic or title."),
        status: z.enum(SESSION_STATUSES).optional().describe("Session status (defaults to 'class')."),
        start_time: z.string().nullable().optional().describe("Start time in HH:MM (24-hour)."),
        end_time: z.string().nullable().optional().describe("End time in HH:MM (24-hour)."),
        session_no: z.number().int().positive().nullable().optional().describe("Optional lecture/session number."),
        readings: z.string().nullable().optional().describe("Optional readings or handouts."),
        override_note: z.string().nullable().optional().describe("Optional note or cancellation reason."),
      },
      annotations: {
        readOnlyHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = await upsertSession(db, args, optionsProvider());
        return toJsonResult(result);
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  // 18. delete_session
  server.registerTool(
    "delete_session",
    {
      title: "Delete Session",
      description:
        "Deletes a scheduled session by exact id, OR deletes all sessions matching both course_code and date (YYYY-MM-DD).",
      inputSchema: {
        id: z.string().optional().describe("Exact session ID (e.g. '261449-2026-12-28')."),
        course_code: z.string().optional().describe("Course code (used together with date if id is omitted)."),
        date: z.string().optional().describe("Date in YYYY-MM-DD (used together with course_code if id is omitted)."),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = await deleteSession(db, args);
        return toJsonResult(result);
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  // 19. upsert_project
  server.registerTool(
    "upsert_project",
    {
      title: "Create or Update Project",
      description:
        "Creates a new project or updates an existing project by id (status, repo_url, next_milestone, notes, linked course_code).",
      inputSchema: {
        id: z.string().optional().describe("Optional project slug ID (auto-generated from name if omitted)."),
        name: z.string().describe("Project name."),
        course_code: z.string().nullable().optional().describe("Optional linked course code."),
        repo_url: z.string().nullable().optional().describe("Optional Git repository URL."),
        status: z.enum(PROJECT_STATUSES).optional().describe("Project status: active | paused | done."),
        next_milestone: z.string().nullable().optional().describe("Next milestone summary."),
        notes: z.string().nullable().optional().describe("Optional project notes."),
      },
      annotations: {
        readOnlyHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = await upsertProject(db, args, optionsProvider());
        return toJsonResult(result);
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  // 20. delete_project
  server.registerTool(
    "delete_project",
    {
      title: "Delete Project",
      description:
        "Deletes a project by id while keeping linked tasks/resources intact (setting their project_id to null).",
      inputSchema: {
        id: z.string().describe("Project ID to delete."),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = await deleteProject(db, args);
        return toJsonResult(result);
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  // 21. manage_resources
  server.registerTool(
    "manage_resources",
    {
      title: "List, Organize (Google Drive), Create/Update, or Delete Course Resources",
      description:
        "Manages study links, Google Drive course files, and AI-organized metadata (category, subfolder, summary, tags, mime_type, file_size, drive_file_id, modified_at). Use action='bulk_organize' when Gemini reads a course's Google Drive folder and wants to catalog & organize all files at once (idempotent by drive_file_id, auto-posts summary to Gemini Feed). Also supports action='list', 'upsert', or 'delete'.",
      inputSchema: {
        action: z
          .enum(["list", "upsert", "delete", "bulk_organize"])
          .describe(
            "Operation: 'bulk_organize' to sync & categorize many Google Drive files for a course at once; 'list', 'upsert', or 'delete' for single items.",
          ),
        id: z.string().optional().describe("Resource ID (required for delete; optional for upsert)."),
        course_code: z.string().nullable().optional().describe("Course code (required for bulk_organize; optional filter/link for list/upsert)."),
        project_id: z.string().nullable().optional().describe("Project ID filter (list) or link (upsert)."),
        title: z.string().optional().describe("Resource title (required for upsert)."),
        kind: z.enum(RESOURCE_KINDS).optional().describe("Resource kind (required for upsert; optional filter for list)."),
        category: z
          .enum(RESOURCE_CATEGORIES)
          .optional()
          .describe(
            "AI-organized category: syllabus | lecture_slides | handout | homework | exam_prep | recording | notes | folder | project | other.",
          ),
        url: z.string().optional().describe("Resource URL or path (required for upsert)."),
        subfolder: z.string().nullable().optional().describe("Google Drive subfolder path or section label."),
        summary: z.string().nullable().optional().describe("Short AI summary of the file content in Thai or English."),
        tags: z.array(z.string()).optional().describe("Searchable topic/exam tags e.g. ['Midterm', 'Week 10']."),
        mime_type: z.string().nullable().optional().describe("MIME type from Google Drive."),
        file_size: z.number().int().nullable().optional().describe("File size in bytes from Google Drive."),
        drive_file_id: z.string().nullable().optional().describe("Google Drive file ID for deduplicated upsert."),
        modified_at: z.string().nullable().optional().describe("ISO timestamp when file was modified in Drive."),
        organized_by: z.enum(RESOURCE_ORGANIZERS).optional().describe("Organizer source (default 'gemini_mcp' for bulk_organize)."),
        files: z
          .array(
            z.object({
              id: z.string().optional(),
              drive_file_id: z.string().nullable().optional(),
              title: z.string(),
              url: z.string(),
              kind: z.enum(RESOURCE_KINDS).optional(),
              category: z.enum(RESOURCE_CATEGORIES).optional(),
              subfolder: z.string().nullable().optional(),
              summary: z.string().nullable().optional(),
              tags: z.array(z.string()).optional(),
              mime_type: z.string().nullable().optional(),
              file_size: z.number().int().nullable().optional(),
              modified_at: z.string().nullable().optional(),
            }),
          )
          .optional()
          .describe("Array of organized Google Drive files (required when action='bulk_organize')."),
        replace_drive_catalog: z
          .boolean()
          .optional()
          .describe("When true in bulk_organize, prunes old drive_file_id entries no longer in the Drive folder while keeping manual links."),
        notify_feed: z
          .boolean()
          .optional()
          .describe("When true (default) in bulk_organize, posts a summary card to StudyOS Gemini Feed."),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = await manageResources(db, args, optionsProvider());
        return toJsonResult(result);
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  // 22. manage_drive_watches
  server.registerTool(
    "manage_drive_watches",
    {
      title: "List, Add/Update, or Delete Watched Google Drive Folders",
      description:
        "Manages Google Drive folders monitored by Drive Watcher. Supports action='list', 'upsert', or 'delete'.",
      inputSchema: {
        action: z.enum(["list", "upsert", "delete"]).describe("Operation to perform."),
        id: z.string().optional().describe("Watch entry ID (required for delete; optional for upsert)."),
        course_code: z.string().optional().describe("Course code (required for upsert; optional filter for list)."),
        folder_id: z.string().optional().describe("Google Drive folder ID (required for upsert)."),
        label: z.string().optional().describe("Human-readable label (required for upsert)."),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = await manageDriveWatches(db, args);
        return toJsonResult(result);
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  // 23. list_proposals
  server.registerTool(
    "list_proposals",
    {
      title: "List Ingest Proposals",
      description:
        "Lists staged syllabus/schedule ingest proposals (pending, applied, or rejected) with their diff summaries so you can inspect or review them via review_proposal.",
      inputSchema: {
        status: z
          .enum(["pending", "approved", "rejected", "applied"])
          .optional()
          .describe("Optional status filter."),
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe("Maximum number of proposals to return (default 20)."),
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = await listProposalsSummary(db, args ?? {});
        return toJsonResult(result);
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  // 24. send_notification
  server.registerTool(
    "send_notification",
    {
      title: "Send Immediate Custom Reminder / Alert",
      description:
        "Immediately posts a reminder or alert to the StudyOS Dashboard left-sidebar Gemini Agent Feed (and also dispatches to configured Telegram/Discord webhooks). Use channel='agent' to post directly to the StudyOS sidebar without external webhooks, or channel='all' (default) for both. For future scheduled reminders, also create a task with type='reminder' and due_at via upsert_task.",
      inputSchema: {
        title: z.string().optional().describe("Optional short headline."),
        message: z.string().describe("Notification body text."),
        channel: z
          .enum(["all", "telegram", "discord", "agent"])
          .optional()
          .describe("Target channel(s): 'all' (default, dashboard + webhooks), 'agent' (StudyOS sidebar only), 'telegram', or 'discord'."),
        dry_run: z
          .boolean()
          .optional()
          .describe("When true, previews message without sending HTTP requests (default false)."),
        references: z
          .array(
            z.object({
              title: z.string().describe("File or document name being cited (e.g. '261449 Syllabus 2/2569 PDF')."),
              url: z.string().optional().describe("Optional URL or local path of the cited file."),
              kind: z.string().optional().describe("Optional kind: syllabus, handout, drive_folder, repo, mine_note, pdf, pptx, docx, xlsx."),
              note: z.string().optional().describe("Optional short citation note (e.g. 'อ้างอิงหน้า 3 · ตารางสอบ')."),
            }),
          )
          .max(10)
          .optional()
          .describe("Optional list of source files/documents cited by this alert so they render as clickable attachments in the StudyOS Message Reader."),
      },
      annotations: {
        readOnlyHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        const opts = optionsProvider();
        const result = await sendCustomNotification(db, args, {
          now: opts.now,
          env: opts.env,
          fetchFn: opts.fetchFn,
        });
        return toJsonResult(result);
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  return server;
}
