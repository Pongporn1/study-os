import {
  RiArrowLeftLine,
  RiCalendarEventLine,
  RiCalendarLine,
  RiCheckLine,
  RiCheckboxCircleLine,
  RiCloseLine,
  RiExternalLinkLine,
  RiFileCopyLine,
  RiFolder3Line,
  RiFolderOpenLine,
  RiGlobalLine,
  RiLinksLine,
  RiLockLine,
  RiLoginBoxLine,
  RiMapPinLine,
  RiMenuLine,
  RiSearchLine,
  RiShieldCheckLine,
  RiTimeLine,
  RiUser3Line,
} from "@remixicon/react";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ComponentType,
} from "react";

import { CourseResourceBrowser } from "@/components/course-hub/CourseResourceBrowser";
import { CourseSessionsTimeline } from "@/components/course-hub/CourseSessionsTimeline";
import { CourseTasksBoard } from "@/components/course-hub/CourseTasksBoard";
import { CourseFolderCard } from "@/components/CourseFolderCard";
import { StudyOsLogo } from "@/components/StudyOsLogo";
import { TopBarControls } from "@/components/TopBarControls";
import { ApiError, studyApi } from "@/lib/api";
import {
  courseAccentColor,
  extractDatePart,
  formatThaiDateShort,
  formatThaiDateTime,
  isSafeExternalUrl,
} from "@/lib/format";
import { tx, useLocale } from "@/lib/i18n";
import type {
  DashboardCalendarDay,
  PublicSharedCourseResponse,
} from "@/lib/types";

const LazyStudyMonthCalendar = lazy(() =>
  import("@/components/StudyMonthCalendar").then((m) => ({
    default: m.StudyMonthCalendar,
  })),
);
const LazyGlobalQuickSearchModal = lazy(
  () => import("@/components/GlobalQuickSearchModal"),
);

type SharedWorkspaceTab = "files" | "overview" | "sessions" | "tasks";

interface SharedNavItem {
  id: SharedWorkspaceTab;
  label: string;
  shortLabel: string;
  count?: number;
  Icon: ComponentType<{ className?: string }>;
}

interface PublicCourseSharePageProps {
  token: string;
  isDark: boolean;
  onToggleTheme: () => void;
  onToast: (msg: string, status?: "success" | "error" | "info") => void;
}

function buildSharedCalendarDays(
  data: PublicSharedCourseResponse,
): Record<string, DashboardCalendarDay> {
  const days: Record<string, DashboardCalendarDay> = {};
  const ensureDay = (iso: string): DashboardCalendarDay => {
    if (!days[iso]) {
      days[iso] = { sessions: [], tasks: [] };
    }
    return days[iso]!;
  };

  for (const s of data.sessions) {
    ensureDay(s.date).sessions.push({
      id: s.id,
      course_code: s.course_code,
      title: s.title,
      status: s.status,
      start_time: s.start_time,
      end_time: s.end_time,
      room: data.course.room,
      override_note: s.override_note,
    });
  }

  for (const t of data.tasks) {
    if (!t.due_at) continue;
    const dateIso = extractDatePart(t.due_at);
    if (!dateIso) continue;
    const timeMatch = /T(\d{2}:\d{2})/.exec(t.due_at);
    ensureDay(dateIso).tasks.push({
      id: t.id,
      course_code: t.course_code,
      title: t.title,
      type: t.type,
      status: t.status,
      due_time: timeMatch?.[1] ?? "23:59",
      weight_pct: t.weight_pct,
      is_overdue: t.is_overdue,
    });
  }

  return days;
}

export function PublicCourseSharePage({
  token,
  isDark,
  onToggleTheme,
  onToast,
}: PublicCourseSharePageProps) {
  const locale = useLocale();
  const [data, setData] = useState<PublicSharedCourseResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<SharedWorkspaceTab>("files");
  const [folderOpened, setFolderOpened] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Scoped Cmd+K Quick Search & File Deep-Link
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [quickSearchMounted, setQuickSearchMounted] = useState(false);
  const [focusResourceSignal, setFocusResourceSignal] = useState<{
    resourceId: string;
    openA4?: boolean;
    seq: number;
  } | null>(null);

  // Calendar state (strictly scoped to this shared course's sessions & tasks)
  const [calYear, setCalYear] = useState(2027);
  const [calMonth, setCalMonth] = useState(0);
  const [selectedDate, setSelectedDate] = useState("2027-01-01");
  const [calendarExpanded, setCalendarExpanded] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrorMsg(null);
    studyApi
      .getPublicCourse(token)
      .then((res) => {
        if (!active) return;
        setData(res);
        // Sync calendar to today
        const parts = res.today.split("-").map((n) => Number.parseInt(n, 10));
        if (parts.length === 3 && parts[0] && parts[1]) {
          setCalYear(parts[0]);
          setCalMonth(parts[1] - 1);
          setSelectedDate(res.today);
        }
        // Choose first available section automatically (Shared Course Folder Vault first!)
        if (res.share.show_resources) {
          setActiveTab("files");
          setFolderOpened(false);
        } else if (res.share.show_sessions || res.share.show_tasks) {
          setActiveTab("overview");
        } else {
          setActiveTab("files");
          setFolderOpened(false);
        }
        document.title = `${res.course.code} ${res.course.name} · Shared Workspace`;
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 404) {
          setErrorMsg(
            tx(
              locale,
              "ลิงก์แชร์รายวิชานี้ถูกปิดใช้งานหรือไม่มีอยู่แล้ว",
              "This shared course link is disabled or no longer exists.",
            ),
          );
        } else {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : tx(
                  locale,
                  "ไม่สามารถโหลดข้อมูลรายวิชาที่แชร์ได้",
                  "Could not load shared course workspace.",
                ),
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, locale]);

  // Scoped Cmd/Ctrl+K shortcut inside the shared workspace
  useEffect(() => {
    if (!data) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setQuickSearchMounted(true);
        setQuickSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [data]);

  const openQuickSearch = useCallback(() => {
    setQuickSearchMounted(true);
    setQuickSearchOpen(true);
  }, []);

  const openTasksCount = useMemo(
    () => (data?.tasks ?? []).filter((t) => t.status !== "done").length,
    [data],
  );

  const navItems = useMemo<SharedNavItem[]>(() => {
    if (!data) return [];
    const items: SharedNavItem[] = [];
    if (data.share.show_resources) {
      items.push({
        id: "files",
        label: tx(locale, "คลังรายวิชา & ไฟล์", "Course Vault & Files"),
        shortLabel: tx(locale, "คลังวิชา", "Vault"),
        count: data.resources.length,
        Icon: RiFolder3Line,
      });
    }
    if (data.share.show_sessions || data.share.show_tasks) {
      items.push({
        id: "overview",
        label: tx(locale, "ภาพรวม & ปฏิทิน", "Overview & Calendar"),
        shortLabel: tx(locale, "ปฏิทิน", "Calendar"),
        Icon: RiCalendarEventLine,
      });
    }
    if (data.share.show_sessions) {
      items.push({
        id: "sessions",
        label: tx(locale, "ตารางคาบเรียน", "Sessions"),
        shortLabel: tx(locale, "คาบเรียน", "Sessions"),
        count: data.sessions.length,
        Icon: RiCalendarLine,
      });
    }
    if (data.share.show_tasks) {
      items.push({
        id: "tasks",
        label: tx(locale, "งาน & วันสอบ", "Tasks & Exams"),
        shortLabel: tx(locale, "งาน/สอบ", "Tasks"),
        count: openTasksCount,
        Icon: RiCheckboxCircleLine,
      });
    }
    return items;
  }, [data, locale, openTasksCount]);

  const calendarDays = useMemo(
    () => (data ? buildSharedCalendarDays(data) : {}),
    [data],
  );

  const nextUpcomingSession = useMemo(() => {
    if (!data) return null;
    return (
      data.sessions.find(
        (s) =>
          s.date >= data.today &&
          (s.status === "class" || s.status === "exam" || s.status === "makeup"),
      ) ?? null
    );
  }, [data]);

  const upcomingExams = useMemo(() => {
    if (!data) return [];
    return data.tasks.filter(
      (t) => t.type === "exam" && t.status !== "done" && t.due_at,
    );
  }, [data]);

  const nearestExam = upcomingExams[0] ?? null;

  const handleCopyCurrentUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      onToast(
        tx(locale, "คัดลอกลิงก์ Workspace นี้แล้ว", "Copied shared workspace link"),
        "success",
      );
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      onToast(
        tx(locale, "ไม่สามารถคัดลอกลิงก์ได้", "Failed to copy link"),
        "error",
      );
    }
  };

  const handleSelectTab = (next: SharedWorkspaceTab) => {
    setActiveTab(next);
    setMobileMenuOpen(false);
  };

  const accent = data ? courseAccentColor(data.course.code) : "#0a84ff";

  if (loading) {
    return (
      <div className="mac-window relative z-10 flex min-h-dvh w-full items-center justify-center p-6">
        <div className="mac-card flex items-center gap-3 px-6 py-4 text-sm font-semibold">
          <StudyOsLogo size={26} />
          <span>
            {tx(
              locale,
              "กำลังเปิด Shared Course Workspace…",
              "Opening Shared Course Workspace…",
            )}
          </span>
        </div>
      </div>
    );
  }

  if (errorMsg || !data) {
    return (
      <div className="mac-window relative z-10 flex min-h-dvh w-full items-center justify-center p-5">
        <div className="mac-card w-full max-w-md space-y-4 p-7 text-center">
          <div
            className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl"
            style={{
              background: "var(--bg-inset)",
              border: "1px solid var(--border-outer)",
            }}
          >
            <RiLockLine
              className="h-6 w-6"
              style={{ color: "var(--text-tertiary)" }}
            />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold">
              {tx(
                locale,
                "ไม่สามารถเปิดลิงก์แชร์นี้ได้",
                "This shared workspace is unavailable",
              )}
            </h1>
            <p
              className="text-xs leading-relaxed"
              style={{ color: "var(--text-secondary)" }}
            >
              {errorMsg}
            </p>
          </div>
          <div className="pt-1">
            <a
              href="/"
              className="mac-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
            >
              <RiArrowLeftLine className="h-3.5 w-3.5" />
              <span>{tx(locale, "ไปที่หน้าเข้าสู่ระบบ StudyOS", "Go to StudyOS")}</span>
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="mac-window relative z-10 flex min-h-dvh w-full flex-col lg:h-dvh lg:flex-row lg:overflow-hidden"
      style={{ borderTop: `2px solid ${accent}` }}
    >
      {/* Mobile & iPad Sticky Top Header (< 1024px) */}
      <header className="mobile-header-bar flex items-center justify-between gap-2 border-b border-[var(--border-outer)] lg:hidden">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="mac-btn-glass flex h-8 w-8 shrink-0 items-center justify-center"
            aria-label={tx(locale, "เปิดเมนู Workspace", "Open workspace menu")}
          >
            <RiMenuLine className="h-4 w-4" />
          </button>
          <span
            className="inline-flex h-6 shrink-0 items-center rounded-lg px-2 font-mono text-[11px] font-bold text-white"
            style={{ background: accent }}
          >
            {data.course.code}
          </span>
          <span className="truncate text-[13px] font-bold tracking-tight">
            {data.course.name}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={openQuickSearch}
            className="mac-btn-glass flex h-8 w-8 items-center justify-center"
            aria-label={tx(locale, "ค้นหาในวิชานี้", "Search in course")}
            title={tx(locale, "ค้นหาในวิชานี้ (⌘K)", "Search course (⌘K)")}
          >
            <RiSearchLine className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void handleCopyCurrentUrl()}
            className="mac-btn-glass flex h-8 w-8 items-center justify-center"
            aria-label={tx(locale, "คัดลอกลิงก์", "Copy link")}
          >
            {copiedLink ? (
              <RiCheckLine className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <RiFileCopyLine className="h-3.5 w-3.5" />
            )}
          </button>
          <TopBarControls
            isDark={isDark}
            onToggleTheme={onToggleTheme}
            compact
          />
        </div>
      </header>

      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen ? (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-[45] bg-black/50 backdrop-blur-sm lg:hidden"
        />
      ) : null}

      {/* === Isolated macOS Liquid Glass Sidebar (strictly scoped to ONLY this shared course) === */}
      <aside
        id="sidebar"
        data-collapsed={sidebarCollapsed ? "true" : "false"}
        className={`mac-sidebar fixed inset-y-0 left-0 z-50 flex w-[84%] max-w-[300px] shrink-0 flex-col justify-between p-3 transition-transform duration-200 md:w-72 lg:relative lg:z-30 lg:translate-x-0 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex min-h-0 flex-1 flex-col">
          {/* macOS Traffic Lights + Collapse Chevron */}
          <div className="mb-3 flex h-7 items-center justify-between">
            <div className="sidebar-traffic-lights flex shrink-0 items-center gap-2 overflow-hidden">
              <span className="h-3 w-3 shrink-0 rounded-full bg-[#ff5f57] shadow-inner" />
              <span className="h-3 w-3 shrink-0 rounded-full bg-[#febc2e] shadow-inner" />
              <span className="h-3 w-3 shrink-0 rounded-full bg-[#28c840] shadow-inner" />
            </div>
            <button
              type="button"
              onClick={() => setSidebarCollapsed((v) => !v)}
              className="sidebar-collapse-btn hidden lg:flex"
              aria-label={
                sidebarCollapsed
                  ? tx(locale, "ขยายแถบข้าง", "Expand sidebar")
                  : tx(locale, "ย่อแถบข้าง", "Collapse sidebar")
              }
            >
              <svg
                className="sidebar-chevron h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m15 18-6-6 6-6" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="mac-btn-glass flex h-7 w-7 items-center justify-center lg:hidden"
              aria-label={tx(locale, "ปิดเมนู", "Close menu")}
            >
              <RiCloseLine className="h-4 w-4" />
            </button>
          </div>

          {/* Isolated Single-Course Workspace Identity Card */}
          <div
            className="mb-3 flex items-center gap-2.5 rounded-xl p-2"
            style={{
              background: "var(--bg-card)",
              border: "1px solid var(--border-outer)",
            }}
          >
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-mono text-[11px] font-extrabold text-white shadow-sm"
              style={{ background: accent }}
              title={`${data.course.code} Workspace`}
            >
              {data.course.code.slice(-3)}
            </div>
            <div className="sidebar-label min-w-0 flex-1 overflow-hidden">
              <div className="truncate text-[13px] font-bold tracking-tight">
                {data.course.code} Workspace
              </div>
              <div className="mt-0.5 flex items-center gap-1 text-[10px]">
                <span
                  className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.2 font-semibold"
                  style={{
                    background: "var(--success-soft)",
                    color: "var(--success)",
                  }}
                >
                  <RiGlobalLine className="h-2.5 w-2.5" />
                  <span>{tx(locale, "แชร์เฉพาะวิชานี้", "Isolated Share")}</span>
                </span>
              </div>
            </div>
          </div>

          {/* Scoped Workspace Navigation */}
          <nav className="space-y-1">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTab(item.id)}
                  className={`nav-item sidebar-tip-anchor relative flex h-9.5 w-full cursor-pointer items-center rounded-xl text-[13px] transition-colors ${
                    active ? "active font-semibold" : "font-medium"
                  }`}
                  style={
                    active
                      ? {
                          background: "var(--bg-elevated)",
                          color: "var(--text-primary)",
                          boxShadow:
                            "0 1px 2px rgba(0,0,0,0.18), inset 0 1px 0 rgba(255,255,255,0.08)",
                        }
                      : { color: "var(--text-secondary)" }
                  }
                  aria-label={item.label}
                >
                  <span className="flex h-9.5 w-[40px] shrink-0 items-center justify-center">
                    <item.Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1 overflow-hidden">
                    <span className="sidebar-label flex items-center justify-between pr-2.5 whitespace-nowrap">
                      <span className="truncate">{item.label}</span>
                      {item.count !== undefined ? (
                        <span
                          className="ml-2 rounded-full px-1.5 py-0.2 text-[10px] font-bold tabular-nums"
                          style={{
                            background: active
                              ? "var(--accent-soft)"
                              : "var(--bg-inset)",
                            color: active
                              ? "var(--accent)"
                              : "var(--text-tertiary)",
                          }}
                        >
                          {item.count}
                        </span>
                      ) : null}
                    </span>
                  </span>
                  <span className="sidebar-tooltip" aria-hidden="true">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Shared Course Details Card tucked inside Sidebar (keeps file browser clean & full-height) */}
          <div
            className="sidebar-label no-scrollbar mt-4 min-h-0 flex-1 space-y-2.5 overflow-y-auto border-t pt-3.5"
            style={{ borderColor: "var(--border-outer)" }}
          >
            <div
              className="space-y-2 rounded-xl p-3 text-[11.5px]"
              style={{
                background: "var(--bg-inset)",
                border: "1px solid var(--border-outer)",
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="text-[10px] font-bold tracking-wider uppercase"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  {tx(locale, "ข้อมูลรายวิชาที่แชร์", "Shared Course Info")}
                </span>
                <span
                  className="rounded px-1.5 py-0.2 text-[10px] font-semibold"
                  style={{
                    background: "var(--bg-card)",
                    color: "var(--text-secondary)",
                  }}
                >
                  {data.course.term}
                </span>
              </div>
              <div className="text-xs leading-snug font-bold">
                {data.course.name}
              </div>

              {data.course.instructor ? (
                <div
                  className="flex items-start gap-1.5 text-[11px]"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <RiUser3Line className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-70" />
                  <span>{data.course.instructor}</span>
                </div>
              ) : null}

              {data.course.room || data.course.schedule_summary ? (
                <div
                  className="flex items-start gap-1.5 text-[11px]"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <RiMapPinLine className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-70" />
                  <span>
                    {data.course.room
                      ? tx(locale, `ห้อง ${data.course.room}`, `Room ${data.course.room}`)
                      : ""}
                    {data.course.room && data.course.schedule_summary ? " · " : ""}
                    {data.course.schedule_summary ?? ""}
                  </span>
                </div>
              ) : null}

              {isSafeExternalUrl(data.course.drive_url) ||
              isSafeExternalUrl(data.course.lms_url) ? (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {isSafeExternalUrl(data.course.drive_url) ? (
                    <a
                      href={data.course.drive_url!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mac-btn-glass inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold"
                    >
                      <RiFolderOpenLine className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Drive</span>
                      <RiExternalLinkLine className="h-2.5 w-2.5 opacity-60" />
                    </a>
                  ) : null}
                  {isSafeExternalUrl(data.course.lms_url) ? (
                    <a
                      href={data.course.lms_url!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mac-btn-glass inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold"
                    >
                      <RiLinksLine className="h-3.5 w-3.5 text-indigo-400" />
                      <span>LMS</span>
                    </a>
                  ) : null}
                </div>
              ) : null}
            </div>

            {data.share.custom_note ? (
              <div
                className="rounded-xl p-3 text-[11.5px] leading-relaxed"
                style={{
                  background: "var(--accent-soft)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                <div
                  className="mb-0.5 text-[10px] font-bold uppercase"
                  style={{ color: "var(--accent)" }}
                >
                  {tx(
                    locale,
                    `โน้ตจาก ${data.owner_display_name}`,
                    `Note from ${data.owner_display_name}`,
                  )}
                </div>
                <p>{data.share.custom_note}</p>
              </div>
            ) : null}
          </div>
        </div>

        {/* Sidebar Bottom Privacy Isolation Indicator + Subtle StudyOS Link */}
        <div
          className="sidebar-label mt-2 space-y-2 border-t pt-2.5"
          style={{ borderColor: "var(--border-outer)" }}
        >
          <div
            className="flex items-start gap-2 rounded-xl px-2.5 py-2 text-[10.5px] leading-snug"
            style={{
              background: "var(--bg-inset)",
              color: "var(--text-tertiary)",
            }}
          >
            <RiShieldCheckLine className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <div>
              <div className="font-semibold" style={{ color: "var(--text-secondary)" }}>
                {tx(
                  locale,
                  `แชร์โดย ${data.owner_display_name}`,
                  `Shared by ${data.owner_display_name}`,
                )}
              </div>
              <div>
                {tx(
                  locale,
                  `แสดงเฉพาะวิชา ${data.course.code} (อ่านอย่างเดียว)`,
                  `Isolated to ${data.course.code} only (read-only)`,
                )}
              </div>
            </div>
          </div>

          <a
            href="/"
            className="mac-btn-glass flex h-8 w-full items-center justify-center gap-1.5 rounded-xl text-[11.5px] font-semibold"
          >
            <RiLoginBoxLine className="h-3.5 w-3.5" />
            <span>{tx(locale, "เปิด StudyOS ของคุณเอง", "Open Your StudyOS")}</span>
          </a>
        </div>
      </aside>

      {/* === Isolated Main Workspace Area === */}
      <main className="min-w-0 flex-1 overflow-y-auto px-3 py-3 pb-24 md:px-5 lg:flex lg:flex-col lg:px-5 lg:py-3 lg:pb-3">
        {/* Desktop Slim Top Workspace Bar */}
        <div className="mb-3 hidden shrink-0 items-center justify-between gap-3 lg:flex">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="inline-flex h-6 shrink-0 items-center rounded-lg px-2 font-mono text-[11px] font-bold text-white"
              style={{ background: accent }}
            >
              {data.course.code}
            </span>
            <h1 className="truncate text-[16px] font-bold tracking-tight">
              {activeTab === "files"
                ? data.course.name
                : activeTab === "overview"
                  ? tx(
                      locale,
                      `ภาพรวม & ปฏิทิน · ${data.course.name}`,
                      `Overview & Calendar · ${data.course.name}`,
                    )
                  : activeTab === "sessions"
                    ? tx(
                        locale,
                        `ตารางคาบเรียน · ${data.course.name}`,
                        `Sessions · ${data.course.name}`,
                      )
                    : tx(
                        locale,
                        `งาน & วันสอบ · ${data.course.name}`,
                        `Tasks & Exams · ${data.course.name}`,
                      )}
            </h1>
            <span
              className="shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold"
              style={{
                background: "var(--bg-inset)",
                color: "var(--text-tertiary)",
                border: "1px solid var(--border-outer)",
              }}
            >
              {tx(locale, `เทอม ${data.course.term}`, `Term ${data.course.term}`)}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={openQuickSearch}
              className="mac-btn-glass inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-xs font-medium"
              style={{ color: "var(--text-secondary)" }}
            >
              <RiSearchLine className="h-3.5 w-3.5" />
              <span>{tx(locale, `ค้นหาใน ${data.course.code}`, `Search ${data.course.code}`)}</span>
              <kbd
                className="rounded px-1.5 py-0.2 font-mono text-[10px]"
                style={{
                  background: "var(--bg-inset)",
                  color: "var(--text-tertiary)",
                }}
              >
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => void handleCopyCurrentUrl()}
              className="mac-btn-glass inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-xs font-semibold"
            >
              {copiedLink ? (
                <RiCheckLine className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <RiFileCopyLine className="h-3.5 w-3.5" />
              )}
              <span>
                {copiedLink
                  ? tx(locale, "คัดลอกแล้ว", "Copied")
                  : tx(locale, "คัดลอกลิงก์", "Copy Link")}
              </span>
            </button>

            <TopBarControls
              isDark={isDark}
              onToggleTheme={onToggleTheme}
              compact
            />
          </div>
        </div>

        {/* Active Isolated Workspace View */}
        <div className="min-h-0 flex-1">
          {activeTab === "files" && data.share.show_resources ? (
            folderOpened ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setFolderOpened(false)}
                    className="mac-btn-glass inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[11.5px] font-semibold"
                  >
                    <RiArrowLeftLine className="h-3.5 w-3.5" />
                    <span>{tx(locale, "กลับไปหน้าโฟลเดอร์", "Back to Folder")}</span>
                  </button>
                  <span
                    className="text-[11px] tabular-nums"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    {data.course.code} · {data.resources.length}{" "}
                    {tx(locale, "ไฟล์", "files")}
                  </span>
                </div>
                <CourseResourceBrowser
                  resources={data.resources}
                  readOnly
                  publicShareToken={token}
                  viewportMode="public"
                  focusResourceSignal={focusResourceSignal}
                  onToast={onToast}
                />
              </div>
            ) : (
              /* Iconic 3D Shared Course Folder Vault (shows ONLY the designated shared course!) */
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2
                      className="text-xs font-bold tracking-wider uppercase"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      {tx(
                        locale,
                        `คลังเอกสารที่แชร์ให้คุณ (1 รายวิชา · ${data.resources.length} ไฟล์)`,
                        `Shared Course Vault (1 Course · ${data.resources.length} files)`,
                      )}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFolderOpened(true)}
                    className="mac-btn-primary inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold"
                  >
                    <RiFolderOpenLine className="h-3.5 w-3.5" />
                    <span>
                      {tx(locale, "เปิดโฟลเดอร์ไฟล์ทั้งหมด", "Open Course Files")}
                    </span>
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  <CourseFolderCard
                    code={data.course.code}
                    name={data.course.name}
                    term={data.course.term}
                    color={accent}
                    resources={data.resources}
                    selected={false}
                    onSelect={() => setFolderOpened(true)}
                  />
                </div>

                {/* Helpful Course Quick Glance Card beneath the 3D Folder */}
                <div
                  className="mac-card flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
                  style={{ borderLeft: `3px solid ${accent}` }}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold">{data.course.name}</span>
                      <span
                        className="rounded-full px-2 py-0.5 text-[10.5px] font-semibold"
                        style={{
                          background: "var(--bg-inset)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {tx(locale, `เทอม ${data.course.term}`, `Term ${data.course.term}`)}
                      </span>
                    </div>
                    <p
                      className="text-xs leading-relaxed"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {tx(
                        locale,
                        "คลิกที่โฟลเดอร์ด้านบนเพื่อดูไฟล์เอกสาร สตรีมวิดีโอการสอน อ่าน PDF แบบกระดาษ A4 และเช็กลิสต์เตรียมสอบทั้งหมดได้ทันทีโดยไม่ต้องล็อกอิน",
                        "Click the 3D folder above to browse files, stream lecture videos, read PDFs in A4 paper mode, and follow study checklists with no login required.",
                      )}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {data.share.show_sessions || data.share.show_tasks ? (
                      <button
                        type="button"
                        onClick={() => setActiveTab("overview")}
                        className="mac-btn-glass inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-xs font-semibold"
                      >
                        <RiCalendarEventLine className="h-3.5 w-3.5" />
                        <span>{tx(locale, "ดูปฏิทินวิชานี้", "View Calendar")}</span>
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setFolderOpened(true)}
                      className="mac-btn-primary inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold"
                    >
                      <RiFolderOpenLine className="h-3.5 w-3.5" />
                      <span>
                        {tx(
                          locale,
                          `เปิดดู ${data.resources.length} ไฟล์`,
                          `Browse ${data.resources.length} Files`,
                        )}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            )
          ) : null}

          {activeTab === "overview" &&
          (data.share.show_sessions || data.share.show_tasks) ? (
            <div className="space-y-3">
              {/* 3 Course-Scoped KPI Cards */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="mac-card p-3.5">
                  <div
                    className="flex items-center gap-1.5 text-[11px] font-semibold"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    <RiTimeLine className="h-3.5 w-3.5 text-sky-400" />
                    <span>{tx(locale, "คาบเรียนถัดไป", "Next Session")}</span>
                  </div>
                  {nextUpcomingSession ? (
                    <div className="mt-1.5">
                      <div className="truncate text-sm font-bold">
                        {nextUpcomingSession.title}
                      </div>
                      <div
                        className="mt-0.5 text-[11.5px] tabular-nums"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {formatThaiDateShort(nextUpcomingSession.date, locale)}
                        {nextUpcomingSession.start_time
                          ? ` · ${nextUpcomingSession.start_time}`
                          : ""}
                      </div>
                    </div>
                  ) : (
                    <div
                      className="mt-1.5 text-xs"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      {tx(locale, "ไม่มีคาบที่กำลังจะถึง", "No upcoming classes")}
                    </div>
                  )}
                </div>

                <div className="mac-card p-3.5">
                  <div
                    className="flex items-center gap-1.5 text-[11px] font-semibold"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    <RiCheckboxCircleLine className="h-3.5 w-3.5 text-amber-400" />
                    <span>{tx(locale, "งานและควิซในวิชานี้", "Course Tasks")}</span>
                  </div>
                  <div className="mt-1.5 flex items-baseline gap-2">
                    <span className="text-xl font-bold tabular-nums">
                      {openTasksCount}
                    </span>
                    <span
                      className="text-xs"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {tx(
                        locale,
                        `งานที่เปิดอยู่ จาก ${data.tasks.length} รายการ`,
                        `open of ${data.tasks.length} total`,
                      )}
                    </span>
                  </div>
                </div>

                <div className="mac-card p-3.5">
                  <div
                    className="flex items-center gap-1.5 text-[11px] font-semibold"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    <RiCalendarEventLine className="h-3.5 w-3.5 text-rose-400" />
                    <span>{tx(locale, "วันสอบใกล้สุด", "Nearest Exam")}</span>
                  </div>
                  {nearestExam ? (
                    <div className="mt-1.5">
                      <div className="truncate text-sm font-bold">
                        {nearestExam.title}
                      </div>
                      <div
                        className="mt-0.5 text-[11.5px] tabular-nums"
                        style={{ color: "var(--danger)" }}
                      >
                        {nearestExam.due_at
                          ? formatThaiDateTime(nearestExam.due_at, locale)
                          : ""}
                        {nearestExam.weight_pct
                          ? ` · ${nearestExam.weight_pct}%`
                          : ""}
                      </div>
                    </div>
                  ) : (
                    <div
                      className="mt-1.5 text-xs"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      {tx(locale, "ยังไม่มีกำหนดสอบ", "No upcoming exams")}
                    </div>
                  )}
                </div>
              </div>

              {/* Isolated Single-Course Monthly Calendar */}
              <Suspense
                fallback={<div className="mac-card h-96 animate-pulse p-6" />}
              >
                <LazyStudyMonthCalendar
                  todayIso={data.today}
                  calYear={calYear}
                  calMonth={calMonth}
                  selectedDate={selectedDate}
                  calendarDays={calendarDays}
                  courses={[data.course]}
                  allTasks={data.tasks}
                  expanded={calendarExpanded}
                  readOnly
                  onToggleExpanded={() => setCalendarExpanded((v) => !v)}
                  onChangeMonth={(y, m) => {
                    setCalYear(y);
                    setCalMonth(m);
                  }}
                  onSelectDate={setSelectedDate}
                  onJumpToToday={() => {
                    const parts = data.today
                      .split("-")
                      .map((n) => Number.parseInt(n, 10));
                    if (parts[0] && parts[1]) {
                      setCalYear(parts[0]);
                      setCalMonth(parts[1] - 1);
                    }
                    setSelectedDate(data.today);
                  }}
                  onFilterTasksByCourse={
                    data.share.show_tasks
                      ? () => setActiveTab("tasks")
                      : undefined
                  }
                />
              </Suspense>
            </div>
          ) : null}

          {activeTab === "sessions" && data.share.show_sessions ? (
            <CourseSessionsTimeline
              sessions={data.sessions}
              today={data.today}
            />
          ) : null}

          {activeTab === "tasks" && data.share.show_tasks ? (
            <CourseTasksBoard tasks={data.tasks} readOnly />
          ) : null}
        </div>
      </main>

      {/* Mobile Floating Bottom Tab Bar (< 768px) */}
      {navItems.length > 1 ? (
        <div
          className="glass-tabbar-wrap md:hidden"
          role="navigation"
          aria-label="Shared Workspace Tabs"
        >
          <div className="glass-tabbar">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTab(item.id)}
                  className={`glass-tab-btn ${active ? "active" : ""}`}
                >
                  <item.Icon className="h-4 w-4" />
                  <span className="tab-label">{item.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Scoped Cmd+K Quick Search Modal (ONLY this shared course's files & public tasks!) */}
      {quickSearchMounted ? (
        <Suspense fallback={null}>
          <LazyGlobalQuickSearchModal
            open={quickSearchOpen}
            onClose={() => setQuickSearchOpen(false)}
            courses={[data.course]}
            resources={data.share.show_resources ? data.resources : []}
            tasks={data.share.show_tasks ? data.tasks : []}
            projects={[]}
            onOpenFolder={() => {
              if (data.share.show_resources) {
                setActiveTab("files");
                setFolderOpened(true);
              }
            }}
            onOpenFile={(res) => {
              if (data.share.show_resources) {
                setActiveTab("files");
                setFolderOpened(true);
                setFocusResourceSignal({
                  resourceId: res.id,
                  openA4: true,
                  seq: Date.now(),
                });
              }
            }}
            onOpenTask={() => {
              if (data.share.show_tasks) setActiveTab("tasks");
            }}
            onOpenProjects={() => {
              if (data.share.show_resources) setActiveTab("files");
            }}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
