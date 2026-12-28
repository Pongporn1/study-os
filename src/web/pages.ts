import type { AgendaSessionItem, AgendaTaskItem } from "../core/agenda.js";
import type { CourseListItem } from "../core/courses.js";
import type {
  DashboardCourseItem,
  DashboardOverview,
} from "../core/dashboard.js";
import type { ProjectWithOpenTasks } from "../core/projects.js";
import type { TaskOverviewItem } from "../core/tasks.js";
import { extractBangkokDate, getDayOfWeek } from "../core/time.js";
import {
  PROJECT_STATUSES,
  RESOURCE_KINDS,
  SESSION_STATUSES,
  TASK_PRIORITIES,
  TASK_TYPES,
  type CourseRow,
  type DriveWatchedFolderRow,
  type IngestProposalRow,
  type ResourceRow,
  type SessionStatus,
  type TaskType,
} from "../db/schema.js";
import type { IngestDiffReport } from "../ingest/diff.js";
import {
  formatRemainingThai,
  formatThaiShortDateTime,
} from "../notify/formatter.js";
import { icons } from "./icons.js";
import { escapeHtml, renderLayout } from "./layout.js";

const THAI_WEEKDAYS = [
  "อาทิตย์",
  "จันทร์",
  "อังคาร",
  "พุธ",
  "พฤหัสบดี",
  "ศุกร์",
  "เสาร์",
] as const;

const THAI_WEEKDAYS_SHORT = [
  "อา.",
  "จ.",
  "อ.",
  "พ.",
  "พฤ.",
  "ศ.",
  "ส.",
] as const;

const THAI_MONTHS_SHORT = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค.",
] as const;

const THAI_MONTHS_FULL = [
  "มกราคม",
  "กุมภาพันธ์",
  "มีนาคม",
  "เมษายน",
  "พฤษภาคม",
  "มิถุนายน",
  "กรกฎาคม",
  "สิงหาคม",
  "กันยายน",
  "ตุลาคม",
  "พฤศจิกายน",
  "ธันวาคม",
] as const;

const URGENT_WINDOW_MS = 72 * 60 * 60 * 1000;

function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function formatThaiDateShort(dateStr: string): string {
  const parts = dateStr.split("-");
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const month = THAI_MONTHS_SHORT[monthIdx] ?? "";
  return `${day} ${month}`;
}

function formatThaiDayHeading(dateStr: string): string {
  const dow = getDayOfWeek(dateStr);
  const weekday = THAI_WEEKDAYS[dow] ?? "";
  return `${weekday} ${formatThaiDateShort(dateStr)}`;
}

function formatThaiDayShort(dateStr: string): string {
  const dow = getDayOfWeek(dateStr);
  const weekday = THAI_WEEKDAYS_SHORT[dow] ?? "";
  return `${weekday} ${formatThaiDateShort(dateStr)}`;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function buildMonthGrid(
  year: number,
  monthIdx: number,
): Array<{ date: string; dayNum: number; inMonth: boolean }> {
  const firstDow = new Date(Date.UTC(year, monthIdx, 1)).getUTCDay(); // 0=Sun..6=Sat
  const offset = (firstDow + 6) % 7; // Monday=0
  const daysInMonth = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();
  const totalCells = Math.ceil((offset + daysInMonth) / 7) * 7;
  const cells: Array<{ date: string; dayNum: number; inMonth: boolean }> = [];
  for (let i = 0; i < totalCells; i++) {
    const d = new Date(Date.UTC(year, monthIdx, 1 - offset + i));
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth();
    const dayNum = d.getUTCDate();
    cells.push({
      date: `${String(y).padStart(4, "0")}-${pad2(m + 1)}-${pad2(dayNum)}`,
      dayNum,
      inMonth: y === year && m === monthIdx,
    });
  }
  return cells;
}

function sessionStatusLabel(status: SessionStatus): string {
  switch (status) {
    case "class":
      return "CLASS";
    case "no_class":
      return "NO CLASS";
    case "self_study":
      return "SELF-STUDY";
    case "exam":
      return "EXAM";
    case "makeup":
      return "MAKEUP";
  }
}

function taskTypeLabel(type: TaskType): string {
  switch (type) {
    case "assignment":
      return "งานส่ง";
    case "homework":
      return "การบ้าน";
    case "quiz":
      return "ควิซ";
    case "exam":
      return "สอบ";
    case "project":
      return "โปรเจกต์";
    case "reading":
      return "อ่านเอง";
    case "reminder":
      return "เตือนความจำ";
  }
}

function isSafeExternalUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

export interface LoginPageInput {
  next: string;
  errorMessage?: string;
  todayLabel: string;
}

export function renderLoginPage(input: LoginPageInput): string {
  const errorBanner = input.errorMessage
    ? `<div class="notice-box notice-danger" role="alert">${icons.alert(16)}<span>${escapeHtml(input.errorMessage)}</span></div>`
    : "";

  const bodyHtml = `
<div style="display:flex;flex-direction:column;align-items:center;text-align:center;margin-bottom:20px">
  <img src="/apple-touch-icon.png" alt="StudyOS" width="68" height="68" class="app-icon-hero" style="margin-bottom:14px">
  <h1 class="page-title" style="font-size:1.4rem">StudyOS</h1>
  <p class="muted" style="margin:4px 0 0">Personal Academic &amp; Project OS</p>
</div>
<div class="panel">
  <div class="panel-head">
    <span class="panel-title">ปลดล็อกพื้นที่ทำงาน</span>
    <button type="button" class="btn btn-ghost btn-icon" data-toggle-theme aria-label="สลับธีมสี"><span data-theme-ico>${icons.moon(16)}</span></button>
  </div>
  <div class="panel-body">
    ${errorBanner}
    <form method="POST" action="/login">
      <input type="hidden" name="next" value="${escapeHtml(input.next)}">
      <label class="field" style="margin-bottom:14px">
        <span>MCP_AUTH_TOKEN</span>
        <input type="password" name="token" required autocomplete="current-password" placeholder="กรอกโทเค็นของคุณเพื่อเข้าใช้งาน" autofocus>
      </label>
      <button type="submit" class="btn btn-primary" style="width:100%">เข้าสู่ระบบ</button>
    </form>
  </div>
</div>`;

  return renderLayout({
    title: "StudyOS",
    rawTitle: true,
    activeTab: "none",
    pendingProposalsCount: 0,
    todayLabel: input.todayLabel,
    authenticated: false,
    bodyHtml,
  });
}

export type WeekPageInput = DashboardOverview;

function renderDashboardCourseRowHtml(c: DashboardCourseItem): string {
  const nextSessionHtml = c.next_session
    ? `<div class="tabular">${escapeHtml(formatThaiDayShort(c.next_session.date))}</div>
       <div class="mono muted">${escapeHtml(c.next_session.start_time ?? "TBA")}</div>`
    : `<span class="muted small">ไม่มีคาบถัดไป</span>`;

  const progressHtml =
    c.total_tasks_count > 0
      ? `<div class="tabular" style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:0.8125rem">
           <a href="/tasks?course=${encodeURIComponent(c.code)}" style="font-weight:600">ค้าง ${escapeHtml(c.open_tasks_count)}</a>
           <span class="muted">${escapeHtml(c.done_tasks_count)}/${escapeHtml(c.total_tasks_count)}</span>
         </div>
         <div class="progress-track" aria-hidden="true"><div class="progress-fill${c.completion_pct === 100 ? " is-ok" : ""}" style="width:${escapeHtml(c.completion_pct)}%"></div></div>`
      : `<span class="muted small">ไม่มีงาน</span>`;

  const links: string[] = [];
  if (c.lms_url && isSafeExternalUrl(c.lms_url)) {
    links.push(
      `<a href="${escapeHtml(c.lms_url)}" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;gap:3px;font-weight:600">${icons.externalLink(12)}<span>LMS</span></a>`,
    );
  }
  if (c.drive_url && isSafeExternalUrl(c.drive_url)) {
    links.push(
      `<a href="${escapeHtml(c.drive_url)}" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;gap:3px;font-weight:600">${icons.cloud(12)}<span>Drive</span></a>`,
    );
  }

  return `<tr>
  <td>
    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:2px">
      <span class="badge badge-class mono">${escapeHtml(c.code)}</span>
      ${c.room ? `<span class="badge badge-muted">ห้อง ${escapeHtml(c.room)}</span>` : ""}
    </div>
    <div style="font-weight:600;color:var(--text)">${escapeHtml(c.name)}</div>
    ${c.instructor ? `<div class="muted small">${escapeHtml(c.instructor)}</div>` : ""}
  </td>
  <td>
    <div class="secondary small">${escapeHtml(c.schedule_summary ?? "ไม่ระบุเวลา")}</div>
    <div class="muted small tabular">เหลือ ${escapeHtml(c.remaining_sessions)} จาก ${escapeHtml(c.total_sessions)} คาบ</div>
  </td>
  <td>${nextSessionHtml}</td>
  <td style="min-width:128px">${progressHtml}</td>
  <td>
    <div style="display:flex;flex-direction:column;gap:4px;font-size:0.8125rem">
      ${links.length > 0 ? links.join("") : `<span class="muted small">-</span>`}
    </div>
  </td>
</tr>`;
}

function renderDashboardTaskRowHtml(t: TaskOverviewItem): string {
  const isDone = t.status === "done";
  const courseBadge = t.course_code
    ? `<span class="badge badge-class">${escapeHtml(t.course_code)}</span>`
    : t.project_id
      ? `<span class="badge badge-makeup">${escapeHtml(t.project_id)}</span>`
      : "";
  const weightBadge =
    t.weight_pct !== null
      ? `<span class="muted small tabular">${escapeHtml(t.weight_pct)}%</span>`
      : "";

  let dueBadge = `<span class="muted small">ไม่ระบุกำหนด</span>`;
  if (t.due_at) {
    const dtLabel = formatThaiShortDateTime(t.due_at);
    if (isDone) {
      dueBadge = `<span class="muted small tabular">ส่ง ${escapeHtml(dtLabel)}</span>`;
    } else if (t.is_overdue) {
      dueBadge = `<span class="badge badge-danger">เกินกำหนด ${escapeHtml(dtLabel)}</span>`;
    } else if (t.ms_remaining !== null && t.ms_remaining <= URGENT_WINDOW_MS) {
      dueBadge = `<span class="badge badge-warn">${escapeHtml(formatRemainingThai(t.ms_remaining))}</span>`;
    } else if (t.days_remaining !== null) {
      dueBadge = `<span class="muted small tabular">อีก ${escapeHtml(t.days_remaining)} วัน (${escapeHtml(dtLabel)})</span>`;
    }
  }

  return `<div class="row-item is-compact${isDone ? " is-done" : ""}" data-dash-task-row data-task-id="${escapeHtml(t.id)}" data-urgent="${t.is_overdue || (t.ms_remaining !== null && t.ms_remaining <= URGENT_WINDOW_MS) ? "1" : "0"}">
  <div class="task-item">
    <button type="button" class="task-check-btn" data-toggle-task="${escapeHtml(t.id)}" aria-label="สลับสถานะ ${escapeHtml(t.title)}" aria-pressed="${isDone ? "true" : "false"}">${icons.check(13)}</button>
    <div class="task-body">
      <div class="item-title" style="font-size:0.875rem">${escapeHtml(t.title)}</div>
      <div class="meta-row">
        ${courseBadge}
        ${dueBadge}
        ${weightBadge}
      </div>
    </div>
  </div>
</div>`;
}

export function renderWeekPage(input: WeekPageInput): string {
  const sessionsByDate = new Map<string, AgendaSessionItem[]>();
  const allSessions = [
    ...input.agenda.classes,
    ...input.agenda.non_class_sessions,
  ].sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date);
    if (dateCmp !== 0) return dateCmp;
    const timeCmp = (a.start_time ?? "99:99").localeCompare(
      b.start_time ?? "99:99",
    );
    return timeCmp !== 0 ? timeCmp : a.course_code.localeCompare(b.course_code);
  });

  for (const s of allSessions) {
    const list = sessionsByDate.get(s.date) ?? [];
    list.push(s);
    sessionsByDate.set(s.date, list);
  }

  const tasksByDate = new Map<string, AgendaTaskItem[]>();
  for (const t of input.agenda.tasks_due) {
    const d = extractBangkokDate(t.due_at);
    const list = tasksByDate.get(d) ?? [];
    list.push(t);
    tasksByDate.set(d, list);
  }

  const courseOptions = input.courses
    .map(
      (c) =>
        `<option value="${escapeHtml(c.code)}">${escapeHtml(c.code)} ${escapeHtml(c.name)}</option>`,
    )
    .join("");

  const optionalCourseOptions = [
    `<option value="">— ไม่ระบุวิชา —</option>`,
    ...input.courses.map(
      (c) =>
        `<option value="${escapeHtml(c.code)}">${escapeHtml(c.code)} ${escapeHtml(c.name)}</option>`,
    ),
  ].join("");

  const optionalProjectOptions = [
    `<option value="">— ไม่ระบุโปรเจกต์ —</option>`,
    ...input.projects.map(
      (p) =>
        `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`,
    ),
  ].join("");

  const statusOptions = SESSION_STATUSES.map(
    (st) =>
      `<option value="${escapeHtml(st)}">${escapeHtml(sessionStatusLabel(st))}</option>`,
  ).join("");

  const taskTypeOptions = TASK_TYPES.map(
    (ty) =>
      `<option value="${escapeHtml(ty)}">${escapeHtml(taskTypeLabel(ty))} (${escapeHtml(ty)})</option>`,
  ).join("");

  const taskPriorityOptions = TASK_PRIORITIES.map(
    (pr) =>
      `<option value="${escapeHtml(pr)}"${pr === "medium" ? " selected" : ""}>${escapeHtml(pr)}</option>`,
  ).join("");

  // Monthly Calendar initial SSR state (anchored to selected week/date)
  const calAnchorDate = input.anchor_date;
  const calYear = Number(calAnchorDate.slice(0, 4));
  const calMonthIdx = Number(calAnchorDate.slice(5, 7)) - 1;
  const calMonthLabel = `${THAI_MONTHS_FULL[calMonthIdx] ?? ""} ${calYear}`;
  const calCellsHtml = buildMonthGrid(calYear, calMonthIdx)
    .map((cell) => {
      const dayData = input.calendar_days[cell.date];
      const daySessions = dayData?.sessions ?? [];
      const dayTasks = dayData?.tasks ?? [];
      const hasExam =
        daySessions.some((s) => s.status === "exam") ||
        dayTasks.some((t) => t.type === "exam" && t.status !== "done");
      const hasClass = daySessions.some(
        (s) => s.status === "class" || s.status === "makeup",
      );
      const hasNonClass = daySessions.some(
        (s) => s.status === "no_class" || s.status === "self_study",
      );
      const hasDue = dayTasks.some(
        (t) => t.status !== "done" && t.type !== "exam",
      );
      const hasAny = hasExam || hasClass || hasDue || hasNonClass;
      const isToday = cell.date === input.today;
      const isSelected = cell.date === calAnchorDate;

      const classes = ["cal-cell"];
      if (!cell.inMonth) classes.push("is-out");
      if (hasAny && !hasExam) classes.push("is-has-event");
      if (hasExam) classes.push("is-exam");
      if (isToday) classes.push("is-today");
      if (isSelected) classes.push("is-selected");

      const dots: string[] = [];
      if (hasExam) dots.push(`<span class="day-dot day-dot-exam"></span>`);
      if (hasClass) dots.push(`<span class="day-dot day-dot-class"></span>`);
      if (hasDue) dots.push(`<span class="day-dot day-dot-due"></span>`);
      if (!hasExam && !hasClass && hasNonClass) {
        dots.push(`<span class="day-dot day-dot-muted"></span>`);
      }

      return `<button type="button" class="${classes.join(" ")}" data-cal-date="${escapeHtml(cell.date)}" aria-pressed="${isSelected ? "true" : "false"}" aria-label="${escapeHtml(formatThaiDayHeading(cell.date))}">
  <span class="cal-cell-num">${escapeHtml(cell.dayNum)}</span>
  <span class="cal-cell-dots" aria-hidden="true">${dots.join("")}</span>
</button>`;
    })
    .join("\n");

  const initDayData = input.calendar_days[calAnchorDate];
  const initDetailItems: string[] = [];
  for (const s of initDayData?.sessions ?? []) {
    const tStr =
      s.start_time && s.end_time ? `${s.start_time}–${s.end_time}` : "TBA";
    initDetailItems.push(`<div class="cal-detail-item">
  <div class="cal-detail-main">
    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
      <span class="badge badge-${escapeHtml(s.status)}">${escapeHtml(sessionStatusLabel(s.status))}</span>
      <span class="mono" style="font-weight:600">${escapeHtml(s.course_code)}</span>
      ${s.room ? `<span class="muted small">ห้อง ${escapeHtml(s.room)}</span>` : ""}
    </div>
    <div style="font-weight:600;color:var(--text)">${escapeHtml(s.title)}</div>
  </div>
  <span class="mono muted" style="white-space:nowrap">${escapeHtml(tStr)}</span>
</div>`);
  }
  for (const t of initDayData?.tasks ?? []) {
    const tone =
      t.status === "done"
        ? "badge-ok"
        : t.type === "exam" || t.is_overdue
          ? "badge-danger"
          : "badge-warn";
    initDetailItems.push(`<div class="cal-detail-item">
  <div class="cal-detail-main">
    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
      <span class="badge ${tone}">${escapeHtml(taskTypeLabel(t.type))}</span>
      ${t.course_code ? `<span class="mono" style="font-weight:600">${escapeHtml(t.course_code)}</span>` : ""}
      ${t.weight_pct !== null ? `<span class="muted small tabular">${escapeHtml(t.weight_pct)}%</span>` : ""}
    </div>
    <div style="font-weight:600;color:var(--text)">${escapeHtml(t.title)}</div>
  </div>
  <span class="mono muted" style="white-space:nowrap">${escapeHtml(t.due_time)}</span>
</div>`);
  }
  const initDetailListHtml =
    initDetailItems.length > 0
      ? initDetailItems.join("\n")
      : `<div class="muted small">ไม่มีคาบเรียนหรือกำหนดส่งงานในวันนี้</div>`;

  // 7-day schedule cards (compact quiet days so active days stay effortless to scan)
  const dayPanelsHtml = input.week.days
    .map((dateStr) => {
      const isToday = dateStr === input.today;
      const daySessions = sessionsByDate.get(dateStr) ?? [];
      const dayTasks = tasksByDate.get(dateStr) ?? [];
      const hasRealClass = daySessions.some((s) => s.has_class);

      if (!isToday && daySessions.length === 0 && dayTasks.length === 0) {
        return `<div class="day-quiet-row" id="day-${escapeHtml(dateStr)}" data-date="${escapeHtml(dateStr)}">
  <div style="display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:wrap">
    <span style="font-weight:600;color:var(--text-secondary)">${escapeHtml(formatThaiDayHeading(dateStr))}</span>
    <span class="mono muted">${escapeHtml(dateStr)}</span>
    <span class="muted small">ไม่มีคาบเรียน</span>
  </div>
  <button type="button" class="btn btn-ghost btn-sm" data-open-add-session="${escapeHtml(dateStr)}">${icons.plus(14)}<span>เพิ่มคาบ</span></button>
</div>`;
      }

      const statusChip = isToday
        ? `<span class="badge badge-today">วันนี้</span>`
        : hasRealClass
          ? `<span class="badge badge-class">มีเรียน</span>`
          : daySessions.length > 0
            ? `<span class="badge badge-no_class">ไม่มีคาบปกติ</span>`
            : `<span class="badge badge-warn">มีกำหนดส่งงาน</span>`;

      const sessionsHtml =
        daySessions.length === 0
          ? `<div class="row-item muted small">ไม่มีคาบเรียนในวันนี้</div>`
          : daySessions
              .map((s) => {
                const time =
                  s.start_time && s.end_time
                    ? `${s.start_time}–${s.end_time}`
                    : "TBA";
                const roomTag = s.room
                  ? `<span class="badge badge-muted">ห้อง ${escapeHtml(s.room)}</span>`
                  : "";
                const readingsHtml = s.readings
                  ? `<div class="muted small" style="margin-top:4px">เอกสาร: ${escapeHtml(s.readings)}</div>`
                  : "";
                const noteHtml = s.override_note
                  ? `<div class="muted small" style="margin-top:3px">หมายเหตุ: ${escapeHtml(s.override_note)}</div>`
                  : "";

                return `<div class="row-item is-${escapeHtml(s.status)}" data-session-id="${escapeHtml(s.id)}">
  <div class="session-grid">
    <div class="session-time">${escapeHtml(time)}</div>
    <div style="min-width:0">
      <div class="meta-row" style="margin-top:0;margin-bottom:4px">
        <span class="badge badge-${escapeHtml(s.status)}">[${escapeHtml(sessionStatusLabel(s.status))}]</span>
        <span class="mono" style="font-weight:600;color:var(--text)">${escapeHtml(s.course_code)}</span>
        ${roomTag}
      </div>
      <div class="item-title">${escapeHtml(s.title)}</div>
      ${readingsHtml}
      ${noteHtml}
    </div>
    <div class="row-actions">
      <button type="button" class="btn btn-ghost btn-icon"
        data-open-override
        data-course="${escapeHtml(s.course_code)}"
        data-date="${escapeHtml(s.date)}"
        data-status="${escapeHtml(s.status)}"
        data-title="${escapeHtml(s.title)}"
        data-note="${escapeHtml(s.override_note ?? "")}"
        aria-label="เปลี่ยนสถานะคาบ ${escapeHtml(s.title)}" title="เปลี่ยนสถานะคาบ">${icons.sliders(15)}</button>
      <button type="button" class="btn btn-ghost btn-icon"
        data-delete-session="${escapeHtml(s.id)}"
        aria-label="ลบคาบ ${escapeHtml(s.title)}" title="ลบคาบ">${icons.trash(15)}</button>
    </div>
  </div>
</div>`;
              })
              .join("\n");

      const dueTasksHtml = dayTasks
        .map((t) => {
          const course = t.course_code
            ? `<span class="badge badge-class">${escapeHtml(t.course_code)}</span>`
            : "";
          const weight =
            t.weight_pct !== null
              ? `<span class="muted small tabular">${escapeHtml(t.weight_pct)}%</span>`
              : "";
          const timePart =
            formatThaiShortDateTime(t.due_at).split(" ").pop() ?? "";
          const badge =
            t.status === "done"
              ? `<span class="badge badge-ok">เสร็จแล้ว</span>`
              : t.is_overdue
                ? `<span class="badge badge-danger">เกินกำหนด</span>`
                : `<span class="badge badge-warn">ส่ง ${escapeHtml(timePart)}</span>`;
          return `<div class="due-strip">
  <div style="display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:wrap">
    ${icons.clock(14)}
    ${course}
    <strong style="font-weight:600;overflow-wrap:break-word">${escapeHtml(t.title)}</strong>
    ${weight}
  </div>
  ${badge}
</div>`;
        })
        .join("\n");

      return `<section class="panel${isToday ? " is-today" : ""}" id="day-${escapeHtml(dateStr)}" data-date="${escapeHtml(dateStr)}">
  <div class="panel-head">
    <div class="panel-title">
      <span>${escapeHtml(formatThaiDayHeading(dateStr))}</span>
      <span class="mono muted">${escapeHtml(dateStr)}</span>
    </div>
    <div style="display:inline-flex;align-items:center;gap:6px">
      ${statusChip}
      <button type="button" class="btn btn-ghost btn-icon" data-open-add-session="${escapeHtml(dateStr)}" aria-label="เพิ่มคาบวันที่ ${escapeHtml(dateStr)}" title="เพิ่มคาบ">${icons.plus(14)}</button>
    </div>
  </div>
  <div class="row-list">
    ${sessionsHtml}
  </div>
  ${dueTasksHtml}
</section>`;
    })
    .join("\n");

  // High-signal metric strip values (every metric includes real context/comparison)
  const nextSessionMain = input.next_session
    ? `${input.next_session.course_code} ${input.next_session.start_time ?? ""}`.trim()
    : `${input.agenda.summary.class_count} คาบสัปดาห์นี้`;
  const nextSessionSub = input.next_session
    ? `${input.next_session.is_today ? "วันนี้" : formatThaiDayShort(input.next_session.date)}${input.next_session.room ? ` ห้อง ${input.next_session.room}` : ""} (สัปดาห์นี้ ${input.agenda.summary.class_count} คาบ)`
    : input.agenda.summary.non_class_count > 0
      ? `งด/อ่านเอง ${input.agenda.summary.non_class_count} คาบ`
      : "ไม่มีคาบที่กำลังจะถึง";

  const urgentCount = input.task_stats.urgent;
  const urgentTone =
    input.task_stats.overdue > 0
      ? " is-danger"
      : urgentCount > 0
        ? " is-warn"
        : " is-ok";
  const topUrgent = input.urgent_tasks[0];
  const urgentSub = topUrgent
    ? `${topUrgent.course_code ? `${topUrgent.course_code} ` : ""}${topUrgent.title}`
    : "ไม่มีงานด่วนภายใน 72 ชม.";

  const nearestExam = input.upcoming_exams[0] ?? null;
  const nearestExamHint = nearestExam
    ? `ใกล้สุด: ${nearestExam.course_code ?? "สอบ"} อีก ${nearestExam.days_remaining ?? 0} วัน`
    : "ยังไม่มีกำหนดสอบ";

  // Pending HITL banner (shown prominently only when AI proposals are waiting)
  const hitlBannerHtml =
    input.pending_proposals_count > 0
      ? `<div class="hitl-banner" role="region" aria-label="แจ้งเตือนคิวอนุมัติ">
  <div class="hitl-banner-copy">
    ${icons.inbox(18)}
    <span>มี ${escapeHtml(input.pending_proposals_count)} Proposal จาก AI รอตรวจสอบ diff ก่อนเขียนลงฐานข้อมูล</span>
  </div>
  <a href="/proposals" class="btn btn-sm btn-primary">ตรวจสอบคิวอนุมัติ</a>
</div>`
      : "";

  // Actionable Deadlines (urgent first, then upcoming up to 8 items)
  const railTasks = [...input.urgent_tasks, ...input.upcoming_tasks].slice(0, 8);
  const railTasksHtml =
    railTasks.length === 0
      ? `<div class="empty-state"><span>ไม่มีงานค้างอยู่ ยอดเยี่ยมมาก</span><button type="button" class="btn btn-sm" data-open-quick-task>${icons.plus(14)}<span>เพิ่มงานใหม่</span></button></div>`
      : railTasks.map(renderDashboardTaskRowHtml).join("\n");

  // Top Hub: Combined Exam Schedule (clickable to jump Monthly Calendar straight to exam date)
  const examRowsHtml =
    input.upcoming_exams.length === 0
      ? `<div class="row-item muted small">ยังไม่มีกำหนดสอบที่กำลังจะถึง</div>`
      : input.upcoming_exams
          .map((ex) => {
            const days = ex.days_remaining ?? 0;
            const daysTone =
              ex.is_overdue || days <= 7
                ? "badge-danger"
                : days <= 21
                  ? "badge-warn"
                  : "badge-class";
            const dtStr = ex.due_at ? formatThaiShortDateTime(ex.due_at) : "-";
            const examDate = ex.due_at ? extractBangkokDate(ex.due_at) : "";
            const isActive = examDate === calAnchorDate;
            return `<button type="button" class="exam-btn${isActive ? " is-active-exam" : ""}" data-cal-jump="${escapeHtml(examDate)}" aria-label="ดูวันสอบ ${escapeHtml(ex.title)} บนปฏิทิน">
  <div class="exam-row">
    <div style="min-width:0">
      <div class="meta-row" style="margin-top:0;margin-bottom:3px">
        ${ex.course_code ? `<span class="badge badge-exam mono">${escapeHtml(ex.course_code)}</span>` : ""}
        ${ex.weight_pct !== null ? `<span class="badge badge-muted tabular">${escapeHtml(ex.weight_pct)}%</span>` : ""}
      </div>
      <div class="item-title" style="font-size:0.875rem">${escapeHtml(ex.title)}</div>
      <div class="muted small tabular">${escapeHtml(dtStr)}${ex.notes ? ` (${escapeHtml(ex.notes)})` : ""}</div>
    </div>
    <span class="badge ${daysTone} tabular">${ex.is_overdue ? "ผ่านแล้ว" : `อีก ${escapeHtml(days)} วัน`}</span>
  </div>
</button>`;
          })
          .join("\n");

  // Active Projects
  const activeProjects = input.projects.filter((p) => p.status !== "done");
  const projectsRowsHtml =
    activeProjects.length === 0
      ? `<div class="row-item muted small">ยังไม่มีโปรเจกต์ที่กำลังทำ</div>`
      : activeProjects
          .map((p) => {
            const repoLink =
              p.repo_url && isSafeExternalUrl(p.repo_url)
                ? `<a href="${escapeHtml(p.repo_url)}" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;gap:3px;font-weight:600">${icons.externalLink(12)}<span>GitHub</span></a>`
                : "";
            const statusBadge =
              p.status === "paused"
                ? `<span class="badge badge-warn">paused</span>`
                : `<span class="badge badge-ok">active</span>`;
            return `<div class="row-item is-compact">
  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
    <div class="item-title" style="font-size:0.875rem">${escapeHtml(p.name)}</div>
    <span class="badge ${p.open_tasks_count > 0 ? "badge-warn" : "badge-muted"} tabular">ค้าง ${escapeHtml(p.open_tasks_count)}</span>
  </div>
  <div class="meta-row">
    ${statusBadge}
    ${p.course_code ? `<span class="badge badge-class">${escapeHtml(p.course_code)}</span>` : ""}
    ${p.next_milestone ? `<span>เป้าหมาย: ${escapeHtml(p.next_milestone)}</span>` : ""}
    ${repoLink}
  </div>
</div>`;
          })
          .join("\n");

  // Courses table rows
  const coursesTableRows =
    input.courses.length === 0
      ? `<tr><td colspan="5" class="muted small">ยังไม่มีรายวิชาในเทอมนี้</td></tr>`
      : input.courses.map(renderDashboardCourseRowHtml).join("\n");

  const weekRangeLabel = `${formatThaiDateShort(input.week.monday)} – ${formatThaiDateShort(input.week.sunday)} (${input.week.monday.slice(0, 4)})`;

  const bodyHtml = `
<div class="page-head">
  <div>
    <h1 class="page-title">ภาพรวมการเรียน</h1>
    <p class="page-subtitle">
      <span>วันนี้ ${escapeHtml(formatThaiDayHeading(input.today))}</span>
      <span class="mono">เวลา ${escapeHtml(input.now_time)} (+07)</span>
    </p>
  </div>
  <div class="head-actions">
    <button type="button" class="btn btn-sm btn-primary" data-open-quick-task>${icons.plus(14)}<span>เพิ่มงาน</span></button>
    <button type="button" class="btn btn-sm" data-open-add-session="${escapeHtml(input.today)}">${icons.calendar(14)}<span>เพิ่มคาบ</span></button>
  </div>
</div>

${hitlBannerHtml}

<section class="metric-strip" aria-label="สรุปสถานะสำคัญ">
  <div class="metric-cell">
    <div class="metric-label"><span>คาบเรียนถัดไป</span>${icons.calendar(14)}</div>
    <div class="metric-value">${escapeHtml(nextSessionMain)}</div>
    <div class="metric-sub">${escapeHtml(nextSessionSub)}</div>
  </div>
  <a href="/tasks" class="metric-cell">
    <div class="metric-label"><span>งานด่วน ≤ 72 ชม.</span>${icons.clock(14)}</div>
    <div class="metric-value${urgentTone}" data-metric-urgent>${escapeHtml(urgentCount)} รายการ</div>
    <div class="metric-sub">${escapeHtml(urgentSub)}</div>
  </a>
  <a href="/tasks" class="metric-cell">
    <div class="metric-label"><span>ความคืบหน้างาน</span><span class="tabular" data-metric-pct>${escapeHtml(input.task_stats.completion_pct)}%</span></div>
    <div class="metric-value" data-metric-progress>${escapeHtml(input.task_stats.done)} / ${escapeHtml(input.task_stats.total)} เสร็จแล้ว</div>
    <div class="progress-track" aria-hidden="true"><div class="progress-fill${input.task_stats.completion_pct === 100 ? " is-ok" : ""}" data-metric-bar style="width:${escapeHtml(input.task_stats.completion_pct)}%"></div></div>
  </a>
</section>

<section class="top-hub" aria-label="ปฏิทินรายเดือนและตารางสอบ">
  <div class="panel cal-card" id="monthly-calendar">
    <div class="panel-head">
      <div class="panel-title">
        ${icons.calendar(16)}
        <span class="cal-month-title" id="cal-month-label">${escapeHtml(calMonthLabel)}</span>
      </div>
      <div class="cal-head-nav">
        <button type="button" class="btn btn-ghost btn-icon" id="cal-prev-month" aria-label="เดือนก่อนหน้า">${icons.chevronLeft(15)}</button>
        <button type="button" class="btn btn-ghost btn-sm" id="cal-today-btn">วันนี้</button>
        <button type="button" class="btn btn-ghost btn-icon" id="cal-next-month" aria-label="เดือนถัดไป">${icons.chevronRight(15)}</button>
      </div>
    </div>
    <div class="cal-legend" aria-label="คำอธิบายสัญลักษณ์ปฏิทิน">
      <span class="cal-legend-item"><span class="day-dot day-dot-class"></span><span>มีเรียน</span></span>
      <span class="cal-legend-item"><span class="day-dot day-dot-exam"></span><span>สอบ</span></span>
      <span class="cal-legend-item"><span class="day-dot day-dot-due"></span><span>ส่งงาน</span></span>
      <span class="cal-legend-item"><span class="day-dot day-dot-muted"></span><span>งด/อ่านเอง</span></span>
    </div>
    <div class="cal-body">
      <div class="cal-weekdays" aria-hidden="true">
        <div class="cal-dow">จ.</div>
        <div class="cal-dow">อ.</div>
        <div class="cal-dow">พ.</div>
        <div class="cal-dow">พฤ.</div>
        <div class="cal-dow">ศ.</div>
        <div class="cal-dow">ส.</div>
        <div class="cal-dow">อา.</div>
      </div>
      <div class="cal-grid" id="cal-grid" role="grid" aria-label="ปฏิทินรายเดือน">
        ${calCellsHtml}
      </div>
    </div>
    <div class="cal-detail" id="cal-detail" aria-live="polite">
      <div class="cal-detail-head">
        <div class="cal-detail-title">
          <span id="cal-detail-heading">${escapeHtml(formatThaiDayHeading(calAnchorDate))}</span>
          <span class="mono muted" id="cal-detail-iso">${escapeHtml(calAnchorDate)}</span>
        </div>
        <div class="cal-detail-actions">
          <a href="/?week=${escapeHtml(calAnchorDate)}" id="cal-detail-week-link" class="panel-link">ดูสัปดาห์นี้</a>
          <button type="button" class="btn btn-ghost btn-sm" id="cal-detail-add-btn" data-open-add-session="${escapeHtml(calAnchorDate)}">${icons.plus(13)}<span>เพิ่มคาบ</span></button>
        </div>
      </div>
      <div class="cal-detail-list" id="cal-detail-list">
        ${initDetailListHtml}
      </div>
    </div>
  </div>

  <div class="panel exam-card" aria-labelledby="top-exams-title">
    <div class="panel-head">
      <h2 class="panel-title" id="top-exams-title">${icons.alert(16)}<span>ตารางสอบ (${escapeHtml(input.upcoming_exams.length)})</span></h2>
      <span class="muted small tabular">${escapeHtml(nearestExamHint)}</span>
    </div>
    <div class="row-list" id="top-exam-list" style="flex:1">
      ${examRowsHtml}
    </div>
  </div>
</section>

<div class="dash-grid">
  <div class="dash-main">
    <div class="week-section-bar">
      <h2 class="week-section-title">${icons.calendar(16)}<span>ตารางเรียนรายสัปดาห์</span><span class="muted small tabular">${escapeHtml(weekRangeLabel)}</span></h2>
      <div class="week-nav-group">
        <a class="btn btn-sm" href="/?week=${escapeHtml(input.week.prev_week)}" aria-label="สัปดาห์ก่อน">${icons.chevronLeft(15)}<span>ก่อนหน้า</span></a>
        <a class="btn btn-sm" href="/">สัปดาห์นี้</a>
        <a class="btn btn-sm" href="/?week=${escapeHtml(input.week.next_week)}" aria-label="สัปดาห์หน้า"><span>ถัดไป</span>${icons.chevronRight(15)}</a>
      </div>
    </div>

    <div class="week-days-stack">
      ${dayPanelsHtml}
    </div>
  </div>

  <aside class="dash-rail" aria-label="งานด่วนและโปรเจกต์">
    <section class="panel" aria-labelledby="rail-tasks-title">
      <div class="panel-head">
        <h2 class="panel-title" id="rail-tasks-title">${icons.checkSquare(16)}<span>งานด่วนและกำลังจะถึง</span></h2>
        <a href="/tasks" class="panel-link">ทั้งหมด (${escapeHtml(input.task_stats.open)})</a>
      </div>
      <div class="row-list" id="dash-task-list">
        ${railTasksHtml}
      </div>
    </section>

    <section class="panel" aria-labelledby="rail-projects-title">
      <div class="panel-head">
        <h2 class="panel-title" id="rail-projects-title">${icons.folder(16)}<span>โปรเจกต์ที่กำลังทำ (${escapeHtml(activeProjects.length)})</span></h2>
        <a href="/courses?tab=projects" class="panel-link">จัดการ</a>
      </div>
      <div class="row-list">
        ${projectsRowsHtml}
      </div>
    </section>
  </aside>
</div>

<div class="dash-bottom">
  <section class="panel" aria-labelledby="courses-overview-title">
    <div class="panel-head">
      <h2 class="panel-title" id="courses-overview-title">${icons.bookOpen(16)}<span>รายวิชาทั้งหมด (${escapeHtml(input.courses.length)})</span></h2>
      <a href="/courses" class="panel-link">จัดการวิชาและเอกสาร</a>
    </div>
    <div class="table-wrap" role="region" tabindex="0" aria-label="ตารางภาพรวมรายวิชา">
      <table class="data-table">
        <thead>
          <tr>
            <th>รายวิชา</th>
            <th>เวลาเรียน</th>
            <th>คาบถัดไป</th>
            <th>งานและเดดไลน์</th>
            <th>ลิงก์</th>
          </tr>
        </thead>
        <tbody>
          ${coursesTableRows}
        </tbody>
      </table>
    </div>
  </section>

  <section class="panel" aria-labelledby="rail-sync-title">
    <div class="panel-head">
      <h2 class="panel-title" id="rail-sync-title">${icons.refresh(16)}<span>ซิงก์และระบบอัตโนมัติ</span></h2>
      <span class="muted small tabular">เอกสาร ${escapeHtml(input.resources_count)}</span>
    </div>
    <div class="sync-grid">
      <div class="sync-cell">
        <div class="sync-label">Calendar</div>
        <div class="sync-val">${escapeHtml(input.sync_telemetry.calendar_synced_count)} อีเวนต์</div>
      </div>
      <div class="sync-cell">
        <div class="sync-label">Drive Watch</div>
        <div class="sync-val">${escapeHtml(input.sync_telemetry.drive_watch_count)} โฟลเดอร์</div>
      </div>
      <div class="sync-cell">
        <div class="sync-label">แจ้งเตือนแล้ว</div>
        <div class="sync-val">${escapeHtml(input.sync_telemetry.notifications_sent_count)} ครั้ง</div>
      </div>
    </div>
    <details class="disclosure" id="ops-panel" style="border:0;border-radius:0;box-shadow:none">
      <summary>
        <span class="panel-title" style="font-size:0.875rem"><span>สั่งซิงก์ปฏิทิน ตรวจ Drive หรือส่งแจ้งเตือน</span></span>
        <span class="chev">${icons.chevronDown(15)}</span>
      </summary>
      <div class="disclosure-body">
        <p class="muted small" style="margin:0 0 10px">พรีวิวด้วย Dry-Run ก่อนทุกครั้ง แล้วค่อยกดยืนยัน Apply</p>
        <div class="action-row" style="margin-top:0">
          <button type="button" class="btn btn-sm" id="btn-sync-dry">${icons.calendar(14)}<span>Sync Calendar</span></button>
          <button type="button" class="btn btn-sm" id="btn-drive-dry">${icons.cloud(14)}<span>Check Drive</span></button>
          <button type="button" class="btn btn-sm" id="btn-notify-morning">${icons.bell(14)}<span>Morning Digest</span></button>
        </div>
        <div class="action-row" id="apply-row" style="display:none">
          <button type="button" class="btn btn-sm btn-primary" id="btn-sync-apply" style="display:none">ยืนยัน Apply Sync Calendar</button>
          <button type="button" class="btn btn-sm btn-primary" id="btn-drive-apply" style="display:none">ยืนยัน Apply Drive Check</button>
          <button type="button" class="btn btn-sm btn-primary" id="btn-morning-apply" style="display:none">ยืนยันส่ง Morning Digest</button>
        </div>
        <div id="utility-output" class="utility-output" style="display:none"></div>

        <form id="custom-alert-form" class="form-grid" style="margin-top:14px;padding-top:14px;border-top:1px solid var(--border)">
          <div class="form-full" style="font-weight:600;font-size:0.84rem">ส่งข้อความแจ้งเตือนด่วนเข้า Telegram / Discord</div>
          <label class="field">
            <span>หัวข้อ (ไม่บังคับ)</span>
            <input type="text" name="title" placeholder="เช่น เตือนส่งงานคืนนี้">
          </label>
          <label class="field">
            <span>ช่องทาง</span>
            <select name="channel">
              <option value="all">ทุกช่องทางที่ตั้งค่าไว้</option>
              <option value="discord">Discord</option>
              <option value="telegram">Telegram</option>
            </select>
          </label>
          <label class="field form-full">
            <span>ข้อความ</span>
            <input type="text" name="message" required placeholder="พิมพ์ข้อความแจ้งเตือน...">
          </label>
          <div class="form-full action-row" style="margin-top:0">
            <button type="submit" class="btn btn-sm btn-primary">${icons.bell(14)}<span>ส่งแจ้งเตือนตอนนี้</span></button>
          </div>
        </form>
      </div>
    </details>
  </section>
</div>

<dialog class="modal" id="quick-task-dialog" closedby="any" aria-labelledby="quick-task-dialog-title">
  <div class="panel-head">
    <h1 class="panel-title" id="quick-task-dialog-title">เพิ่มงานหรือตั้งเตือนความจำ</h1>
    <button type="button" class="btn btn-ghost btn-icon" data-close-dialog="quick-task-dialog" aria-label="ปิดหน้าต่าง">${icons.x(16)}</button>
  </div>
  <form id="dash-quick-task-form" class="panel-body form-grid">
    <label class="field form-full">
      <span>ชื่องาน / สิ่งที่ต้องเตือน</span>
      <input type="text" name="title" required placeholder="เช่น HW 07 หรือ เตือนส่งเอกสารก่อนเที่ยง" autofocus>
    </label>
    <label class="field">
      <span>ประเภท</span>
      <select name="type">${taskTypeOptions}</select>
    </label>
    <label class="field">
      <span>ความสำคัญ</span>
      <select name="priority">${taskPriorityOptions}</select>
    </label>
    <label class="field">
      <span>รายวิชา</span>
      <select name="course_code">${optionalCourseOptions}</select>
    </label>
    <label class="field">
      <span>โปรเจกต์</span>
      <select name="project_id">${optionalProjectOptions}</select>
    </label>
    <label class="field">
      <span>วันครบกำหนด (+07:00)</span>
      <input type="date" name="due_date" value="${escapeHtml(input.today)}">
    </label>
    <label class="field">
      <span>เวลา</span>
      <input type="time" name="due_time" value="23:59">
    </label>
    <label class="field">
      <span>น้ำหนักคะแนน (%)</span>
      <input type="number" name="weight_pct" min="0" max="100" step="0.5" placeholder="เช่น 5">
    </label>
    <label class="field">
      <span>โน้ตเพิ่มเติม</span>
      <input type="text" name="notes" placeholder="รายละเอียด (ไม่บังคับ)">
    </label>
    <div class="form-full action-row" style="justify-content:flex-end;margin-top:4px">
      <button type="button" class="btn" data-close-dialog="quick-task-dialog">ยกเลิก</button>
      <button type="submit" class="btn btn-primary">บันทึกงาน</button>
    </div>
  </form>
</dialog>

<dialog class="modal" id="add-session-dialog" closedby="any" aria-labelledby="add-session-dialog-title">
  <div class="panel-head">
    <h1 class="panel-title" id="add-session-dialog-title">เพิ่มหรือแก้ไขคาบเรียน</h1>
    <button type="button" class="btn btn-ghost btn-icon" data-close-dialog="add-session-dialog" aria-label="ปิดหน้าต่าง">${icons.x(16)}</button>
  </div>
  <form id="add-session-form" class="panel-body form-grid">
    <label class="field">
      <span>รายวิชา</span>
      <select name="course_code" required>${courseOptions}</select>
    </label>
    <label class="field">
      <span>สถานะคาบ</span>
      <select name="status">${statusOptions}</select>
    </label>
    <label class="field">
      <span>วันที่ (+07:00)</span>
      <input type="date" name="date" required value="${escapeHtml(input.today)}">
    </label>
    <div class="form-grid" style="gap:8px">
      <label class="field">
        <span>เริ่ม</span>
        <input type="time" name="start_time" value="09:30">
      </label>
      <label class="field">
        <span>สิ้นสุด</span>
        <input type="time" name="end_time" value="11:00">
      </label>
    </div>
    <label class="field form-full">
      <span>หัวข้อคาบเรียน</span>
      <input type="text" name="title" required placeholder="เช่น Lecture 14: Integration Testing" autofocus>
    </label>
    <label class="field">
      <span>เอกสารประกอบ</span>
      <input type="text" name="readings" placeholder="เช่น Handout #12 (ถ้ามี)">
    </label>
    <label class="field">
      <span>หมายเหตุ</span>
      <input type="text" name="override_note" placeholder="เหตุผลงดคลาสหรือชดเชย (ถ้ามี)">
    </label>
    <div class="form-full action-row" style="justify-content:flex-end;margin-top:4px">
      <button type="button" class="btn" data-close-dialog="add-session-dialog">ยกเลิก</button>
      <button type="submit" class="btn btn-primary">บันทึกคาบเรียน</button>
    </div>
  </form>
</dialog>

<dialog class="modal" id="override-dialog" closedby="any" aria-labelledby="override-dialog-title">
  <div class="panel-head">
    <h1 class="panel-title" id="override-dialog-title">เปลี่ยนสถานะคาบเรียน</h1>
    <button type="button" class="btn btn-ghost btn-icon" data-close-dialog="override-dialog" aria-label="ปิดหน้าต่าง">${icons.x(16)}</button>
  </div>
  <form id="override-form" class="panel-body form-grid">
    <input type="hidden" name="course_code">
    <input type="hidden" name="date">
    <div class="form-full muted small" id="override-meta"></div>
    <label class="field form-full">
      <span>สถานะใหม่</span>
      <select name="status">${statusOptions}</select>
    </label>
    <label class="field form-full">
      <span>หมายเหตุ / เหตุผล</span>
      <input type="text" name="override_note" required placeholder="เช่น อาจารย์แจ้งงดคลาส" autofocus>
    </label>
    <div class="form-full action-row" style="justify-content:flex-end;margin-top:4px">
      <button type="button" class="btn" data-close-dialog="override-dialog">ยกเลิก</button>
      <button type="submit" class="btn btn-primary">บันทึกสถานะ</button>
    </div>
  </form>
</dialog>`;

  const scriptJs = `
(function () {
  var totalTasks = ${JSON.stringify(input.task_stats.total)};
  var doneTasks = ${JSON.stringify(input.task_stats.done)};
  var urgentTasks = ${JSON.stringify(input.task_stats.urgent)};

  // Interactive Monthly Calendar + Combined Exam Schedule controller
  var calDays = ${safeJsonForScript(input.calendar_days)};
  var calToday = ${safeJsonForScript(input.today)};
  var calSelected = ${safeJsonForScript(calAnchorDate)};
  var calYear = ${JSON.stringify(calYear)};
  var calMonth = ${JSON.stringify(calMonthIdx)};
  var TH_MONTHS_FULL = ${safeJsonForScript(THAI_MONTHS_FULL)};
  var TH_MONTHS_SHORT = ${safeJsonForScript(THAI_MONTHS_SHORT)};
  var TH_WEEKDAYS = ${safeJsonForScript(THAI_WEEKDAYS)};
  var SESSION_LABELS = { class: 'CLASS', no_class: 'NO CLASS', self_study: 'SELF-STUDY', exam: 'EXAM', makeup: 'MAKEUP' };
  var TASK_TYPE_LABELS = { assignment: 'งานส่ง', homework: 'การบ้าน', quiz: 'ควิซ', exam: 'สอบ', project: 'โปรเจกต์', reading: 'อ่านเอง', reminder: 'เตือนความจำ' };

  var calMonthLabelEl = document.getElementById('cal-month-label');
  var calGridEl = document.getElementById('cal-grid');
  var calDetailHeadingEl = document.getElementById('cal-detail-heading');
  var calDetailIsoEl = document.getElementById('cal-detail-iso');
  var calDetailWeekLinkEl = document.getElementById('cal-detail-week-link');
  var calDetailAddBtnEl = document.getElementById('cal-detail-add-btn');
  var calDetailListEl = document.getElementById('cal-detail-list');
  var calCardEl = document.getElementById('monthly-calendar');

  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function formatDayHeading(dateStr) {
    var parts = dateStr.split('-');
    var y = Number(parts[0]);
    var m = Number(parts[1]) - 1;
    var d = Number(parts[2]);
    var dow = new Date(Date.UTC(y, m, d)).getUTCDay();
    return (TH_WEEKDAYS[dow] || '') + ' ' + d + ' ' + (TH_MONTHS_SHORT[m] || '');
  }

  function makeEl(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function syncExamHighlights() {
    var examBtns = document.querySelectorAll('[data-cal-jump]');
    examBtns.forEach(function (btn) {
      btn.classList.toggle('is-active-exam', btn.getAttribute('data-cal-jump') === calSelected);
    });
  }

  function renderCalendarDetail(dateStr) {
    if (calDetailHeadingEl) calDetailHeadingEl.textContent = formatDayHeading(dateStr);
    if (calDetailIsoEl) calDetailIsoEl.textContent = dateStr;
    if (calDetailWeekLinkEl) calDetailWeekLinkEl.setAttribute('href', '/?week=' + encodeURIComponent(dateStr));
    if (calDetailAddBtnEl) calDetailAddBtnEl.setAttribute('data-open-add-session', dateStr);
    if (!calDetailListEl) return;

    var dayData = calDays[dateStr];
    var nodes = [];
    var sessions = (dayData && dayData.sessions) ? dayData.sessions : [];
    var tasks = (dayData && dayData.tasks) ? dayData.tasks : [];

    sessions.forEach(function (s) {
      var item = makeEl('div', 'cal-detail-item');
      var main = makeEl('div', 'cal-detail-main');
      var meta = makeEl('div');
      meta.style.display = 'flex';
      meta.style.alignItems = 'center';
      meta.style.gap = '6px';
      meta.style.flexWrap = 'wrap';
      meta.appendChild(makeEl('span', 'badge badge-' + s.status, SESSION_LABELS[s.status] || s.status));
      var codeEl = makeEl('span', 'mono', s.course_code);
      codeEl.style.fontWeight = '600';
      meta.appendChild(codeEl);
      if (s.room) meta.appendChild(makeEl('span', 'muted small', 'ห้อง ' + s.room));
      main.appendChild(meta);
      var titleEl = makeEl('div', '', s.title);
      titleEl.style.fontWeight = '600';
      titleEl.style.color = 'var(--text)';
      main.appendChild(titleEl);
      item.appendChild(main);
      var tStr = (s.start_time && s.end_time) ? (s.start_time + '–' + s.end_time) : 'TBA';
      var timeEl = makeEl('span', 'mono muted', tStr);
      timeEl.style.whiteSpace = 'nowrap';
      item.appendChild(timeEl);
      nodes.push(item);
    });

    tasks.forEach(function (t) {
      var tone = t.status === 'done'
        ? 'badge-ok'
        : ((t.type === 'exam' || t.is_overdue) ? 'badge-danger' : 'badge-warn');
      var item = makeEl('div', 'cal-detail-item');
      var main = makeEl('div', 'cal-detail-main');
      var meta = makeEl('div');
      meta.style.display = 'flex';
      meta.style.alignItems = 'center';
      meta.style.gap = '6px';
      meta.style.flexWrap = 'wrap';
      meta.appendChild(makeEl('span', 'badge ' + tone, TASK_TYPE_LABELS[t.type] || t.type));
      if (t.course_code) {
        var codeEl = makeEl('span', 'mono', t.course_code);
        codeEl.style.fontWeight = '600';
        meta.appendChild(codeEl);
      }
      if (t.weight_pct !== null && t.weight_pct !== undefined) {
        meta.appendChild(makeEl('span', 'muted small tabular', t.weight_pct + '%'));
      }
      main.appendChild(meta);
      var titleEl = makeEl('div', '', t.title);
      titleEl.style.fontWeight = '600';
      titleEl.style.color = 'var(--text)';
      main.appendChild(titleEl);
      item.appendChild(main);
      var timeEl = makeEl('span', 'mono muted', t.due_time || '');
      timeEl.style.whiteSpace = 'nowrap';
      item.appendChild(timeEl);
      nodes.push(item);
    });

    if (nodes.length === 0) {
      nodes.push(makeEl('div', 'muted small', 'ไม่มีคาบเรียนหรือกำหนดส่งงานในวันนี้'));
    }
    calDetailListEl.replaceChildren.apply(calDetailListEl, nodes);
    syncExamHighlights();
  }

  function renderCalendarMonth() {
    if (!calGridEl) return;
    if (calMonthLabelEl) {
      calMonthLabelEl.textContent = (TH_MONTHS_FULL[calMonth] || '') + ' ' + calYear;
    }
    var firstDow = new Date(Date.UTC(calYear, calMonth, 1)).getUTCDay();
    var offset = (firstDow + 6) % 7;
    var daysInMonth = new Date(Date.UTC(calYear, calMonth + 1, 0)).getUTCDate();
    var totalCells = Math.ceil((offset + daysInMonth) / 7) * 7;
    var frag = document.createDocumentFragment();

    for (var i = 0; i < totalCells; i++) {
      var d = new Date(Date.UTC(calYear, calMonth, 1 - offset + i));
      var y = d.getUTCFullYear();
      var m = d.getUTCMonth();
      var dayNum = d.getUTCDate();
      var dateStr = String(y).padStart(4, '0') + '-' + pad2(m + 1) + '-' + pad2(dayNum);
      var inMonth = (y === calYear && m === calMonth);
      var dayData = calDays[dateStr];
      var daySessions = (dayData && dayData.sessions) ? dayData.sessions : [];
      var dayTasks = (dayData && dayData.tasks) ? dayData.tasks : [];

      var hasExam = daySessions.some(function (s) { return s.status === 'exam'; })
        || dayTasks.some(function (t) { return t.type === 'exam' && t.status !== 'done'; });
      var hasClass = daySessions.some(function (s) { return s.status === 'class' || s.status === 'makeup'; });
      var hasNonClass = daySessions.some(function (s) { return s.status === 'no_class' || s.status === 'self_study'; });
      var hasDue = dayTasks.some(function (t) { return t.status !== 'done' && t.type !== 'exam'; });
      var hasAny = hasExam || hasClass || hasDue || hasNonClass;
      var isToday = dateStr === calToday;
      var isSelected = dateStr === calSelected;

      var classes = ['cal-cell'];
      if (!inMonth) classes.push('is-out');
      if (hasAny && !hasExam) classes.push('is-has-event');
      if (hasExam) classes.push('is-exam');
      if (isToday) classes.push('is-today');
      if (isSelected) classes.push('is-selected');

      var btn = makeEl('button', classes.join(' '));
      btn.type = 'button';
      btn.setAttribute('data-cal-date', dateStr);
      btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
      btn.setAttribute('aria-label', formatDayHeading(dateStr));
      btn.appendChild(makeEl('span', 'cal-cell-num', dayNum));

      var dotsWrap = makeEl('span', 'cal-cell-dots');
      dotsWrap.setAttribute('aria-hidden', 'true');
      if (hasExam) dotsWrap.appendChild(makeEl('span', 'day-dot day-dot-exam'));
      if (hasClass) dotsWrap.appendChild(makeEl('span', 'day-dot day-dot-class'));
      if (hasDue) dotsWrap.appendChild(makeEl('span', 'day-dot day-dot-due'));
      if (!hasExam && !hasClass && hasNonClass) dotsWrap.appendChild(makeEl('span', 'day-dot day-dot-muted'));
      btn.appendChild(dotsWrap);
      frag.appendChild(btn);
    }

    calGridEl.replaceChildren(frag);
  }

  function selectCalendarDate(dateStr, scrollIntoView) {
    if (!dateStr || dateStr.length < 10) return;
    calSelected = dateStr;
    var targetY = Number(dateStr.slice(0, 4));
    var targetM = Number(dateStr.slice(5, 7)) - 1;
    if (!isNaN(targetY) && !isNaN(targetM)) {
      calYear = targetY;
      calMonth = targetM;
    }
    renderCalendarMonth();
    renderCalendarDetail(dateStr);
    if (scrollIntoView && calCardEl && window.innerWidth < 960) {
      var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      calCardEl.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
    }
  }

  var btnPrevMonth = document.getElementById('cal-prev-month');
  var btnNextMonth = document.getElementById('cal-next-month');
  var btnCalToday = document.getElementById('cal-today-btn');
  if (btnPrevMonth) {
    btnPrevMonth.addEventListener('click', function () {
      calMonth -= 1;
      if (calMonth < 0) { calMonth = 11; calYear -= 1; }
      renderCalendarMonth();
    });
  }
  if (btnNextMonth) {
    btnNextMonth.addEventListener('click', function () {
      calMonth += 1;
      if (calMonth > 11) { calMonth = 0; calYear += 1; }
      renderCalendarMonth();
    });
  }
  if (btnCalToday) {
    btnCalToday.addEventListener('click', function () {
      selectCalendarDate(calToday, false);
    });
  }
  if (calGridEl) {
    calGridEl.addEventListener('click', function (ev) {
      var cellBtn = ev.target.closest('[data-cal-date]');
      if (!cellBtn) return;
      selectCalendarDate(cellBtn.getAttribute('data-cal-date'), false);
    });
  }
  var topExamListEl = document.getElementById('top-exam-list');
  if (topExamListEl) {
    topExamListEl.addEventListener('click', function (ev) {
      var jumpBtn = ev.target.closest('[data-cal-jump]');
      if (!jumpBtn) return;
      selectCalendarDate(jumpBtn.getAttribute('data-cal-jump'), true);
    });
  }

  function syncMetricDisplay() {
    var pct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;
    var progEl = document.querySelector('[data-metric-progress]');
    var pctEl = document.querySelector('[data-metric-pct]');
    var barEl = document.querySelector('[data-metric-bar]');
    var urgEl = document.querySelector('[data-metric-urgent]');
    if (progEl) progEl.textContent = doneTasks + ' / ' + totalTasks + ' เสร็จแล้ว';
    if (pctEl) pctEl.textContent = pct + '%';
    if (barEl) {
      barEl.style.width = pct + '%';
      barEl.classList.toggle('is-ok', pct === 100);
    }
    if (urgEl) urgEl.textContent = Math.max(0, urgentTasks) + ' รายการ';
  }

  var out = document.getElementById('utility-output');
  var applyRow = document.getElementById('apply-row');
  var btnSyncDry = document.getElementById('btn-sync-dry');
  var btnSyncApply = document.getElementById('btn-sync-apply');
  var btnDriveDry = document.getElementById('btn-drive-dry');
  var btnDriveApply = document.getElementById('btn-drive-apply');
  var btnMorningDry = document.getElementById('btn-notify-morning');
  var btnMorningApply = document.getElementById('btn-morning-apply');

  function showOut(text) {
    if (!out) return;
    out.style.display = 'block';
    out.textContent = text;
  }
  function showApply(which) {
    if (!applyRow) return;
    applyRow.style.display = 'flex';
    btnSyncApply.style.display = which === 'sync' ? 'inline-flex' : 'none';
    btnDriveApply.style.display = which === 'drive' ? 'inline-flex' : 'none';
    btnMorningApply.style.display = which === 'morning' ? 'inline-flex' : 'none';
  }

  if (btnSyncDry) {
    btnSyncDry.addEventListener('click', async function () {
      btnSyncDry.disabled = true;
      try {
        var d = await apiPost('/api/sync/calendar', { dry_run: true });
        var changes = (d.actions || []).filter(function (a) { return a.action !== 'skip'; });
        var lines = ['[Calendar Dry-Run] created=' + d.created + ' updated=' + d.updated + ' deleted=' + d.deleted + ' skipped=' + d.skipped];
        changes.slice(0, 8).forEach(function (a) { lines.push('- [' + a.action.toUpperCase() + '] ' + a.summary); });
        if (changes.length > 8) lines.push('... และอีก ' + (changes.length - 8) + ' รายการ');
        showOut(lines.join('\\n'));
        showApply('sync');
      } catch (e) { showOut('Error: ' + e.message); }
      finally { btnSyncDry.disabled = false; }
    });
  }

  if (btnSyncApply) {
    btnSyncApply.addEventListener('click', async function () {
      btnSyncApply.disabled = true;
      try {
        var d = await apiPost('/api/sync/calendar', { dry_run: false });
        showOut('[Calendar APPLIED] created=' + d.created + ' updated=' + d.updated + ' deleted=' + d.deleted + ' skipped=' + d.skipped);
        btnSyncApply.style.display = 'none';
        showToast('ซิงก์ Google Calendar สำเร็จ');
      } catch (e) { showOut('Error: ' + e.message); }
      finally { btnSyncApply.disabled = false; }
    });
  }

  if (btnDriveDry) {
    btnDriveDry.addEventListener('click', async function () {
      btnDriveDry.disabled = true;
      try {
        var d = await apiPost('/api/sync/drive', { dry_run: true });
        var lines = ['[Drive Dry-Run] folders=' + d.checked_folders + ' new_files=' + d.total_new_files];
        (d.folders || []).forEach(function (f) {
          (f.new_files || []).forEach(function (file) { lines.push('- [' + f.course_code + '] ' + file.name); });
        });
        showOut(lines.join('\\n'));
        showApply('drive');
      } catch (e) { showOut('Error: ' + e.message); }
      finally { btnDriveDry.disabled = false; }
    });
  }

  if (btnDriveApply) {
    btnDriveApply.addEventListener('click', async function () {
      btnDriveApply.disabled = true;
      try {
        var d = await apiPost('/api/sync/drive', { dry_run: false });
        showOut('[Drive APPLIED] new_files=' + d.total_new_files + ' resources=' + d.resources_upserted + ' notifications=' + d.notifications_sent);
        btnDriveApply.style.display = 'none';
        showToast('ตรวจ Drive สำเร็จ');
      } catch (e) { showOut('Error: ' + e.message); }
      finally { btnDriveApply.disabled = false; }
    });
  }

  if (btnMorningDry) {
    btnMorningDry.addEventListener('click', async function () {
      btnMorningDry.disabled = true;
      try {
        var d = await apiPost('/api/notify/run', { mode: 'morning', dry_run: true });
        var preview = (d.messages || []).map(function (m) { return m.text; }).join('\\n---\\n');
        var warn = (d.warnings || []).length ? ('\\n[Warning] ' + d.warnings.join('; ')) : '';
        showOut((preview || 'ไม่มีข้อความ') + warn);
        showApply('morning');
      } catch (e) { showOut('Error: ' + e.message); }
      finally { btnMorningDry.disabled = false; }
    });
  }

  if (btnMorningApply) {
    btnMorningApply.addEventListener('click', async function () {
      btnMorningApply.disabled = true;
      try {
        var d = await apiPost('/api/notify/run', { mode: 'morning', dry_run: false });
        showOut('[Morning Sent] sent=' + d.sent_count + ' skipped_dup=' + d.skipped_duplicate_count + ((d.warnings || []).length ? (' | ' + d.warnings.join('; ')) : ''));
        btnMorningApply.style.display = 'none';
        showToast('ส่ง Morning Digest แล้ว');
      } catch (e) { showOut('Error: ' + e.message); }
      finally { btnMorningApply.disabled = false; }
    });
  }

  var alertForm = document.getElementById('custom-alert-form');
  if (alertForm) {
    alertForm.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var fd = new FormData(alertForm);
      var payload = {
        message: String(fd.get('message') || '').trim(),
        channel: String(fd.get('channel') || 'all'),
        dry_run: false
      };
      var title = String(fd.get('title') || '').trim();
      if (title) payload.title = title;
      try {
        var d = await apiPost('/api/notify/send', payload);
        showOut('[Custom Alert] sent=' + d.sent_count + ((d.warnings || []).length ? ('\\n' + d.warnings.join('; ')) : '') + '\\n' + d.text);
        alertForm.reset();
        showToast(d.sent_count > 0 ? 'ส่งแจ้งเตือนเรียบร้อย' : 'พรีวิวข้อความแล้ว (ยังไม่ได้ตั้งค่าช่องทาง)');
      } catch (e) { showToast('ส่งไม่สำเร็จ: ' + e.message); }
    });
  }

  var quickTaskDialog = document.getElementById('quick-task-dialog');
  var quickTaskForm = document.getElementById('dash-quick-task-form');
  if (quickTaskForm) {
    quickTaskForm.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var fd = new FormData(quickTaskForm);
      var dueDate = String(fd.get('due_date') || '').trim();
      var dueTime = String(fd.get('due_time') || '23:59').trim();
      var weightRaw = String(fd.get('weight_pct') || '').trim();
      var payload = {
        title: String(fd.get('title') || '').trim(),
        type: String(fd.get('type') || 'assignment'),
        status: 'todo',
        priority: String(fd.get('priority') || 'medium'),
        course_code: String(fd.get('course_code') || '').trim() || null,
        project_id: String(fd.get('project_id') || '').trim() || null,
        due_at: dueDate ? (dueDate + 'T' + (dueTime || '23:59') + ':00+07:00') : null,
        weight_pct: weightRaw ? Number(weightRaw) : null,
        notes: String(fd.get('notes') || '').trim() || null
      };
      try {
        await apiPost('/api/tasks', payload);
        if (quickTaskDialog) quickTaskDialog.close();
        showToast('เพิ่มงานเรียบร้อย');
        window.location.reload();
      } catch (e) { showToast('เพิ่มงานไม่สำเร็จ: ' + e.message); }
    });
  }

  var addSessionDialog = document.getElementById('add-session-dialog');
  var addSessionForm = document.getElementById('add-session-form');
  if (addSessionForm) {
    addSessionForm.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var fd = new FormData(addSessionForm);
      var payload = {
        course_code: String(fd.get('course_code') || '').trim(),
        date: String(fd.get('date') || '').trim(),
        status: String(fd.get('status') || 'class'),
        title: String(fd.get('title') || '').trim(),
        start_time: String(fd.get('start_time') || '').trim() || null,
        end_time: String(fd.get('end_time') || '').trim() || null,
        readings: String(fd.get('readings') || '').trim() || null,
        override_note: String(fd.get('override_note') || '').trim() || null
      };
      try {
        await apiPost('/api/sessions', payload);
        if (addSessionDialog) addSessionDialog.close();
        showToast('บันทึกคาบเรียนเรียบร้อย');
        window.location.reload();
      } catch (e) { showToast('บันทึกไม่สำเร็จ: ' + e.message); }
    });
  }

  async function toggleDashTask(toggleBtn, showUndo) {
    var taskId = toggleBtn.getAttribute('data-toggle-task');
    var row = toggleBtn.closest('[data-dash-task-row]');
    var wasDone = row ? row.classList.contains('is-done') : false;
    var isUrgentRow = row && row.getAttribute('data-urgent') === '1';
    toggleBtn.disabled = true;
    try {
      var data = await apiPost('/api/tasks/' + encodeURIComponent(taskId) + '/toggle', {});
      var isDone = data.task && data.task.status === 'done';
      if (row) {
        row.classList.toggle('is-done', isDone);
        toggleBtn.setAttribute('aria-pressed', isDone ? 'true' : 'false');
      }
      if (isDone !== wasDone) {
        doneTasks += isDone ? 1 : -1;
        if (isUrgentRow) urgentTasks += isDone ? -1 : 1;
        syncMetricDisplay();
      }
      if (showUndo) {
        showToast(isDone ? 'ติ๊กงานเสร็จแล้ว' : 'ย้อนกลับเป็นค้างทำ', {
          undoLabel: 'เลิกทำ',
          durationMs: 8000,
          onUndo: function () { toggleDashTask(toggleBtn, false); }
        });
      } else {
        showToast('ย้อนกลับสถานะแล้ว');
      }
    } catch (e) {
      showToast('ผิดพลาด: ' + e.message);
    } finally {
      toggleBtn.disabled = false;
    }
  }

  var ovDialog = document.getElementById('override-dialog');
  var ovForm = document.getElementById('override-form');
  var ovMeta = document.getElementById('override-meta');
  document.addEventListener('click', async function (ev) {
    var closeBtn = ev.target.closest('[data-close-dialog]');
    if (closeBtn) {
      var targetDlg = document.getElementById(closeBtn.getAttribute('data-close-dialog'));
      if (targetDlg) targetDlg.close();
      return;
    }

    var openTaskBtn = ev.target.closest('[data-open-quick-task]');
    if (openTaskBtn && quickTaskDialog) {
      quickTaskDialog.showModal();
      return;
    }

    var openSessBtn = ev.target.closest('[data-open-add-session]');
    if (openSessBtn && addSessionDialog && addSessionForm) {
      var presetDate = openSessBtn.getAttribute('data-open-add-session');
      if (presetDate && addSessionForm.elements.date) {
        addSessionForm.elements.date.value = presetDate;
      }
      addSessionDialog.showModal();
      return;
    }

    var toggleBtn = ev.target.closest('[data-toggle-task]');
    if (toggleBtn) {
      toggleDashTask(toggleBtn, true);
      return;
    }

    var ovBtn = ev.target.closest('[data-open-override]');
    if (ovBtn && ovDialog && ovForm) {
      ovForm.elements.course_code.value = ovBtn.getAttribute('data-course') || '';
      ovForm.elements.date.value = ovBtn.getAttribute('data-date') || '';
      ovForm.elements.status.value = ovBtn.getAttribute('data-status') || 'class';
      ovForm.elements.override_note.value = ovBtn.getAttribute('data-note') || '';
      ovMeta.textContent = (ovBtn.getAttribute('data-course') || '') + ' (' + (ovBtn.getAttribute('data-date') || '') + ') ' + (ovBtn.getAttribute('data-title') || '');
      ovDialog.showModal();
      return;
    }

    var delBtn = ev.target.closest('[data-delete-session]');
    if (delBtn) {
      if (!armTwoStepButton(delBtn, 'ยืนยันลบ?')) return;
      var sid = delBtn.getAttribute('data-delete-session');
      delBtn.disabled = true;
      try {
        await apiPost('/api/sessions/delete', { id: sid });
        var row = delBtn.closest('.row-item');
        if (row) row.remove();
        showToast('ลบคาบเรียนแล้ว');
      } catch (e) {
        delBtn.disabled = false;
        showToast('ลบไม่สำเร็จ: ' + e.message);
      }
    }
  });

  if (ovForm) {
    ovForm.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var fd = new FormData(ovForm);
      try {
        await apiPost('/api/sessions/override', {
          course_code: String(fd.get('course_code') || ''),
          date: String(fd.get('date') || ''),
          status: String(fd.get('status') || 'class'),
          override_note: String(fd.get('override_note') || '').trim()
        });
        ovDialog.close();
        showToast('อัปเดตสถานะคาบแล้ว');
        window.location.reload();
      } catch (e) { showToast('ผิดพลาด: ' + e.message); }
    });
  }
})();`;

  return renderLayout({
    title: "ภาพรวมการเรียน",
    activeTab: "week",
    pendingProposalsCount: input.pending_proposals_count,
    todayLabel: input.today,
    authenticated: true,
    bodyHtml,
    scriptJs,
  });
}

export interface TasksPageInput {
  tasks: TaskOverviewItem[];
  courses: CourseRow[];
  projects: ProjectWithOpenTasks[];
  activeCourse: string | null;
  viewProjects: boolean;
  viewReminders: boolean;
  today: string;
  pendingProposalsCount: number;
}

function renderTaskRowHtml(t: TaskOverviewItem): string {
  const isDone = t.status === "done";
  const courseBadge = t.course_code
    ? `<span class="badge badge-class">${escapeHtml(t.course_code)}</span>`
    : "";
  const projectBadge = t.project_id
    ? `<span class="badge badge-makeup">${escapeHtml(t.project_id)}</span>`
    : "";
  const typeBadge =
    t.type === "reminder"
      ? `<span class="badge badge-warn">${icons.bell(12)}<span>เตือนความจำ</span></span>`
      : t.type === "exam"
        ? `<span class="badge badge-exam">สอบ</span>`
        : `<span class="badge badge-muted">${escapeHtml(taskTypeLabel(t.type))}</span>`;
  const priorityBadge =
    t.priority === "critical"
      ? `<span class="badge badge-danger">critical</span>`
      : t.priority === "high"
        ? `<span class="badge badge-warn">high</span>`
        : "";
  const weight =
    t.weight_pct !== null
      ? `<span class="tabular">${escapeHtml(t.weight_pct)}%</span>`
      : "";

  let dueBadge = `<span class="muted">ไม่ระบุวันส่ง</span>`;
  if (t.due_at) {
    const dtLabel = formatThaiShortDateTime(t.due_at);
    if (isDone) {
      dueBadge = `<span class="tabular">ส่ง ${escapeHtml(dtLabel)}</span>`;
    } else if (t.is_overdue) {
      dueBadge = `<span class="badge badge-danger">เกินกำหนด ${escapeHtml(dtLabel)}</span>`;
    } else if (t.ms_remaining !== null && t.ms_remaining <= URGENT_WINDOW_MS) {
      dueBadge = `<span class="badge badge-warn">${escapeHtml(formatRemainingThai(t.ms_remaining))} (${escapeHtml(dtLabel)})</span>`;
    } else if (t.days_remaining !== null) {
      dueBadge = `<span class="tabular">อีก ${escapeHtml(t.days_remaining)} วัน (${escapeHtml(dtLabel)})</span>`;
    }
  }

  const notesHtml = t.notes
    ? `<div class="muted small" style="margin-top:4px">${escapeHtml(t.notes)}</div>`
    : "";

  const searchBlob =
    `${t.title} ${t.course_code ?? ""} ${t.project_id ?? ""} ${t.notes ?? ""} ${t.type}`.toLowerCase();
  const dueDatePart = t.due_at ? extractBangkokDate(t.due_at) : "";
  const dueTimePart = t.due_at ? t.due_at.slice(11, 16) : "";

  return `<div class="row-item${isDone ? " is-done" : ""}" data-task-row data-task-id="${escapeHtml(t.id)}" data-search="${escapeHtml(searchBlob)}">
  <div class="task-item">
    <button type="button" class="task-check-btn" data-toggle-task="${escapeHtml(t.id)}" aria-label="สลับสถานะ ${escapeHtml(t.title)}" aria-pressed="${isDone ? "true" : "false"}">${icons.check(14)}</button>
    <div class="task-body">
      <div class="item-title">${escapeHtml(t.title)}</div>
      <div class="meta-row">
        ${typeBadge}
        ${courseBadge}
        ${projectBadge}
        ${priorityBadge}
        ${dueBadge}
        ${weight}
      </div>
      ${notesHtml}
    </div>
    <div class="row-actions">
      <button type="button" class="btn btn-ghost btn-icon"
        data-edit-task
        data-id="${escapeHtml(t.id)}"
        data-title="${escapeHtml(t.title)}"
        data-type="${escapeHtml(t.type)}"
        data-status="${escapeHtml(t.status)}"
        data-priority="${escapeHtml(t.priority)}"
        data-course="${escapeHtml(t.course_code ?? "")}"
        data-project="${escapeHtml(t.project_id ?? "")}"
        data-due-date="${escapeHtml(dueDatePart)}"
        data-due-time="${escapeHtml(dueTimePart)}"
        data-weight="${escapeHtml(t.weight_pct ?? "")}"
        data-notes="${escapeHtml(t.notes ?? "")}"
        aria-label="แก้ไข ${escapeHtml(t.title)}" title="แก้ไข">${icons.edit(15)}</button>
      <button type="button" class="btn btn-ghost btn-icon"
        data-delete-task="${escapeHtml(t.id)}"
        aria-label="ลบ ${escapeHtml(t.title)}" title="ลบ">${icons.trash(15)}</button>
    </div>
  </div>
</div>`;
}

export function renderTasksPage(input: TasksPageInput): string {
  const isAll =
    !input.activeCourse && !input.viewProjects && !input.viewReminders;
  const pillsHtml = [
    `<a class="pill${isAll ? " active" : ""}" href="/tasks">ทั้งหมด</a>`,
    `<a class="pill${input.viewReminders ? " active" : ""}" href="/tasks?view=reminders">${icons.bell(14)}<span>เตือนความจำ</span></a>`,
    ...input.courses.map(
      (c) =>
        `<a class="pill${input.activeCourse === c.code ? " active" : ""}" href="/tasks?course=${encodeURIComponent(c.code)}">${escapeHtml(c.code)}</a>`,
    ),
    `<a class="pill${input.viewProjects ? " active" : ""}" href="/tasks?view=projects">${icons.folder(14)}<span>โปรเจกต์</span></a>`,
  ].join("");

  const urgentTasks: TaskOverviewItem[] = [];
  const upcomingTasks: TaskOverviewItem[] = [];
  const doneTasks: TaskOverviewItem[] = [];

  for (const t of input.tasks) {
    if (t.status === "done") {
      doneTasks.push(t);
    } else if (
      t.is_overdue ||
      (t.ms_remaining !== null && t.ms_remaining <= URGENT_WINDOW_MS)
    ) {
      urgentTasks.push(t);
    } else {
      upcomingTasks.push(t);
    }
  }

  const courseOptions = [
    `<option value="">— ไม่ระบุวิชา —</option>`,
    ...input.courses.map(
      (c) =>
        `<option value="${escapeHtml(c.code)}"${input.activeCourse === c.code ? " selected" : ""}>${escapeHtml(c.code)} ${escapeHtml(c.name)}</option>`,
    ),
  ].join("");

  const projectOptions = [
    `<option value="">— ไม่ระบุโปรเจกต์ —</option>`,
    ...input.projects.map(
      (p) =>
        `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`,
    ),
  ].join("");

  const typeOptions = TASK_TYPES.map(
    (ty) =>
      `<option value="${escapeHtml(ty)}"${input.viewReminders && ty === "reminder" ? " selected" : ""}>${escapeHtml(taskTypeLabel(ty))} (${escapeHtml(ty)})</option>`,
  ).join("");

  const priorityOptions = TASK_PRIORITIES.map(
    (pr) =>
      `<option value="${escapeHtml(pr)}"${pr === "medium" ? " selected" : ""}>${escapeHtml(pr)}</option>`,
  ).join("");

  const projectsOverviewHtml = input.viewProjects
    ? `<div class="section-heading"><span>โปรเจกต์ที่กำลังทำ</span><span class="tabular">${escapeHtml(input.projects.length)}</span></div>
<div class="panel">
  <div class="row-list">
    ${input.projects
      .map((p) => {
        const repo =
          p.repo_url && isSafeExternalUrl(p.repo_url)
            ? `<a href="${escapeHtml(p.repo_url)}" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;gap:4px">${icons.externalLink(13)}<span>Repo</span></a>`
            : "";
        return `<div class="row-item">
  <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
    <div class="item-title">${escapeHtml(p.name)}</div>
    <span class="badge badge-warn">งานค้าง ${escapeHtml(p.open_tasks_count)}</span>
  </div>
  <div class="meta-row">
    ${p.course_code ? `<span class="badge badge-class">${escapeHtml(p.course_code)}</span>` : ""}
    ${p.next_milestone ? `<span>เป้าหมาย: ${escapeHtml(p.next_milestone)}</span>` : ""}
    ${repo}
  </div>
</div>`;
      })
      .join("\n")}
  </div>
</div>`
    : "";

  const openTotal = urgentTasks.length + upcomingTasks.length;

  const bodyHtml = `
<div class="page-head">
  <div>
    <h1 class="page-title">งานและเตือนความจำ</h1>
    <p class="page-subtitle">
      <span id="tasks-open-summary">ค้าง ${escapeHtml(openTotal)} รายการ</span>
      <span id="tasks-done-summary">เสร็จแล้ว ${escapeHtml(doneTasks.length)} รายการ</span>
    </p>
  </div>
</div>

<div class="toolbar-row">
  <div class="search-box">
    ${icons.search(15)}
    <input type="search" id="task-search" placeholder="ค้นหางาน รหัสวิชา หรือโน้ต..." aria-label="ค้นหางาน">
  </div>
  <span id="search-match-count" class="filter-count-pill" style="display:none"></span>
</div>

<div class="pills" role="navigation" aria-label="กรองรายการงาน">${pillsHtml}</div>

<details class="disclosure" id="quick-add-box">
  <summary>
    <span class="panel-title">${icons.plus(16)}<span>เพิ่มงานหรือตั้งเตือนความจำ</span></span>
    <span class="chev">${icons.chevronDown(15)}</span>
  </summary>
  <div class="disclosure-body">
    <form id="quick-add-form" class="form-grid">
      <label class="field form-full">
        <span>ชื่องาน / สิ่งที่ต้องเตือน</span>
        <input type="text" name="title" required placeholder="เช่น HW 07 หรือ เตือนส่งเอกสารก่อนเที่ยง">
      </label>
      <label class="field">
        <span>ประเภท</span>
        <select name="type">${typeOptions}</select>
      </label>
      <label class="field">
        <span>ความสำคัญ</span>
        <select name="priority">${priorityOptions}</select>
      </label>
      <label class="field">
        <span>รายวิชา</span>
        <select name="course_code">${courseOptions}</select>
      </label>
      <label class="field">
        <span>โปรเจกต์</span>
        <select name="project_id">${projectOptions}</select>
      </label>
      <label class="field">
        <span>วันครบกำหนด / วันเตือน (+07:00)</span>
        <input type="date" name="due_date" value="${escapeHtml(input.today)}">
      </label>
      <label class="field">
        <span>เวลา</span>
        <input type="time" name="due_time" value="23:59">
      </label>
      <label class="field">
        <span>น้ำหนักคะแนน (%)</span>
        <input type="number" name="weight_pct" min="0" max="100" step="0.5" placeholder="เช่น 5">
      </label>
      <label class="field">
        <span>โน้ตเพิ่มเติม</span>
        <input type="text" name="notes" placeholder="รายละเอียด (ไม่บังคับ)">
      </label>
      <div class="form-full">
        <button type="submit" class="btn btn-primary">บันทึกงาน</button>
      </div>
    </form>
  </div>
</details>

<div id="search-empty-box" class="panel" style="display:none">
  <div class="empty-state">
    <span id="search-empty-text">ไม่พบงานที่ตรงกับคำค้นหา</span>
    <button type="button" class="btn btn-sm" id="btn-clear-search">ล้างคำค้น</button>
  </div>
</div>

${projectsOverviewHtml}

<div class="section-heading">
  <span>ด่วน / เกินกำหนด (≤ 72 ชม.)</span>
  <span class="tabular" id="urgent-section-count">${escapeHtml(urgentTasks.length)}</span>
</div>
<div class="panel" id="urgent-list">
  <div class="row-list">
    ${urgentTasks.length === 0 ? `<div class="row-item muted small">ไม่มีงานด่วนภายใน 72 ชม.</div>` : urgentTasks.map(renderTaskRowHtml).join("\n")}
  </div>
</div>

<div class="section-heading">
  <span>กำลังจะถึง</span>
  <span class="tabular" id="upcoming-section-count">${escapeHtml(upcomingTasks.length)}</span>
</div>
<div class="panel" id="upcoming-list">
  <div class="row-list">
    ${upcomingTasks.length === 0 ? `<div class="row-item muted small">ไม่มีงานค้างเพิ่มเติม</div>` : upcomingTasks.map(renderTaskRowHtml).join("\n")}
  </div>
</div>

<details class="disclosure">
  <summary>
    <span class="panel-title"><span>เสร็จแล้ว</span><span class="badge badge-ok tabular" id="done-count">${escapeHtml(doneTasks.length)}</span></span>
    <span class="chev">${icons.chevronDown(15)}</span>
  </summary>
  <div class="row-list" id="done-list">
    ${doneTasks.length === 0 ? `<div class="row-item muted small">ยังไม่มีงานที่เสร็จแล้ว</div>` : doneTasks.map(renderTaskRowHtml).join("\n")}
  </div>
</details>

<dialog class="modal" id="edit-task-dialog" closedby="any" aria-labelledby="edit-task-title">
  <div class="panel-head">
    <h1 class="panel-title" id="edit-task-title">แก้ไขงาน / เตือนความจำ</h1>
    <button type="button" class="btn btn-ghost btn-icon" data-close-dialog="edit-task-dialog" aria-label="ปิดหน้าต่าง">${icons.x(16)}</button>
  </div>
  <form id="edit-task-form" class="panel-body form-grid">
    <input type="hidden" name="id">
    <input type="hidden" name="status">
    <label class="field form-full">
      <span>ชื่องาน</span>
      <input type="text" name="title" required autofocus>
    </label>
    <label class="field">
      <span>ประเภท</span>
      <select name="type">${typeOptions}</select>
    </label>
    <label class="field">
      <span>ความสำคัญ</span>
      <select name="priority">${priorityOptions}</select>
    </label>
    <label class="field">
      <span>รายวิชา</span>
      <select name="course_code">${courseOptions}</select>
    </label>
    <label class="field">
      <span>โปรเจกต์</span>
      <select name="project_id">${projectOptions}</select>
    </label>
    <label class="field">
      <span>วันครบกำหนด</span>
      <input type="date" name="due_date">
    </label>
    <label class="field">
      <span>เวลา</span>
      <input type="time" name="due_time">
    </label>
    <label class="field">
      <span>น้ำหนักคะแนน (%)</span>
      <input type="number" name="weight_pct" min="0" max="100" step="0.5">
    </label>
    <label class="field">
      <span>โน้ต</span>
      <input type="text" name="notes">
    </label>
    <div class="form-full action-row" style="justify-content:flex-end;margin-top:4px">
      <button type="button" class="btn" data-close-dialog="edit-task-dialog">ยกเลิก</button>
      <button type="submit" class="btn btn-primary">บันทึกการแก้ไข</button>
    </div>
  </form>
</dialog>`;

  const scriptJs = `
(function () {
  var openCount = ${JSON.stringify(openTotal)};
  var doneCount = ${JSON.stringify(doneTasks.length)};

  function syncTaskCounts() {
    var openEl = document.getElementById('tasks-open-summary');
    var doneEl = document.getElementById('tasks-done-summary');
    var doneBadge = document.getElementById('done-count');
    if (openEl) openEl.textContent = 'ค้าง ' + Math.max(0, openCount) + ' รายการ';
    if (doneEl) doneEl.textContent = 'เสร็จแล้ว ' + Math.max(0, doneCount) + ' รายการ';
    if (doneBadge) doneBadge.textContent = String(Math.max(0, doneCount));
  }

  var searchInput = document.getElementById('task-search');
  var matchCountEl = document.getElementById('search-match-count');
  var emptyBox = document.getElementById('search-empty-box');
  var emptyText = document.getElementById('search-empty-text');
  var clearBtn = document.getElementById('btn-clear-search');

  function applySearchFilter(syncUrl) {
    if (!searchInput) return;
    var q = searchInput.value.trim().toLowerCase();
    var rows = document.querySelectorAll('[data-task-row]');
    var total = rows.length;
    var shown = 0;
    rows.forEach(function (row) {
      var hay = row.getAttribute('data-search') || '';
      var match = !q || hay.indexOf(q) !== -1;
      row.style.display = match ? '' : 'none';
      if (match) shown += 1;
    });
    if (matchCountEl) {
      if (q) {
        matchCountEl.textContent = 'แสดง ' + shown + ' จาก ' + total;
        matchCountEl.style.display = 'inline-block';
      } else {
        matchCountEl.style.display = 'none';
      }
    }
    if (emptyBox) {
      emptyBox.style.display = q && shown === 0 ? 'block' : 'none';
      if (emptyText && q) emptyText.textContent = 'ไม่พบงานที่ตรงกับ "' + searchInput.value.trim() + '"';
    }
    if (syncUrl && window.history && window.history.replaceState) {
      var u = new URL(window.location.href);
      if (q) u.searchParams.set('q', searchInput.value.trim());
      else u.searchParams.delete('q');
      window.history.replaceState(null, '', u.toString());
    }
  }

  if (searchInput) {
    var initQ = new URLSearchParams(window.location.search).get('q');
    if (initQ) {
      searchInput.value = initQ;
      applySearchFilter(false);
    }
    searchInput.addEventListener('input', function () { applySearchFilter(true); });
  }
  if (clearBtn && searchInput) {
    clearBtn.addEventListener('click', function () {
      searchInput.value = '';
      applySearchFilter(true);
      searchInput.focus();
    });
  }

  async function toggleTaskRow(toggleBtn, showUndo) {
    var taskId = toggleBtn.getAttribute('data-toggle-task');
    var row = toggleBtn.closest('[data-task-row]');
    var wasDone = row ? row.classList.contains('is-done') : false;
    toggleBtn.disabled = true;
    try {
      var data = await apiPost('/api/tasks/' + encodeURIComponent(taskId) + '/toggle', {});
      var isDone = data.task && data.task.status === 'done';
      if (row) {
        row.classList.toggle('is-done', isDone);
        toggleBtn.setAttribute('aria-pressed', isDone ? 'true' : 'false');
      }
      if (isDone !== wasDone) {
        doneCount += isDone ? 1 : -1;
        openCount += isDone ? -1 : 1;
        syncTaskCounts();
      }
      if (showUndo) {
        showToast(isDone ? 'ติ๊กเสร็จแล้ว' : 'ย้อนกลับเป็นค้างทำ', {
          undoLabel: 'เลิกทำ',
          durationMs: 8000,
          onUndo: function () { toggleTaskRow(toggleBtn, false); }
        });
      } else {
        showToast('ย้อนกลับสถานะแล้ว');
      }
    } catch (e) {
      showToast('ผิดพลาด: ' + e.message);
    } finally {
      toggleBtn.disabled = false;
    }
  }

  var editDialog = document.getElementById('edit-task-dialog');
  var editForm = document.getElementById('edit-task-form');

  document.addEventListener('click', async function (ev) {
    var closeBtn = ev.target.closest('[data-close-dialog]');
    if (closeBtn) {
      var dlg = document.getElementById(closeBtn.getAttribute('data-close-dialog'));
      if (dlg) dlg.close();
      return;
    }

    var toggleBtn = ev.target.closest('[data-toggle-task]');
    if (toggleBtn) {
      toggleTaskRow(toggleBtn, true);
      return;
    }

    var editBtn = ev.target.closest('[data-edit-task]');
    if (editBtn && editDialog && editForm) {
      editForm.elements.id.value = editBtn.getAttribute('data-id') || '';
      editForm.elements.status.value = editBtn.getAttribute('data-status') || 'todo';
      editForm.elements.title.value = editBtn.getAttribute('data-title') || '';
      editForm.elements.type.value = editBtn.getAttribute('data-type') || 'assignment';
      editForm.elements.priority.value = editBtn.getAttribute('data-priority') || 'medium';
      editForm.elements.course_code.value = editBtn.getAttribute('data-course') || '';
      editForm.elements.project_id.value = editBtn.getAttribute('data-project') || '';
      editForm.elements.due_date.value = editBtn.getAttribute('data-due-date') || '';
      editForm.elements.due_time.value = editBtn.getAttribute('data-due-time') || '23:59';
      editForm.elements.weight_pct.value = editBtn.getAttribute('data-weight') || '';
      editForm.elements.notes.value = editBtn.getAttribute('data-notes') || '';
      editDialog.showModal();
      return;
    }

    var delBtn = ev.target.closest('[data-delete-task]');
    if (delBtn) {
      if (!armTwoStepButton(delBtn, 'ยืนยันลบ?')) return;
      var tid = delBtn.getAttribute('data-delete-task');
      delBtn.disabled = true;
      try {
        await apiPost('/api/tasks/' + encodeURIComponent(tid) + '/delete', {});
        var trow = delBtn.closest('[data-task-row]');
        if (trow) {
          var wasDone = trow.classList.contains('is-done');
          trow.remove();
          if (wasDone) doneCount -= 1; else openCount -= 1;
          syncTaskCounts();
        }
        showToast('ลบงานเรียบร้อย');
      } catch (e) {
        delBtn.disabled = false;
        showToast('ลบไม่สำเร็จ: ' + e.message);
      }
    }
  });

  function buildTaskPayload(fd, includeId) {
    var dueDate = String(fd.get('due_date') || '').trim();
    var dueTime = String(fd.get('due_time') || '23:59').trim();
    var weightRaw = String(fd.get('weight_pct') || '').trim();
    var payload = {
      title: String(fd.get('title') || '').trim(),
      type: String(fd.get('type') || 'assignment'),
      status: String(fd.get('status') || 'todo'),
      priority: String(fd.get('priority') || 'medium'),
      course_code: String(fd.get('course_code') || '').trim() || null,
      project_id: String(fd.get('project_id') || '').trim() || null,
      due_at: dueDate ? (dueDate + 'T' + (dueTime || '23:59') + ':00+07:00') : null,
      weight_pct: weightRaw ? Number(weightRaw) : null,
      notes: String(fd.get('notes') || '').trim() || null
    };
    if (includeId) {
      var idVal = String(fd.get('id') || '').trim();
      if (idVal) payload.id = idVal;
    }
    return payload;
  }

  var form = document.getElementById('quick-add-form');
  if (form) {
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      try {
        await apiPost('/api/tasks', buildTaskPayload(new FormData(form), false));
        showToast('เพิ่มงานเรียบร้อย');
        window.location.reload();
      } catch (e) { showToast('เพิ่มงานไม่สำเร็จ: ' + e.message); }
    });
  }

  if (editForm) {
    editForm.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      try {
        await apiPost('/api/tasks', buildTaskPayload(new FormData(editForm), true));
        editDialog.close();
        showToast('บันทึกการแก้ไขแล้ว');
        window.location.reload();
      } catch (e) { showToast('แก้ไขไม่สำเร็จ: ' + e.message); }
    });
  }
})();`;

  return renderLayout({
    title: "งานและเดดไลน์",
    activeTab: "tasks",
    pendingProposalsCount: input.pendingProposalsCount,
    todayLabel: input.today,
    authenticated: true,
    bodyHtml,
    scriptJs,
  });
}

export interface CoursesHubPageInput {
  tab: "courses" | "projects" | "resources";
  courses: CourseListItem[];
  projects: ProjectWithOpenTasks[];
  resources: ResourceRow[];
  driveWatches: DriveWatchedFolderRow[];
  today: string;
  pendingProposalsCount: number;
}

export function renderCoursesHubPage(input: CoursesHubPageInput): string {
  const pillsHtml = `
<div class="pills" role="navigation" aria-label="หมวดวิชาและโปรเจกต์">
  <a class="pill${input.tab === "courses" ? " active" : ""}" href="/courses?tab=courses">รายวิชา (${escapeHtml(input.courses.length)})</a>
  <a class="pill${input.tab === "projects" ? " active" : ""}" href="/courses?tab=projects">โปรเจกต์ (${escapeHtml(input.projects.length)})</a>
  <a class="pill${input.tab === "resources" ? " active" : ""}" href="/courses?tab=resources">ลิงก์และ Drive (${escapeHtml(input.resources.length + input.driveWatches.length)})</a>
</div>`;

  const courseSelectOptions = [
    `<option value="">— ไม่ระบุวิชา —</option>`,
    ...input.courses.map(
      (c) =>
        `<option value="${escapeHtml(c.code)}">${escapeHtml(c.code)} ${escapeHtml(c.name)}</option>`,
    ),
  ].join("");

  const requiredCourseSelectOptions = input.courses
    .map(
      (c) =>
        `<option value="${escapeHtml(c.code)}">${escapeHtml(c.code)} ${escapeHtml(c.name)}</option>`,
    )
    .join("");

  const projectSelectOptions = [
    `<option value="">— ไม่ระบุโปรเจกต์ —</option>`,
    ...input.projects.map(
      (p) =>
        `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`,
    ),
  ].join("");

  const projectStatusOptions = PROJECT_STATUSES.map(
    (st) => `<option value="${escapeHtml(st)}">${escapeHtml(st)}</option>`,
  ).join("");

  const resourceKindOptions = RESOURCE_KINDS.map(
    (k) => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`,
  ).join("");

  let sectionHtml = "";

  if (input.tab === "courses") {
    const rows =
      input.courses.length === 0
        ? `<div class="row-item muted small">ยังไม่มีรายวิชา กดเพิ่มรายวิชาด้านบนได้เลย</div>`
        : input.courses
            .map((c) => {
              const lmsLink =
                c.lms_url && isSafeExternalUrl(c.lms_url)
                  ? `<a href="${escapeHtml(c.lms_url)}" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;gap:4px">${icons.externalLink(13)}<span>LMS</span></a>`
                  : "";
              const driveLink =
                c.drive_url && isSafeExternalUrl(c.drive_url)
                  ? `<a href="${escapeHtml(c.drive_url)}" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;gap:4px">${icons.cloud(13)}<span>Drive</span></a>`
                  : "";
              return `<div class="row-item" data-course-row="${escapeHtml(c.code)}">
  <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px">
    <div style="min-width:0">
      <div class="meta-row" style="margin-top:0;margin-bottom:4px">
        <span class="badge badge-class mono">${escapeHtml(c.code)}</span>
        <span class="badge badge-muted">${escapeHtml(c.term)}</span>
        ${c.room ? `<span class="badge badge-muted">ห้อง ${escapeHtml(c.room)}</span>` : ""}
      </div>
      <div class="item-title">${escapeHtml(c.name)}</div>
      <div class="meta-row">
        ${c.instructor ? `<span>${escapeHtml(c.instructor)}</span>` : ""}
        ${c.schedule_summary ? `<span>${escapeHtml(c.schedule_summary)}</span>` : ""}
        <span class="tabular">${escapeHtml(c.sessions_count)} คาบ</span>
        <a href="/tasks?course=${encodeURIComponent(c.code)}">งานค้าง ${escapeHtml(c.open_tasks_count)}</a>
        ${lmsLink}
        ${driveLink}
      </div>
    </div>
    <div class="row-actions">
      <button type="button" class="btn btn-ghost btn-icon" data-delete-course="${escapeHtml(c.code)}" data-course-name="${escapeHtml(c.name)}" aria-label="ลบวิชา ${escapeHtml(c.code)}" title="ลบวิชา">${icons.trash(15)}</button>
    </div>
  </div>
</div>`;
            })
            .join("\n");

    sectionHtml = `
<details class="disclosure">
  <summary>
    <span class="panel-title">${icons.plus(16)}<span>เพิ่มหรือแก้ไขรายวิชา</span></span>
    <span class="chev">${icons.chevronDown(15)}</span>
  </summary>
  <div class="disclosure-body">
    <form id="course-form" class="form-grid">
      <label class="field">
        <span>รหัสวิชา</span>
        <input type="text" name="code" required placeholder="เช่น 261499">
      </label>
      <label class="field">
        <span>เทอม</span>
        <input type="text" name="term" required value="2/2569">
      </label>
      <label class="field form-full">
        <span>ชื่อวิชา</span>
        <input type="text" name="name" required placeholder="เช่น Computer Engineering Project">
      </label>
      <label class="field">
        <span>อาจารย์ผู้สอน</span>
        <input type="text" name="instructor" placeholder="(ไม่บังคับ)">
      </label>
      <label class="field">
        <span>ห้องเรียน</span>
        <input type="text" name="room" placeholder="เช่น 413A">
      </label>
      <label class="field form-full">
        <span>เวลาเรียนโดยสรุป</span>
        <input type="text" name="schedule_summary" placeholder="เช่น Mon & Thu 09:30–11:00">
      </label>
      <label class="field">
        <span>ลิงก์ LMS / Mango</span>
        <input type="url" name="lms_url" placeholder="https://...">
      </label>
      <label class="field">
        <span>ลิงก์ Google Drive</span>
        <input type="url" name="drive_url" placeholder="https://...">
      </label>
      <div class="form-full">
        <button type="submit" class="btn btn-primary">บันทึกรายวิชา</button>
      </div>
    </form>
  </div>
</details>
<div class="panel"><div class="row-list">${rows}</div></div>`;
  } else if (input.tab === "projects") {
    const rows =
      input.projects.length === 0
        ? `<div class="row-item muted small">ยังไม่มีโปรเจกต์</div>`
        : input.projects
            .map((p) => {
              const statusTone =
                p.status === "done"
                  ? "badge-ok"
                  : p.status === "paused"
                    ? "badge-warn"
                    : "badge-class";
              const repo =
                p.repo_url && isSafeExternalUrl(p.repo_url)
                  ? `<a href="${escapeHtml(p.repo_url)}" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;gap:4px">${icons.externalLink(13)}<span>GitHub</span></a>`
                  : "";
              return `<div class="row-item" data-project-row="${escapeHtml(p.id)}">
  <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px">
    <div style="min-width:0">
      <div class="meta-row" style="margin-top:0;margin-bottom:4px">
        <span class="badge ${statusTone}">${escapeHtml(p.status)}</span>
        <span class="mono muted">${escapeHtml(p.id)}</span>
        ${p.course_code ? `<span class="badge badge-class">${escapeHtml(p.course_code)}</span>` : ""}
        <span class="badge badge-warn">งานค้าง ${escapeHtml(p.open_tasks_count)}</span>
      </div>
      <div class="item-title">${escapeHtml(p.name)}</div>
      <div class="meta-row">
        ${p.next_milestone ? `<span>เป้าหมาย: ${escapeHtml(p.next_milestone)}</span>` : ""}
        ${repo}
      </div>
      ${p.notes ? `<div class="muted small" style="margin-top:4px">${escapeHtml(p.notes)}</div>` : ""}
    </div>
    <div class="row-actions">
      <button type="button" class="btn btn-ghost btn-icon" data-delete-project="${escapeHtml(p.id)}" data-project-name="${escapeHtml(p.name)}" aria-label="ลบโปรเจกต์ ${escapeHtml(p.name)}" title="ลบโปรเจกต์">${icons.trash(15)}</button>
    </div>
  </div>
</div>`;
            })
            .join("\n");

    sectionHtml = `
<details class="disclosure">
  <summary>
    <span class="panel-title">${icons.plus(16)}<span>เพิ่มหรือแก้ไขโปรเจกต์</span></span>
    <span class="chev">${icons.chevronDown(15)}</span>
  </summary>
  <div class="disclosure-body">
    <form id="project-form" class="form-grid">
      <label class="field">
        <span>ชื่อโปรเจกต์</span>
        <input type="text" name="name" required placeholder="เช่น StudyOS">
      </label>
      <label class="field">
        <span>สถานะ</span>
        <select name="status">${projectStatusOptions}</select>
      </label>
      <label class="field">
        <span>เชื่อมกับรายวิชา</span>
        <select name="course_code">${courseSelectOptions}</select>
      </label>
      <label class="field">
        <span>ลิงก์ Repo</span>
        <input type="url" name="repo_url" placeholder="https://github.com/...">
      </label>
      <label class="field form-full">
        <span>Milestone ถัดไป</span>
        <input type="text" name="next_milestone" placeholder="เป้าหมายถัดไป">
      </label>
      <label class="field form-full">
        <span>โน้ต</span>
        <input type="text" name="notes" placeholder="รายละเอียดเพิ่มเติม">
      </label>
      <div class="form-full">
        <button type="submit" class="btn btn-primary">บันทึกโปรเจกต์</button>
      </div>
    </form>
  </div>
</details>
<div class="panel"><div class="row-list">${rows}</div></div>`;
  } else {
    const resRows =
      input.resources.length === 0
        ? `<div class="row-item muted small">ยังไม่มีลิงก์หรือเอกสาร</div>`
        : input.resources
            .map((r) => {
              const linkHtml = isSafeExternalUrl(r.url)
                ? `<a href="${escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;gap:4px">${icons.externalLink(13)}<span>เปิดลิงก์</span></a>`
                : `<span class="mono muted">${escapeHtml(r.url)}</span>`;
              return `<div class="row-item" data-resource-row="${escapeHtml(r.id)}">
  <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px">
    <div style="min-width:0">
      <div class="meta-row" style="margin-top:0;margin-bottom:4px">
        <span class="badge badge-muted">${escapeHtml(r.kind)}</span>
        ${r.course_code ? `<span class="badge badge-class">${escapeHtml(r.course_code)}</span>` : ""}
        ${r.project_id ? `<span class="badge badge-makeup">${escapeHtml(r.project_id)}</span>` : ""}
      </div>
      <div class="item-title">${escapeHtml(r.title)}</div>
      <div class="meta-row">${linkHtml}</div>
    </div>
    <div class="row-actions">
      <button type="button" class="btn btn-ghost btn-icon" data-delete-resource="${escapeHtml(r.id)}" aria-label="ลบลิงก์ ${escapeHtml(r.title)}" title="ลบลิงก์">${icons.trash(15)}</button>
    </div>
  </div>
</div>`;
            })
            .join("\n");

    const watchRows =
      input.driveWatches.length === 0
        ? `<div class="row-item muted small">ยังไม่มีโฟลเดอร์ Google Drive ที่ติดตาม</div>`
        : input.driveWatches
            .map((w) => {
              return `<div class="row-item" data-watch-row="${escapeHtml(w.id)}">
  <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px">
    <div style="min-width:0">
      <div class="meta-row" style="margin-top:0;margin-bottom:4px">
        <span class="badge badge-class">${escapeHtml(w.course_code)}</span>
        <span class="mono muted">${escapeHtml(w.folder_id)}</span>
      </div>
      <div class="item-title">${escapeHtml(w.label)}</div>
      <div class="meta-row"><span>ตรวจล่าสุด: ${escapeHtml(w.last_checked_at ?? "ยังไม่เคยตรวจ")}</span></div>
    </div>
    <div class="row-actions">
      <button type="button" class="btn btn-ghost btn-icon" data-delete-watch="${escapeHtml(w.id)}" aria-label="ลบโฟลเดอร์ติดตาม ${escapeHtml(w.label)}" title="ลบ">${icons.trash(15)}</button>
    </div>
  </div>
</div>`;
            })
            .join("\n");

    sectionHtml = `
<details class="disclosure">
  <summary>
    <span class="panel-title">${icons.link(16)}<span>เพิ่มลิงก์เอกสาร / โน้ต</span></span>
    <span class="chev">${icons.chevronDown(15)}</span>
  </summary>
  <div class="disclosure-body">
    <form id="resource-form" class="form-grid">
      <label class="field form-full">
        <span>ชื่อเอกสาร / ลิงก์</span>
        <input type="text" name="title" required placeholder="เช่น Syllabus 2/2569">
      </label>
      <label class="field">
        <span>ประเภท</span>
        <select name="kind">${resourceKindOptions}</select>
      </label>
      <label class="field">
        <span>รายวิชา</span>
        <select name="course_code">${courseSelectOptions}</select>
      </label>
      <label class="field">
        <span>โปรเจกต์</span>
        <select name="project_id">${projectSelectOptions}</select>
      </label>
      <label class="field">
        <span>URL หรือ Path</span>
        <input type="text" name="url" required placeholder="https://... หรือ path/to/note">
      </label>
      <div class="form-full">
        <button type="submit" class="btn btn-primary">บันทึกลิงก์</button>
      </div>
    </form>
  </div>
</details>

<div class="section-heading"><span>ลิงก์เอกสารและโน้ต</span><span class="tabular">${escapeHtml(input.resources.length)}</span></div>
<div class="panel"><div class="row-list">${resRows}</div></div>

<details class="disclosure">
  <summary>
    <span class="panel-title">${icons.cloud(16)}<span>เพิ่มโฟลเดอร์ Google Drive ที่เฝ้าดูไฟล์ใหม่</span></span>
    <span class="chev">${icons.chevronDown(15)}</span>
  </summary>
  <div class="disclosure-body">
    <form id="watch-form" class="form-grid">
      <label class="field">
        <span>รายวิชา</span>
        <select name="course_code" required>${requiredCourseSelectOptions}</select>
      </label>
      <label class="field">
        <span>Google Drive Folder ID</span>
        <input type="text" name="folder_id" required placeholder="เช่น 1NyGlxSSx9B1yfM_...">
      </label>
      <label class="field form-full">
        <span>ชื่อเรียกโฟลเดอร์</span>
        <input type="text" name="label" required placeholder="เช่น 261449 Lecture Slides">
      </label>
      <div class="form-full">
        <button type="submit" class="btn btn-primary">เพิ่มโฟลเดอร์ติดตาม</button>
      </div>
    </form>
  </div>
</details>

<div class="section-heading"><span>โฟลเดอร์ Drive ที่ติดตาม</span><span class="tabular">${escapeHtml(input.driveWatches.length)}</span></div>
<div class="panel"><div class="row-list">${watchRows}</div></div>`;
  }

  const bodyHtml = `
<div class="page-head">
  <div>
    <h1 class="page-title">วิชาและโปรเจกต์</h1>
    <p class="page-subtitle">จัดการรายวิชา โปรเจกต์ ลิงก์เอกสาร และโฟลเดอร์ Google Drive</p>
  </div>
</div>
${pillsHtml}
${sectionHtml}`;

  const scriptJs = `
(function () {
  function wireForm(id, endpoint, buildPayload, okMsg) {
    var f = document.getElementById(id);
    if (!f) return;
    f.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      try {
        await apiPost(endpoint, buildPayload(new FormData(f)));
        showToast(okMsg);
        window.location.reload();
      } catch (e) { showToast('ไม่สำเร็จ: ' + e.message); }
    });
  }

  wireForm('course-form', '/api/courses', function (fd) {
    return {
      code: String(fd.get('code') || '').trim(),
      term: String(fd.get('term') || '').trim(),
      name: String(fd.get('name') || '').trim(),
      instructor: String(fd.get('instructor') || '').trim() || null,
      room: String(fd.get('room') || '').trim() || null,
      schedule_summary: String(fd.get('schedule_summary') || '').trim() || null,
      lms_url: String(fd.get('lms_url') || '').trim() || null,
      drive_url: String(fd.get('drive_url') || '').trim() || null
    };
  }, 'บันทึกรายวิชาแล้ว');

  wireForm('project-form', '/api/projects', function (fd) {
    return {
      name: String(fd.get('name') || '').trim(),
      status: String(fd.get('status') || 'active'),
      course_code: String(fd.get('course_code') || '').trim() || null,
      repo_url: String(fd.get('repo_url') || '').trim() || null,
      next_milestone: String(fd.get('next_milestone') || '').trim() || null,
      notes: String(fd.get('notes') || '').trim() || null
    };
  }, 'บันทึกโปรเจกต์แล้ว');

  wireForm('resource-form', '/api/resources', function (fd) {
    return {
      action: 'upsert',
      title: String(fd.get('title') || '').trim(),
      kind: String(fd.get('kind') || 'handout'),
      course_code: String(fd.get('course_code') || '').trim() || null,
      project_id: String(fd.get('project_id') || '').trim() || null,
      url: String(fd.get('url') || '').trim()
    };
  }, 'บันทึกลิงก์แล้ว');

  wireForm('watch-form', '/api/drive-watches', function (fd) {
    return {
      action: 'upsert',
      course_code: String(fd.get('course_code') || '').trim(),
      folder_id: String(fd.get('folder_id') || '').trim(),
      label: String(fd.get('label') || '').trim()
    };
  }, 'เพิ่มโฟลเดอร์ติดตามแล้ว');

  async function handleTwoStepDelete(btn, endpoint, payload, okMsg) {
    if (!armTwoStepButton(btn, 'ยืนยันลบ?')) return;
    btn.disabled = true;
    try {
      await apiPost(endpoint, payload);
      var row = btn.closest('.row-item');
      if (row) row.remove();
      showToast(okMsg);
    } catch (e) {
      btn.disabled = false;
      showToast('ลบไม่สำเร็จ: ' + e.message);
    }
  }

  document.addEventListener('click', async function (ev) {
    var dc = ev.target.closest('[data-delete-course]');
    if (dc) {
      var code = dc.getAttribute('data-delete-course');
      var cname = dc.getAttribute('data-course-name') || code;
      var ok = await confirmDestructive({
        title: 'ลบรายวิชา ' + code + '?',
        body: 'การลบรายวิชา "' + cname + '" จะลบคาบเรียนและโฟลเดอร์ Drive ที่ผูกกับวิชานี้ทั้งหมด และไม่สามารถย้อนกลับได้',
        confirmLabel: 'ลบรายวิชา'
      });
      if (!ok) return;
      dc.disabled = true;
      try {
        await apiPost('/api/courses/' + encodeURIComponent(code) + '/delete', {});
        var crow = dc.closest('.row-item');
        if (crow) crow.remove();
        showToast('ลบรายวิชาแล้ว');
      } catch (e) {
        dc.disabled = false;
        showToast('ลบไม่สำเร็จ: ' + e.message);
      }
      return;
    }

    var dp = ev.target.closest('[data-delete-project]');
    if (dp) {
      var pid = dp.getAttribute('data-delete-project');
      var pname = dp.getAttribute('data-project-name') || pid;
      var okProj = await confirmDestructive({
        title: 'ลบโปรเจกต์ ' + pname + '?',
        body: 'โปรเจกต์ "' + pname + '" จะถูกลบถาวร (งานที่เคยผูกไว้จะยังอยู่แต่ไม่เชื่อมกับโปรเจกต์นี้)',
        confirmLabel: 'ลบโปรเจกต์'
      });
      if (!okProj) return;
      dp.disabled = true;
      try {
        await apiPost('/api/projects/' + encodeURIComponent(pid) + '/delete', {});
        var prow = dp.closest('.row-item');
        if (prow) prow.remove();
        showToast('ลบโปรเจกต์แล้ว');
      } catch (e) {
        dp.disabled = false;
        showToast('ลบไม่สำเร็จ: ' + e.message);
      }
      return;
    }

    var dr = ev.target.closest('[data-delete-resource]');
    if (dr) {
      var rid = dr.getAttribute('data-delete-resource');
      handleTwoStepDelete(dr, '/api/resources', { action: 'delete', id: rid }, 'ลบลิงก์แล้ว');
      return;
    }
    var dw = ev.target.closest('[data-delete-watch]');
    if (dw) {
      var wid = dw.getAttribute('data-delete-watch');
      handleTwoStepDelete(dw, '/api/drive-watches', { action: 'delete', id: wid }, 'ลบโฟลเดอร์ติดตามแล้ว');
    }
  });
})();`;

  return renderLayout({
    title: "วิชาและโปรเจกต์",
    activeTab: "courses",
    pendingProposalsCount: input.pendingProposalsCount,
    todayLabel: input.today,
    authenticated: true,
    bodyHtml,
    scriptJs,
  });
}

export interface ProposalsPageInput {
  proposals: IngestProposalRow[];
  tab: "pending" | "history";
  today: string;
  pendingProposalsCount: number;
}

function parseDiffSafe(rawJson: string): IngestDiffReport | null {
  try {
    return JSON.parse(rawJson) as IngestDiffReport;
  } catch {
    return null;
  }
}

function renderProposalCardHtml(p: IngestProposalRow): string {
  const diff = parseDiffSafe(p.diff_summary_json);
  const isPending = p.status === "pending";

  const statusBadge =
    p.status === "pending"
      ? `<span class="badge badge-warn">PENDING</span>`
      : p.status === "applied"
        ? `<span class="badge badge-ok">APPLIED</span>`
        : `<span class="badge badge-danger">${escapeHtml(p.status.toUpperCase())}</span>`;

  const summaryChips: string[] = [];
  if (diff) {
    if (diff.counts.create > 0) {
      summaryChips.push(
        `<span class="badge badge-ok tabular">+${escapeHtml(diff.counts.create)} create</span>`,
      );
    }
    if (diff.counts.update > 0) {
      summaryChips.push(
        `<span class="badge badge-class tabular">~${escapeHtml(diff.counts.update)} update</span>`,
      );
    }
    if (diff.counts.protected_done_status > 0) {
      summaryChips.push(
        `<span class="badge badge-warn tabular">${escapeHtml(diff.counts.protected_done_status)} protected</span>`,
      );
    }
  }

  const protectedWarning =
    diff && diff.counts.protected_done_status > 0
      ? `<div class="notice-box notice-warn">${icons.alert(16)}<span>protected_done_status: พบ ${escapeHtml(diff.counts.protected_done_status)} งานที่เสร็จแล้ว (done) ระบบจะไม่ย้อนกลับเป็น todo</span></div>`
      : "";

  const diffRows =
    diff && diff.entries.length > 0
      ? `<div class="table-wrap" role="region" tabindex="0" aria-label="ตารางเปรียบเทียบการเปลี่ยนแปลง"><table class="diff-table">
  <thead>
    <tr><th>การเปลี่ยน</th><th>รายการ</th><th>รายละเอียด (before → after)</th></tr>
  </thead>
  <tbody>
    ${diff.entries
      .map((entry) => {
        const opBadge =
          entry.operation === "create"
            ? `<span class="badge badge-ok">CREATE</span>`
            : entry.operation === "update"
              ? `<span class="badge badge-class">UPDATE</span>`
              : `<span class="badge badge-muted">UNCHANGED</span>`;
        const flagBadge = entry.flags.includes("protected_done_status")
          ? ` <span class="badge badge-warn">protected_done_status</span>`
          : "";
        const changesHtml =
          entry.changes.length === 0
            ? `<span class="muted">${entry.operation === "create" ? "รายการใหม่" : "ไม่มีฟิลด์เปลี่ยน"}</span>`
            : entry.changes
                .map(
                  (c) =>
                    `<div><span class="mono">${escapeHtml(c.field)}</span>: <span class="diff-before">${escapeHtml(c.before ?? "null")}</span> → <span class="diff-after">${escapeHtml(c.after ?? "null")}</span></div>`,
                )
                .join("");
        return `<tr>
  <td>${opBadge}</td>
  <td><div class="mono">${escapeHtml(entry.entity_type)}:${escapeHtml(entry.entity_id)}</div><div>${escapeHtml(entry.label)}${flagBadge}</div></td>
  <td>${changesHtml}</td>
</tr>`;
      })
      .join("\n")}
  </tbody>
</table></div>`
      : `<div class="muted small">ไม่มีรายละเอียด Diff</div>`;

  const reviewControls = isPending
    ? `<div style="margin-top:14px" data-review-controls="${escapeHtml(p.id)}">
  <label class="field">
    <span>หมายเหตุการตัดสินใจ (ไม่บังคับ)</span>
    <input type="text" data-note-for="${escapeHtml(p.id)}" placeholder="เช่น ตรวจเทียบกับ Mango แล้วตรงกัน">
  </label>
  <div class="action-row" style="justify-content:flex-end">
    <button type="button" class="btn btn-danger" data-proposal-action="reject" data-proposal-id="${escapeHtml(p.id)}">
      <span class="btn-swap">
        <span class="swap-idle">${icons.x(15)}<span>Reject</span></span>
        <span class="swap-busy">กำลังปฏิเสธ...</span>
      </span>
    </button>
    <button type="button" class="btn btn-ok" data-proposal-action="approve" data-proposal-id="${escapeHtml(p.id)}">
      <span class="btn-swap">
        <span class="swap-idle">${icons.check(15)}<span>Approve &amp; Apply</span></span>
        <span class="swap-busy">กำลังบันทึก...</span>
      </span>
    </button>
  </div>
</div>`
    : `<div class="meta-row" style="margin-top:12px"><span>ตัดสินใจเมื่อ: ${escapeHtml(p.decided_at ?? "-")}</span>${p.decision_note ? `<span>โน้ต: ${escapeHtml(p.decision_note)}</span>` : ""}</div>`;

  return `<article class="panel" data-proposal-card="${escapeHtml(p.id)}" tabindex="0">
  <div class="panel-head">
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0">
      <span class="mono" style="font-weight:600">${escapeHtml(p.id)}</span>
      ${summaryChips.join("")}
    </div>
    <span data-proposal-status-badge="${escapeHtml(p.id)}">${statusBadge}</span>
  </div>
  <div class="panel-body">
    <div class="meta-row" style="margin-top:0;margin-bottom:10px">
      <span class="badge badge-makeup">${escapeHtml(p.source_kind)}</span>
      ${p.course_code ? `<span class="badge badge-class">${escapeHtml(p.course_code)}</span>` : ""}
      <span>${escapeHtml(p.source_ref)}</span>
      <span class="tabular">${escapeHtml(p.created_at)}</span>
    </div>
    ${protectedWarning}
    ${diffRows}
    ${reviewControls}
  </div>
</article>`;
}

export function renderProposalsPage(input: ProposalsPageInput): string {
  const pendingRows = input.proposals.filter((p) => p.status === "pending");
  const historyRows = input.proposals.filter((p) => p.status !== "pending");
  const visibleRows = input.tab === "pending" ? pendingRows : historyRows;

  const pillsHtml = `
<div class="pills" role="navigation" aria-label="แท็บคิวอนุมัติ">
  <a class="pill${input.tab === "pending" ? " active" : ""}" href="/proposals">รออนุมัติ (${escapeHtml(pendingRows.length)})</a>
  <a class="pill${input.tab === "history" ? " active" : ""}" href="/proposals?tab=history">ประวัติ (${escapeHtml(historyRows.length)})</a>
</div>`;

  const cardsHtml =
    visibleRows.length === 0
      ? `<div class="panel"><div class="panel-body muted">ไม่มีรายการในแท็บนี้ — เมื่อ AI ส่ง Syllabus หรือตารางใหม่ผ่าน propose_ingest รายการจะมาแสดงให้ตรวจสอบก่อนเขียนลงฐานข้อมูลที่นี่</div></div>`
      : visibleRows.map(renderProposalCardHtml).join("\n");

  const bodyHtml = `
<div class="page-head">
  <div>
    <h1 class="page-title">คิวอนุมัติ Proposal</h1>
    <p class="page-subtitle">ตรวจสอบ diff ก่อนเขียนลงฐานข้อมูลหลักเสมอ</p>
  </div>
</div>
${pillsHtml}
${cardsHtml}`;

  const scriptJs = `
(function () {
  var inFlight = new Set();

  async function submitProposal(btn) {
    var action = btn.getAttribute('data-proposal-action');
    var id = btn.getAttribute('data-proposal-id');
    if (!id || inFlight.has(id)) return;
    inFlight.add(id);

    var noteEl = document.querySelector('[data-note-for="' + id + '"]');
    var note = noteEl ? noteEl.value.trim() : '';
    var controls = document.querySelector('[data-review-controls="' + id + '"]');
    var siblingBtns = controls ? controls.querySelectorAll('[data-proposal-action]') : [btn];

    btn.classList.add('is-busy');
    siblingBtns.forEach(function (b) { b.disabled = true; });
    try {
      var data = await apiPost('/api/proposals/' + encodeURIComponent(id) + '/' + action, note ? { note: note } : {});
      var badgeWrap = document.querySelector('[data-proposal-status-badge="' + id + '"]');
      if (badgeWrap) {
        badgeWrap.innerHTML = data.status === 'applied'
          ? '<span class="badge badge-ok">APPLIED</span>'
          : '<span class="badge badge-danger">REJECTED</span>';
      }
      if (controls) {
        var noteSummary = note ? (' (โน้ต: ' + note.replace(/</g, '&lt;') + ')') : '';
        controls.innerHTML = '<div class="meta-row" style="margin-top:4px"><span class="secondary">' +
          (data.status === 'applied' ? 'อนุมัติและอัปเดตฐานข้อมูลแล้ว' : 'ปฏิเสธเรียบร้อย (ไม่แก้ตารางหลัก)') +
          noteSummary + '</span></div>';
      }
      updatePendingBadges(-1);
      showToast(data.status === 'applied' ? 'Approve & Apply สำเร็จ' : 'Reject เรียบร้อย');
    } catch (e) {
      btn.classList.remove('is-busy');
      siblingBtns.forEach(function (b) { b.disabled = false; });
      showToast('ผิดพลาด: ' + e.message);
    } finally {
      inFlight.delete(id);
    }
  }

  document.addEventListener('click', function (ev) {
    var btn = ev.target.closest('[data-proposal-action]');
    if (btn) submitProposal(btn);
  });
})();`;

  return renderLayout({
    title: "อนุมัติ Proposal",
    activeTab: "proposals",
    pendingProposalsCount: input.pendingProposalsCount,
    todayLabel: input.today,
    authenticated: true,
    bodyHtml,
    scriptJs,
  });
}
