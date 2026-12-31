export type SessionStatus = "class" | "no_class" | "self_study" | "exam" | "makeup";
export type TaskType =
  | "assignment"
  | "homework"
  | "quiz"
  | "exam"
  | "project"
  | "reading"
  | "reminder";
export type TaskStatus = "todo" | "in_progress" | "done";
export type TaskPriority = "low" | "medium" | "high" | "critical";
export type ProjectStatus = "active" | "paused" | "done";
export type SpaceKind = "course" | "work" | "project" | "personal";
export type ResourceKind =
  | "syllabus"
  | "handout"
  | "drive_folder"
  | "repo"
  | "mine_note";

export type ResourceCategory =
  | "syllabus"
  | "lecture_slides"
  | "handout"
  | "homework"
  | "exam_prep"
  | "recording"
  | "notes"
  | "folder"
  | "project"
  | "other";

export type ResourceOrganizer = "manual" | "gemini_mcp" | "drive_sync";
export type ProposalStatus = "pending" | "applied" | "rejected";

export interface BangkokWeekRange {
  anchor: string;
  monday: string;
  sunday: string;
  prev_week: string;
  next_week: string;
  days: string[];
}

export interface AgendaSessionItem {
  id: string;
  course_code: string;
  course_name: string | null;
  room: string | null;
  session_no: number | null;
  date: string;
  start_time: string | null;
  end_time: string | null;
  title: string;
  readings: string | null;
  status: SessionStatus;
  has_class: boolean;
  override_note: string | null;
}

export interface AgendaTaskItem {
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
  days_remaining: number;
  is_overdue: boolean;
}

export interface AgendaResult {
  timezone: string;
  as_of: string;
  range: { from: string; to: string };
  has_class: boolean;
  summary: {
    class_count: number;
    non_class_count: number;
    tasks_due_count: number;
  };
  classes: AgendaSessionItem[];
  non_class_sessions: AgendaSessionItem[];
  tasks_due: AgendaTaskItem[];
}

export interface DashboardCalendarSession {
  id: string;
  course_code: string;
  title: string;
  status: SessionStatus;
  start_time: string | null;
  end_time: string | null;
  room: string | null;
  override_note: string | null;
}

export interface DashboardCalendarTask {
  id: string;
  course_code: string | null;
  title: string;
  type: TaskType;
  status: TaskStatus;
  due_time: string;
  weight_pct: number | null;
  is_overdue: boolean;
}

export interface DashboardCalendarDay {
  sessions: DashboardCalendarSession[];
  tasks: DashboardCalendarTask[];
}

export interface DashboardNextSession {
  id: string;
  course_code: string;
  course_name: string;
  room: string | null;
  date: string;
  start_time: string | null;
  end_time: string | null;
  title: string;
  status: SessionStatus;
  is_today: boolean;
}

export interface TaskOverviewItem {
  id: string;
  course_code: string | null;
  project_id: string | null;
  title: string;
  type: TaskType;
  due_at: string | null;
  weight_pct: number | null;
  status: TaskStatus;
  priority: TaskPriority;
  notes: string | null;
  updated_at: string;
  days_remaining: number | null;
  ms_remaining: number | null;
  is_overdue: boolean;
}

export interface CourseListItem {
  code: string;
  name: string;
  term: string;
  space_kind?: SpaceKind;
  group_name?: string | null;
  pinned?: number;
  archived?: number;
  instructor: string | null;
  instructor_email: string | null;
  room: string | null;
  schedule_summary: string | null;
  lms_url: string | null;
  drive_url: string | null;
  mine_book_path: string | null;
  updated_at: string;
  sessions_count?: number;
  total_sessions?: number;
  remaining_sessions?: number;
  open_tasks_count: number;
  done_tasks_count?: number;
  total_tasks_count?: number;
  completion_pct?: number;
}

export interface ProjectWithOpenTasks {
  id: string;
  name: string;
  course_code: string | null;
  repo_url: string | null;
  status: ProjectStatus;
  next_milestone: string | null;
  notes: string | null;
  updated_at: string;
  open_tasks_count: number;
}

export interface ResourceRow {
  id: string;
  course_code: string | null;
  project_id: string | null;
  title: string;
  kind: ResourceKind;
  url: string;
  last_checked_at: string | null;
  category?: ResourceCategory;
  subfolder?: string | null;
  summary?: string | null;
  tags_json?: string;
  mime_type?: string | null;
  file_size?: number | null;
  drive_file_id?: string | null;
  modified_at?: string | null;
  organized_by?: ResourceOrganizer;
}

export interface ResourcePreviewFolderItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  webViewLink: string;
  size: number | null;
}

export interface ResourcePreviewResponse {
  id: string;
  title: string;
  mode:
    | "markdown"
    | "text"
    | "video"
    | "image"
    | "pdf"
    | "docx"
    | "embed"
    | "folder"
    | "external";
  file_id: string | null;
  url: string;
  mime_type: string | null;
  content?: string;
  truncated?: boolean;
  byte_length?: number;
  media_url?: string;
  embed_url?: string;
  items?: ResourcePreviewFolderItem[];
  summary?: string | null;
}

export interface DriveWatchedFolderRow {
  id: string;
  course_code: string;
  folder_id: string;
  label: string;
  known_file_ids_json: string;
  last_checked_at: string | null;
}

export interface DiffFieldChange {
  field: string;
  before: string | number | null;
  after: string | number | null;
}

export interface DiffEntry {
  entity_type: "course" | "session" | "task" | "resource";
  entity_id: string;
  label: string;
  operation: "create" | "update" | "unchanged";
  changes: DiffFieldChange[];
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

export interface ProposalSummaryItem {
  id: string;
  source_kind: string;
  source_ref: string;
  course_code: string | null;
  status: ProposalStatus;
  created_at: string;
  decided_at: string | null;
  decision_note: string | null;
  diff_summary: IngestDiffReport | null;
}

export interface AuthUser {
  id: string;
  role: "owner" | "user";
  email: string | null;
  name: string | null;
  avatar_url: string | null;
  auth_method: "google" | "token" | "bearer";
}

export interface AuthStatusResponse {
  authenticated: boolean;
  user?: AuthUser | null;
  today: string;
  timezone: string;
  google_login_enabled?: boolean;
}

export interface DashboardSyncTelemetry {
  calendar_synced_count: number;
  last_calendar_sync_at: string | null;
  drive_watch_count: number;
  last_drive_check_at: string | null;
  notifications_sent_count: number;
  last_notification_at: string | null;
}

export type AgentAlertSource = "mcp" | "drive" | "cron" | "proposal";

export interface AgentFeedItem {
  id: string;
  source: AgentAlertSource;
  title: string;
  body: string;
  full_body: string;
  meta: Record<string, unknown> | null;
  course_code: string | null;
  dedupe_key: string | null;
  read: boolean;
  read_at: string | null;
  starred: boolean;
  archived: boolean;
  jump_date: string | null;
  target_tab: DashboardTab | null;
  created_at: string;
}

export interface AgentFeedResponse {
  timezone: string;
  as_of: string;
  items: AgentFeedItem[];
  unreadCount: number;
  total: number;
}

export interface AgentAlertItem {
  id: string;
  kind: "gemini" | "reminder" | "proposal" | "urgent" | "system";
  source: AgentAlertSource;
  title: string;
  body: string;
  timestamp: string | null;
  course_code: string | null;
  action_type: "dismiss" | "toggle_task" | "open_proposals" | "jump_date" | "none";
  action_id: string | null;
  jump_date: string | null;
  severity: "accent" | "warning" | "danger" | "info";
}

export interface OverviewResponse {
  timezone: string;
  as_of: string;
  today: string;
  now_time: string;
  week: BangkokWeekRange;
  agenda: AgendaResult;
  calendar_days: Record<string, DashboardCalendarDay>;
  next_session: DashboardNextSession | null;
  courses: CourseListItem[];
  projects: ProjectWithOpenTasks[];
  all_tasks: TaskOverviewItem[];
  exams: TaskOverviewItem[];
  upcoming_exams: TaskOverviewItem[];
  task_stats: {
    total: number;
    open: number;
    done: number;
    overdue: number;
    urgent: number;
    completion_pct: number;
  };
  sync_telemetry: DashboardSyncTelemetry;
  agent_alerts: AgentAlertItem[];
  kpi: {
    week_class_count: number;
    week_non_class_count: number;
    urgent_tasks_count: number;
    open_tasks_count: number;
    done_tasks_count: number;
    pending_proposals_count: number;
    nearest_exam: TaskOverviewItem | null;
  };
}

export interface TasksResponse {
  timezone: string;
  as_of: string;
  today: string;
  count: number;
  tasks: TaskOverviewItem[];
  courses: CourseListItem[];
  projects: ProjectWithOpenTasks[];
}

export interface CourseSessionRow {
  id: string;
  course_code: string;
  session_no: number | null;
  date: string;
  start_time: string | null;
  end_time: string | null;
  title: string;
  readings: string | null;
  status: SessionStatus;
  override_note: string | null;
}

export interface CourseShareDto {
  course_code: string;
  share_token: string;
  enabled: boolean;
  show_resources: boolean;
  show_sessions: boolean;
  show_tasks: boolean;
  custom_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface PublicSharedCourseResponse {
  timezone: string;
  as_of: string;
  today: string;
  workspace_name: string;
  owner_display_name: string;
  share: {
    share_token: string;
    show_resources: boolean;
    show_sessions: boolean;
    show_tasks: boolean;
    custom_note: string | null;
    updated_at: string;
  };
  course: CourseListItem;
  resources: ResourceRow[];
  sessions: CourseSessionRow[];
  tasks: TaskOverviewItem[];
}

export interface CoursesResponse {
  timezone: string;
  as_of: string;
  today: string;
  courses: CourseListItem[];
  projects: ProjectWithOpenTasks[];
  resources: ResourceRow[];
  drive_watches: DriveWatchedFolderRow[];
  sessions?: CourseSessionRow[];
  tasks?: TaskOverviewItem[];
  course_shares?: CourseShareDto[];
}

export interface ProposalsResponse {
  timezone: string;
  as_of: string;
  today: string;
  count: number;
  pending_count: number;
  proposals: ProposalSummaryItem[];
}

export type DashboardTab =
  | "overview"
  | "tasks"
  | "courses"
  | "proposals"
  | "settings";

export type WorkspaceMode = "personal" | "team" | "organization";
export type WorkspaceMemberRole = "owner" | "admin" | "editor" | "viewer";
export type WorkspaceAvatarColor = "neutral" | "blue" | "lime" | "pink";
export type AgentScheduleMode =
  | "manual"
  | "morning_digest"
  | "deadline_watch"
  | "drive_watch";

export interface WorkspaceProfile {
  id: string;
  display_name: string;
  email: string | null;
  role_title: string | null;
  workspace_name: string;
  workspace_mode: WorkspaceMode;
  avatar_color: WorkspaceAvatarColor;
  avatar_url: string | null;
  share_code: string;
  updated_at: string;
}

export interface WorkspaceMember {
  id: string;
  name: string;
  email: string | null;
  role: WorkspaceMemberRole;
  department: string | null;
  avatar_color: WorkspaceAvatarColor;
  status: string;
  created_at: string;
}

export interface StudyAgent {
  id: string;
  name: string;
  short_name: string;
  source_key: AgentAlertSource;
  scope: WorkspaceMode;
  role_description: string;
  system_prompt: string;
  model: string;
  tools: string[];
  schedule_mode: AgentScheduleMode;
  avatar_config: Record<string, unknown>;
  enabled: boolean;
  is_builtin: boolean;
  created_at: string;
  updated_at: string;
}

export interface WorkspaceSnapshot {
  profile: WorkspaceProfile;
  members: WorkspaceMember[];
  agents: StudyAgent[];
}
