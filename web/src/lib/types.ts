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
export type ResourceKind =
  | "syllabus"
  | "handout"
  | "slides"
  | "repo"
  | "drive"
  | "lms"
  | "note";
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
  instructor: string | null;
  instructor_email: string | null;
  room: string | null;
  schedule_summary: string | null;
  lms_url: string | null;
  drive_url: string | null;
  mine_book_path: string | null;
  updated_at: string;
  sessions_count: number;
  open_tasks_count: number;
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

export interface AuthStatusResponse {
  authenticated: boolean;
  today: string;
  timezone: string;
}

export interface OverviewResponse {
  timezone: string;
  as_of: string;
  today: string;
  week: BangkokWeekRange;
  agenda: AgendaResult;
  courses: CourseListItem[];
  exams: TaskOverviewItem[];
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

export interface CoursesResponse {
  timezone: string;
  as_of: string;
  today: string;
  courses: CourseListItem[];
  projects: ProjectWithOpenTasks[];
  resources: ResourceRow[];
  drive_watches: DriveWatchedFolderRow[];
}

export interface ProposalsResponse {
  timezone: string;
  as_of: string;
  today: string;
  count: number;
  pending_count: number;
  proposals: ProposalSummaryItem[];
}

export type DashboardTab = "overview" | "tasks" | "courses" | "proposals";
