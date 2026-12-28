import { HugeiconsIcon } from "@hugeicons/react";
import {
  BookOpen01Icon,
  Calendar03Icon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  GraduationScrollIcon,
  Home03Icon,
  InboxCheckIcon,
  Logout01Icon,
  Moon02Icon,
  PlusSignIcon,
  Sun03Icon,
} from "@hugeicons/core-free-icons";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { AgentFeed } from "@/components/AgentFeed";
import { CoursesTab } from "@/components/CoursesTab";
import { LoginScreen } from "@/components/LoginScreen";
import { OverviewTab } from "@/components/OverviewTab";
import { ProposalsTab } from "@/components/ProposalsTab";
import {
  QuickAddModal,
  type QuickModalMode,
} from "@/components/QuickAddModal";
import { TasksTab } from "@/components/TasksTab";
import { ApiError, studyApi } from "@/lib/api";
import { formatThaiFullDate } from "@/lib/format";
import type {
  CoursesResponse,
  DashboardTab,
  DeviceMode,
  OverviewResponse,
  ProposalsResponse,
  TaskOverviewItem,
  TasksResponse,
  TaskType,
} from "@/lib/types";

function pathnameToTab(pathname: string): DashboardTab {
  if (pathname.startsWith("/tasks")) return "tasks";
  if (pathname.startsWith("/courses")) return "courses";
  if (pathname.startsWith("/proposals")) return "proposals";
  return "overview";
}

function tabToPathname(tab: DashboardTab): string {
  switch (tab) {
    case "overview":
      return "/";
    case "tasks":
      return "/tasks";
    case "courses":
      return "/courses";
    case "proposals":
      return "/proposals";
  }
}

const TAB_TITLES: Record<DashboardTab, string> = {
  overview: "ภาพรวมการเรียน",
  tasks: "งานและเตือน",
  courses: "วิชาและโปรเจกต์",
  proposals: "อนุมัติรายการ",
};

export function App() {
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== "undefined"
      ? document.documentElement.classList.contains("dark")
      : true,
  );
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [today, setToday] = useState("2026-12-28");

  const [activeTab, setActiveTab] = useState<DashboardTab>(() =>
    pathnameToTab(window.location.pathname),
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [deviceMode, setDeviceMode] = useState<DeviceMode>("pc");

  // Calendar state
  const [calYear, setCalYear] = useState(2026);
  const [calMonth, setCalMonth] = useState(11); // 0-indexed
  const [selectedDate, setSelectedDate] = useState("2026-12-28");
  const calendarInitializedRef = useRef(false);

  // Filters & Data
  const [courseFilter, setCourseFilter] = useState<string | null>(() => {
    const c = new URLSearchParams(window.location.search).get("course");
    return c || null;
  });
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [tasksData, setTasksData] = useState<TasksResponse | null>(null);
  const [coursesData, setCoursesData] = useState<CoursesResponse | null>(null);
  const [proposalsData, setProposalsData] = useState<ProposalsResponse | null>(
    null,
  );

  // Unified QuickAdd Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<QuickModalMode>("task");
  const [modalDate, setModalDate] = useState("2026-12-28");
  const [modalTaskType, setModalTaskType] = useState<TaskType>("assignment");
  const [editingTask, setEditingTask] = useState<TaskOverviewItem | null>(null);

  // Agent Feed live refresh state
  const [feedRefreshing, setFeedRefreshing] = useState(false);
  const [feedUnreadCount, setFeedUnreadCount] = useState(0);

  // Liquid Glass Toast
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Floating GlassTabBar Traveling Lens refs
  const tabBarRef = useRef<HTMLDivElement>(null);
  const tabBtnRefs = useRef<Record<DashboardTab, HTMLButtonElement | null>>({
    overview: null,
    tasks: null,
    courses: null,
    proposals: null,
  });
  const [lensStyle, setLensStyle] = useState<{ width: number; x: number }>({
    width: 0,
    x: 0,
  });

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
    }, 2800);
  }, []);

  const toggleTheme = useCallback(() => {
    setIsDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("dark", next);
      try {
        localStorage.setItem("study-os-theme", next ? "dark" : "light");
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const switchTab = useCallback((next: DashboardTab) => {
    setActiveTab(next);
    setMobileMenuOpen(false);
    const targetPath = tabToPathname(next);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ tab: next }, "", targetPath);
    }
  }, []);

  // Measure floating GlassTabBar lens cleanly
  const updateLens = useCallback(() => {
    const bar = tabBarRef.current;
    const btn = tabBtnRefs.current[activeTab];
    if (!bar || !btn) return;
    const barRect = bar.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    setLensStyle({
      width: btnRect.width,
      x: btnRect.left - barRect.left - 6,
    });
  }, [activeTab]);

  useLayoutEffect(() => {
    if (!authenticated) return;
    updateLens();
    const raf = requestAnimationFrame(updateLens);
    const onResize = () => requestAnimationFrame(updateLens);
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
    };
  }, [
    authenticated,
    activeTab,
    deviceMode,
    overview,
    tasksData,
    proposalsData,
    updateLens,
  ]);

  // Global keyboard shortcuts (Cmd/Ctrl+D theme toggle) & browser back/forward
  useEffect(() => {
    const onPopState = () => setActiveTab(pathnameToTab(window.location.pathname));
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        toggleTheme();
      }
    };
    window.addEventListener("popstate", onPopState);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [toggleTheme]);

  // Lightweight rAF-throttled pointer sheen on .mac-card
  useEffect(() => {
    let pending = false;
    let lastEvent: PointerEvent | null = null;
    const onMove = (e: PointerEvent) => {
      lastEvent = e;
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => {
        pending = false;
        if (!lastEvent) return;
        const target = lastEvent.target as HTMLElement | null;
        const card = target?.closest<HTMLElement>(".mac-card");
        if (!card) return;
        const r = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${lastEvent.clientX - r.left}px`);
        card.style.setProperty("--my", `${lastEvent.clientY - r.top}px`);
      });
    };
    document.addEventListener("pointermove", onMove, { passive: true });
    return () => document.removeEventListener("pointermove", onMove);
  }, []);

  // Auth status boot check
  useEffect(() => {
    let mounted = true;
    studyApi
      .getAuthStatus()
      .then((res) => {
        if (!mounted) return;
        setToday(res.today);
        if (!calendarInitializedRef.current) {
          calendarInitializedRef.current = true;
          const [y, m] = res.today.split("-").map(Number);
          setCalYear(y || 2026);
          setCalMonth((m || 12) - 1);
          setSelectedDate(res.today);
          setModalDate(res.today);
        }
        setAuthenticated(res.authenticated);
        setAuthChecked(true);
      })
      .catch(() => {
        if (!mounted) return;
        setAuthenticated(false);
        setAuthChecked(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const loadAll = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!opts?.silent) setFeedRefreshing(true);
      try {
        const [ov, tk, cr, pr] = await Promise.all([
          studyApi.getOverview(),
          studyApi.getTasks(),
          studyApi.getCourses(),
          studyApi.getProposals(),
        ]);
        setOverview(ov);
        setTasksData(tk);
        setCoursesData(cr);
        setProposalsData(pr);
        setToday(ov.today);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          setAuthenticated(false);
          return;
        }
        if (!opts?.silent) {
          showToast(err instanceof Error ? err.message : "โหลดข้อมูลไม่สำเร็จ");
        }
      } finally {
        if (!opts?.silent) setFeedRefreshing(false);
      }
    },
    [showToast],
  );

  useEffect(() => {
    if (!authenticated) return;
    void loadAll();
  }, [authenticated, loadAll]);

  // Auto-refresh Gemini Agent Feed every 60s while tab is visible
  useEffect(() => {
    if (!authenticated) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && !modalOpen) {
        void loadAll({ silent: true });
      }
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [authenticated, modalOpen, loadAll]);

  const jumpToDate = useCallback(
    (iso: string, msg?: string) => {
      const [y, m] = iso.split("-").map(Number);
      if (y && m) {
        setCalYear(y);
        setCalMonth(m - 1);
      }
      setSelectedDate(iso);
      if (msg) showToast(msg);
    },
    [showToast],
  );

  const jumpToDateFromFeed = useCallback(
    (iso: string, msg?: string) => {
      jumpToDate(iso, msg);
      if (activeTab !== "overview") {
        switchTab("overview");
      } else {
        setMobileMenuOpen(false);
      }
    },
    [activeTab, jumpToDate, switchTab],
  );

  const openModal = (
    mode: QuickModalMode,
    dateOverride?: string,
    taskTypeOverride: TaskType = "assignment",
  ) => {
    setEditingTask(null);
    setModalMode(mode);
    setModalTaskType(taskTypeOverride);
    setModalDate(dateOverride ?? selectedDate ?? today);
    setModalOpen(true);
  };

  const openEditTask = (task: TaskOverviewItem) => {
    setEditingTask(task);
    setModalMode("task");
    setModalDate(task.due_at ? task.due_at.slice(0, 10) : selectedDate);
    setModalOpen(true);
  };

  const handleSelectDevice = useCallback(
    (next: DeviceMode) => {
      setDeviceMode(next);
      setMobileMenuOpen(false);
      window.setTimeout(() => requestAnimationFrame(updateLens), 120);
      window.setTimeout(() => requestAnimationFrame(updateLens), 440);
      const labels: Record<DeviceMode, string> = {
        pc: "โหมด PC (macOS)",
        ipad: "โหมด iPad (iPadOS)",
        mobile: "โหมดมือถือ (iOS)",
      };
      showToast(`สลับเป็น ${labels[next]}`);
    },
    [showToast, updateLens],
  );

  const handleLogout = async () => {
    try {
      await studyApi.logout();
      setAuthenticated(false);
      setOverview(null);
      setTasksData(null);
      setCoursesData(null);
      setProposalsData(null);
      showToast("ออกจากระบบแล้ว");
    } catch {
      showToast("ออกจากระบบไม่สำเร็จ");
    }
  };

  const openTasksCount =
    overview?.task_stats.open ??
    tasksData?.tasks.filter((t) => t.status !== "done").length ??
    0;
  const coursesList =
    overview?.courses ?? coursesData?.courses ?? tasksData?.courses ?? [];
  const pendingProposalsCount =
    proposalsData?.pending_count ?? overview?.kpi.pending_proposals_count ?? 0;
  const agentAlerts = overview?.agent_alerts ?? [];
  const termLabel = coursesList[0]?.term ?? "2/2569";

  return (
    <>
      {/* Ambient macOS Tahoe Liquid Glass Wallpaper */}
      <div className="mac-wallpaper" aria-hidden="true">
        <div className="wallpaper-orb orb-1" />
        <div className="wallpaper-orb orb-2" />
        <div className="wallpaper-orb orb-3" />
      </div>

      {/* Top-right Liquid Glass Toast */}
      {toastMsg ? (
        <div
          role="status"
          aria-live="polite"
          className="glass-toast fixed top-5 right-5 z-50 flex items-center gap-2 px-4 py-2.5 text-xs font-semibold"
        >
          <HugeiconsIcon
            icon={CheckmarkCircle02Icon}
            className="h-4 w-4 shrink-0"
            style={{ color: "var(--success)" }}
          />
          <span>{toastMsg}</span>
        </div>
      ) : null}

      {!authChecked ? (
        <div className="relative z-10 flex min-h-[calc(100vh-3rem)] items-center justify-center">
          <div className="mac-card px-5 py-3 text-sm font-semibold">
            กำลังเชื่อมต่อ StudyOS…
          </div>
        </div>
      ) : !authenticated ? (
        <LoginScreen
          todayLabel={today}
          isDark={isDark}
          onToggleTheme={toggleTheme}
          onAuthenticated={() => {
            setAuthenticated(true);
            if (window.location.pathname === "/login") {
              window.history.replaceState({}, "", "/");
              setActiveTab("overview");
            }
          }}
        />
      ) : (
        <div
          id="deviceStage"
          data-device={deviceMode}
          className="relative z-10 flex flex-col items-center"
        >
          {/* Device Switcher (PC / iPad / Mobile) */}
          <div className="mb-3 hidden items-center justify-center md:flex">
            <div
              className="device-switcher-bar"
              role="group"
              aria-label="เลือกขนาดหน้าจอ"
            >
              <button
                type="button"
                onClick={() => handleSelectDevice("pc")}
                className={`device-switch-btn ${deviceMode === "pc" ? "active" : ""}`}
              >
                <svg
                  className="h-3.5 w-3.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect width="20" height="14" x="2" y="3" rx="2" />
                  <line x1="8" x2="16" y1="21" y2="21" />
                  <line x1="12" x2="12" y1="17" y2="21" />
                </svg>
                <span>PC (macOS)</span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectDevice("ipad")}
                className={`device-switch-btn ${deviceMode === "ipad" ? "active" : ""}`}
              >
                <svg
                  className="h-3.5 w-3.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect width="16" height="20" x="4" y="2" rx="2" ry="2" />
                  <line x1="12" x2="12.01" y1="18" y2="18" />
                </svg>
                <span>iPad (iPadOS)</span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectDevice("mobile")}
                className={`device-switch-btn ${deviceMode === "mobile" ? "active" : ""}`}
              >
                <svg
                  className="h-3.5 w-3.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect width="14" height="20" x="5" y="2" rx="2" ry="2" />
                  <path d="M12 18h.01" />
                </svg>
                <span>มือถือ (iOS)</span>
              </button>
            </div>
          </div>

          {/* Main macOS / iPadOS / iOS Liquid Glass Window */}
          <div className="mac-window relative z-10 mx-auto flex min-h-[calc(100vh-5rem)] w-full max-w-[1440px] flex-col md:h-[calc(100vh-5rem)] md:flex-row">
            {/* iPadOS / iOS Status Bar */}
            <div
              className="os-status-bar shrink-0 items-center justify-between px-5 pt-2.5 pb-1 text-[11px] font-semibold"
              style={{
                background: "var(--bg-sidebar)",
                color: "var(--text-primary)",
              }}
            >
              <span className="tabular-nums">
                {overview?.now_time ?? "09:41"}
              </span>
              <div className="dynamic-island hidden h-5 w-24 rounded-full border border-white/10 bg-black/90" />
              <div
                className="flex items-center gap-1.5"
                style={{ color: "var(--text-secondary)" }}
              >
                <svg
                  className="h-3.5 w-3.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 20h.01" />
                  <path d="M2 8.82a15 15 0 0 1 20 0" />
                  <path d="M5 12.859a10 10 0 0 1 14 0" />
                  <path d="M8.5 16.429a5 5 0 0 1 7 0" />
                </svg>
                <svg
                  className="h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect width="16" height="10" x="2" y="7" rx="2" ry="2" />
                  <line x1="22" x2="22" y1="11" y2="13" />
                  <line x1="6" x2="6" y1="11" y2="13" />
                  <line x1="10" x2="10" y1="11" y2="13" />
                  <line x1="14" x2="14" y1="11" y2="13" />
                </svg>
              </div>
            </div>

            {/* Mobile / iPad Top Bar */}
            <header
              className="mobile-header-bar flex shrink-0 items-center justify-between border-b px-4 py-2.5 md:hidden"
              style={{
                borderColor: "var(--border-outer)",
                background: "var(--bg-sidebar)",
              }}
            >
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  className="mac-btn-glass flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold"
                  aria-label="เปิดเมนูและ Gemini Feed"
                >
                  <svg
                    className="h-3.5 w-3.5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect width="18" height="18" x="3" y="3" rx="2" />
                    <path d="M9 3v18" />
                  </svg>
                  <span className="h-1.5 w-1.5 rounded-full bg-[#38bdf8]" />
                  {feedUnreadCount > 0 ? (
                    <span
                      className="text-[10px] font-bold tabular-nums"
                      style={{ color: "var(--accent)" }}
                    >
                      {feedUnreadCount > 9 ? "9+" : feedUnreadCount}
                    </span>
                  ) : null}
                </button>
                <div className="flex items-center gap-2">
                  <span
                    className="flex h-6 w-6 items-center justify-center rounded-lg text-xs font-bold text-white"
                    style={{
                      background: "linear-gradient(135deg, #0a84ff, #5e5ce6)",
                    }}
                  >
                    S
                  </span>
                  <span className="text-sm font-semibold tracking-tight">
                    StudyOS
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="mac-btn-glass p-2"
                  aria-label="สลับโหมดสี"
                >
                  <HugeiconsIcon
                    icon={isDark ? Sun03Icon : Moon02Icon}
                    className="h-3.5 w-3.5"
                  />
                </button>
                <button
                  type="button"
                  data-open-modal="task"
                  onClick={() => openModal("task")}
                  className="mac-btn-primary flex items-center gap-1 px-3 py-1.5 text-xs font-semibold"
                >
                  <HugeiconsIcon icon={PlusSignIcon} className="h-3.5 w-3.5" />
                  <span>เพิ่มงาน</span>
                </button>
              </div>
            </header>

            {/* Mobile / iPad Drawer Overlay */}
            {mobileMenuOpen ? (
              <div
                id="mobileOverlay"
                onClick={() => setMobileMenuOpen(false)}
                className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm md:hidden"
              />
            ) : null}

            {/* macOS Liquid Glass Sidebar */}
            <aside
              id="sidebar"
              className={`mac-sidebar fixed inset-y-0 left-0 z-50 flex w-72 shrink-0 flex-col justify-between p-4 transition-transform duration-200 md:static md:translate-x-0 ${
                mobileMenuOpen ? "drawer-open translate-x-0" : "-translate-x-full"
              }`}
            >
              <div className="flex min-h-0 flex-1 flex-col">
                {/* macOS Traffic Lights */}
                <div className="mb-5 flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded-full bg-[#ff5f57] shadow-inner" />
                    <span className="h-3 w-3 rounded-full bg-[#febc2e] shadow-inner" />
                    <span className="h-3 w-3 rounded-full bg-[#28c840] shadow-inner" />
                  </div>
                  <span
                    className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                    style={{
                      background: "var(--accent-soft)",
                      color: "var(--accent)",
                    }}
                  >
                    Liquid Glass
                  </span>
                  <button
                    id="closeMobileMenuBtn"
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    className="mac-btn-glass p-1.5 md:hidden"
                    aria-label="ปิดเมนู"
                  >
                    <HugeiconsIcon icon={Cancel01Icon} className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Brand */}
                <div className="mb-6 flex items-center gap-3 px-2">
                  <div
                    className="flex h-9 w-9 items-center justify-center rounded-2xl text-white shadow-lg"
                    style={{
                      background:
                        "linear-gradient(145deg, #38bdf8, #0a84ff 52%, #5e5ce6)",
                      boxShadow:
                        "0 8px 20px rgba(10, 132, 255, 0.38), inset 0 1px 0 rgba(255,255,255,0.45)",
                    }}
                  >
                    <HugeiconsIcon
                      icon={GraduationScrollIcon}
                      className="h-5 w-5"
                    />
                  </div>
                  <div>
                    <div className="text-[15px] leading-tight font-semibold tracking-tight">
                      StudyOS
                    </div>
                    <div
                      className="mt-0.5 text-[11px]"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      Bangkok (+07) · {today}
                    </div>
                  </div>
                </div>

                {/* Sidebar Navigation */}
                <nav className="space-y-1">
                  <button
                    type="button"
                    onClick={() => switchTab("overview")}
                    className={`nav-item flex w-full items-center gap-2.5 px-3 py-2.5 text-[13.5px] ${
                      activeTab === "overview" ? "active" : ""
                    }`}
                  >
                    <HugeiconsIcon icon={Home03Icon} className="h-4 w-4" />
                    <span>ภาพรวม</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => switchTab("tasks")}
                    className={`nav-item flex w-full items-center justify-between px-3 py-2.5 text-[13.5px] ${
                      activeTab === "tasks" ? "active" : ""
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <HugeiconsIcon
                        icon={CheckmarkCircle02Icon}
                        className="h-4 w-4"
                      />
                      <span>งานและเตือน</span>
                    </span>
                    <span
                      className="rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums"
                      style={{
                        background: "var(--accent-soft)",
                        color: "var(--accent)",
                      }}
                    >
                      {openTasksCount}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => switchTab("courses")}
                    className={`nav-item flex w-full items-center justify-between px-3 py-2.5 text-[13.5px] ${
                      activeTab === "courses" ? "active" : ""
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <HugeiconsIcon icon={BookOpen01Icon} className="h-4 w-4" />
                      <span>วิชาและโปรเจกต์</span>
                    </span>
                    <span
                      className="rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums"
                      style={{
                        background: "var(--bg-inset)",
                        color: "var(--text-tertiary)",
                      }}
                    >
                      {coursesList.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => switchTab("proposals")}
                    className={`nav-item flex w-full items-center justify-between px-3 py-2.5 text-[13.5px] ${
                      activeTab === "proposals" ? "active" : ""
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <HugeiconsIcon icon={InboxCheckIcon} className="h-4 w-4" />
                      <span>อนุมัติ</span>
                    </span>
                    <span
                      className="rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums"
                      style={{
                        background:
                          pendingProposalsCount > 0
                            ? "var(--warning-soft)"
                            : "var(--bg-inset)",
                        color:
                          pendingProposalsCount > 0
                            ? "var(--warning)"
                            : "var(--text-tertiary)",
                      }}
                    >
                      {pendingProposalsCount}
                    </span>
                  </button>
                </nav>

                {/* Gemini Agent Feed (Live MCP / Cron / Drive / Proposals) */}
                <AgentFeed
                  alerts={agentAlerts}
                  nextSession={overview?.next_session ?? null}
                  refreshing={feedRefreshing}
                  onRefresh={() => loadAll()}
                  onOpenProposals={() => switchTab("proposals")}
                  onOpenCourses={() => switchTab("courses")}
                  onJumpToDate={jumpToDateFromFeed}
                  onOpenAddReminder={() => {
                    setMobileMenuOpen(false);
                    openModal("task", today, "reminder");
                  }}
                  onToast={showToast}
                  onUnreadChange={setFeedUnreadCount}
                />
              </div>

              {/* Bottom Utilities */}
              <div
                className="shrink-0 space-y-1 border-t pt-4"
                style={{ borderColor: "var(--border-outer)" }}
              >
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="nav-item flex w-full items-center justify-between px-3 py-2 text-[13px]"
                >
                  <span className="flex items-center gap-2.5">
                    <HugeiconsIcon
                      icon={isDark ? Sun03Icon : Moon02Icon}
                      className="h-4 w-4"
                    />
                    <span>{isDark ? "โหมดสว่าง" : "โหมดมืด"}</span>
                  </span>
                  <span
                    className="rounded-md px-1.5 py-0.5 font-mono text-[10px]"
                    style={{
                      background: "var(--bg-inset)",
                      color: "var(--text-tertiary)",
                    }}
                  >
                    ⌘D
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="nav-item flex w-full items-center gap-2.5 px-3 py-2 text-[13px]"
                >
                  <HugeiconsIcon icon={Logout01Icon} className="h-4 w-4" />
                  <span>ออกจากระบบ</span>
                </button>
              </div>
            </aside>

            {/* Main Workspace */}
            <main className="min-w-0 flex-1 overflow-y-auto p-4 pb-28 md:p-7">
              {/* Page Header */}
              <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <h1
                    id="pageTitle"
                    className="text-2xl font-bold tracking-tight md:text-[28px]"
                  >
                    {TAB_TITLES[activeTab]}
                  </h1>
                  <p
                    className="mt-1 text-[13px]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    วันนี้ {formatThaiFullDate(today)}
                    {overview?.now_time ? ` · เวลา ${overview.now_time} (+07)` : ""}{" "}
                    · ภาคเรียน {termLabel}
                  </p>
                </div>
                <div className="desktop-page-actions flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => openModal("task")}
                    className="mac-btn-primary flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold"
                  >
                    <HugeiconsIcon icon={PlusSignIcon} className="h-4 w-4" />
                    <span>เพิ่มงาน</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openModal("session")}
                    className="mac-btn-glass flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium"
                  >
                    <HugeiconsIcon icon={Calendar03Icon} className="h-4 w-4" />
                    <span>เพิ่มคาบ</span>
                  </button>
                </div>
              </div>

              {/* Active View (only active tab mounts for crisp 60fps performance) */}
              {activeTab === "overview" ? (
                <OverviewTab
                  data={overview}
                  calYear={calYear}
                  calMonth={calMonth}
                  selectedDate={selectedDate}
                  onChangeMonth={(y, m) => {
                    setCalYear(y);
                    setCalMonth(m);
                  }}
                  onSelectDate={setSelectedDate}
                  onJumpToDate={jumpToDate}
                  onOpenAddSessionForDate={(iso) => openModal("session", iso)}
                  onRefresh={loadAll}
                  onToast={showToast}
                />
              ) : activeTab === "tasks" ? (
                <TasksTab
                  data={tasksData}
                  activeCourseFilter={courseFilter}
                  onChangeCourseFilter={setCourseFilter}
                  onEditTask={openEditTask}
                  onRefresh={loadAll}
                  onToast={showToast}
                />
              ) : activeTab === "courses" ? (
                <CoursesTab
                  data={coursesData}
                  onFilterTasksByCourse={(code) => {
                    setCourseFilter(code);
                    switchTab("tasks");
                  }}
                  onRefresh={loadAll}
                  onToast={showToast}
                />
              ) : (
                <ProposalsTab
                  data={proposalsData}
                  onRefresh={loadAll}
                  onToast={showToast}
                />
              )}
            </main>

            {/* Floating GlassTabBar with Traveling Refracting Lens (anchored inside active device frame) */}
            <div
              className="glass-tabbar-wrap"
              role="navigation"
              aria-label="GlassTabBar"
            >
              <div ref={tabBarRef} className="glass-tabbar">
                <div
                  className="glass-tab-lens"
                  aria-hidden="true"
                  style={{
                    width:
                      lensStyle.width > 0 ? `${lensStyle.width}px` : undefined,
                    transform: `translateX(${lensStyle.x}px)`,
                  }}
                />
                <button
                  ref={(el) => {
                    tabBtnRefs.current.overview = el;
                  }}
                  type="button"
                  onClick={() => switchTab("overview")}
                  className={`glass-tab-btn ${activeTab === "overview" ? "active" : ""}`}
                >
                  <HugeiconsIcon icon={Home03Icon} className="h-4 w-4" />
                  <span className="tab-label">ภาพรวม</span>
                </button>

                <button
                  ref={(el) => {
                    tabBtnRefs.current.tasks = el;
                  }}
                  type="button"
                  onClick={() => switchTab("tasks")}
                  className={`glass-tab-btn ${activeTab === "tasks" ? "active" : ""}`}
                >
                  <HugeiconsIcon
                    icon={CheckmarkCircle02Icon}
                    className="h-4 w-4"
                  />
                  <span className="tab-label">งานและเตือน</span>
                  <span
                    className="rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums"
                    style={{
                      background: "var(--accent-soft)",
                      color: "var(--accent)",
                    }}
                  >
                    {openTasksCount}
                  </span>
                </button>

                <button
                  ref={(el) => {
                    tabBtnRefs.current.courses = el;
                  }}
                  type="button"
                  onClick={() => switchTab("courses")}
                  className={`glass-tab-btn ${activeTab === "courses" ? "active" : ""}`}
                >
                  <HugeiconsIcon icon={BookOpen01Icon} className="h-4 w-4" />
                  <span className="tab-label">วิชาและโปรเจกต์</span>
                </button>

                <button
                  ref={(el) => {
                    tabBtnRefs.current.proposals = el;
                  }}
                  type="button"
                  onClick={() => switchTab("proposals")}
                  className={`glass-tab-btn ${activeTab === "proposals" ? "active" : ""}`}
                >
                  <HugeiconsIcon icon={InboxCheckIcon} className="h-4 w-4" />
                  <span className="tab-label">อนุมัติ</span>
                  {pendingProposalsCount > 0 ? (
                    <span
                      className="rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums"
                      style={{
                        background: "var(--warning-soft)",
                        color: "var(--warning)",
                      }}
                    >
                      {pendingProposalsCount}
                    </span>
                  ) : null}
                </button>
              </div>
            </div>

            {/* Unified Liquid Glass Modal (Add/Edit Task & Add Session with DateReel) */}
            <QuickAddModal
              open={modalOpen}
              initialMode={modalMode}
              initialDate={modalDate}
              initialTaskType={modalTaskType}
              today={today}
              courses={coursesList}
              editingTask={editingTask}
              onClose={() => {
                setModalOpen(false);
                setEditingTask(null);
              }}
              onSaved={async (createdDate, msg) => {
                jumpToDate(createdDate, msg);
                await loadAll();
              }}
              onError={showToast}
            />

            {/* iOS Home Indicator */}
            <div
              className="ios-home-indicator pointer-events-none absolute bottom-2 left-1/2 z-40 h-1 w-28 -translate-x-1/2 rounded-full"
              style={{ background: "var(--border-strong)" }}
            />
          </div>
        </div>
      )}
    </>
  );
}

export default App;
