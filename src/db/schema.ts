import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

export const SESSION_STATUSES = [
  "class",
  "no_class",
  "self_study",
  "exam",
  "makeup",
] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export const TASK_TYPES = [
  "assignment",
  "homework",
  "quiz",
  "exam",
  "project",
  "reading",
  "reminder",
] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export const TASK_STATUSES = ["todo", "in_progress", "done", "blocked"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ["low", "medium", "high", "critical"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const SPACE_KINDS = ["course", "work", "project", "personal"] as const;
export type SpaceKind = (typeof SPACE_KINDS)[number];

export const PROJECT_STATUSES = ["active", "paused", "done"] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const RESOURCE_KINDS = [
  "syllabus",
  "handout",
  "drive_folder",
  "repo",
  "mine_note",
] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];

export const RESOURCE_CATEGORIES = [
  "syllabus",
  "lecture_slides",
  "handout",
  "homework",
  "exam_prep",
  "recording",
  "notes",
  "folder",
  "project",
  "other",
] as const;
export type ResourceCategory = (typeof RESOURCE_CATEGORIES)[number];

export const RESOURCE_ORGANIZERS = [
  "manual",
  "gemini_mcp",
  "drive_sync",
] as const;
export type ResourceOrganizer = (typeof RESOURCE_ORGANIZERS)[number];

export const SYNC_ENTITY_TYPES = ["session", "task"] as const;
export type SyncEntityType = (typeof SYNC_ENTITY_TYPES)[number];

export const NOTIFICATION_CHANNELS = ["telegram", "discord", "agent"] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const AGENT_FEED_SOURCES = ["mcp", "drive", "cron", "proposal"] as const;
export type AgentFeedSource = (typeof AGENT_FEED_SOURCES)[number];

export const WORKSPACE_MODES = ["personal", "team", "organization"] as const;
export type WorkspaceMode = (typeof WORKSPACE_MODES)[number];

export const WORKSPACE_MEMBER_ROLES = [
  "owner",
  "admin",
  "editor",
  "viewer",
] as const;
export type WorkspaceMemberRole = (typeof WORKSPACE_MEMBER_ROLES)[number];

export const WORKSPACE_AVATAR_COLORS = [
  "neutral",
  "blue",
  "lime",
  "pink",
] as const;
export type WorkspaceAvatarColor = (typeof WORKSPACE_AVATAR_COLORS)[number];

export const AGENT_SCHEDULE_MODES = [
  "manual",
  "morning_digest",
  "deadline_watch",
  "drive_watch",
] as const;
export type AgentScheduleMode = (typeof AGENT_SCHEDULE_MODES)[number];

export const INGEST_SOURCE_KINDS = [
  "syllabus_pdf",
  "syllabus_image",
  "text",
  "drive_watch",
] as const;
export type IngestSourceKind = (typeof INGEST_SOURCE_KINDS)[number];

export const PROPOSAL_STATUSES = [
  "pending",
  "approved",
  "rejected",
  "applied",
] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

export const USER_ROLES = ["owner", "user"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull().unique(),
    name: text("name").notNull(),
    avatar_url: text("avatar_url"),
    role: text("role", { enum: USER_ROLES }).notNull().default("user"),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [index("idx_users_email").on(table.email)],
);

export const courses = sqliteTable(
  "courses",
  {
    code: text("code").primaryKey(),
    owner_id: text("owner_id").notNull().default("owner"),
    name: text("name").notNull(),
    term: text("term").notNull(),
    space_kind: text("space_kind", { enum: SPACE_KINDS })
      .notNull()
      .default("course"),
    group_name: text("group_name"),
    pinned: integer("pinned").notNull().default(0),
    archived: integer("archived").notNull().default(0),
    instructor: text("instructor"),
    instructor_email: text("instructor_email"),
    room: text("room"),
    schedule_summary: text("schedule_summary"),
    lms_url: text("lms_url"),
    drive_url: text("drive_url"),
    mine_book_path: text("mine_book_path"),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_courses_owner").on(table.owner_id),
    index("idx_courses_owner_archive").on(
      table.owner_id,
      table.archived,
      table.pinned,
      table.code,
    ),
  ],
);

export const projects = sqliteTable(
  "projects",
  {
    id: text("id").primaryKey(),
    owner_id: text("owner_id").notNull().default("owner"),
    name: text("name").notNull(),
    course_code: text("course_code").references(() => courses.code, {
      onDelete: "set null",
    }),
    repo_url: text("repo_url"),
    status: text("status", { enum: PROJECT_STATUSES }).notNull().default("active"),
    next_milestone: text("next_milestone"),
    notes: text("notes"),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_projects_status").on(table.status),
    index("idx_projects_owner").on(table.owner_id),
  ],
);

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    owner_id: text("owner_id").notNull().default("owner"),
    course_code: text("course_code")
      .notNull()
      .references(() => courses.code, { onDelete: "cascade" }),
    session_no: integer("session_no"),
    date: text("date").notNull(),
    start_time: text("start_time"),
    end_time: text("end_time"),
    title: text("title").notNull(),
    readings: text("readings"),
    status: text("status", { enum: SESSION_STATUSES }).notNull(),
    override_note: text("override_note"),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_sessions_date").on(table.date),
    index("idx_sessions_course_date").on(table.course_code, table.date),
    index("idx_sessions_owner_date").on(table.owner_id, table.date),
  ],
);

export const tasks = sqliteTable(
  "tasks",
  {
    id: text("id").primaryKey(),
    owner_id: text("owner_id").notNull().default("owner"),
    course_code: text("course_code").references(() => courses.code, {
      onDelete: "set null",
    }),
    project_id: text("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    type: text("type", { enum: TASK_TYPES }).notNull(),
    due_at: text("due_at"),
    weight_pct: real("weight_pct"),
    status: text("status", { enum: TASK_STATUSES }).notNull().default("todo"),
    priority: text("priority", { enum: TASK_PRIORITIES }).notNull().default("medium"),
    notes: text("notes"),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_tasks_due_at").on(table.due_at),
    index("idx_tasks_course_code").on(table.course_code),
    index("idx_tasks_project_id").on(table.project_id),
    index("idx_tasks_status").on(table.status),
    index("idx_tasks_owner_due").on(table.owner_id, table.due_at),
  ],
);

export const resources = sqliteTable(
  "resources",
  {
    id: text("id").primaryKey(),
    owner_id: text("owner_id").notNull().default("owner"),
    course_code: text("course_code").references(() => courses.code, {
      onDelete: "set null",
    }),
    project_id: text("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    kind: text("kind", { enum: RESOURCE_KINDS }).notNull(),
    url: text("url").notNull(),
    last_checked_at: text("last_checked_at"),
    category: text("category", { enum: RESOURCE_CATEGORIES })
      .notNull()
      .default("handout"),
    subfolder: text("subfolder"),
    summary: text("summary"),
    tags_json: text("tags_json").notNull().default("[]"),
    mime_type: text("mime_type"),
    file_size: integer("file_size"),
    drive_file_id: text("drive_file_id"),
    modified_at: text("modified_at"),
    organized_by: text("organized_by", { enum: RESOURCE_ORGANIZERS })
      .notNull()
      .default("manual"),
  },
  (table) => [
    index("idx_resources_course_code").on(table.course_code),
    index("idx_resources_project_id").on(table.project_id),
    index("idx_resources_drive_file_id").on(table.drive_file_id),
    index("idx_resources_category").on(table.course_code, table.category),
    index("idx_resources_owner_course").on(table.owner_id, table.course_code),
  ],
);

export const calendarSyncMap = sqliteTable(
  "calendar_sync_map",
  {
    entity_type: text("entity_type", { enum: SYNC_ENTITY_TYPES }).notNull(),
    entity_id: text("entity_id").notNull(),
    calendar_id: text("calendar_id").notNull(),
    calendar_event_id: text("calendar_event_id").notNull(),
    payload_hash: text("payload_hash").notNull(),
    synced_at: text("synced_at").notNull(),
  },
  (table) => [
    primaryKey({
      name: "pk_calendar_sync_map",
      columns: [table.entity_type, table.entity_id, table.calendar_id],
    }),
    index("idx_calendar_sync_map_calendar").on(table.calendar_id),
  ],
);

export const notificationLogs = sqliteTable(
  "notification_logs",
  {
    dedupe_key: text("dedupe_key").notNull(),
    channel: text("channel", { enum: NOTIFICATION_CHANNELS }).notNull(),
    owner_id: text("owner_id").notNull().default("owner"),
    sent_at: text("sent_at").notNull(),
    summary: text("summary").notNull(),
  },
  (table) => [
    primaryKey({
      name: "pk_notification_logs",
      columns: [table.dedupe_key, table.channel],
    }),
    index("idx_notification_logs_sent_at").on(table.sent_at),
    index("idx_notification_logs_owner_sent").on(table.owner_id, table.sent_at),
  ],
);

export const ingestProposals = sqliteTable(
  "ingest_proposals",
  {
    id: text("id").primaryKey(),
    owner_id: text("owner_id").notNull().default("owner"),
    source_kind: text("source_kind", { enum: INGEST_SOURCE_KINDS }).notNull(),
    source_ref: text("source_ref").notNull(),
    course_code: text("course_code"),
    payload_json: text("payload_json").notNull(),
    diff_summary_json: text("diff_summary_json").notNull(),
    status: text("status", { enum: PROPOSAL_STATUSES }).notNull().default("pending"),
    created_at: text("created_at").notNull(),
    decided_at: text("decided_at"),
    decision_note: text("decision_note"),
  },
  (table) => [
    index("idx_ingest_proposals_status").on(table.status),
    index("idx_ingest_proposals_created_at").on(table.created_at),
    index("idx_ingest_proposals_owner_status").on(table.owner_id, table.status),
  ],
);

export const driveWatchedFolders = sqliteTable(
  "drive_watched_folders",
  {
    id: text("id").primaryKey(),
    owner_id: text("owner_id").notNull().default("owner"),
    course_code: text("course_code")
      .notNull()
      .references(() => courses.code, { onDelete: "cascade" }),
    folder_id: text("folder_id").notNull(),
    label: text("label").notNull(),
    known_file_ids_json: text("known_file_ids_json").notNull().default("[]"),
    last_checked_at: text("last_checked_at"),
  },
  (table) => [
    index("idx_drive_watched_folders_course").on(table.course_code),
    index("idx_drive_watched_folders_owner").on(table.owner_id, table.course_code),
  ],
);

export const oauthClients = sqliteTable("oauth_clients", {
  client_id: text("client_id").primaryKey(),
  client_name: text("client_name").notNull(),
  redirect_uris_json: text("redirect_uris_json").notNull(),
  token_endpoint_auth_method: text("token_endpoint_auth_method").notNull(),
  client_secret_hash: text("client_secret_hash"),
  created_at: text("created_at").notNull(),
});

export const pushSubscriptions = sqliteTable(
  "push_subscriptions",
  {
    endpoint: text("endpoint").primaryKey(),
    owner_id: text("owner_id").notNull().default("owner"),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    user_agent: text("user_agent"),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_push_subscriptions_updated_at").on(table.updated_at),
    index("idx_push_subscriptions_owner").on(table.owner_id),
  ],
);

export const agentFeedItems = sqliteTable(
  "agent_feed_items",
  {
    id: text("id").primaryKey(),
    owner_id: text("owner_id").notNull().default("owner"),
    source: text("source", { enum: AGENT_FEED_SOURCES }).notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    full_body: text("full_body").notNull(),
    meta: text("meta"),
    course_code: text("course_code"),
    dedupe_key: text("dedupe_key"),
    read_at: text("read_at"),
    starred: integer("starred").notNull().default(0),
    archived: integer("archived").notNull().default(0),
    jump_date: text("jump_date"),
    target_tab: text("target_tab"),
    created_at: text("created_at").notNull(),
  },
  (table) => [
    index("idx_agent_feed_active_created").on(table.archived, table.created_at),
    index("idx_agent_feed_unread").on(table.archived, table.read_at),
    index("idx_agent_feed_dedupe").on(table.dedupe_key),
    index("idx_agent_feed_owner_active").on(
      table.owner_id,
      table.archived,
      table.created_at,
    ),
  ],
);

export const workspaceProfiles = sqliteTable(
  "workspace_profiles",
  {
    id: text("id").primaryKey(),
    owner_id: text("owner_id").notNull().default("owner"),
    display_name: text("display_name").notNull(),
    email: text("email"),
    role_title: text("role_title"),
    workspace_name: text("workspace_name").notNull(),
    workspace_mode: text("workspace_mode", { enum: WORKSPACE_MODES })
      .notNull()
      .default("personal"),
    avatar_color: text("avatar_color", { enum: WORKSPACE_AVATAR_COLORS })
      .notNull()
      .default("blue"),
    avatar_url: text("avatar_url"),
    share_code: text("share_code").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [index("idx_workspace_profiles_owner").on(table.owner_id)],
);

export const workspaceMembers = sqliteTable(
  "workspace_members",
  {
    id: text("id").primaryKey(),
    owner_id: text("owner_id").notNull().default("owner"),
    name: text("name").notNull(),
    email: text("email"),
    role: text("role", { enum: WORKSPACE_MEMBER_ROLES })
      .notNull()
      .default("editor"),
    department: text("department"),
    avatar_color: text("avatar_color", { enum: WORKSPACE_AVATAR_COLORS })
      .notNull()
      .default("blue"),
    status: text("status").notNull().default("active"),
    created_at: text("created_at").notNull(),
  },
  (table) => [
    index("idx_workspace_members_role").on(table.role, table.created_at),
    index("idx_workspace_members_owner").on(table.owner_id),
  ],
);

export const studyAgents = sqliteTable(
  "study_agents",
  {
    id: text("id").primaryKey(),
    owner_id: text("owner_id").notNull().default("owner"),
    name: text("name").notNull(),
    short_name: text("short_name").notNull(),
    source_key: text("source_key", { enum: AGENT_FEED_SOURCES })
      .notNull()
      .default("mcp"),
    scope: text("scope", { enum: WORKSPACE_MODES })
      .notNull()
      .default("personal"),
    role_description: text("role_description").notNull().default(""),
    system_prompt: text("system_prompt").notNull().default(""),
    model: text("model").notNull().default("gemini-2.5-pro"),
    tools_json: text("tools_json").notNull().default("[]"),
    schedule_mode: text("schedule_mode", { enum: AGENT_SCHEDULE_MODES })
      .notNull()
      .default("manual"),
    avatar_config_json: text("avatar_config_json").notNull().default("{}"),
    enabled: integer("enabled").notNull().default(1),
    is_builtin: integer("is_builtin").notNull().default(0),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_study_agents_enabled_scope").on(
      table.enabled,
      table.scope,
      table.created_at,
    ),
    index("idx_study_agents_owner").on(table.owner_id, table.enabled),
  ],
);

export const courseShares = sqliteTable(
  "course_shares",
  {
    course_code: text("course_code")
      .primaryKey()
      .references(() => courses.code, { onDelete: "cascade" }),
    owner_id: text("owner_id").notNull().default("owner"),
    share_token: text("share_token").notNull().unique(),
    enabled: integer("enabled").notNull().default(1),
    show_resources: integer("show_resources").notNull().default(1),
    show_sessions: integer("show_sessions").notNull().default(1),
    show_tasks: integer("show_tasks").notNull().default(1),
    custom_note: text("custom_note"),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_course_shares_token").on(table.share_token),
    index("idx_course_shares_owner").on(table.owner_id),
  ],
);

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;

export type CourseRow = typeof courses.$inferSelect;
export type NewCourseRow = typeof courses.$inferInsert;

export type ProjectRow = typeof projects.$inferSelect;
export type NewProjectRow = typeof projects.$inferInsert;

export type SessionRow = typeof sessions.$inferSelect;
export type NewSessionRow = typeof sessions.$inferInsert;

export type TaskRow = typeof tasks.$inferSelect;
export type NewTaskRow = typeof tasks.$inferInsert;

export type ResourceRow = typeof resources.$inferSelect;
export type NewResourceRow = typeof resources.$inferInsert;

export type CalendarSyncMapRow = typeof calendarSyncMap.$inferSelect;
export type NewCalendarSyncMapRow = typeof calendarSyncMap.$inferInsert;

export type NotificationLogRow = typeof notificationLogs.$inferSelect;
export type NewNotificationLogRow = typeof notificationLogs.$inferInsert;

export type IngestProposalRow = typeof ingestProposals.$inferSelect;
export type NewIngestProposalRow = typeof ingestProposals.$inferInsert;

export type DriveWatchedFolderRow = typeof driveWatchedFolders.$inferSelect;
export type NewDriveWatchedFolderRow = typeof driveWatchedFolders.$inferInsert;

export type OAuthClientRow = typeof oauthClients.$inferSelect;
export type NewOAuthClientRow = typeof oauthClients.$inferInsert;

export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect;
export type NewPushSubscriptionRow = typeof pushSubscriptions.$inferInsert;

export type AgentFeedItemRow = typeof agentFeedItems.$inferSelect;
export type NewAgentFeedItemRow = typeof agentFeedItems.$inferInsert;

export type WorkspaceProfileRow = typeof workspaceProfiles.$inferSelect;
export type WorkspaceMemberRow = typeof workspaceMembers.$inferSelect;
export type StudyAgentRow = typeof studyAgents.$inferSelect;
export type CourseShareRow = typeof courseShares.$inferSelect;
