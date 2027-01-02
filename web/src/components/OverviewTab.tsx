import { useAutoAnimate } from "@formkit/auto-animate/react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Alert02Icon,
  Calendar03Icon,
  Clock01Icon,
} from "@hugeicons/core-free-icons";
import NumberFlow from "@number-flow/react";
import { memo, useState } from "react";

import { StudyMonthCalendar } from "@/components/StudyMonthCalendar";
import { studyApi } from "@/lib/api";
import {
  extractDatePart,
  formatThaiDateShort,
  formatThaiDateTime,
  formatThaiFullDate,
  formatThaiWeekdayShort,
  sessionStatusLabel,
} from "@/lib/format";
import { tx, useLocale } from "@/lib/i18n";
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
  onFilterTasksByCourse?: (courseCode: string | null) => void;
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

export const OverviewTab = memo(function OverviewTab({
  data,
  calYear,
  calMonth,
  selectedDate,
  onChangeMonth,
  onSelectDate,
  onJumpToDate,
  onOpenAddSessionForDate,
  onFilterTasksByCourse,
  onRefresh,
  onToast,
}: OverviewTabProps) {
  const locale = useLocale();
  const [calendarExpanded, setCalendarExpanded] = useState(false);
  const [overrideTarget, setOverrideTarget] = useState<{
    session: DashboardCalendarSession;
    date: string;
  } | null>(null);
  const [overrideStatus, setOverrideStatus] = useState<SessionStatus>("no_class");
  const [overrideNote, setOverrideNote] = useState("");
  const [savingOverride, setSavingOverride] = useState(false);
  const [examsListRef] = useAutoAnimate<HTMLDivElement>({
    duration: 200,
    easing: "ease-out",
  });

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
    <section
      id="view-overview"
      className={`flex flex-col gap-4 ${
        calendarExpanded
          ? "xl:gap-3.5"
          : "xl:h-full xl:min-h-[580px] xl:flex-1 xl:gap-3"
      }`}
    >
      {/* 3 KPI GlassCards (compact on PC so entire Overview fits 100vh without scrolling) */}
      <div className="kpi-grid grid shrink-0 grid-cols-1 gap-2.5 md:grid-cols-3">
        {/* KPI 1: Next Class */}
        <div className="mac-card mac-card-interactive p-3.5 xl:px-4 xl:py-2.5">
          <div
            className="flex items-center justify-between text-xs font-medium"
            style={{ color: "var(--text-secondary)" }}
          >
            <span>{tx(locale, "คาบเรียนถัดไป", "Next Class")}</span>
            <span
              className="flex h-6 w-6 items-center justify-center rounded-full"
              style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
            >
              <HugeiconsIcon icon={Calendar03Icon} className="h-3.5 w-3.5" />
            </span>
          </div>
          {nextSession ? (
            <>
              <div className="mt-1 text-lg font-bold tracking-tight tabular-nums xl:text-[19px]">
                {nextSession.course_code} · {nextSession.start_time ?? "TBA"}
              </div>
              <div
                className="mt-0.5 truncate text-[11.5px]"
                style={{ color: "var(--text-secondary)" }}
              >
                {formatThaiWeekdayShort(nextSession.date, locale)}{" "}
                {formatThaiDateShort(nextSession.date, locale)}
                {nextSession.room
                  ? tx(
                      locale,
                      ` ห้อง ${nextSession.room}`,
                      ` Rm ${nextSession.room}`,
                    )
                  : ""}{" "}
                · {nextSession.title}
              </div>
            </>
          ) : (
            <>
              <div className="mt-1 text-lg font-bold tracking-tight xl:text-[19px]">
                {tx(locale, "ไม่มีคาบถัดไป", "No upcoming class")}
              </div>
              <div
                className="mt-0.5 text-[11.5px]"
                style={{ color: "var(--text-secondary)" }}
              >
                {tx(
                  locale,
                  `สัปดาห์นี้ ${data.kpi.week_class_count} คาบ`,
                  `${data.kpi.week_class_count} classes this week`,
                )}
              </div>
            </>
          )}
        </div>

        {/* KPI 2: Urgent Tasks <= 72h */}
        <div className="mac-card mac-card-interactive p-3.5 xl:px-4 xl:py-2.5">
          <div
            className="flex items-center justify-between text-xs font-medium"
            style={{ color: "var(--text-secondary)" }}
          >
            <span>{tx(locale, "งานด่วน ≤ 72 ชม.", "Urgent ≤ 72h")}</span>
            <span
              className="flex h-6 w-6 items-center justify-center rounded-full"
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
            className="mt-1 flex items-baseline gap-1 text-lg font-bold tracking-tight tabular-nums xl:text-[19px]"
            style={{
              color: stats.urgent > 0 ? "var(--warning)" : "var(--success)",
            }}
          >
            <NumberFlow value={stats.urgent} />
            <span>
              {tx(
                locale,
                "รายการ",
                stats.urgent === 1 ? "item" : "items",
              )}
            </span>
          </div>
          <div
            className="mt-0.5 text-[11.5px]"
            style={{ color: "var(--text-secondary)" }}
          >
            {stats.urgent > 0
              ? tx(
                  locale,
                  `มีงานครบกำหนดหรือเกินกำหนด (${stats.overdue} เกินกำหนด)`,
                  `Due soon or overdue (${stats.overdue} overdue)`,
                )
              : tx(
                  locale,
                  "ไม่มีงานด่วนภายใน 72 ชม.",
                  "No urgent tasks in the next 72h",
                )}
          </div>
        </div>

        {/* KPI 3: Task Progress */}
        <div className="mac-card mac-card-interactive p-3.5 xl:px-4 xl:py-2.5">
          <div
            className="flex items-center justify-between text-xs font-medium"
            style={{ color: "var(--text-secondary)" }}
          >
            <span>{tx(locale, "ความคืบหน้างาน", "Task Progress")}</span>
            <span
              className="rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums"
              style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
            >
              <NumberFlow value={stats.completion_pct} suffix="%" />
            </span>
          </div>
          <div className="mt-1 flex items-baseline gap-1 text-lg font-bold tracking-tight tabular-nums xl:text-[19px]">
            <NumberFlow value={stats.done} />
            <span className="opacity-55">/</span>
            <NumberFlow value={stats.total} />
            <span className="ml-0.5">{tx(locale, "เสร็จแล้ว", "done")}</span>
          </div>
          <div
            className="mt-2 h-1.5 w-full overflow-hidden rounded-full"
            style={{
              background: "var(--bg-inset)",
              border: "1px solid var(--border-outer)",
            }}
          >
            <div
              className="h-full rounded-full transition-[width] duration-500 ease-out"
              style={{
                width: `${Math.max(stats.completion_pct, stats.total > 0 ? 3 : 0)}%`,
                background:
                  "linear-gradient(90deg, #38bdf8, #0a84ff, #5e5ce6)",
              }}
            />
          </div>
        </div>
      </div>

      {/* Monthly Calendar (8 cols or 12 cols expanded) + Exams Schedule (4 cols stretched to exact viewport height) */}
      <div
        className={`overview-split grid grid-cols-1 gap-4 xl:grid-cols-12 xl:gap-3.5 ${
          calendarExpanded
            ? "items-start"
            : "items-start xl:min-h-0 xl:flex-1 xl:items-stretch"
        }`}
      >
        <StudyMonthCalendar
          todayIso={todayIso}
          calYear={calYear}
          calMonth={calMonth}
          selectedDate={selectedDate}
          calendarDays={calDays}
          courses={data.courses ?? []}
          allTasks={data.all_tasks ?? []}
          expanded={calendarExpanded}
          onToggleExpanded={() => setCalendarExpanded((v) => !v)}
          onChangeMonth={onChangeMonth}
          onSelectDate={onSelectDate}
          onJumpToToday={handleToday}
          onOpenAddSessionForDate={onOpenAddSessionForDate}
          onRequestOverrideSession={(session, date) => {
            setOverrideTarget({ session, date });
            setOverrideStatus(session.status);
            setOverrideNote(session.override_note ?? "");
          }}
          onDeleteSession={handleDeleteSession}
          onFilterTasksByCourse={onFilterTasksByCourse}
          onRefresh={onRefresh}
          onToast={onToast}
        />

        {/* Exams Schedule GlassCard */}
        <div
          className={`mac-card flex flex-col p-3.5 md:p-4 ${
            calendarExpanded
              ? "xl:col-span-12"
              : "xl:col-span-4 xl:h-full xl:min-h-0"
          }`}
        >
          <div className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <HugeiconsIcon
                icon={Alert02Icon}
                className="h-4 w-4"
                style={{ color: "var(--danger)" }}
              />
              <h2 className="text-[15px] font-semibold">
                {tx(locale, `ตารางสอบ (${exams.length})`, `Exams (${exams.length})`)}
              </h2>
            </div>
            {nearestExam ? (
              <span
                className="rounded-full px-2.5 py-0.5 text-[11px] font-medium tabular-nums"
                style={{ background: "var(--danger-soft)", color: "var(--danger)" }}
              >
                {tx(
                  locale,
                  `ใกล้สุด: ${nearestExam.course_code ?? "สอบ"} อีก ${Math.max(0, nearestExam.days_remaining ?? 0)} วัน`,
                  `Next: ${nearestExam.course_code ?? "Exam"} in ${Math.max(0, nearestExam.days_remaining ?? 0)}d`,
                )}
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
              {tx(locale, "ยังไม่มีตารางสอบที่กำลังจะถึง", "No upcoming exams")}
            </div>
          ) : (
            <div
              ref={examsListRef}
              className={
                calendarExpanded
                  ? "grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3"
                  : "agent-feed-scroll min-h-0 flex-1 space-y-2 overflow-y-auto pb-4"
              }
            >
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
                    className="w-full cursor-pointer rounded-2xl p-3 text-left transition-transform hover:scale-[1.01]"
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
                          ? tx(locale, "ผ่านแล้ว", "Passed")
                          : tx(
                              locale,
                              `อีก ${ex.days_remaining ?? 0} วัน`,
                              `In ${ex.days_remaining ?? 0}d`,
                            )}
                      </span>
                    </div>
                    <div className="mt-2 text-[13.5px] leading-snug font-semibold">
                      {ex.title}
                    </div>
                    <div
                      className="mt-1 text-[11.5px] leading-relaxed"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {ex.due_at ? formatThaiDateTime(ex.due_at, locale) : "TBA"}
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
            <h3 className="text-base font-bold">
              {tx(locale, "เปลี่ยนสถานะคาบเรียน", "Update Session Status")}
            </h3>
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
                  {tx(locale, "สถานะใหม่", "New Status")}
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
                      {sessionStatusLabel(st, locale)} ({st})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  className="mb-1.5 block text-xs font-semibold"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {tx(locale, "เหตุผล / หมายเหตุ", "Reason / Note")}
                </label>
                <input
                  type="text"
                  required
                  value={overrideNote}
                  onChange={(e) => setOverrideNote(e.target.value)}
                  placeholder={tx(
                    locale,
                    "เช่น อาจารย์แจ้งงดคลาส หรือ ชดเชย",
                    "e.g. Class cancelled or makeup session",
                  )}
                  className="mac-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOverrideTarget(null)}
                  className="mac-btn-glass px-4 py-2 text-xs font-semibold"
                >
                  {tx(locale, "ยกเลิก", "Cancel")}
                </button>
                <button
                  type="submit"
                  disabled={savingOverride}
                  className="mac-btn-primary px-5 py-2 text-xs font-semibold"
                >
                  {savingOverride
                    ? tx(locale, "กำลังบันทึก…", "Saving…")
                    : tx(locale, "บันทึกสถานะ", "Save Status")}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </section>
  );
});
