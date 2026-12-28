import { Field, FieldLabel } from "@ui-sdk/react/field";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Alert02Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Calendar03Icon,
  Clock01Icon,
  CloudIcon,
  Delete02Icon,
  GraduationScrollIcon,
  Notification01Icon,
  PlusSignIcon,
  RefreshIcon,
  SentIcon,
  SlidersHorizontalIcon,
} from "@hugeicons/core-free-icons";
import { useMemo, useState } from "react";

import {
  GlassActionButton,
  GlassBadge,
  GlassButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassCard,
  GlassCounter,
} from "@/components/liquid-glass";
import {
  createConfirm,
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogIcon,
  GlassDialogTitle,
} from "@/components/liquid-glass/glass-dialog";
import { GlassInput } from "@/components/liquid-glass/glass-input";
import { GlassSelect } from "@/components/liquid-glass/glass-select";
import { toast } from "@/components/liquid-glass/glass-toast";
import { studyApi } from "@/lib/api";
import {
  courseBadgeStyle,
  extractDatePart,
  formatThaiDateShort,
  formatThaiDateTime,
  formatThaiDayHeading,
  formatThaiWeekdayShort,
  sessionStatusLabel,
  sessionStatusTone,
} from "@/lib/format";
import type {
  AgendaSessionItem,
  AgendaTaskItem,
  OverviewResponse,
} from "@/lib/types";
import { OverrideSessionDialog } from "./SessionDialog";

interface OverviewTabProps {
  data: OverviewResponse | null;
  loading: boolean;
  onChangeWeek: (weekDate?: string) => void;
  onRefresh: () => Promise<void>;
  onOpenAddTask: () => void;
  onOpenAddSession: () => void;
  onGoToTasks: () => void;
}

export function OverviewTab({
  data,
  loading,
  onChangeWeek,
  onRefresh,
  onOpenAddTask,
  onOpenAddSession,
  onGoToTasks,
}: OverviewTabProps) {
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [overrideTarget, setOverrideTarget] = useState<AgendaSessionItem | null>(
    null,
  );
  const [askDelete] = useState(() => createConfirm());
  const [pendingDeleteLabel, setPendingDeleteLabel] = useState("");
  const [opsOutput, setOpsOutput] = useState<string | null>(null);
  const [opsMode, setOpsMode] = useState<"sync" | "drive" | "morning" | null>(
    null,
  );
  const [opsBusy, setOpsBusy] = useState(false);

  const [alertTitle, setAlertTitle] = useState("");
  const [alertMessage, setAlertMessage] = useState("");
  const [alertChannel, setAlertChannel] = useState<"all" | "telegram" | "discord">(
    "all",
  );
  const [sendingAlert, setSendingAlert] = useState(false);

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, AgendaSessionItem[]>();
    if (!data) return map;
    const all = [
      ...data.agenda.classes,
      ...data.agenda.non_class_sessions,
    ].sort((a, b) => {
      const d = a.date.localeCompare(b.date);
      if (d !== 0) return d;
      const t = (a.start_time ?? "99:99").localeCompare(b.start_time ?? "99:99");
      return t !== 0 ? t : a.course_code.localeCompare(b.course_code);
    });
    for (const s of all) {
      const list = map.get(s.date) ?? [];
      list.push(s);
      map.set(s.date, list);
    }
    return map;
  }, [data]);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, AgendaTaskItem[]>();
    if (!data) return map;
    for (const t of data.agenda.tasks_due) {
      const d = extractDatePart(t.due_at);
      const list = map.get(d) ?? [];
      list.push(t);
      map.set(d, list);
    }
    return map;
  }, [data]);

  const upcomingExams = useMemo(() => {
    if (!data) return [];
    return data.exams.filter((e) => e.status !== "done").slice(0, 8);
  }, [data]);

  if (!data) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <GlassCard key={i} className="h-32 animate-pulse rounded-[28px] p-5">
            <div className="h-3 w-24 rounded-full bg-current/15" />
            <div className="mt-4 h-8 w-20 rounded-xl bg-current/15" />
          </GlassCard>
        ))}
      </div>
    );
  }

  const weekDays = data.week.days;
  const visibleDays =
    selectedDay && weekDays.includes(selectedDay) ? [selectedDay] : weekDays;
  const weekRangeLabel = `${formatThaiDateShort(data.week.monday)} – ${formatThaiDateShort(data.week.sunday)} (${data.week.monday.slice(0, 4)})`;

  const handleDeleteSession = async (session: AgendaSessionItem) => {
    setPendingDeleteLabel(`${session.course_code} · ${session.title}`);
    const confirmed = await askDelete();
    if (!confirmed) return;
    try {
      await studyApi.deleteSession(session.id);
      toast.success("ลบคาบเรียนเรียบร้อย", { description: session.title });
      await onRefresh();
    } catch (err) {
      toast.error("ลบคาบเรียนไม่สำเร็จ", {
        description: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const runDryCalendarSync = async () => {
    const res = await studyApi.syncCalendar(true);
    const changes = (res.actions ?? []).filter((a) => a.action !== "skip");
    const lines = [
      `[Calendar Dry-Run] created=${res.created} updated=${res.updated} deleted=${res.deleted} skipped=${res.skipped}`,
      ...changes.slice(0, 6).map((a) => `• [${a.action.toUpperCase()}] ${a.summary}`),
    ];
    if (changes.length > 6) {
      lines.push(`… และอีก ${changes.length - 6} รายการ`);
    }
    setOpsOutput(lines.join("\n"));
    setOpsMode("sync");
    toast.info("พรีวิว Calendar Sync แล้ว", {
      description: `สร้างใหม่ ${res.created} · อัปเดต ${res.updated}`,
    });
  };

  const applyCalendarSync = async () => {
    const res = await studyApi.syncCalendar(false);
    setOpsOutput(
      `[Calendar APPLIED] created=${res.created} updated=${res.updated} deleted=${res.deleted} skipped=${res.skipped}`,
    );
    setOpsMode(null);
    toast.success("ซิงก์ Google Calendar สำเร็จ");
  };

  const runDryDrive = async () => {
    setOpsBusy(true);
    try {
      const res = await studyApi.checkDrive(true);
      const lines = [
        `[Drive Dry-Run] folders=${res.checked_folders} new_files=${res.total_new_files}`,
      ];
      for (const f of res.folders ?? []) {
        for (const file of f.new_files ?? []) {
          lines.push(`• [${f.course_code}] ${file.name}`);
        }
      }
      setOpsOutput(lines.join("\n"));
      setOpsMode("drive");
      toast.info("ตรวจ Drive Dry-Run แล้ว", {
        description: `พบไฟล์ใหม่ ${res.total_new_files} ไฟล์`,
      });
    } catch (err) {
      toast.error("ตรวจ Drive ไม่สำเร็จ", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setOpsBusy(false);
    }
  };

  const applyDrive = async () => {
    setOpsBusy(true);
    try {
      const res = await studyApi.checkDrive(false);
      setOpsOutput(
        `[Drive APPLIED] new_files=${res.total_new_files} resources=${res.resources_upserted} notifications=${res.notifications_sent}`,
      );
      setOpsMode(null);
      toast.success("อัปเดตไฟล์จาก Drive สำเร็จ");
    } catch (err) {
      toast.error("Apply Drive ไม่สำเร็จ", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setOpsBusy(false);
    }
  };

  const runDryMorning = async () => {
    setOpsBusy(true);
    try {
      const res = await studyApi.runMorningNotify(true);
      const preview = res.messages.map((m) => m.text).join("\n---\n");
      const warn = res.warnings.length
        ? `\n[Warning] ${res.warnings.join("; ")}`
        : "";
      setOpsOutput((preview || "ไม่มีข้อความ Morning Digest") + warn);
      setOpsMode("morning");
      toast.info("พรีวิว Morning Digest เรียบร้อย");
    } catch (err) {
      toast.error("พรีวิว Morning Digest ไม่สำเร็จ", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setOpsBusy(false);
    }
  };

  const applyMorning = async () => {
    setOpsBusy(true);
    try {
      const res = await studyApi.runMorningNotify(false);
      setOpsOutput(
        `[Morning Sent] sent=${res.sent_count} skipped_dup=${res.skipped_duplicate_count}`,
      );
      setOpsMode(null);
      toast.success("ส่ง Morning Digest แล้ว");
    } catch (err) {
      toast.error("ส่ง Morning Digest ไม่สำเร็จ", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setOpsBusy(false);
    }
  };

  const handleSendAlert = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const msg = alertMessage.trim();
    if (!msg) return;
    setSendingAlert(true);
    try {
      const res = await studyApi.sendCustomAlert({
        ...(alertTitle.trim() ? { title: alertTitle.trim() } : {}),
        message: msg,
        channel: alertChannel,
        dry_run: false,
      });
      setOpsOutput(
        `[Custom Alert] sent=${res.sent_count}${res.warnings.length ? `\n${res.warnings.join("; ")}` : ""}\n${res.text}`,
      );
      setAlertTitle("");
      setAlertMessage("");
      toast.success(
        res.sent_count > 0
          ? "ส่งข้อความแจ้งเตือนแล้ว"
          : "พรีวิวข้อความแล้ว (ยังไม่ได้ตั้งค่า Webhook)",
      );
    } catch (err) {
      toast.error("ส่งข้อความไม่สำเร็จ", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSendingAlert(false);
    }
  };

  const nearestExam = data.kpi.nearest_exam;
  const nearestExamBadge = courseBadgeStyle(nearestExam?.course_code);

  return (
    <div className="flex flex-col gap-5">
      {/* Header & Week Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-950 sm:text-3xl dark:text-white">
            ภาพรวมสัปดาห์นี้
          </h1>
          <p className="mt-0.5 text-sm font-medium text-neutral-700/85 dark:text-white/70">
            {weekRangeLabel} {loading ? "· กำลังโหลด…" : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <GlassButtonGroup aria-label="เลื่อนดูสัปดาห์" size="md">
            <GlassButtonGroupItem
              aria-label="สัปดาห์ก่อนหน้า"
              onClick={() => {
                setSelectedDay(null);
                onChangeWeek(data.week.prev_week);
              }}
            >
              <HugeiconsIcon icon={ArrowLeft01Icon} />
            </GlassButtonGroupItem>
            <GlassButtonGroupItem
              onClick={() => {
                setSelectedDay(null);
                onChangeWeek(undefined);
              }}
            >
              วันนี้
            </GlassButtonGroupItem>
            <GlassButtonGroupItem
              aria-label="สัปดาห์ถัดไป"
              onClick={() => {
                setSelectedDay(null);
                onChangeWeek(data.week.next_week);
              }}
            >
              <HugeiconsIcon icon={ArrowRight01Icon} />
            </GlassButtonGroupItem>
          </GlassButtonGroup>

          <GlassButton
            size="md"
            icon={<HugeiconsIcon icon={Calendar03Icon} />}
            iconPosition="start"
            onClick={onOpenAddSession}
          >
            เพิ่มคาบ
          </GlassButton>
          <GlassButton
            size="md"
            material="tinted"
            className="bg-[#007AFF] text-white dark:bg-[#0A84FF]"
            icon={<HugeiconsIcon icon={PlusSignIcon} />}
            iconPosition="start"
            onClick={onOpenAddTask}
          >
            เพิ่มงาน
          </GlassButton>
        </div>
      </div>

      {/* 3 KPI GlassCards */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <GlassCard className="flex flex-col justify-between rounded-[28px] p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold tracking-wide opacity-70">
              คาบเรียนสัปดาห์นี้
            </span>
            <span className="grid size-8 place-items-center rounded-full bg-sky-500/15 text-sky-600 dark:text-sky-300">
              <HugeiconsIcon icon={Calendar03Icon} className="size-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-4xl font-bold tracking-tight tabular-nums">
              <GlassCounter value={data.kpi.week_class_count} />
            </span>
            <span className="text-sm font-medium opacity-75">คาบ</span>
          </div>
          <p className="mt-1.5 text-xs font-medium opacity-70">
            {data.kpi.week_non_class_count > 0
              ? `งดคลาส / อ่านเอง ${data.kpi.week_non_class_count} รายการ`
              : "ไม่มีคาบงดในสัปดาห์นี้"}
          </p>
        </GlassCard>

        <GlassCard className="flex flex-col justify-between rounded-[28px] p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold tracking-wide opacity-70">
              งานด่วนใน 72 ชม.
            </span>
            <span className="grid size-8 place-items-center rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300">
              <HugeiconsIcon icon={Clock01Icon} className="size-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <span className="text-4xl font-bold tracking-tight tabular-nums">
                <GlassCounter value={data.kpi.urgent_tasks_count} />
              </span>
              <span className="text-sm font-medium opacity-75">รายการ</span>
            </div>
            <button
              type="button"
              onClick={onGoToTasks}
              className="cursor-pointer rounded-full bg-current/10 px-3 py-1 text-xs font-semibold transition-colors hover:bg-current/15"
            >
              ดูทั้งหมด ({data.kpi.open_tasks_count})
            </button>
          </div>
          <p className="mt-1.5 text-xs font-medium opacity-70">
            ทำเสร็จแล้ว {data.kpi.done_tasks_count} รายการ
          </p>
        </GlassCard>

        <GlassCard className="relative flex flex-col justify-between rounded-[28px] p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold tracking-wide opacity-70">
              สอบที่ใกล้ที่สุด
            </span>
            <span className="grid size-8 place-items-center rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-300">
              <HugeiconsIcon icon={GraduationScrollIcon} className="size-4" />
            </span>
          </div>
          {nearestExam ? (
            <>
              <div className="mt-3 flex items-center gap-2.5">
                {nearestExam.course_code ? (
                  <GlassBadge
                    className={`w-[68px] ${nearestExamBadge.bg}`}
                    dotColor={nearestExamBadge.dot}
                    speed={0.28}
                  >
                    {nearestExam.course_code}
                  </GlassBadge>
                ) : null}
                {nearestExam.weight_pct !== null ? (
                  <GlassBadge
                    className="w-[56px] bg-rose-600 text-white"
                    dotColor="#fecdd3"
                    speed={0.24}
                  >
                    {`${nearestExam.weight_pct}%`}
                  </GlassBadge>
                ) : null}
              </div>
              <p className="mt-2 truncate text-sm font-semibold">
                {nearestExam.title}
              </p>
              <p className="mt-0.5 text-xs font-medium opacity-75 tabular-nums">
                อีก {nearestExam.days_remaining ?? 0} วัน ·{" "}
                {nearestExam.due_at ? formatThaiDateTime(nearestExam.due_at) : ""}
              </p>
            </>
          ) : (
            <div className="mt-4">
              <p className="text-lg font-semibold">ยังไม่มีกำหนดสอบ</p>
              <p className="mt-1 text-xs opacity-70">ผ่อนคลายและทบทวนบทเรียนได้</p>
            </div>
          )}
        </GlassCard>
      </div>

      {/* Main Split: Calendar (left 8 cols) + Exam Schedule (right 4 cols) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Weekly Calendar GlassCard */}
        <GlassCard className="flex flex-col gap-4 rounded-[30px] p-5 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold tracking-tight">
                ปฏิทินตารางเรียนรายสัปดาห์
              </h2>
              <p className="text-xs opacity-70">
                แตะเลือกวันเพื่อโฟกัส หรือดูครบทั้ง 7 วัน
              </p>
            </div>
            {selectedDay ? (
              <button
                type="button"
                onClick={() => setSelectedDay(null)}
                className="cursor-pointer rounded-full bg-current/10 px-3 py-1 text-xs font-semibold hover:bg-current/15"
              >
                แสดงครบ 7 วัน
              </button>
            ) : null}
          </div>

          {/* 7-day interactive macOS Calendar strip */}
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
            {weekDays.map((day) => {
              const isToday = day === data.today;
              const isSelected = selectedDay === day;
              const daySessions = sessionsByDate.get(day) ?? [];
              const dayTasks = tasksByDate.get(day) ?? [];
              const hasExam = daySessions.some((s) => s.status === "exam");
              const hasClass = daySessions.some((s) => s.has_class);
              const dayNum = Number(day.slice(8, 10));

              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => setSelectedDay((prev) => (prev === day ? null : day))}
                  className={`flex cursor-pointer flex-col items-center gap-1 rounded-2xl px-1 py-2.5 text-center transition-all ${
                    isSelected
                      ? "bg-[#007AFF] text-white shadow-sm"
                      : isToday
                        ? "bg-sky-500/20 text-sky-900 ring-1 ring-sky-500/40 dark:bg-sky-400/25 dark:text-sky-100"
                        : "bg-black/[0.04] hover:bg-black/[0.08] dark:bg-white/[0.06] dark:hover:bg-white/[0.11]"
                  }`}
                >
                  <span className="text-[11px] font-medium opacity-75">
                    {formatThaiWeekdayShort(day)}
                  </span>
                  <span className="text-base font-bold tabular-nums">{dayNum}</span>
                  <span className="flex h-2 items-center gap-1">
                    {hasExam ? (
                      <span className="size-1.5 rounded-full bg-rose-500" />
                    ) : null}
                    {hasClass ? (
                      <span
                        className={`size-1.5 rounded-full ${isSelected ? "bg-white" : "bg-sky-500"}`}
                      />
                    ) : null}
                    {dayTasks.length > 0 ? (
                      <span className="size-1.5 rounded-full bg-amber-500" />
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Day-by-day rows */}
          <div className="flex flex-col gap-3">
            {visibleDays.map((day) => {
              const isToday = day === data.today;
              const daySessions = sessionsByDate.get(day) ?? [];
              const dayTasks = tasksByDate.get(day) ?? [];

              return (
                <div
                  key={day}
                  className={`rounded-2xl border p-3.5 transition-colors ${
                    isToday
                      ? "border-sky-500/35 bg-sky-500/[0.08] dark:border-sky-400/30 dark:bg-sky-400/[0.08]"
                      : "border-black/[0.07] bg-white/40 dark:border-white/[0.09] dark:bg-white/[0.04]"
                  }`}
                >
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold">
                        {formatThaiDayHeading(day)}
                      </span>
                      <span className="font-mono text-xs opacity-55">{day}</span>
                    </div>
                    {isToday ? (
                      <span className="rounded-full bg-[#007AFF] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                        วันนี้
                      </span>
                    ) : daySessions.some((s) => s.has_class) ? (
                      <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-200">
                        มีเรียน
                      </span>
                    ) : daySessions.length > 0 ? (
                      <span className="rounded-full bg-neutral-500/15 px-2.5 py-0.5 text-[11px] font-semibold opacity-75">
                        งด / อ่านเอง
                      </span>
                    ) : (
                      <span className="text-xs opacity-45">ว่าง</span>
                    )}
                  </div>

                  {daySessions.length === 0 && dayTasks.length === 0 ? (
                    <p className="text-xs opacity-55">ไม่มีคาบเรียนหรืองานครบกำหนด</p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {daySessions.map((s) => {
                        const tone = sessionStatusTone(s.status);
                        const timeLabel =
                          s.start_time && s.end_time
                            ? `${s.start_time}–${s.end_time}`
                            : "TBA";

                        return (
                          <div
                            key={s.id}
                            className="flex items-start gap-3 rounded-xl bg-white/55 p-3 ring-1 ring-black/[0.05] dark:bg-black/20 dark:ring-white/[0.07]"
                          >
                            <span
                              aria-hidden
                              className={`mt-1 h-9 w-1 shrink-0 rounded-full ${tone.bar}`}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-xs font-semibold tabular-nums opacity-75">
                                  {timeLabel}
                                </span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide ${tone.pill}`}
                                >
                                  {sessionStatusLabel(s.status)}
                                </span>
                                <span className="font-mono text-xs font-bold">
                                  {s.course_code}
                                </span>
                                {s.room ? (
                                  <span className="rounded-full bg-current/8 px-2 py-0.5 text-[11px] font-medium opacity-75">
                                    ห้อง {s.room}
                                  </span>
                                ) : null}
                              </div>
                              <p className="mt-1 text-sm font-semibold leading-snug">
                                {s.title}
                              </p>
                              {s.readings ? (
                                <p className="mt-0.5 text-xs opacity-70">
                                  เอกสาร: {s.readings}
                                </p>
                              ) : null}
                              {s.override_note ? (
                                <p className="mt-0.5 text-xs opacity-70">
                                  หมายเหตุ: {s.override_note}
                                </p>
                              ) : null}
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setOverrideTarget(s)}
                                aria-label={`เปลี่ยนสถานะ ${s.title}`}
                                title="เปลี่ยนสถานะคาบ"
                                className="grid size-8 cursor-pointer place-items-center rounded-full bg-current/6 opacity-75 transition-colors hover:bg-current/12 hover:opacity-100"
                              >
                                <HugeiconsIcon
                                  icon={SlidersHorizontalIcon}
                                  className="size-4"
                                />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteSession(s)}
                                aria-label={`ลบคาบ ${s.title}`}
                                title="ลบคาบ"
                                className="grid size-8 cursor-pointer place-items-center rounded-full bg-current/6 opacity-75 transition-colors hover:bg-rose-500/20 hover:text-rose-600 hover:opacity-100 dark:hover:text-rose-300"
                              >
                                <HugeiconsIcon
                                  icon={Delete02Icon}
                                  className="size-4"
                                />
                              </button>
                            </div>
                          </div>
                        );
                      })}

                      {dayTasks.map((t) => (
                        <div
                          key={t.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-500/10 px-3 py-2 text-xs ring-1 ring-amber-500/20 dark:bg-amber-400/10"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <HugeiconsIcon
                              icon={Clock01Icon}
                              className="size-3.5 shrink-0 text-amber-600 dark:text-amber-300"
                            />
                            {t.course_code ? (
                              <span className="font-mono font-bold">
                                {t.course_code}
                              </span>
                            ) : null}
                            <span className="truncate font-semibold">{t.title}</span>
                            {t.weight_pct !== null ? (
                              <span className="opacity-70 tabular-nums">
                                ({t.weight_pct}%)
                              </span>
                            ) : null}
                          </div>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              t.status === "done"
                                ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-200"
                                : t.is_overdue
                                  ? "bg-rose-500/20 text-rose-700 dark:text-rose-200"
                                  : "bg-amber-500/20 text-amber-800 dark:text-amber-200"
                            }`}
                          >
                            {t.status === "done"
                              ? "เสร็จแล้ว"
                              : t.is_overdue
                                ? "เกินกำหนด"
                                : `ส่ง ${t.due_at.slice(11, 16)}`}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </GlassCard>

        {/* Right Column: Exam Schedule GlassCard + Quick Sync/Notify */}
        <div className="flex flex-col gap-4 lg:col-span-4">
          <GlassCard className="flex flex-col gap-3.5 rounded-[30px] p-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold tracking-tight">
                  ตารางสอบ
                </h2>
                <p className="text-xs opacity-70">
                  รหัสวิชา น้ำหนักคะแนน และวันนับถอยหลัง
                </p>
              </div>
              <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 text-xs font-semibold text-rose-700 tabular-nums dark:text-rose-200">
                {upcomingExams.length} วิชา
              </span>
            </div>

            {upcomingExams.length === 0 ? (
              <p className="rounded-2xl bg-current/5 p-4 text-xs opacity-70">
                ยังไม่มีตารางสอบที่กำลังจะถึง
              </p>
            ) : (
              <ul className="flex flex-col gap-2.5">
                {upcomingExams.map((exam) => {
                  const style = courseBadgeStyle(exam.course_code);
                  return (
                    <li
                      key={exam.id}
                      className="relative flex flex-col gap-1.5 rounded-2xl border border-black/[0.06] bg-white/45 p-3.5 dark:border-white/[0.08] dark:bg-white/[0.04]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {exam.course_code ? (
                            <GlassBadge
                              className={`w-[68px] ${style.bg}`}
                              dotColor={style.dot}
                              speed={0.25}
                            >
                              {exam.course_code}
                            </GlassBadge>
                          ) : null}
                          {exam.weight_pct !== null ? (
                            <GlassBadge
                              className="w-[54px] bg-rose-600 text-white"
                              dotColor="#fecdd3"
                              speed={0.22}
                            >
                              {`${exam.weight_pct}%`}
                            </GlassBadge>
                          ) : null}
                        </div>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                            exam.is_overdue
                              ? "bg-rose-500/20 text-rose-700 dark:text-rose-200"
                              : "bg-current/8 opacity-80"
                          }`}
                        >
                          {exam.is_overdue
                            ? "ผ่านแล้ว"
                            : exam.days_remaining !== null
                              ? `อีก ${exam.days_remaining} วัน`
                              : "TBA"}
                        </span>
                      </div>
                      <p className="text-sm font-semibold leading-snug">
                        {exam.title}
                      </p>
                      <p className="text-xs opacity-70 tabular-nums">
                        {exam.due_at ? formatThaiDateTime(exam.due_at) : "ยังไม่ระบุเวลา"}
                      </p>
                      {exam.notes ? (
                        <p className="text-xs opacity-65">{exam.notes}</p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </GlassCard>

          {/* Sync, Drive & Custom Alert Control Panel */}
          <section className="flex flex-col gap-3.5 rounded-[30px] border border-white/45 bg-white/55 p-5 backdrop-blur-xl dark:border-white/12 dark:bg-neutral-900/55">
            <div className="flex items-center gap-2">
              <HugeiconsIcon
                icon={RefreshIcon}
                className="size-4 text-sky-600 dark:text-sky-300"
              />
              <h2 className="text-sm font-semibold tracking-tight text-neutral-950 dark:text-white">
                ซิงก์ปฏิทิน · ตรวจ Drive · แจ้งเตือน
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <GlassActionButton
                size="md"
                material="tinted"
                className="bg-[#007AFF] text-white dark:bg-[#0A84FF]"
                pendingLabel="กำลังซิงก์"
                successLabel="พรีวิวแล้ว"
                errorLabel="ลองอีกครั้ง"
                resetAfter={2600}
                onAction={runDryCalendarSync}
                onActionError={(err) =>
                  toast.error("Calendar Sync ไม่สำเร็จ", {
                    description: err instanceof Error ? err.message : String(err),
                  })
                }
              >
                Sync Calendar (Dry-Run)
              </GlassActionButton>

              <GlassButton
                size="md"
                disabled={opsBusy}
                icon={<HugeiconsIcon icon={CloudIcon} />}
                iconPosition="start"
                onClick={() => void runDryDrive()}
              >
                ตรวจ Drive
              </GlassButton>

              <GlassButton
                size="md"
                disabled={opsBusy}
                icon={<HugeiconsIcon icon={Notification01Icon} />}
                iconPosition="start"
                onClick={() => void runDryMorning()}
              >
                Morning Digest
              </GlassButton>
            </div>

            {opsMode ? (
              <div className="flex items-center gap-2 pt-1">
                <GlassButton
                  size="sm"
                  material="tinted"
                  disabled={opsBusy}
                  className="bg-emerald-600 text-white"
                  onClick={() => {
                    if (opsMode === "sync") void applyCalendarSync();
                    else if (opsMode === "drive") void applyDrive();
                    else void applyMorning();
                  }}
                >
                  {opsMode === "sync"
                    ? "ยืนยัน Apply Calendar"
                    : opsMode === "drive"
                      ? "ยืนยัน Apply Drive"
                      : "ยืนยันส่ง Morning Digest"}
                </GlassButton>
              </div>
            ) : null}

            {opsOutput ? (
              <pre className="max-h-44 overflow-auto rounded-2xl bg-neutral-950/85 p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-sky-100">
                {opsOutput}
              </pre>
            ) : null}

            <form
              onSubmit={handleSendAlert}
              className="mt-1 flex flex-col gap-3 border-t border-black/10 pt-3.5 dark:border-white/10"
            >
              <p className="text-xs font-semibold text-neutral-800 dark:text-white/80">
                ส่งข้อความด่วนเข้า Telegram / Discord
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Field name="alert_title" className="flex flex-col gap-1">
                  <FieldLabel className="text-[11px] font-medium opacity-70">
                    หัวข้อ (ไม่บังคับ)
                  </FieldLabel>
                  <GlassInput
                    size="md"
                    placeholder="เตือนส่งงานคืนนี้"
                    value={alertTitle}
                    onValueChange={setAlertTitle}
                    className="w-full"
                  />
                </Field>
                <GlassSelect
                  label="ช่องทาง"
                  options={[
                    { value: "all", label: "ทุกช่องทาง" },
                    { value: "discord", label: "Discord" },
                    { value: "telegram", label: "Telegram" },
                  ]}
                  value={alertChannel}
                  onValueChange={(v) => {
                    if (v === "all" || v === "discord" || v === "telegram") {
                      setAlertChannel(v);
                    }
                  }}
                  className="w-full"
                />
              </div>
              <Field name="alert_message" className="flex flex-col gap-1">
                <FieldLabel className="text-[11px] font-medium opacity-70">
                  ข้อความ
                </FieldLabel>
                <GlassInput
                  size="md"
                  required
                  placeholder="พิมพ์ข้อความแจ้งเตือน..."
                  value={alertMessage}
                  onValueChange={setAlertMessage}
                  className="w-full"
                />
              </Field>
              <div className="flex justify-end">
                <GlassButton
                  type="submit"
                  size="md"
                  disabled={sendingAlert || !alertMessage.trim()}
                  material="tinted"
                  className="bg-neutral-900 text-white dark:bg-white dark:text-neutral-950"
                  icon={<HugeiconsIcon icon={SentIcon} />}
                  iconPosition="start"
                >
                  {sendingAlert ? "กำลังส่ง…" : "ส่งแจ้งเตือน"}
                </GlassButton>
              </div>
            </form>
          </section>
        </div>
      </div>

      {/* Override Session Dialog */}
      <OverrideSessionDialog
        session={overrideTarget}
        onOpenChange={(open) => {
          if (!open) setOverrideTarget(null);
        }}
        onSaved={onRefresh}
      />

      {/* Delete Session Confirm Alert Dialog */}
      <GlassDialog alert controller={askDelete.controller}>
        <GlassDialogContent>
          <GlassDialogIcon>
            <HugeiconsIcon icon={Alert02Icon} />
          </GlassDialogIcon>
          <GlassDialogTitle>ลบคาบเรียนนี้หรือไม่?</GlassDialogTitle>
          <GlassDialogDescription>
            {pendingDeleteLabel} จะถูกลบออกจากตารางเรียนอย่างถาวร
          </GlassDialogDescription>
          <GlassDialogFooter>
            <GlassDialogClose>ยกเลิก</GlassDialogClose>
            <GlassDialogClose variant="solid" value="confirm">
              ลบคาบเรียน
            </GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </div>
  );
}
