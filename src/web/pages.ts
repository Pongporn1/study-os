import type {
  AgendaResult,
  AgendaSessionItem,
  AgendaTaskItem,
} from "../core/agenda.js";
import type { CourseListItem } from "../core/courses.js";
import type { ProjectWithOpenTasks } from "../core/projects.js";
import type { TaskOverviewItem } from "../core/tasks.js";
import {
  extractBangkokDate,
  getDayOfWeek,
  type BangkokWeekRange,
} from "../core/time.js";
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

const URGENT_WINDOW_MS = 72 * 60 * 60 * 1000;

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
    <button type="button" class="btn btn-ghost btn-icon" data-toggle-theme aria-label="สลับธีมสี">${icons.moon(16)}</button>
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

export interface WeekPageInput {
  week: BangkokWeekRange;
  today: string;
  agenda: AgendaResult;
  courses: CourseRow[];
  allTasks: TaskOverviewItem[];
  pendingProposalsCount: number;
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

  const urgentCount = input.allTasks.filter(
    (t) =>
      t.status !== "done" &&
      (t.is_overdue ||
        (t.ms_remaining !== null && t.ms_remaining <= URGENT_WINDOW_MS)),
  ).length;

  const nearestExam = input.allTasks.find(
    (t) =>
      t.type === "exam" &&
      t.status !== "done" &&
      t.due_at !== null &&
      !t.is_overdue,
  );

  const courseOptions = input.courses
    .map(
      (c) =>
        `<option value="${escapeHtml(c.code)}">${escapeHtml(c.code)} ${escapeHtml(c.name)}</option>`,
    )
    .join("");

  const statusOptions = SESSION_STATUSES.map(
    (st) =>
      `<option value="${escapeHtml(st)}">${escapeHtml(sessionStatusLabel(st))}</option>`,
  ).join("");

  const dayPanelsHtml = input.week.days
    .map((dateStr) => {
      const isToday = dateStr === input.today;
      const daySessions = sessionsByDate.get(dateStr) ?? [];
      const dayTasks = tasksByDate.get(dateStr) ?? [];
      const hasRealClass = daySessions.some((s) => s.has_class);

      const statusChip = isToday
        ? `<span class="badge badge-today">วันนี้</span>`
        : hasRealClass
          ? `<span class="badge badge-class">มีเรียน</span>`
          : daySessions.length > 0
            ? `<span class="badge badge-no_class">ไม่มีคาบปกติ</span>`
            : `<span class="muted small">ว่าง</span>`;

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
    <strong style="font-weight:600;word-break:break-word">${escapeHtml(t.title)}</strong>
    ${weight}
  </div>
  ${badge}
</div>`;
        })
        .join("\n");

      return `<section class="panel${isToday ? " is-today" : ""}" data-date="${escapeHtml(dateStr)}">
  <div class="panel-head">
    <div class="panel-title">
      <span>${escapeHtml(formatThaiDayHeading(dateStr))}</span>
      <span class="mono muted">${escapeHtml(dateStr)}</span>
    </div>
    ${statusChip}
  </div>
  <div class="row-list">
    ${sessionsHtml}
  </div>
  ${dueTasksHtml}
</section>`;
    })
    .join("\n");

  const weekRangeLabel = `${formatThaiDateShort(input.week.monday)} – ${formatThaiDateShort(input.week.sunday)} (${input.week.monday.slice(0, 4)})`;
  const examSummaryText = nearestExam
    ? `${nearestExam.course_code ?? "สอบ"} อีก ${nearestExam.days_remaining ?? 0} วัน`
    : "ยังไม่มีกำหนดสอบ";

  const bodyHtml = `
<div class="page-head">
  <div>
    <h1 class="page-title">ตารางสัปดาห์</h1>
    <p class="page-subtitle">${escapeHtml(weekRangeLabel)}</p>
  </div>
  <div class="week-nav-group">
    <a class="btn btn-sm" href="/?week=${escapeHtml(input.week.prev_week)}" aria-label="สัปดาห์ก่อน">${icons.chevronLeft(15)}<span>ก่อนหน้า</span></a>
    <a class="btn btn-sm btn-primary" href="/">วันนี้</a>
    <a class="btn btn-sm" href="/?week=${escapeHtml(input.week.next_week)}" aria-label="สัปดาห์หน้า"><span>ถัดไป</span>${icons.chevronRight(15)}</a>
  </div>
</div>

<div class="status-strip" aria-label="สรุปภาพรวม">
  <div class="status-cell">
    <div class="status-label">คาบเรียนสัปดาห์นี้</div>
    <div class="status-value">${escapeHtml(input.agenda.summary.class_count)} คาบ${input.agenda.summary.non_class_count > 0 ? ` (${escapeHtml(input.agenda.summary.non_class_count)} งด/อ่านเอง)` : ""}</div>
  </div>
  <a href="/tasks" class="status-cell" style="text-decoration:none">
    <div class="status-label">งานด่วนใน 72 ชม.</div>
    <div class="status-value" style="${urgentCount > 0 ? "color:var(--warn-text)" : ""}">${escapeHtml(urgentCount)} รายการ</div>
  </a>
  <div class="status-cell">
    <div class="status-label">สอบที่ใกล้ที่สุด</div>
    <div class="status-value">${escapeHtml(examSummaryText)}</div>
  </div>
</div>

<details class="disclosure" id="add-session-box">
  <summary>
    <span class="panel-title">${icons.plus(16)}<span>เพิ่มหรือแก้ไขคาบเรียน</span></span>
    ${icons.chevronDown(15)}
  </summary>
  <div class="disclosure-body">
    <form id="add-session-form" class="form-grid">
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
        <input type="text" name="title" required placeholder="เช่น Lecture 14: Integration Testing">
      </label>
      <label class="field">
        <span>เอกสารประกอบ</span>
        <input type="text" name="readings" placeholder="เช่น Handout #12 (ถ้ามี)">
      </label>
      <label class="field">
        <span>หมายเหตุ</span>
        <input type="text" name="override_note" placeholder="เหตุผลงดคลาสหรือชดเชย (ถ้ามี)">
      </label>
      <div class="form-full">
        <button type="submit" class="btn btn-primary">บันทึกคาบเรียน</button>
      </div>
    </form>
  </div>
</details>

${dayPanelsHtml}

<details class="disclosure" id="ops-panel">
  <summary>
    <span class="panel-title">${icons.refresh(16)}<span>ซิงก์ปฏิทิน ตรวจ Drive และส่งแจ้งเตือน</span></span>
    ${icons.chevronDown(15)}
  </summary>
  <div class="disclosure-body">
    <p class="muted" style="margin:0 0 12px">พรีวิวด้วย Dry-Run ก่อนทุกครั้ง แล้วค่อยกดยืนยัน Apply</p>
    <div class="action-row" style="margin-top:0">
      <button type="button" class="btn" id="btn-sync-dry">${icons.calendar(15)}<span>Sync Calendar (Dry-Run)</span></button>
      <button type="button" class="btn" id="btn-drive-dry">${icons.cloud(15)}<span>Check Drive (Dry-Run)</span></button>
      <button type="button" class="btn" id="btn-notify-morning">${icons.bell(15)}<span>พรีวิว Morning Digest</span></button>
    </div>
    <div class="action-row" id="apply-row" style="display:none">
      <button type="button" class="btn btn-primary" id="btn-sync-apply" style="display:none">ยืนยัน Apply Sync Calendar</button>
      <button type="button" class="btn btn-primary" id="btn-drive-apply" style="display:none">ยืนยัน Apply Drive Check</button>
      <button type="button" class="btn btn-primary" id="btn-morning-apply" style="display:none">ยืนยันส่ง Morning Digest</button>
    </div>
    <div id="utility-output" class="utility-output" style="display:none"></div>

    <form id="custom-alert-form" class="form-grid" style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border)">
      <div class="form-full" style="font-weight:600;font-size:0.875rem">ส่งข้อความแจ้งเตือนด่วนเข้า Telegram / Discord</div>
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
        <button type="submit" class="btn btn-primary">${icons.bell(15)}<span>ส่งแจ้งเตือนตอนนี้</span></button>
      </div>
    </form>
  </div>
</details>

<dialog class="modal" id="override-dialog" aria-labelledby="override-dialog-title">
  <div class="panel-head">
    <span class="panel-title" id="override-dialog-title">เปลี่ยนสถานะคาบเรียน</span>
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
      <input type="text" name="override_note" required placeholder="เช่น อาจารย์แจ้งงดคลาส">
    </label>
    <div class="form-full action-row" style="justify-content:flex-end;margin-top:4px">
      <button type="button" class="btn" data-close-dialog="override-dialog">ยกเลิก</button>
      <button type="submit" class="btn btn-primary">บันทึกสถานะ</button>
    </div>
  </form>
</dialog>`;

  const scriptJs = `
(function () {
  var out = document.getElementById('utility-output');
  var applyRow = document.getElementById('apply-row');
  var btnSyncDry = document.getElementById('btn-sync-dry');
  var btnSyncApply = document.getElementById('btn-sync-apply');
  var btnDriveDry = document.getElementById('btn-drive-dry');
  var btnDriveApply = document.getElementById('btn-drive-apply');
  var btnMorningDry = document.getElementById('btn-notify-morning');
  var btnMorningApply = document.getElementById('btn-morning-apply');

  function showOut(text) {
    out.style.display = 'block';
    out.textContent = text;
  }
  function showApply(which) {
    applyRow.style.display = 'flex';
    btnSyncApply.style.display = which === 'sync' ? 'inline-flex' : 'none';
    btnDriveApply.style.display = which === 'drive' ? 'inline-flex' : 'none';
    btnMorningApply.style.display = which === 'morning' ? 'inline-flex' : 'none';
  }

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
        showToast('บันทึกคาบเรียนเรียบร้อย');
        window.location.reload();
      } catch (e) { showToast('บันทึกไม่สำเร็จ: ' + e.message); }
    });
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

    var ovBtn = ev.target.closest('[data-open-override]');
    if (ovBtn && ovDialog && ovForm) {
      ovForm.elements.course_code.value = ovBtn.getAttribute('data-course') || '';
      ovForm.elements.date.value = ovBtn.getAttribute('data-date') || '';
      ovForm.elements.status.value = ovBtn.getAttribute('data-status') || 'class';
      ovForm.elements.override_note.value = ovBtn.getAttribute('data-note') || '';
      ovMeta.textContent = (ovBtn.getAttribute('data-course') || '') + ' (' + (ovBtn.getAttribute('data-date') || '') + ') — ' + (ovBtn.getAttribute('data-title') || '');
      ovDialog.showModal();
      return;
    }

    var delBtn = ev.target.closest('[data-delete-session]');
    if (delBtn) {
      var sid = delBtn.getAttribute('data-delete-session');
      if (delBtn.getAttribute('data-armed') !== '1') {
        delBtn.setAttribute('data-armed', '1');
        delBtn.classList.remove('btn-ghost', 'btn-icon');
        delBtn.classList.add('btn-danger', 'btn-sm');
        delBtn.textContent = 'ยืนยันลบ?';
        setTimeout(function () {
          if (delBtn.isConnected && delBtn.getAttribute('data-armed') === '1') {
            delBtn.removeAttribute('data-armed');
            window.location.reload();
          }
        }, 4000);
        return;
      }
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
    title: "สัปดาห์นี้",
    activeTab: "week",
    pendingProposalsCount: input.pendingProposalsCount,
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

  const searchBlob = `${t.title} ${t.course_code ?? ""} ${t.project_id ?? ""} ${t.notes ?? ""} ${t.type}`.toLowerCase();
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
  const isAll = !input.activeCourse && !input.viewProjects && !input.viewReminders;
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
    ${p.next_milestone ? `<span>Next: ${escapeHtml(p.next_milestone)}</span>` : ""}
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
    <p class="page-subtitle">ค้าง ${escapeHtml(openTotal)} รายการ · เสร็จแล้ว ${escapeHtml(doneTasks.length)} รายการ</p>
  </div>
</div>

<div class="toolbar-row">
  <div class="search-box">
    ${icons.search(15)}
    <input type="search" id="task-search" placeholder="ค้นหางาน รหัสวิชา หรือโน้ต..." aria-label="ค้นหางาน">
  </div>
</div>

<div class="pills" role="navigation" aria-label="กรองรายการงาน">${pillsHtml}</div>

<details class="disclosure" id="quick-add-box">
  <summary>
    <span class="panel-title">${icons.plus(16)}<span>เพิ่มงานหรือตั้งเตือนความจำ</span></span>
    ${icons.chevronDown(15)}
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

${projectsOverviewHtml}

<div class="section-heading">
  <span>ด่วน / เกินกำหนด (≤ 72 ชม.)</span>
  <span class="tabular">${escapeHtml(urgentTasks.length)}</span>
</div>
<div class="panel" id="urgent-list">
  <div class="row-list">
    ${urgentTasks.length === 0 ? `<div class="row-item muted small">ไม่มีงานด่วนภายใน 72 ชม.</div>` : urgentTasks.map(renderTaskRowHtml).join("\n")}
  </div>
</div>

<div class="section-heading">
  <span>กำลังจะถึง</span>
  <span class="tabular">${escapeHtml(upcomingTasks.length)}</span>
</div>
<div class="panel" id="upcoming-list">
  <div class="row-list">
    ${upcomingTasks.length === 0 ? `<div class="row-item muted small">ไม่มีงานค้างเพิ่มเติม</div>` : upcomingTasks.map(renderTaskRowHtml).join("\n")}
  </div>
</div>

<details class="disclosure">
  <summary>
    <span class="panel-title"><span>เสร็จแล้ว</span><span class="badge badge-ok tabular" id="done-count">${escapeHtml(doneTasks.length)}</span></span>
    ${icons.chevronDown(15)}
  </summary>
  <div class="row-list" id="done-list">
    ${doneTasks.length === 0 ? `<div class="row-item muted small">ยังไม่มีงานที่เสร็จแล้ว</div>` : doneTasks.map(renderTaskRowHtml).join("\n")}
  </div>
</details>

<dialog class="modal" id="edit-task-dialog" aria-labelledby="edit-task-title">
  <div class="panel-head">
    <span class="panel-title" id="edit-task-title">แก้ไขงาน / เตือนความจำ</span>
    <button type="button" class="btn btn-ghost btn-icon" data-close-dialog="edit-task-dialog" aria-label="ปิดหน้าต่าง">${icons.x(16)}</button>
  </div>
  <form id="edit-task-form" class="panel-body form-grid">
    <input type="hidden" name="id">
    <input type="hidden" name="status">
    <label class="field form-full">
      <span>ชื่องาน</span>
      <input type="text" name="title" required>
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
  var searchInput = document.getElementById('task-search');
  if (searchInput) {
    searchInput.addEventListener('input', function () {
      var q = searchInput.value.trim().toLowerCase();
      document.querySelectorAll('[data-task-row]').forEach(function (row) {
        var hay = row.getAttribute('data-search') || '';
        row.style.display = (!q || hay.indexOf(q) !== -1) ? '' : 'none';
      });
    });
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
      var taskId = toggleBtn.getAttribute('data-toggle-task');
      var row = toggleBtn.closest('[data-task-row]');
      toggleBtn.disabled = true;
      try {
        var data = await apiPost('/api/tasks/' + encodeURIComponent(taskId) + '/toggle', {});
        var isDone = data.task && data.task.status === 'done';
        if (row) {
          row.classList.toggle('is-done', isDone);
          toggleBtn.setAttribute('aria-pressed', isDone ? 'true' : 'false');
        }
        showToast(isDone ? 'ติ๊กเสร็จแล้ว' : 'ย้อนกลับเป็นค้างทำ');
      } catch (e) {
        showToast('ผิดพลาด: ' + e.message);
      } finally {
        toggleBtn.disabled = false;
      }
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
      var tid = delBtn.getAttribute('data-delete-task');
      if (delBtn.getAttribute('data-armed') !== '1') {
        delBtn.setAttribute('data-armed', '1');
        delBtn.classList.remove('btn-ghost', 'btn-icon');
        delBtn.classList.add('btn-danger', 'btn-sm');
        delBtn.textContent = 'ยืนยันลบ?';
        setTimeout(function () {
          if (delBtn.isConnected && delBtn.getAttribute('data-armed') === '1') {
            window.location.reload();
          }
        }, 4000);
        return;
      }
      delBtn.disabled = true;
      try {
        await apiPost('/api/tasks/' + encodeURIComponent(tid) + '/delete', {});
        var trow = delBtn.closest('[data-task-row]');
        if (trow) trow.remove();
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
      (p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`,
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
      <button type="button" class="btn btn-ghost btn-icon" data-delete-course="${escapeHtml(c.code)}" aria-label="ลบวิชา ${escapeHtml(c.code)}" title="ลบวิชา">${icons.trash(15)}</button>
    </div>
  </div>
</div>`;
            })
            .join("\n");

    sectionHtml = `
<details class="disclosure">
  <summary>
    <span class="panel-title">${icons.plus(16)}<span>เพิ่มหรือแก้ไขรายวิชา</span></span>
    ${icons.chevronDown(15)}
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
        ${p.next_milestone ? `<span>Next: ${escapeHtml(p.next_milestone)}</span>` : ""}
        ${repo}
      </div>
      ${p.notes ? `<div class="muted small" style="margin-top:4px">${escapeHtml(p.notes)}</div>` : ""}
    </div>
    <div class="row-actions">
      <button type="button" class="btn btn-ghost btn-icon" data-delete-project="${escapeHtml(p.id)}" aria-label="ลบโปรเจกต์ ${escapeHtml(p.name)}" title="ลบโปรเจกต์">${icons.trash(15)}</button>
    </div>
  </div>
</div>`;
            })
            .join("\n");

    sectionHtml = `
<details class="disclosure">
  <summary>
    <span class="panel-title">${icons.plus(16)}<span>เพิ่มหรือแก้ไขโปรเจกต์</span></span>
    ${icons.chevronDown(15)}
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
    ${icons.chevronDown(15)}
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
    ${icons.chevronDown(15)}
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
    if (btn.getAttribute('data-armed') !== '1') {
      btn.setAttribute('data-armed', '1');
      btn.classList.remove('btn-ghost', 'btn-icon');
      btn.classList.add('btn-danger', 'btn-sm');
      btn.textContent = 'ยืนยันลบ?';
      setTimeout(function () {
        if (btn.isConnected && btn.getAttribute('data-armed') === '1') {
          window.location.reload();
        }
      }, 4000);
      return;
    }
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

  document.addEventListener('click', function (ev) {
    var dc = ev.target.closest('[data-delete-course]');
    if (dc) {
      var code = dc.getAttribute('data-delete-course');
      handleTwoStepDelete(dc, '/api/courses/' + encodeURIComponent(code) + '/delete', {}, 'ลบรายวิชาแล้ว');
      return;
    }
    var dp = ev.target.closest('[data-delete-project]');
    if (dp) {
      var pid = dp.getAttribute('data-delete-project');
      handleTwoStepDelete(dp, '/api/projects/' + encodeURIComponent(pid) + '/delete', {}, 'ลบโปรเจกต์แล้ว');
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

  const protectedWarning =
    diff && diff.counts.protected_done_status > 0
      ? `<div class="notice-box notice-warn">${icons.alert(16)}<span>protected_done_status: พบ ${escapeHtml(diff.counts.protected_done_status)} งานที่เสร็จแล้ว (done) ระบบจะไม่ย้อนกลับเป็น todo</span></div>`
      : "";

  const diffRows =
    diff && diff.entries.length > 0
      ? `<div class="table-wrap"><table class="diff-table">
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
                    `<div><span class="mono">${escapeHtml(c.field)}</span>: <span class="muted">${escapeHtml(c.before ?? "null")}</span> → <strong>${escapeHtml(c.after ?? "null")}</strong></div>`,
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
  <input type="text" data-note-for="${escapeHtml(p.id)}" placeholder="หมายเหตุสั้นๆ (ไม่บังคับ)" aria-label="Decision note">
  <div class="action-row">
    <button type="button" class="btn btn-ok" data-proposal-action="approve" data-proposal-id="${escapeHtml(p.id)}">${icons.check(15)}<span>Approve &amp; Apply</span></button>
    <button type="button" class="btn btn-danger" data-proposal-action="reject" data-proposal-id="${escapeHtml(p.id)}">${icons.x(15)}<span>Reject</span></button>
  </div>
</div>`
    : `<div class="meta-row" style="margin-top:12px"><span>ตัดสินใจเมื่อ: ${escapeHtml(p.decided_at ?? "-")}</span>${p.decision_note ? `<span>โน้ต: ${escapeHtml(p.decision_note)}</span>` : ""}</div>`;

  return `<article class="panel" data-proposal-card="${escapeHtml(p.id)}">
  <div class="panel-head">
    <span class="mono" style="font-weight:600">${escapeHtml(p.id)}</span>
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
  document.addEventListener('click', async function (ev) {
    var btn = ev.target.closest('[data-proposal-action]');
    if (!btn) return;
    var action = btn.getAttribute('data-proposal-action');
    var id = btn.getAttribute('data-proposal-id');
    var noteEl = document.querySelector('[data-note-for="' + id + '"]');
    var note = noteEl ? noteEl.value.trim() : '';
    var controls = document.querySelector('[data-review-controls="' + id + '"]');

    btn.disabled = true;
    try {
      var data = await apiPost('/api/proposals/' + encodeURIComponent(id) + '/' + action, note ? { note: note } : {});
      var badgeWrap = document.querySelector('[data-proposal-status-badge="' + id + '"]');
      if (badgeWrap) {
        badgeWrap.innerHTML = data.status === 'applied'
          ? '<span class="badge badge-ok">APPLIED</span>'
          : '<span class="badge badge-danger">REJECTED</span>';
      }
      if (controls) {
        controls.innerHTML = '<div class="muted small">' + (data.status === 'applied' ? 'อนุมัติและอัปเดตฐานข้อมูลแล้ว' : 'ปฏิเสธเรียบร้อย (ไม่แก้ตารางหลัก)') + '</div>';
      }
      updatePendingBadges(-1);
      showToast(data.status === 'applied' ? 'Approve & Apply สำเร็จ' : 'Reject เรียบร้อย');
    } catch (e) {
      btn.disabled = false;
      showToast('ผิดพลาด: ' + e.message);
    }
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
