import { HugeiconsIcon } from "@hugeicons/react";
import {
  Alert02Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Calendar03Icon,
  Clock01Icon,
  Delete02Icon,
  PlusSignIcon,
  SlidersHorizontalIcon,
} from "@hugeicons/core-free-icons";
import { useMemo, useState } from "react";

import { studyApi } from "@/lib/api";
import {
  extractDatePart,
  formatThaiDateShort,
  formatThaiDateTime,
  formatThaiFullDate,
  formatThaiWeekdayShort,
  sessionStatusLabel,
  THAI_MONTHS_FULL,
} from "@/lib/format";
import type {
  DashboardCalendarSession,
  OverviewResponse,
  SessionStatus,
} from "@/lib/types";

interface OverviewTabProps {
  data: OverviewResponse | null;
  calYear: number;
  calMonth: number; // 0-indexed
  selectedDate: string;
  onChangeMonth: (year: number, month: number) => void;
  onSelectDate: (iso: string) => void;
  onJumpToDate: (iso: string, toastMsg?: string) => void;
  onOpenAddSessionForDate: (iso: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

const SESSION_STATUSES: SessionStatus[] = [
  "class",
  "makeup",
  "exam",
  "self_study",
  "no_class",
];

export function OverviewTab({
  data,
  calYear,
  calMonth,
  selectedDate,
  onChangeMonth,
  onSelectDate,
  onJumpToDate,
  onOpenAddSessionForDate,
  onRefresh,
  onToast,
}: OverviewTabProps) {
  const [overrideTarget, setOverrideTarget] = useState<{
    session: DashboardCalendarSession;
    date: string;
  } | null>(null);
  const [overrideStatus, setOverrideStatus] = useState<SessionStatus>("no_class");
  const [overrideNote, setOverrideNote] = useState("");
  const [savingOverride, setSavingOverride] = useState(false);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(Date.UTC(calYear, calMonth, 1));
    const startOffset = (firstDay.getUTCDay() + 6) % 7; // Mon=0..Sun=6
    const daysInMonth = new Date(Date.UTC(calYear, calMonth + 1, 0)).getUTCDate();
    const prevMonthDays = new Date(Date.UTC(calYear, calMonth, 0)).getUTCDate();
    const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

    const cells: Array<{ iso: string; day: number; isOtherMonth: boolean }> = [];
    for (let i = 0; i < totalCells; i += 1) {
      let y = calYear;
      let m = calMonth;
      let d: number;
      let isOtherMonth = false;
      if (i < startOffset) {
        d = prevMonthDays - startOffset + i + 1;
        m = calMonth - 1;
        if (m < 0) {
          m = 11;
          y -= 1;
        }
        isOtherMonth = true;
      } else if (i >= startOffset + daysInMonth) {
        d = i - (startOffset + daysInMonth) + 1;
        m = calMonth + 1;
        if (m > 11) {
          m = 0;
          y += 1;
        }
        isOtherMonth = true;
      } else {
        d = i - startOffset + 1;
      }
      const iso = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      cells.push({ iso, day: d, isOtherMonth });
    }
    return cells;
  }, [calYear, calMonth]);

  if (!data) {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="mac-card h-28 animate-pulse p-5" />
          ))}
        </div>
        <div className="mac-card h-80 animate-pulse p-5" />
      </div>
    );
  }

  const todayIso = data.today;
  const calDays = data.calendar_days ?? {};
  const selectedDayData = calDays[selectedDate] ?? { sessions: [], tasks: [] };
  const exams = data.upcoming_exams ?? data.exams.filter((e) => e.status !== "done");
  const nearestExam = data.kpi.nearest_exam ?? exams[0] ?? null;
  const nextSession = data.next_session;
  const stats = data.task_stats ?? {
    total: data.kpi.open_tasks_count + data.kpi.done_tasks_count,
    open: data.kpi.open_tasks_count,
    done: data.kpi.done_tasks_count,
    overdue: 0,
    urgent: data.kpi.urgent_tasks_count,
    completion_pct:
      data.kpi.open_tasks_count + data.kpi.done_tasks_count > 0
        ? Math.round(
            (data.kpi.done_tasks_count /
              (data.kpi.open_tasks_count + data.kpi.done_tasks_count)) *
              100,
          )
        : 0,
  };

  const handlePrevMonth = () => {
    if (calMonth === 0) onChangeMonth(calYear - 1, 11);
    else onChangeMonth(calYear, calMonth - 1);
  };

  const handleNextMonth = () => {
    if (calMonth === 11) onChangeMonth(calYear + 1, 0);
    else onChangeMonth(calYear, calMonth + 1);
  };

  const handleToday = () => {
    onJumpToDate(todayIso);
  };

  const handleDeleteSession = async (session: DashboardCalendarSession) => {
    if (!window.confirm(`ลบคาบเรียน "${session.title}" หรือไม่?`)) return;
    try {
      await studyApi.deleteSession(session.id);
      onToast(`ลบคาบ "${session.title}" แล้ว`);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "ลบคาบไม่สำเร็จ");
    }
  };

  const handleSubmitOverride = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!overrideTarget || !overrideNote.trim()) return;
    setSavingOverride(true);
    try {
      await studyApi.overrideSession({
        course_code: overrideTarget.session.course_code,
        date: overrideTarget.date,
        status: overrideStatus,
        override_note: overrideNote.trim(),
      });
      setOverrideTarget(null);
      onToast(`อัปเดตสถานะเป็น ${sessionStatusLabel(overrideStatus)} แล้ว`);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "อัปเดตสถานะไม่สำเร็จ");
    } finally {
      setSavingOverride(false);
    }
  };

  return (
    <section id="view-overview" className="flex flex-col gap-5">
      {/* 3 KPI GlassCards */}
      <div className="kpi-grid grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* KPI 1: Next Class */}
        <div className="mac-card mac-card-interactive p-4 md:p-5">
          <div
            className="flex items-center justify-between text-xs font-medium"
            style={{ color: "var(--text-secondary)" }}
          >
            <span>คาบเรียนถัดไป</span>
            <span
              className="flex h-7 w-7 items-center justify-center rounded-full"
              style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
            >
              <HugeiconsIcon icon={Calendar03Icon} className="h-3.5 w-3.5" />
            </span>
          </div>
          {nextSession ? (
            <>
              <div className="mt-2 text-xl font-bold tracking-tight tabular-nums">
                {nextSession.course_code} · {nextSession.start_time ?? "TBA"}
              </div>
              <div
                className="mt-1.5 truncate text-xs"
                style={{ color: "var(--text-secondary)" }}
              >
                {formatThaiWeekdayShort(nextSession.date)}{" "}
                {formatThaiDateShort(nextSession.date)}
                {nextSession.room ? ` ห้อง ${nextSession.room}` : ""} ·{" "}
                {nextSession.title}
              </div>
            </>
          ) : (
            <>
              <div className="mt-2 text-xl font-bold tracking-tight">
                ไม่มีคาบถัดไป
              </div>
              <div
                className="mt-1.5 text-xs"
                style={{ color: "var(--text-secondary)" }}
              >
                สัปดาห์นี้ {data.kpi.week_class_count} คาบ
              </div>
            </>
          )}
        </div>

        {/* KPI 2: Urgent Tasks <= 72h */}
        <div className="mac-card mac-card-interactive p-4 md:p-5">
          <div
            className="flex items-center justify-between text-xs font-medium"
            style={{ color: "var(--text-secondary)" }}
          >
            <span>งานด่วน ≤ 72 ชม.</span>
            <span
              className="flex h-7 w-7 items-center justify-center rounded-full"
              style={{
                background:
                  stats.urgent > 0 ? "var(--warning-soft)" : "var(--success-soft)",
                color: stats.urgent > 0 ? "var(--warning)" : "var(--success)",
              }}
            >
              <HugeiconsIcon icon={Clock01Icon} className="h-3.5 w-3.5" />
            </span>
          </div>
          <div
            className="mt-2 text-xl font-bold tracking-tight tabular-nums"
            style={{
              color: stats.urgent > 0 ? "var(--warning)" : "var(--success)",
            }}
          >
            {stats.urgent} รายการ
          </div>
          <div
            className="mt-1.5 text-xs"
            style={{ color: "var(--text-secondary)" }}
          >
            {stats.urgent > 0
              ? `มีงานครบกำหนดหรือเกินกำหนด (${stats.overdue} เกินกำหนด)`
              : "ไม่มีงานด่วนภายใน 72 ชม."}
          </div>
        </div>

        {/* KPI 3: Task Progress */}
        <div className="mac-card mac-card-interactive p-4 md:p-5">
          <div
            className="flex items-center justify-between text-xs font-medium"
            style={{ color: "var(--text-secondary)" }}
          >
            <span>ความคืบหน้างาน</span>
            <span
              className="rounded-full px-2 py-0.5 text-xs font-bold tabular-nums"
              style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
            >
              {stats.completion_pct}%
            </span>
          </div>
          <div className="mt-2 text-xl font-bold tracking-tight tabular-nums">
            {stats.done} / {stats.total} เสร็จแล้ว
          </div>
          <div
            className="mt-3 h-2 w-full overflow-hidden rounded-full"
            style={{
              background: "var(--bg-inset)",
              border: "1px solid var(--border-outer)",
            }}
          >
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${Math.max(stats.completion_pct, stats.total > 0 ? 3 : 0)}%`,
                background:
                  "linear-gradient(90deg, #38bdf8, #0a84ff, #5e5ce6)",
              }}
            />
          </div>
        </div>
      </div>

      {/* Monthly Calendar (7 cols) + Exams Schedule (5 cols) */}
      <div className="overview-split grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
        {/* Monthly Calendar GlassCard */}
        <div className="mac-card p-4 md:p-5 xl:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <HugeiconsIcon
                icon={Calendar03Icon}
                className="h-4 w-4"
                style={{ color: "var(--accent)" }}
              />
              <h2 className="text-base font-semibold">
                {THAI_MONTHS_FULL[calMonth]} {calYear}
              </h2>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handlePrevMonth}
                className="mac-btn-glass flex h-8 w-8 items-center justify-center"
                aria-label="เดือนก่อนหน้า"
              >
                <HugeiconsIcon icon={ArrowLeft01Icon} className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleToday}
                className="mac-btn-glass h-8 px-3.5 text-xs font-semibold"
              >
                วันนี้
              </button>
              <button
                type="button"
                onClick={handleNextMonth}
                className="mac-btn-glass flex h-8 w-8 items-center justify-center"
                aria-label="เดือนถัดไป"
              >
                <HugeiconsIcon icon={ArrowRight01Icon} className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Legend */}
          <div
            className="mb-4 flex flex-wrap items-center gap-4 text-[11.5px]"
            style={{ color: "var(--text-secondary)" }}
          >
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#0a84ff]" />
              มีเรียน
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#ff453a]" />
              สอบ
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#ffd60a]" />
              ส่งงาน
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#8e8e93]" />
              งด/อ่านเอง
            </span>
          </div>

          {/* Weekday Headers (Mon–Sun) */}
          <div
            className="mb-2 grid grid-cols-7 text-center text-[11px] font-semibold"
            style={{ color: "var(--text-tertiary)" }}
          >
            <div>จ.</div>
            <div>อ.</div>
            <div>พ.</div>
            <div>พฤ.</div>
            <div>ศ.</div>
            <div>ส.</div>
            <div>อา.</div>
          </div>

          {/* Calendar Grid */}
          <div className="grid grid-cols-7 gap-1.5">
            {calendarCells.map(({ iso, day, isOtherMonth }) => {
              const entry = calDays[iso];
              const dots: string[] = [];
              if (entry) {
                const hasClass = entry.sessions.some(
                  (s) => s.status === "class" || s.status === "makeup",
                );
                const hasExam = entry.sessions.some((s) => s.status === "exam");
                const hasOff = entry.sessions.some(
                  (s) => s.status === "no_class" || s.status === "self_study",
                );
                const hasOpenTask = entry.tasks.some((t) => t.status !== "done");
                if (hasExam) dots.push("#ff453a");
                if (hasClass) dots.push("#0a84ff");
                if (hasOpenTask) dots.push("#ffd60a");
                if (hasOff) dots.push("#8e8e93");
              }

              const isToday = iso === todayIso;
              const isSelected = iso === selectedDate;

              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => onSelectDate(iso)}
                  className={`cal-day relative flex h-12 flex-col items-center justify-center gap-1 text-xs md:h-14 md:text-[13px] ${
                    isToday ? "is-today" : ""
                  } ${isSelected ? "is-selected" : ""}`}
                  style={
                    isOtherMonth && !isSelected && !isToday
                      ? { color: "var(--text-tertiary)" }
                      : undefined
                  }
                >
                  <span className="tabular-nums">{day}</span>
                  <span className="flex h-1.5 items-center gap-1">
                    {dots.slice(0, 3).map((color, idx) => (
                      <span
                        key={idx}
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ background: color }}
                      />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Selected Day Agenda */}
          <div
            className="mt-5 border-t pt-4"
            style={{ borderColor: "var(--border-outer)" }}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold">
                  {formatThaiFullDate(selectedDate)}
                </div>
                <div
                  className="font-mono text-[11px]"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  {selectedDate}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenAddSessionForDate(selectedDate)}
                className="mac-btn-glass flex items-center gap-1 px-3 py-1.5 text-xs font-medium"
              >
                <HugeiconsIcon icon={PlusSignIcon} className="h-3.5 w-3.5" />
                <span>เพิ่มคาบวันนี้</span>
              </button>
            </div>

            {selectedDayData.sessions.length === 0 &&
            selectedDayData.tasks.length === 0 ? (
              <div
                className="rounded-2xl py-4 text-center text-xs"
                style={{
                  background: "var(--bg-inset)",
                  color: "var(--text-tertiary)",
                }}
              >
                ไม่มีคาบเรียนหรืองานครบกำหนดในวันนี้
              </div>
            ) : (
              <div className="space-y-2">
                {selectedDayData.sessions.map((s) => {
                  const isExam = s.status === "exam";
                  const isClass = s.status === "class" || s.status === "makeup";
                  const badgeColor = isExam
                    ? "var(--danger)"
                    : isClass
                      ? "var(--accent)"
                      : "var(--text-secondary)";
                  const badgeBg = isExam
                    ? "var(--danger-soft)"
                    : isClass
                      ? "var(--accent-soft)"
                      : "var(--bg-inset)";
                  const timeStr =
                    s.start_time && s.end_time
                      ? `${s.start_time}–${s.end_time}`
                      : s.start_time ?? "TBA";

                  return (
                    <div
                      key={s.id}
                      className="flex items-start justify-between gap-3 rounded-2xl p-3.5"
                      style={{
                        background: "var(--bg-inset)",
                        border: "1px solid var(--border-subtle)",
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                            style={{ background: badgeBg, color: badgeColor }}
                          >
                            {s.course_code}
                          </span>
                          <span
                            className="rounded-full px-2 py-0.5 text-[10.5px] font-medium"
                            style={{
                              background: "var(--bg-card)",
                              color: "var(--text-secondary)",
                            }}
                          >
                            {sessionStatusLabel(s.status)}
                          </span>
                          <span
                            className="font-mono text-xs tabular-nums"
                            style={{ color: "var(--text-tertiary)" }}
                          >
                            {timeStr}
                          </span>
                          {s.room ? (
                            <span
                              className="text-[11px]"
                              style={{ color: "var(--text-tertiary)" }}
                            >
                              ห้อง {s.room}
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-1 text-[13px] font-medium">
                          {s.title}
                        </div>
                        {s.override_note ? (
                          <div
                            className="mt-0.5 text-[11.5px]"
                            style={{ color: "var(--text-secondary)" }}
                          >
                            {s.override_note}
                          </div>
                        ) : null}
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setOverrideTarget({ session: s, date: selectedDate });
                            setOverrideStatus(s.status);
                            setOverrideNote(s.override_note ?? "");
                          }}
                          title="เปลี่ยนสถานะคาบ"
                          aria-label={`เปลี่ยนสถานะ ${s.title}`}
                          className="mac-btn-glass flex h-7 w-7 items-center justify-center"
                        >
                          <HugeiconsIcon
                            icon={SlidersHorizontalIcon}
                            className="h-3.5 w-3.5"
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSession(s)}
                          title="ลบคาบ"
                          aria-label={`ลบคาบ ${s.title}`}
                          className="mac-btn-glass flex h-7 w-7 items-center justify-center"
                        >
                          <HugeiconsIcon
                            icon={Delete02Icon}
                            className="h-3.5 w-3.5"
                          />
                        </button>
                      </div>
                    </div>
                  );
                })}

                {selectedDayData.tasks.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-3 rounded-2xl p-3.5"
                    style={{
                      background: "var(--warning-soft)",
                      border: "1px solid rgba(255,214,10,0.28)",
                    }}
                  >
                    <div className="min-w-0 text-[13px] font-medium">
                      {t.course_code ? `[ส่งงาน ${t.course_code}] ` : ""}
                      {t.title}
                      {t.weight_pct !== null ? ` (${t.weight_pct}%)` : ""}
                    </div>
                    <span
                      className="shrink-0 text-[11px] font-semibold"
                      style={{
                        color:
                          t.status === "done"
                            ? "var(--success)"
                            : "var(--warning)",
                      }}
                    >
                      {t.status === "done" ? "เสร็จแล้ว" : `ส่ง ${t.due_time}`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Exams Schedule GlassCard */}
        <div className="mac-card p-4 md:p-5 xl:col-span-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <HugeiconsIcon
                icon={Alert02Icon}
                className="h-4 w-4"
                style={{ color: "var(--danger)" }}
              />
              <h2 className="text-base font-semibold">
                ตารางสอบ ({exams.length})
              </h2>
            </div>
            {nearestExam ? (
              <span
                className="rounded-full px-2.5 py-1 text-[11px] font-medium tabular-nums"
                style={{ background: "var(--danger-soft)", color: "var(--danger)" }}
              >
                ใกล้สุด: {nearestExam.course_code ?? "สอบ"} อีก{" "}
                {Math.max(0, nearestExam.days_remaining ?? 0)} วัน
              </span>
            ) : null}
          </div>

          {exams.length === 0 ? (
            <div
              className="rounded-2xl py-8 text-center text-xs"
              style={{
                background: "var(--bg-inset)",
                color: "var(--text-tertiary)",
              }}
            >
              ยังไม่มีตารางสอบที่กำลังจะถึง
            </div>
          ) : (
            <div className="max-h-[540px] space-y-2.5 overflow-y-auto pr-1">
              {exams.map((ex) => {
                const examDate = ex.due_at ? extractDatePart(ex.due_at) : null;
                return (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => {
                      if (!examDate) return;
                      onJumpToDate(
                        examDate,
                        `เปิดปฏิทินไปยัง ${formatThaiFullDate(examDate)}`,
                      );
                    }}
                    className="w-full cursor-pointer rounded-2xl p-3.5 text-left transition-transform hover:scale-[1.01]"
                    style={{
                      background: "var(--bg-inset)",
                      border: "1px solid var(--border-subtle)",
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {ex.course_code ? (
                          <span
                            className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                            style={{
                              background: "var(--danger-soft)",
                              color: "var(--danger)",
                            }}
                          >
                            {ex.course_code}
                          </span>
                        ) : null}
                        {ex.weight_pct !== null ? (
                          <span
                            className="rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums"
                            style={{
                              background: "var(--bg-card)",
                              color: "var(--text-secondary)",
                              border: "1px solid var(--border-subtle)",
                            }}
                          >
                            {ex.weight_pct}%
                          </span>
                        ) : null}
                      </div>
                      <span
                        className="shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums"
                        style={{
                          background: ex.is_overdue
                            ? "var(--danger-soft)"
                            : "var(--accent-soft)",
                          color: ex.is_overdue ? "var(--danger)" : "var(--accent)",
                        }}
                      >
                        {ex.is_overdue
                          ? "ผ่านแล้ว"
                          : `อีก ${ex.days_remaining ?? 0} วัน`}
                      </span>
                    </div>
                    <div className="mt-2 text-[13.5px] leading-snug font-semibold">
                      {ex.title}
                    </div>
                    <div
                      className="mt-1 text-[11.5px] leading-relaxed"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {ex.due_at ? formatThaiDateTime(ex.due_at) : "TBA"}
                      {ex.notes ? ` · ${ex.notes}` : ""}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Override Session Modal */}
      {overrideTarget ? (
        <div
          className="mac-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOverrideTarget(null);
          }}
        >
          <div className="glass-dialog-panel w-full max-w-md p-5 md:p-6">
            <h3 className="text-base font-bold">เปลี่ยนสถานะคาบเรียน</h3>
            <p
              className="mt-1 text-xs"
              style={{ color: "var(--text-secondary)" }}
            >
              {overrideTarget.session.course_code} · {overrideTarget.date} —{" "}
              {overrideTarget.session.title}
            </p>
            <form onSubmit={handleSubmitOverride} className="mt-4 space-y-3.5">
              <div>
                <label
                  className="mb-1.5 block text-xs font-semibold"
                  style={{ color: "var(--text-secondary)" }}
                >
                  สถานะใหม่
                </label>
                <select
                  value={overrideStatus}
                  onChange={(e) =>
                    setOverrideStatus(e.target.value as SessionStatus)
                  }
                  className="mac-input w-full px-3 py-2 text-sm"
                >
                  {SESSION_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {sessionStatusLabel(st)} ({st})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  className="mb-1.5 block text-xs font-semibold"
                  style={{ color: "var(--text-secondary)" }}
                >
                  เหตุผล / หมายเหตุ
                </label>
                <input
                  type="text"
                  required
                  value={overrideNote}
                  onChange={(e) => setOverrideNote(e.target.value)}
                  placeholder="เช่น อาจารย์แจ้งงดคลาส หรือ ชดเชย"
                  className="mac-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOverrideTarget(null)}
                  className="mac-btn-glass px-4 py-2 text-xs font-semibold"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={savingOverride}
                  className="mac-btn-primary px-5 py-2 text-xs font-semibold"
                >
                  {savingOverride ? "กำลังบันทึก…" : "บันทึกสถานะ"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </section>
  );
}
