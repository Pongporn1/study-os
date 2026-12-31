import { and, asc, desc, eq } from "drizzle-orm";
import type { StudyOsDb } from "../db/client.js";
import {
  calendarSyncMap,
  courses,
  driveWatchedFolders,
  ingestProposals,
  notificationLogs,
  resources,
  sessions,
  type CourseRow,
  type DriveWatchedFolderRow,
  type SessionRow,
  type SessionStatus,
} from "../db/schema.js";
import {
  getAgenda,
  type AgendaResult,
  type CoreOptions,
} from "./agenda.js";
import { listProjects, type ProjectWithOpenTasks } from "./projects.js";
import { listAllTasks, type TaskOverviewItem } from "./tasks.js";
import {
  isPrimaryOwner,
  resolveOwnerId,
  toExternalCourseCode,
} from "./tenant.js";
import {
  currentBangkokTimeHHMM,
  extractBangkokDate,
  getBangkokWeekRange,
  todayBangkokDate,
  type BangkokWeekRange,
} from "./time.js";

const URGENT_WINDOW_MS = 72 * 60 * 60 * 1000;
const REAL_SESSION_STATUSES = new Set<SessionStatus>([
  "class",
  "exam",
  "makeup",
]);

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
  type: TaskOverviewItem["type"];
  status: TaskOverviewItem["status"];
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

export interface DashboardCourseItem extends CourseRow {
  total_sessions: number;
  remaining_sessions: number;
  open_tasks_count: number;
  done_tasks_count: number;
  total_tasks_count: number;
  completion_pct: number;
  next_session: SessionRow | null;
  next_deadline: TaskOverviewItem | null;
}

export interface DashboardSyncTelemetry {
  calendar_synced_count: number;
  last_calendar_sync_at: string | null;
  drive_watch_count: number;
  last_drive_check_at: string | null;
  notifications_sent_count: number;
  last_notification_at: string | null;
}

export interface AgentAlertItem {
  id: string;
  kind: "gemini" | "reminder" | "proposal" | "urgent" | "system";
  source: "mcp" | "drive" | "cron" | "proposal";
  title: string;
  body: string;
  timestamp: string | null;
  course_code: string | null;
  action_type: "dismiss" | "toggle_task" | "open_proposals" | "jump_date" | "none";
  action_id: string | null;
  jump_date: string | null;
  severity: "accent" | "warning" | "danger" | "info";
}

export interface DashboardOverview {
  today: string;
  anchor_date: string;
  now_time: string;
  week: BangkokWeekRange;
  agenda: AgendaResult;
  today_agenda: AgendaResult;
  calendar_days: Record<string, DashboardCalendarDay>;
  next_session: DashboardNextSession | null;
  courses: DashboardCourseItem[];
  all_tasks: TaskOverviewItem[];
  urgent_tasks: TaskOverviewItem[];
  upcoming_tasks: TaskOverviewItem[];
  upcoming_exams: TaskOverviewItem[];
  task_stats: {
    total: number;
    open: number;
    done: number;
    overdue: number;
    urgent: number;
    completion_pct: number;
  };
  projects: ProjectWithOpenTasks[];
  resources_count: number;
  drive_watches: DriveWatchedFolderRow[];
  pending_proposals_count: number;
  sync_telemetry: DashboardSyncTelemetry;
  agent_alerts: AgentAlertItem[];
}

function isUpcomingSession(
  s: SessionRow,
  today: string,
  nowTime: string,
): boolean {
  if (s.date > today) return true;
  if (s.date === today) {
    return s.end_time === null || s.end_time > nowTime;
  }
  return false;
}

function maxIso(values: Array<string | null | undefined>): string | null {
  let latest: string | null = null;
  for (const v of values) {
    if (!v) continue;
    if (latest === null || v > latest) {
      latest = v;
    }
  }
  return latest;
}

/**
 * Aggregates complete deterministic academic, project, proposal, and sync state
 * for the StudyOS Operate Dashboard in a single parallel batch of queries.
 */
export async function getDashboardOverview(
  db: StudyOsDb,
  params: { anchorDate?: string } = {},
  options: CoreOptions = {},
): Promise<DashboardOverview> {
  const now = options.now ?? new Date();
  const ownerId = resolveOwnerId(options.ownerId);
  const primaryOwner = isPrimaryOwner(ownerId);
  const today = todayBangkokDate(now);
  const anchorDate = params.anchorDate ?? today;
  const nowTime = currentBangkokTimeHHMM(now);
  const week = getBangkokWeekRange(anchorDate);

  const [
    agenda,
    todayAgenda,
    courseRows,
    allSessionRows,
    allTasks,
    projectRes,
    resourceRows,
    watchRowsRaw,
    pendingProposalRows,
    calendarRows,
    notificationRows,
  ] = await Promise.all([
    getAgenda(db, { from: week.monday, to: week.sunday }, { now, ownerId }),
    getAgenda(db, { date: today }, { now, ownerId }),
    db
      .select()
      .from(courses)
      .where(eq(courses.owner_id, ownerId))
      .orderBy(asc(courses.code)),
    db
      .select()
      .from(sessions)
      .where(eq(sessions.owner_id, ownerId))
      .orderBy(asc(sessions.date), asc(sessions.start_time)),
    listAllTasks(db, {}, { now, ownerId }),
    listProjects(db, {}, { now, ownerId }),
    db
      .select({ id: resources.id })
      .from(resources)
      .where(eq(resources.owner_id, ownerId)),
    db
      .select()
      .from(driveWatchedFolders)
      .where(eq(driveWatchedFolders.owner_id, ownerId))
      .orderBy(asc(driveWatchedFolders.course_code), asc(driveWatchedFolders.label)),
    db
      .select({
        id: ingestProposals.id,
        source_kind: ingestProposals.source_kind,
        source_ref: ingestProposals.source_ref,
        course_code: ingestProposals.course_code,
        created_at: ingestProposals.created_at,
      })
      .from(ingestProposals)
      .where(
        and(
          eq(ingestProposals.owner_id, ownerId),
          eq(ingestProposals.status, "pending"),
        ),
      )
      .orderBy(desc(ingestProposals.created_at)),
    primaryOwner
      ? db.select({ synced_at: calendarSyncMap.synced_at }).from(calendarSyncMap)
      : Promise.resolve([] as Array<{ synced_at: string }>),
    db
      .select({
        dedupe_key: notificationLogs.dedupe_key,
        channel: notificationLogs.channel,
        sent_at: notificationLogs.sent_at,
        summary: notificationLogs.summary,
      })
      .from(notificationLogs)
      .where(eq(notificationLogs.owner_id, ownerId))
      .orderBy(desc(notificationLogs.sent_at)),
  ]);

  const watchRows: DriveWatchedFolderRow[] = watchRowsRaw.map((w) => ({
    ...w,
    course_code: toExternalCourseCode(w.course_code, ownerId),
  }));

  const courseByInternalCode = new Map<string, CourseRow>();
  for (const c of courseRows) {
    courseByInternalCode.set(c.code, c);
  }

  // Build per-course session counts & find next real class/exam/makeup session
  const totalSessionsByCourse = new Map<string, number>();
  const remainingSessionsByCourse = new Map<string, number>();
  const nextSessionByCourse = new Map<string, SessionRow>();
  let globalNextSession: DashboardNextSession | null = null;

  for (const s of allSessionRows) {
    const extCourseCode = toExternalCourseCode(s.course_code, ownerId);
    const extSession: SessionRow = { ...s, course_code: extCourseCode };
    totalSessionsByCourse.set(
      extCourseCode,
      (totalSessionsByCourse.get(extCourseCode) ?? 0) + 1,
    );
    if (
      REAL_SESSION_STATUSES.has(s.status) &&
      isUpcomingSession(s, today, nowTime)
    ) {
      remainingSessionsByCourse.set(
        extCourseCode,
        (remainingSessionsByCourse.get(extCourseCode) ?? 0) + 1,
      );
      if (!nextSessionByCourse.has(extCourseCode)) {
        nextSessionByCourse.set(extCourseCode, extSession);
      }
      if (globalNextSession === null) {
        const c = courseByInternalCode.get(s.course_code);
        globalNextSession = {
          id: s.id,
          course_code: extCourseCode,
          course_name: c?.name ?? extCourseCode,
          room: c?.room ?? null,
          date: s.date,
          start_time: s.start_time,
          end_time: s.end_time,
          title: s.title,
          status: s.status,
          is_today: s.date === today,
        };
      }
    }
  }

  // Classify tasks and compute per-course workload metrics
  const urgentTasks: TaskOverviewItem[] = [];
  const upcomingTasks: TaskOverviewItem[] = [];
  const upcomingExams: TaskOverviewItem[] = [];
  const openCountByCourse = new Map<string, number>();
  const doneCountByCourse = new Map<string, number>();
  const nextDeadlineByCourse = new Map<string, TaskOverviewItem>();

  let doneCount = 0;
  let openCount = 0;
  let overdueCount = 0;

  for (const t of allTasks) {
    if (t.status === "done") {
      doneCount += 1;
      if (t.course_code) {
        doneCountByCourse.set(
          t.course_code,
          (doneCountByCourse.get(t.course_code) ?? 0) + 1,
        );
      }
      continue;
    }

    openCount += 1;
    if (t.is_overdue) {
      overdueCount += 1;
    }

    if (t.course_code) {
      openCountByCourse.set(
        t.course_code,
        (openCountByCourse.get(t.course_code) ?? 0) + 1,
      );
      if (t.due_at && !nextDeadlineByCourse.has(t.course_code)) {
        nextDeadlineByCourse.set(t.course_code, t);
      }
    }

    if (t.type === "exam" && t.due_at !== null) {
      upcomingExams.push(t);
    }

    if (
      t.is_overdue ||
      (t.ms_remaining !== null && t.ms_remaining <= URGENT_WINDOW_MS)
    ) {
      urgentTasks.push(t);
    } else {
      upcomingTasks.push(t);
    }
  }

  const enrichedCourses: DashboardCourseItem[] = courseRows.map((c) => {
    const extCode = toExternalCourseCode(c.code, ownerId);
    const openForCourse = openCountByCourse.get(extCode) ?? 0;
    const doneForCourse = doneCountByCourse.get(extCode) ?? 0;
    const totalForCourse = openForCourse + doneForCourse;
    const completionPct =
      totalForCourse > 0
        ? Math.round((doneForCourse / totalForCourse) * 100)
        : 0;

    return {
      ...c,
      code: extCode,
      total_sessions: totalSessionsByCourse.get(extCode) ?? 0,
      remaining_sessions: remainingSessionsByCourse.get(extCode) ?? 0,
      open_tasks_count: openForCourse,
      done_tasks_count: doneForCourse,
      total_tasks_count: totalForCourse,
      completion_pct: completionPct,
      next_session: nextSessionByCourse.get(extCode) ?? null,
      next_deadline: nextDeadlineByCourse.get(extCode) ?? null,
    };
  });

  // Build compact per-date calendar index across the whole term (zero extra DB queries)
  const calendarDays: Record<string, DashboardCalendarDay> = {};
  const ensureCalDay = (dateKey: string): DashboardCalendarDay => {
    let entry = calendarDays[dateKey];
    if (!entry) {
      entry = { sessions: [], tasks: [] };
      calendarDays[dateKey] = entry;
    }
    return entry;
  };

  for (const s of allSessionRows) {
    const c = courseByInternalCode.get(s.course_code);
    ensureCalDay(s.date).sessions.push({
      id: s.id,
      course_code: toExternalCourseCode(s.course_code, ownerId),
      title: s.title,
      status: s.status,
      start_time: s.start_time,
      end_time: s.end_time,
      room: c?.room ?? null,
      override_note: s.override_note,
    });
  }

  for (const t of allTasks) {
    if (!t.due_at) continue;
    const dueDate = extractBangkokDate(t.due_at);
    const dueTime = currentBangkokTimeHHMM(new Date(Date.parse(t.due_at)));
    ensureCalDay(dueDate).tasks.push({
      id: t.id,
      course_code: t.course_code,
      title: t.title,
      type: t.type,
      status: t.status,
      due_time: dueTime,
      weight_pct: t.weight_pct,
      is_overdue: t.is_overdue,
    });
  }

  const totalTasks = allTasks.length;
  const completionPct =
    totalTasks > 0 ? Math.round((doneCount / totalTasks) * 100) : 0;

  // Build unified Gemini / Background Agent sidebar alert feed
  const agentAlerts: AgentAlertItem[] = [];

  // 1. Pending proposals staged by Gemini (propose_ingest)
  for (const prop of pendingProposalRows.slice(0, 5)) {
    agentAlerts.push({
      id: `proposal:${prop.id}`,
      kind: "proposal",
      source: "proposal",
      title: "Gemini เสนออัปเดตข้อมูล",
      body: prop.source_ref,
      timestamp: prop.created_at,
      course_code: toExternalCourseCode(prop.course_code, ownerId),
      action_type: "open_proposals",
      action_id: prop.id,
      jump_date: null,
      severity: "accent",
    });
  }

  // 2. Direct Gemini notifications & background Cron/Drive logs (deduped by dedupe_key)
  const seenLogKeys = new Set<string>();
  const prioritizedLogs = [...notificationRows].sort((a, b) => {
    const timeCmp = b.sent_at.localeCompare(a.sent_at);
    if (timeCmp !== 0) return timeCmp;
    // Prefer 'agent' channel row which holds full message text
    if (a.channel === "agent" && b.channel !== "agent") return -1;
    if (b.channel === "agent" && a.channel !== "agent") return 1;
    return 0;
  });

  for (const log of prioritizedLogs) {
    if (seenLogKeys.has(log.dedupe_key)) continue;
    seenLogKeys.add(log.dedupe_key);
    if (seenLogKeys.size > 12) break;

    const isDriveLog = log.dedupe_key.startsWith("drive:");
    const isDeadlineLog = log.dedupe_key.startsWith("deadline");
    const isMorningLog = log.dedupe_key.startsWith("morning:");
    const isGeminiCustom =
      log.dedupe_key.startsWith("custom:") ||
      (log.channel === "agent" && !isDriveLog && !isDeadlineLog && !isMorningLog);
    const lines = log.summary
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const title = isGeminiCustom
      ? lines.length > 1
        ? lines[0]!
        : "Gemini แจ้งเตือน"
      : isDriveLog
        ? "พบไฟล์ใหม่ใน Google Drive"
        : isDeadlineLog
          ? "เตือนเดดไลน์ใกล้ถึง"
          : "สรุปตารางเช้านี้";
    const body = isGeminiCustom
      ? lines.length > 1
        ? lines.slice(1).join(" ")
        : (lines[0] ?? log.summary).replace(/^Custom alert:\s*/i, "")
      : lines.length > 1
        ? lines.slice(1).join(" · ")
        : log.summary;

    const logSource: AgentAlertItem["source"] = isGeminiCustom
      ? "mcp"
      : isDriveLog
        ? "drive"
        : "cron";

    agentAlerts.push({
      id: `log:${log.dedupe_key}`,
      kind: isGeminiCustom ? "gemini" : "system",
      source: logSource,
      title,
      body,
      timestamp: log.sent_at,
      course_code: null,
      action_type: "dismiss",
      action_id: log.dedupe_key,
      jump_date: null,
      severity: isGeminiCustom
        ? "accent"
        : log.dedupe_key.startsWith("deadline")
          ? "warning"
          : "info",
    });
  }

  // 3. Open reminders created by Gemini / user (type === 'reminder')
  const openReminders = allTasks.filter(
    (t) => t.status !== "done" && t.type === "reminder",
  );
  for (const rem of openReminders.slice(0, 6)) {
    const dueDate = rem.due_at ? extractBangkokDate(rem.due_at) : null;
    const dueTime = rem.due_at
      ? currentBangkokTimeHHMM(new Date(Date.parse(rem.due_at)))
      : null;
    agentAlerts.push({
      id: `reminder:${rem.id}`,
      kind: "reminder",
      source: "mcp",
      title: rem.title,
      body: rem.notes
        ? rem.notes
        : dueDate
          ? `ครบกำหนด ${dueDate}${dueTime ? ` · ${dueTime}` : ""}`
          : "รายการช่วยเตือน",
      timestamp: rem.due_at ?? rem.updated_at,
      course_code: rem.course_code,
      action_type: "toggle_task",
      action_id: rem.id,
      jump_date: dueDate,
      severity: rem.is_overdue ? "danger" : "warning",
    });
  }

  // 4. Urgent non-reminder deadlines within 72h / overdue (top 3)
  const urgentNonReminders = urgentTasks.filter((t) => t.type !== "reminder");
  for (const ut of urgentNonReminders.slice(0, 3)) {
    const dueDate = ut.due_at ? extractBangkokDate(ut.due_at) : null;
    agentAlerts.push({
      id: `urgent:${ut.id}`,
      kind: "urgent",
      source: "cron",
      title: ut.title,
      body: ut.is_overdue
        ? "เกินกำหนดส่งแล้ว — แตะเพื่อดูในปฏิทิน"
        : `ใกล้ครบกำหนดภายใน 72 ชม.`,
      timestamp: ut.due_at,
      course_code: ut.course_code,
      action_type: dueDate ? "jump_date" : "none",
      action_id: ut.id,
      jump_date: dueDate,
      severity: ut.is_overdue ? "danger" : "warning",
    });
  }

  return {
    today,
    anchor_date: anchorDate,
    now_time: nowTime,
    week,
    agenda,
    today_agenda: todayAgenda,
    calendar_days: calendarDays,
    next_session: globalNextSession,
    courses: enrichedCourses,
    all_tasks: allTasks,
    urgent_tasks: urgentTasks,
    upcoming_tasks: upcomingTasks,
    upcoming_exams: upcomingExams,
    task_stats: {
      total: totalTasks,
      open: openCount,
      done: doneCount,
      overdue: overdueCount,
      urgent: urgentTasks.length,
      completion_pct: completionPct,
    },
    projects: projectRes.projects,
    resources_count: resourceRows.length,
    drive_watches: watchRows,
    pending_proposals_count: pendingProposalRows.length,
    sync_telemetry: {
      calendar_synced_count: calendarRows.length,
      last_calendar_sync_at: maxIso(calendarRows.map((r) => r.synced_at)),
      drive_watch_count: watchRows.length,
      last_drive_check_at: maxIso(watchRows.map((w) => w.last_checked_at)),
      notifications_sent_count: notificationRows.length,
      last_notification_at: notificationRows[0]?.sent_at ?? null,
    },
    agent_alerts: agentAlerts,
  };
}
