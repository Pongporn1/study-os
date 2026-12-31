import { HugeiconsIcon } from "@hugeicons/react";
import {
  BookOpen01Icon,
  Calendar03Icon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Home03Icon,
  InboxCheckIcon,
  SlidersHorizontalIcon,
} from "@hugeicons/core-free-icons";
import {
  RiArrowDownSLine,
  RiBuilding2Line,
  RiCheckLine,
  RiEqualizerLine,
  RiGroupLine,
  RiLogoutBoxRLine,
  RiMoonLine,
  RiRobot2Line,
  RiSearchLine,
  RiSettings4Line,
  RiSunLine,
  RiUserLine,
} from "@remixicon/react";
import {
  lazy,
  startTransition,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { AgentFeed } from "@/components/AgentFeed";
import { syncBotRosterFromAgents } from "@/components/AgentBotAvatar";
import { Avatar } from "@/components/base/avatar/avatar";
import {
  Dropdown,
  DropdownDivider,
  DropdownGroup,
  DropdownItem,
  DropdownPopover,
  DropdownTrigger,
} from "@/components/base/dropdown/dropdown";
import { toast, Toaster } from "@/components/base/toast/toast";
import { BloomActionMenu } from "@/components/BloomActionMenu";
import type { CourseJumpTarget } from "@/components/CoursesTab";
import { NotificationBadge } from "@/components/NotificationBadge";
import { OverviewTab } from "@/components/OverviewTab";
import { useMobilePush } from "@/components/PushToggleButton";
import type { QuickModalMode } from "@/components/QuickAddModal";
import { StudyOsLogo } from "@/components/StudyOsLogo";
import { TopBarControls } from "@/components/TopBarControls";

const importLoginScreen = () =>
  import("@/components/LoginScreen").then((m) => ({
    default: m.LoginScreen,
  }));
const importTasksTab = () =>
  import("@/components/TasksTab").then((m) => ({ default: m.TasksTab }));
const importCoursesTab = () =>
  import("@/components/CoursesTab").then((m) => ({ default: m.CoursesTab }));
const importProposalsTab = () =>
  import("@/components/ProposalsTab").then((m) => ({
    default: m.ProposalsTab,
  }));
const importSettingsTab = () =>
  import("@/components/SettingsTab").then((m) => ({ default: m.SettingsTab }));
const importMessageReaderModal = () =>
  import("@/components/MessageReaderModal").then((m) => ({
    default: m.MessageReaderModal,
  }));
const importQuickAddModal = () =>
  import("@/components/QuickAddModal").then((m) => ({
    default: m.QuickAddModal,
  }));
const importAgentStudioModal = () =>
  import("@/components/AgentStudio").then((m) => ({
    default: m.AgentStudioModal,
  }));
const importStudySettingsModal = () =>
  import("@/components/StudySettingsModal").then((m) => ({
    default: m.StudySettingsModal,
  }));
const importGlobalQuickSearchModal = () =>
  import("@/components/GlobalQuickSearchModal").then((m) => ({
    default: m.GlobalQuickSearchModal,
  }));

const LoginScreen = lazy(importLoginScreen);
const TasksTab = lazy(importTasksTab);
const CoursesTab = lazy(importCoursesTab);
const ProposalsTab = lazy(importProposalsTab);
const SettingsTab = lazy(importSettingsTab);
const MessageReaderModal = lazy(importMessageReaderModal);
const QuickAddModal = lazy(importQuickAddModal);
const AgentStudioModal = lazy(importAgentStudioModal);
const StudySettingsModal = lazy(importStudySettingsModal);
const GlobalQuickSearchModal = lazy(importGlobalQuickSearchModal);

function preloadTab(tab: DashboardTab): void {
  if (tab === "tasks") void importTasksTab();
  else if (tab === "courses") void importCoursesTab();
  else if (tab === "proposals") void importProposalsTab();
  else if (tab === "settings") void importSettingsTab();
}
import { ApiError, studyApi } from "@/lib/api";
import { formatThaiFullDate } from "@/lib/format";
import { tx, useLocale, type AppLocale } from "@/lib/i18n";
import { useUserPreferences } from "@/lib/preferences";
import { applyThemeCleanly } from "@/lib/theme";
import type {
  AgentAlertSource,
  AgentFeedItem,
  AuthUser,
  CoursesResponse,
  DashboardTab,
  OverviewResponse,
  ProposalsResponse,
  TaskOverviewItem,
  TasksResponse,
  TaskType,
  WorkspaceMode,
  WorkspaceSnapshot,
} from "@/lib/types";

function pathnameToTab(pathname: string): DashboardTab {
  if (pathname.startsWith("/tasks")) return "tasks";
  if (pathname.startsWith("/courses")) return "courses";
  if (pathname.startsWith("/proposals")) return "proposals";
  if (pathname.startsWith("/settings")) return "settings";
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
    case "settings":
      return "/settings";
  }
}

const TAB_TITLES: Record<AppLocale, Record<DashboardTab, string>> = {
  th: {
    overview: "ภาพรวมการเรียน",
    tasks: "งานและเตือน",
    courses: "วิชาและโปรเจกต์",
    proposals: "อนุมัติรายการ",
    settings: "ตั้งค่าระบบ",
  },
  en: {
    overview: "Study Overview",
    tasks: "Tasks & Reminders",
    courses: "Courses & Projects",
    proposals: "Proposals",
    settings: "System Settings",
  },
};

const WORKSPACE_MODE_LABELS: Record<WorkspaceMode, string> = {
  personal: "Personal",
  team: "Team",
  organization: "Org",
};

function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "S";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

export function App() {
  const locale = useLocale();
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(min-width: 1024px)").matches
      : true,
  );
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== "undefined"
      ? document.documentElement.classList.contains("dark")
      : true,
  );
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [googleLoginEnabled, setGoogleLoginEnabled] = useState(false);
  const [today, setToday] = useState("2026-12-28");
  const isOwner = authUser?.role === "owner";

  const [activeTab, setActiveTab] = useState<DashboardTab>(() =>
    pathnameToTab(window.location.pathname),
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("study-os-sidebar-collapsed") === "true";
    } catch {
      return false;
    }
  });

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
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot | null>(null);

  // Unified QuickAdd Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<QuickModalMode>("task");
  const [modalDate, setModalDate] = useState("2026-12-28");
  const [modalTaskType, setModalTaskType] = useState<TaskType>("assignment");
  const [editingTask, setEditingTask] = useState<TaskOverviewItem | null>(null);

  // Agent Feed live state + Gmail-style Message Reader + Agent Studio + Quick Settings
  const [feedItems, setFeedItems] = useState<AgentFeedItem[]>([]);
  const [feedUnreadCount, setFeedUnreadCount] = useState(0);
  const [feedRefreshing, setFeedRefreshing] = useState(false);
  const [readerItems, setReaderItems] = useState<AgentFeedItem[]>([]);
  const [activeMessageId, setActiveMessageId] = useState<string | null>(null);
  const [readerBusy, setReaderBusy] = useState(false);
  const [agentStudioOpen, setAgentStudioOpen] = useState(false);
  const [agentStudioSource, setAgentStudioSource] = useState<
    AgentAlertSource | undefined
  >(undefined);
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const [quickSettingsOpen, setQuickSettingsOpen] = useState(false);
  const [quickSettingsMounted, setQuickSettingsMounted] = useState(false);
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [quickSearchMounted, setQuickSearchMounted] = useState(false);
  const [courseJumpTarget, setCourseJumpTarget] =
    useState<CourseJumpTarget | null>(null);
  const userPrefs = useUserPreferences();

  // Floating GlassTabBar Traveling Lens refs
  const tabBarRef = useRef<HTMLDivElement>(null);
  const tabBtnRefs = useRef<
    Record<Exclude<DashboardTab, "settings">, HTMLButtonElement | null>
  >({
    overview: null,
    tasks: null,
    courses: null,
    proposals: null,
  });
  const [lensStyle, setLensStyle] = useState<{ width: number; x: number }>({
    width: 0,
    x: 0,
  });

  // Desktop Sidebar gliding active pill refs
  const sidebarNavRefs = useRef<
    Record<Exclude<DashboardTab, "settings">, HTMLButtonElement | null>
  >({
    overview: null,
    tasks: null,
    courses: null,
    proposals: null,
  });
  const [sidebarNavLens, setSidebarNavLens] = useState<{
    y: number;
    h: number;
    visible: boolean;
    animate: boolean;
  }>({ y: 0, h: 40, visible: false, animate: false });
  const sidebarLensMountedRef = useRef(false);

  const toggleSidebarCollapsed = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("study-os-sidebar-collapsed", String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const showToast = useCallback(
    (msg: string, status: "success" | "error" | "info" = "success") => {
      if (status === "error") {
        toast.error(msg);
      } else if (status === "info") {
        toast.info(msg);
      } else {
        toast.success(msg);
      }
    },
    [],
  );

  const openQuickSettings = useCallback(() => {
    setQuickSettingsMounted(true);
    setQuickSettingsOpen(true);
  }, []);

  const openQuickSearch = useCallback(() => {
    setQuickSearchMounted(true);
    setQuickSearchOpen(true);
  }, []);

  // Global Cmd/Ctrl+K shortcut for Spotlight search across active + archived folders & files
  useEffect(() => {
    if (!authenticated) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setQuickSearchMounted(true);
        setQuickSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [authenticated]);

  const mobilePush = useMobilePush(authenticated, showToast);

  const toggleTheme = useCallback(() => {
    setIsDark((prev) => {
      const next = !prev;
      applyThemeCleanly(next);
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

  // Measure floating GlassTabBar lens cleanly (mobile < 768px only)
  const updateLens = useCallback(() => {
    if (window.innerWidth >= 768) return;
    if (activeTab === "settings") {
      setLensStyle({ width: 0, x: 0 });
      return;
    }
    const bar = tabBarRef.current;
    const btn = tabBtnRefs.current[activeTab];
    if (!bar || !btn) return;
    const barRect = bar.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    if (btnRect.width === 0) return;
    setLensStyle({
      width: btnRect.width,
      x: btnRect.left - barRect.left - 6,
    });
  }, [activeTab]);

  useLayoutEffect(() => {
    if (!authenticated || isDesktop) return;
    updateLens();
    const raf = requestAnimationFrame(updateLens);
    const onResize = () => requestAnimationFrame(updateLens);
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
    };
  }, [authenticated, isDesktop, activeTab, overview, tasksData, proposalsData, updateLens]);

  // Measure desktop sidebar gliding active pill cleanly (no jump on first mount)
  useLayoutEffect(() => {
    if (!authenticated) return;
    if (activeTab === "settings") {
      setSidebarNavLens((prev) => ({ ...prev, visible: false }));
      return;
    }
    const btn = sidebarNavRefs.current[activeTab];
    if (!btn) return;
    const animate = sidebarLensMountedRef.current;
    sidebarLensMountedRef.current = true;
    setSidebarNavLens({
      y: btn.offsetTop,
      h: btn.offsetHeight || 40,
      visible: true,
      animate,
    });
  }, [authenticated, activeTab, sidebarCollapsed]);

  // Global keyboard shortcuts (Cmd/Ctrl+D theme toggle, Cmd/Ctrl+\ sidebar collapse) & browser back/forward
  useEffect(() => {
    const onPopState = () => {
      setActiveTab(pathnameToTab(window.location.pathname));
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        toggleTheme();
      } else if ((e.metaKey || e.ctrlKey) && e.key === "\\") {
        e.preventDefault();
        toggleSidebarCollapsed();
      } else if ((e.metaKey || e.ctrlKey) && e.key === ",") {
        e.preventDefault();
        setQuickSettingsMounted(true);
        setQuickSettingsOpen((prev) => !prev);
      }
    };
    window.addEventListener("popstate", onPopState);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [toggleTheme, toggleSidebarCollapsed]);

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
        setAuthUser(res.user ?? null);
        setGoogleLoginEnabled(Boolean(res.google_login_enabled));
        setAuthChecked(true);
      })
      .catch(() => {
        if (!mounted) return;
        setAuthenticated(false);
        setAuthUser(null);
        setAuthChecked(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const loadWorkspace = useCallback(async () => {
    try {
      const snap = await studyApi.getWorkspace();
      setWorkspace(snap);
      syncBotRosterFromAgents(snap.agents);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthenticated(false);
        setAuthUser(null);
      }
    }
  }, []);

  const loadAll = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!opts?.silent) setFeedRefreshing(true);
      let authFailed = false;
      const onErr = (err: unknown) => {
        if (err instanceof ApiError && err.status === 401) {
          authFailed = true;
          setAuthenticated(false);
          setAuthUser(null);
          return;
        }
        if (!opts?.silent && !authFailed) {
          showToast(
            err instanceof Error ? err.message : "โหลดข้อมูลไม่สำเร็จ",
            "error",
          );
        }
      };

      try {
        // Fire all 6 requests in parallel, but commit state in 2 clean batches
        // (primary above-the-fold view first, secondary tabs inside startTransition)
        // to avoid 6 consecutive full-tree re-renders on boot.
        const primaryP = Promise.allSettled([
          studyApi.getOverview(),
          studyApi.getAgentFeed(30),
          studyApi.getWorkspace(),
        ]);
        const secondaryP = Promise.allSettled([
          studyApi.getTasks(),
          studyApi.getCourses(),
          studyApi.getProposals(),
        ]);

        const [ovRes, afRes, wsRes] = await primaryP;
        if (ovRes.status === "fulfilled") {
          setOverview(ovRes.value);
          setToday(ovRes.value.today);
        } else {
          onErr(ovRes.reason);
        }
        if (afRes.status === "fulfilled") {
          setFeedItems(afRes.value.items);
          setFeedUnreadCount(afRes.value.unreadCount);
        } else {
          onErr(afRes.reason);
        }
        if (wsRes.status === "fulfilled") {
          setWorkspace(wsRes.value);
          syncBotRosterFromAgents(wsRes.value.agents);
        } else {
          onErr(wsRes.reason);
        }

        const [tkRes, crRes, prRes] = await secondaryP;
        startTransition(() => {
          if (tkRes.status === "fulfilled") {
            setTasksData(tkRes.value);
          } else {
            onErr(tkRes.reason);
          }
          if (crRes.status === "fulfilled") {
            setCoursesData(crRes.value);
          } else {
            onErr(crRes.reason);
          }
          if (prRes.status === "fulfilled") {
            setProposalsData(prRes.value);
          } else {
            onErr(prRes.reason);
          }
        });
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

  const refreshAgentFeedOnly = useCallback(async () => {
    try {
      const af = await studyApi.getAgentFeed(30);
      setFeedUnreadCount((prev) => (prev === af.unreadCount ? prev : af.unreadCount));
      setFeedItems((prev) => {
        if (
          prev.length === af.items.length &&
          prev.every(
            (x, i) =>
              x.id === af.items[i]?.id &&
              x.read === af.items[i]?.read &&
              x.starred === af.items[i]?.starred &&
              x.archived === af.items[i]?.archived,
          )
        ) {
          return prev;
        }
        return af.items;
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthenticated(false);
        setAuthUser(null);
      }
    }
  }, []);

  // Lightweight background poll for Gemini Feed only (uses real user-configured interval)
  useEffect(() => {
    if (!authenticated) return;
    const pollMs = userPrefs.feedPollSec * 1000;
    const timer =
      pollMs > 0
        ? window.setInterval(() => {
            if (document.visibilityState === "visible" && !modalOpen) {
              void refreshAgentFeedOnly();
            }
          }, pollMs)
        : null;
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void refreshAgentFeedOnly();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      if (timer !== null) window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [authenticated, modalOpen, refreshAgentFeedOnly, userPrefs.feedPollSec]);

  const applyFeedUpdate = useCallback(
    (updated: AgentFeedItem, nextUnread: number) => {
      setFeedItems((prev) =>
        updated.archived
          ? prev.filter((x) => x.id !== updated.id)
          : prev.map((x) => (x.id === updated.id ? updated : x)),
      );
      setReaderItems((prev) =>
        updated.archived
          ? prev.filter((x) => x.id !== updated.id)
          : prev.map((x) => (x.id === updated.id ? updated : x)),
      );
      setFeedUnreadCount(nextUnread);
    },
    [],
  );

  const markItemReadIfNeeded = useCallback(
    async (item: AgentFeedItem) => {
      if (item.read) return;
      const optimistic: AgentFeedItem = {
        ...item,
        read: true,
        read_at: new Date().toISOString(),
      };
      setFeedItems((prev) =>
        prev.map((x) => (x.id === item.id ? optimistic : x)),
      );
      setReaderItems((prev) =>
        prev.map((x) => (x.id === item.id ? optimistic : x)),
      );
      setFeedUnreadCount((c) => Math.max(0, c - 1));
      try {
        const res = await studyApi.patchAgentFeedItem(item.id, { read: true });
        applyFeedUpdate(res.item, res.unreadCount);
      } catch {
        // Keep UI smooth; next poll reconciles
      }
    },
    [applyFeedUpdate],
  );

  const handleOpenFeedMessage = useCallback(
    (item: AgentFeedItem, visibleList: AgentFeedItem[]) => {
      setReaderItems(visibleList.length > 0 ? visibleList : feedItems);
      setActiveMessageId(item.id);
      setMobileMenuOpen(false);
      void markItemReadIfNeeded(item);
    },
    [feedItems, markItemReadIfNeeded],
  );

  const handleSelectReaderId = useCallback(
    (nextId: string) => {
      setActiveMessageId(nextId);
      const target =
        readerItems.find((x) => x.id === nextId) ??
        feedItems.find((x) => x.id === nextId);
      if (target) {
        void markItemReadIfNeeded(target);
      }
    },
    [readerItems, feedItems, markItemReadIfNeeded],
  );

  const handleMarkAllFeedRead = useCallback(async () => {
    setFeedItems((prev) =>
      prev.map((x) => ({
        ...x,
        read: true,
        read_at: x.read_at ?? new Date().toISOString(),
      })),
    );
    setFeedUnreadCount(0);
    try {
      await studyApi.markAllAgentFeedRead();
      showToast("อ่านแจ้งเตือน Gemini Feed ทั้งหมดแล้ว");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "อัปเดตสถานะไม่สำเร็จ");
      void loadAll({ silent: true });
    }
  }, [showToast, loadAll]);

  const handleReaderMarkUnread = useCallback(
    async (item: AgentFeedItem) => {
      setReaderBusy(true);
      try {
        const res = await studyApi.patchAgentFeedItem(item.id, { read: false });
        applyFeedUpdate(res.item, res.unreadCount);
        setActiveMessageId(null);
        showToast("ทำเครื่องหมายเป็นยังไม่อ่านแล้ว");
      } catch (err) {
        showToast(err instanceof Error ? err.message : "อัปเดตไม่สำเร็จ");
      } finally {
        setReaderBusy(false);
      }
    },
    [applyFeedUpdate, showToast],
  );

  const handleReaderToggleStar = useCallback(
    async (item: AgentFeedItem) => {
      setReaderBusy(true);
      try {
        const res = await studyApi.patchAgentFeedItem(item.id, {
          starred: !item.starred,
        });
        applyFeedUpdate(res.item, res.unreadCount);
        showToast(res.item.starred ? "ติดดาวข้อความแล้ว" : "เลิกติดดาวแล้ว");
      } catch (err) {
        showToast(err instanceof Error ? err.message : "อัปเดตดาวไม่สำเร็จ");
      } finally {
        setReaderBusy(false);
      }
    },
    [applyFeedUpdate, showToast],
  );

  const handleReaderArchive = useCallback(
    async (item: AgentFeedItem) => {
      setReaderBusy(true);
      const currentList = readerItems.length > 0 ? readerItems : feedItems;
      const idx = currentList.findIndex((x) => x.id === item.id);
      const remaining = currentList.filter((x) => x.id !== item.id);
      const nextItem = remaining[idx] ?? remaining[idx - 1] ?? null;
      try {
        const res = await studyApi.patchAgentFeedItem(item.id, {
          archived: true,
        });
        applyFeedUpdate(res.item, res.unreadCount);
        if (nextItem) {
          setActiveMessageId(nextItem.id);
          void markItemReadIfNeeded(nextItem);
        } else {
          setActiveMessageId(null);
        }
        showToast("เก็บข้อความเข้าคลังแล้ว");
      } catch (err) {
        showToast(err instanceof Error ? err.message : "เก็บเข้าคลังไม่สำเร็จ");
      } finally {
        setReaderBusy(false);
      }
    },
    [readerItems, feedItems, applyFeedUpdate, markItemReadIfNeeded, showToast],
  );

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

  const openModal = useCallback(
    (
      mode: QuickModalMode,
      dateOverride?: string,
      taskTypeOverride: TaskType = "assignment",
    ) => {
      setEditingTask(null);
      setModalMode(mode);
      setModalTaskType(taskTypeOverride);
      setModalDate(dateOverride ?? selectedDate ?? today);
      setModalOpen(true);
    },
    [selectedDate, today],
  );

  const handleChangeMonth = useCallback((y: number, m: number) => {
    setCalYear(y);
    setCalMonth(m);
  }, []);

  const handleOpenAddSessionForDate = useCallback(
    (iso: string) => {
      openModal("session", iso);
    },
    [openModal],
  );

  const handleFilterTasksByCourse = useCallback(
    (code: string | null) => {
      setCourseFilter(code);
      switchTab("tasks");
    },
    [switchTab],
  );

  const handleExpandSidebar = useCallback(() => {
    setSidebarCollapsed(false);
    try {
      localStorage.setItem("study-os-sidebar-collapsed", "false");
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleRefreshAll = useCallback(() => loadAll(), [loadAll]);
  const handleCustomizeBot = useCallback((src: AgentAlertSource) => {
    setAgentStudioSource(src);
    setAgentStudioOpen(true);
  }, []);

  const handleQuickWorkspaceMode = useCallback(
    async (mode: WorkspaceMode) => {
      setWorkspaceMenuOpen(false);
      if (workspace?.profile.workspace_mode === mode) return;
      try {
        await studyApi.updateWorkspaceProfile({ workspace_mode: mode });
        await loadWorkspace();
        showToast(
          mode === "personal"
            ? "สลับเป็นพื้นที่ทำงานส่วนบุคคลแล้ว"
            : mode === "team"
              ? "สลับเป็นพื้นที่ทำงานแบบทีมแล้ว"
              : "สลับเป็นพื้นที่ทำงานระดับองค์กรแล้ว",
        );
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : "สลับโหมดไม่สำเร็จ",
          "error",
        );
      }
    },
    [workspace, loadWorkspace, showToast],
  );

  const openEditTask = useCallback(
    (task: TaskOverviewItem) => {
      setEditingTask(task);
      setModalMode("task");
      setModalDate(task.due_at ? task.due_at.slice(0, 10) : selectedDate);
      setModalOpen(true);
    },
    [selectedDate],
  );

  const handleLogout = async () => {
    try {
      await studyApi.logout();
      setAuthenticated(false);
      setAuthUser(null);
      setOverview(null);
      setTasksData(null);
      setCoursesData(null);
      setProposalsData(null);
      setWorkspace(null);
      setFeedItems([]);
      setFeedUnreadCount(0);
      showToast("ออกจากระบบแล้ว", "info");
    } catch {
      showToast("ออกจากระบบไม่สำเร็จ", "error");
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
  const termLabel = coursesList[0]?.term ?? "2/2569";

  return (
    <>
      {/* Static Luminous macOS Tahoe Liquid Glass Wallpaper */}
      <div className="mac-wallpaper" aria-hidden="true" />

      {/* BoardUI Toast Viewport */}
      <Toaster
        position="top-right"
        duration={3600}
        aria-label="แจ้งเตือน StudyOS"
      />

      {!authChecked ? (
        <div className="relative z-10 flex min-h-screen items-center justify-center">
          <div className="mac-card px-5 py-3 text-sm font-semibold">
            กำลังเชื่อมต่อ StudyOS…
          </div>
        </div>
      ) : !authenticated ? (
        <Suspense
          fallback={
            <div className="relative z-10 flex min-h-screen items-center justify-center">
              <div className="mac-card px-5 py-3 text-sm font-semibold">
                กำลังเปิดหน้าเข้าสู่ระบบ…
              </div>
            </div>
          }
        >
          <LoginScreen
            todayLabel={today}
            isDark={isDark}
            googleLoginEnabled={googleLoginEnabled}
            onToggleTheme={toggleTheme}
            onAuthenticated={() => {
              setAuthenticated(true);
              void studyApi
                .getAuthStatus()
                .then((res) => setAuthUser(res.user ?? null))
                .catch(() => {});
              if (window.location.pathname === "/login") {
                window.history.replaceState({}, "", "/");
                setActiveTab("overview");
              }
            }}
          />
        </Suspense>
      ) : (
        <>
          {/* Main Liquid Glass Window (Full-screen edge-to-edge, auto-responsive: PC >=1024px, iPad 768–1023px, Mobile <768px) */}
          <div className="mac-window relative flex min-h-dvh w-full flex-col lg:h-screen lg:flex-row lg:overflow-hidden">
            {/* Mobile & iPad Sticky Top Bar with iOS Safe Area Inset (auto-hidden on PC >=1024px) */}
            <header
              className="mobile-header-bar flex shrink-0 items-center justify-between border-b lg:hidden"
              style={{
                borderColor: "var(--border-outer)",
              }}
            >
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  className="mac-btn-glass relative flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold"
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
                  <NotificationBadge count={feedUnreadCount} max={9} tone="danger" />
                </button>
                <div className="flex items-center gap-2">
                  <StudyOsLogo size={26} className="shrink-0" />
                  <span className="text-sm font-semibold tracking-tight">
                    StudyOS
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={openQuickSearch}
                  className="mac-btn-glass p-2"
                  aria-label={tx(locale, "ค้นหาเร็ว (⌘K)", "Quick Search (⌘K)")}
                  title={tx(locale, "ค้นหาเร็ว (⌘K)", "Quick Search (⌘K)")}
                >
                  <RiSearchLine className="h-3.5 w-3.5" />
                </button>
                <TopBarControls
                  isDark={isDark}
                  onToggleTheme={toggleTheme}
                  compact
                />
                <button
                  type="button"
                  onClick={() =>
                    switchTab(activeTab === "settings" ? "overview" : "settings")
                  }
                  className="mac-btn-glass relative p-2"
                  aria-label={tx(locale, "ตั้งค่าระบบ", "Settings")}
                  title={tx(locale, "ตั้งค่าระบบ", "Settings")}
                  style={
                    activeTab === "settings"
                      ? {
                          background: "var(--accent-soft)",
                          color: "var(--accent)",
                        }
                      : undefined
                  }
                >
                  <HugeiconsIcon
                    icon={SlidersHorizontalIcon}
                    className="h-3.5 w-3.5"
                  />
                  {mobilePush.subscribed ? (
                    <span
                      className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full"
                      style={{ background: "var(--success)" }}
                    />
                  ) : null}
                </button>
                <div className="md:hidden">
                  <BloomActionMenu
                    compact
                    onAddTask={() => openModal("task")}
                    onAddSession={() => openModal("session")}
                    onAddReminder={() => openModal("task", today, "reminder")}
                    onOpenCourses={() => switchTab("courses")}
                  />
                </div>
              </div>
            </header>

            {/* Mobile & iPad Drawer Overlay */}
            {mobileMenuOpen ? (
              <div
                id="mobileOverlay"
                onClick={() => setMobileMenuOpen(false)}
                className="fixed inset-0 z-[45] bg-black/50 backdrop-blur-sm lg:hidden"
              />
            ) : null}

            {/* macOS Liquid Glass Collapsible Sidebar (docked & collapsible on PC >=1024px, slide-out drawer on iPad & Mobile) */}
            <aside
              id="sidebar"
              data-collapsed={sidebarCollapsed ? "true" : "false"}
              className={`mac-sidebar fixed inset-y-0 left-0 z-50 flex w-[84%] max-w-[310px] shrink-0 flex-col justify-between p-3 transition-transform duration-200 md:w-72 lg:relative lg:z-30 lg:translate-x-0 ${
                mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
              }`}
            >
              <div className="flex min-h-0 flex-1 flex-col">
                {/* Top Controls: macOS Traffic Lights + Collapsible Chevron */}
                <div className="mb-4 flex h-8 items-center justify-between">
                  <div className="sidebar-traffic-lights flex shrink-0 items-center gap-2 overflow-hidden">
                    <span className="h-3 w-3 shrink-0 rounded-full bg-[#ff5f57] shadow-inner" />
                    <span className="h-3 w-3 shrink-0 rounded-full bg-[#febc2e] shadow-inner" />
                    <span className="h-3 w-3 shrink-0 rounded-full bg-[#28c840] shadow-inner" />
                  </div>
                  <button
                    type="button"
                    onClick={toggleSidebarCollapsed}
                    className="sidebar-collapse-btn sidebar-tip-anchor relative mr-1 hidden lg:flex"
                    aria-label={
                      sidebarCollapsed ? "ขยายแถบด้านข้าง" : "ย่อแถบด้านข้าง"
                    }
                    aria-expanded={!sidebarCollapsed}
                    title={
                      sidebarCollapsed ? undefined : "ย่อแถบด้านข้าง (⌘\\)"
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
                    <span className="sidebar-tooltip" aria-hidden="true">
                      ขยายแถบข้าง (⌘\)
                    </span>
                  </button>
                  <button
                    id="closeMobileMenuBtn"
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    className="mac-btn-glass mr-1 p-1.5 lg:hidden"
                    aria-label="ปิดเมนู"
                  >
                    <HugeiconsIcon icon={Cancel01Icon} className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Brand & Workspace Switcher Dropdown (icon stays pixel-locked at 0px horizontal drift on collapse) */}
                <div className="mb-5 px-1">
                  <Dropdown
                    isOpen={workspaceMenuOpen}
                    onOpenChange={setWorkspaceMenuOpen}
                  >
                    <DropdownTrigger
                      aria-label="สลับพื้นที่ทำงานและบัญชี"
                      className="flex w-full items-center gap-3 rounded-2xl p-0.5 text-left transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                    >
                      <StudyOsLogo
                        size={36}
                        className="shrink-0 drop-shadow-[0_6px_14px_rgba(10,132,255,0.30)]"
                      />
                      <div className="min-w-0 flex-1 overflow-hidden">
                        <div className="sidebar-label flex items-center justify-between gap-1.5 whitespace-nowrap">
                          <div className="min-w-0">
                            <div className="truncate text-[14.5px] leading-tight font-semibold tracking-tight">
                              {workspace?.profile.workspace_name || "StudyOS"}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 text-[11px]">
                              <span
                                className="shrink-0 rounded px-1.5 py-px text-[9.5px] font-bold tracking-wide uppercase"
                                style={{
                                  background: "var(--accent-soft)",
                                  color: "var(--accent)",
                                }}
                              >
                                {
                                  WORKSPACE_MODE_LABELS[
                                    workspace?.profile.workspace_mode ?? "personal"
                                  ]
                                }
                              </span>
                              <span
                                className="truncate"
                                style={{ color: "var(--text-tertiary)" }}
                              >
                                {workspace?.profile.display_name || "Personal"}
                              </span>
                            </div>
                          </div>
                          <RiArrowDownSLine
                            className="h-4 w-4 shrink-0"
                            style={{ color: "var(--text-tertiary)" }}
                          />
                        </div>
                      </div>
                    </DropdownTrigger>

                    <DropdownPopover
                      aria-label="เมนูพื้นที่ทำงานและบัญชี"
                      placement="bottom start"
                      className="z-[90] w-[276px]"
                    >
                      <div className="flex items-center gap-2.5 px-2 py-1.5">
                        <Avatar
                          size="sm"
                          color={workspace?.profile.avatar_color ?? "blue"}
                          initials={initialsFromName(
                            workspace?.profile.display_name ?? "StudyOS",
                          )}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-[13px] font-semibold">
                              {workspace?.profile.display_name ||
                                authUser?.name ||
                                "ผู้ใช้งาน StudyOS"}
                            </span>
                            <span
                              className="shrink-0 rounded px-1.5 py-px text-[9.5px] font-bold uppercase"
                              style={{
                                background: isOwner
                                  ? "var(--accent-soft)"
                                  : "var(--success-soft)",
                                color: isOwner
                                  ? "var(--accent)"
                                  : "var(--success)",
                              }}
                            >
                              {isOwner
                                ? tx(locale, "เจ้าของ", "Owner")
                                : tx(locale, "ส่วนตัว", "Private")}
                            </span>
                          </div>
                          <div className="truncate text-[11px] text-text-secondary">
                            {authUser?.email ||
                              workspace?.profile.email ||
                              `${workspace?.members.length ?? 1} สมาชิก · ${workspace?.agents.filter((a) => a.enabled).length ?? 4} Agents`}
                          </div>
                        </div>
                      </div>

                      <DropdownDivider />

                      <DropdownGroup label="โหมดพื้นที่ทำงาน">
                        <DropdownItem
                          selected={
                            (workspace?.profile.workspace_mode ?? "personal") ===
                            "personal"
                          }
                          onSelect={() => void handleQuickWorkspaceMode("personal")}
                        >
                          <RiUserLine className="h-4 w-4 shrink-0" />
                          <span className="flex-1 text-left">
                            ส่วนบุคคล (Personal)
                          </span>
                          {(workspace?.profile.workspace_mode ?? "personal") ===
                          "personal" ? (
                            <RiCheckLine className="h-4 w-4 shrink-0 text-text-brand" />
                          ) : null}
                        </DropdownItem>
                        <DropdownItem
                          selected={workspace?.profile.workspace_mode === "team"}
                          onSelect={() => void handleQuickWorkspaceMode("team")}
                        >
                          <RiGroupLine className="h-4 w-4 shrink-0" />
                          <span className="flex-1 text-left">
                            ทีม / กลุ่มเรียน (Team)
                          </span>
                          {workspace?.profile.workspace_mode === "team" ? (
                            <RiCheckLine className="h-4 w-4 shrink-0 text-text-brand" />
                          ) : null}
                        </DropdownItem>
                        <DropdownItem
                          selected={
                            workspace?.profile.workspace_mode === "organization"
                          }
                          onSelect={() =>
                            void handleQuickWorkspaceMode("organization")
                          }
                        >
                          <RiBuilding2Line className="h-4 w-4 shrink-0" />
                          <span className="flex-1 text-left">
                            ระดับองค์กร (Organization)
                          </span>
                          {workspace?.profile.workspace_mode === "organization" ? (
                            <RiCheckLine className="h-4 w-4 shrink-0 text-text-brand" />
                          ) : null}
                        </DropdownItem>
                      </DropdownGroup>

                      <DropdownDivider />

                      <DropdownGroup label="เครื่องมือ & ตั้งค่า">
                        <DropdownItem
                          onSelect={() => {
                            setWorkspaceMenuOpen(false);
                            setAgentStudioSource(undefined);
                            setAgentStudioOpen(true);
                          }}
                        >
                          <RiRobot2Line className="h-4 w-4 shrink-0" />
                          <span className="flex-1 text-left">
                            Agent Creator Studio
                          </span>
                        </DropdownItem>
                        <DropdownItem
                          onSelect={() => {
                            setWorkspaceMenuOpen(false);
                            switchTab("settings");
                          }}
                        >
                          <RiSettings4Line className="h-4 w-4 shrink-0" />
                          <span className="flex-1 text-left">
                            ตั้งค่าบัญชี ทีม & ซิงก์
                          </span>
                        </DropdownItem>
                        <DropdownItem
                          onSelect={() => {
                            setWorkspaceMenuOpen(false);
                            openQuickSettings();
                          }}
                        >
                          <RiEqualizerLine className="h-4 w-4 shrink-0" />
                          <span className="flex-1 text-left">
                            Quick Preferences (⌘,)
                          </span>
                        </DropdownItem>
                        <DropdownItem
                          onSelect={() => {
                            setWorkspaceMenuOpen(false);
                            toggleTheme();
                          }}
                        >
                          {isDark ? (
                            <RiSunLine className="h-4 w-4 shrink-0" />
                          ) : (
                            <RiMoonLine className="h-4 w-4 shrink-0" />
                          )}
                          <span className="flex-1 text-left">
                            {isDark ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด"}
                          </span>
                        </DropdownItem>
                      </DropdownGroup>

                      <DropdownDivider />

                      <DropdownItem
                        onSelect={() => {
                          setWorkspaceMenuOpen(false);
                          void handleLogout();
                        }}
                        className="text-red-500 dark:text-red-400"
                      >
                        <RiLogoutBoxRLine className="h-4 w-4 shrink-0" />
                        <span className="flex-1 text-left">ออกจากระบบ</span>
                      </DropdownItem>
                    </DropdownPopover>
                  </Dropdown>
                </div>

                {/* Sidebar Navigation with Gliding Active Pill */}
                <nav className="relative space-y-1">
                  <div
                    aria-hidden="true"
                    className={`sidebar-nav-lens ${
                      sidebarNavLens.animate ? "" : "no-transition"
                    }`}
                    style={{
                      opacity: sidebarNavLens.visible ? 1 : 0,
                      height: `${sidebarNavLens.h}px`,
                      transform: `translateY(${sidebarNavLens.y}px)`,
                    }}
                  />

                  <button
                    ref={(el) => {
                      sidebarNavRefs.current.overview = el;
                    }}
                    type="button"
                    onClick={() => switchTab("overview")}
                    className={`nav-item nav-item--lensed sidebar-tip-anchor relative z-[1] flex h-10 w-full items-center text-[13.5px] ${
                      activeTab === "overview" ? "active" : ""
                    }`}
                    aria-label="ภาพรวม"
                  >
                    <span className="flex h-10 w-[44px] shrink-0 items-center justify-center">
                      <HugeiconsIcon icon={Home03Icon} className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1 overflow-hidden">
                      <span className="sidebar-label flex items-center justify-between py-0.5 pr-3 whitespace-nowrap">
                        <span>{tx(locale, "ภาพรวม", "Overview")}</span>
                      </span>
                    </span>
                    <span className="sidebar-tooltip" aria-hidden="true">
                      {tx(locale, "ภาพรวม", "Overview")}
                    </span>
                  </button>

                  <button
                    ref={(el) => {
                      sidebarNavRefs.current.tasks = el;
                    }}
                    type="button"
                    onMouseEnter={() => preloadTab("tasks")}
                    onFocus={() => preloadTab("tasks")}
                    onClick={() => switchTab("tasks")}
                    className={`nav-item nav-item--lensed sidebar-tip-anchor relative z-[1] flex h-10 w-full items-center text-[13.5px] ${
                      activeTab === "tasks" ? "active" : ""
                    }`}
                    aria-label={tx(locale, "งานและเตือน", "Tasks & Reminders")}
                  >
                    <span className="flex h-10 w-[44px] shrink-0 items-center justify-center">
                      <HugeiconsIcon
                        icon={CheckmarkCircle02Icon}
                        className="h-4 w-4"
                      />
                    </span>
                    <span className="min-w-0 flex-1 overflow-hidden">
                      <span className="sidebar-label flex items-center justify-between py-0.5 pr-3 whitespace-nowrap">
                        <span>{tx(locale, "งานและเตือน", "Tasks")}</span>
                        <span
                          className="rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums"
                          style={{
                            background: "var(--accent-soft)",
                            color: "var(--accent)",
                          }}
                        >
                          {openTasksCount}
                        </span>
                      </span>
                    </span>
                    <span className="sidebar-tooltip" aria-hidden="true">
                      {tx(locale, "งานและเตือน", "Tasks")} ({openTasksCount})
                    </span>
                  </button>

                  <button
                    ref={(el) => {
                      sidebarNavRefs.current.courses = el;
                    }}
                    type="button"
                    onMouseEnter={() => preloadTab("courses")}
                    onFocus={() => preloadTab("courses")}
                    onClick={() => switchTab("courses")}
                    className={`nav-item nav-item--lensed sidebar-tip-anchor relative z-[1] flex h-10 w-full items-center text-[13.5px] ${
                      activeTab === "courses" ? "active" : ""
                    }`}
                    aria-label={tx(locale, "วิชาและโปรเจกต์", "Courses & Projects")}
                  >
                    <span className="flex h-10 w-[44px] shrink-0 items-center justify-center">
                      <HugeiconsIcon icon={BookOpen01Icon} className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1 overflow-hidden">
                      <span className="sidebar-label flex items-center justify-between py-0.5 pr-3 whitespace-nowrap">
                        <span>{tx(locale, "วิชาและโปรเจกต์", "Courses")}</span>
                        <span
                          className="rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums"
                          style={{
                            background: "var(--bg-inset)",
                            color: "var(--text-tertiary)",
                          }}
                        >
                          {coursesList.length}
                        </span>
                      </span>
                    </span>
                    <span className="sidebar-tooltip" aria-hidden="true">
                      {tx(locale, "วิชาและโปรเจกต์", "Courses")} ({coursesList.length})
                    </span>
                  </button>

                  <button
                    ref={(el) => {
                      sidebarNavRefs.current.proposals = el;
                    }}
                    type="button"
                    onMouseEnter={() => preloadTab("proposals")}
                    onFocus={() => preloadTab("proposals")}
                    onClick={() => switchTab("proposals")}
                    className={`nav-item nav-item--lensed sidebar-tip-anchor relative z-[1] flex h-10 w-full items-center text-[13.5px] ${
                      activeTab === "proposals" ? "active" : ""
                    }`}
                    aria-label={tx(locale, "อนุมัติ", "Proposals")}
                  >
                    <span className="relative flex h-10 w-[44px] shrink-0 items-center justify-center">
                      <span className="relative inline-flex">
                        <HugeiconsIcon
                          icon={InboxCheckIcon}
                          className="h-4 w-4"
                        />
                        <NotificationBadge
                          count={pendingProposalsCount}
                          open={sidebarCollapsed && pendingProposalsCount > 0}
                          max={9}
                          tone="warning"
                          tight
                        />
                      </span>
                    </span>
                    <span className="min-w-0 flex-1 overflow-hidden">
                      <span className="sidebar-label flex items-center justify-between py-0.5 pr-3 whitespace-nowrap">
                        <span>{tx(locale, "อนุมัติ", "Proposals")}</span>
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
                      </span>
                    </span>
                    <span className="sidebar-tooltip" aria-hidden="true">
                      {tx(locale, "อนุมัติ", "Proposals")}
                      {pendingProposalsCount > 0
                        ? ` (${pendingProposalsCount})`
                        : ""}
                    </span>
                  </button>
                </nav>

                {/* Gemini Agent Feed (PC Vertical Sidebar >= 1024px — only mounts on desktop) */}
                {isDesktop ? (
                  <AgentFeed
                    variant="sidebar"
                    collapsed={sidebarCollapsed}
                    onExpandSidebar={handleExpandSidebar}
                    items={feedItems}
                    unreadCount={feedUnreadCount}
                    nextSession={overview?.next_session ?? null}
                    refreshing={feedRefreshing}
                    onRefresh={handleRefreshAll}
                    onOpenMessage={handleOpenFeedMessage}
                    onMarkAllRead={handleMarkAllFeedRead}
                    onJumpToDate={jumpToDateFromFeed}
                    onCustomizeBot={handleCustomizeBot}
                  />
                ) : null}
              </div>

              {/* Bottom Settings Entry (keeps sidebar clean; Push, Theme, Sync & Logout live in Settings) */}
              <div
                className="shrink-0 border-t pt-3"
                style={{ borderColor: "var(--border-outer)" }}
              >
                <button
                  type="button"
                  onMouseEnter={() => preloadTab("settings")}
                  onFocus={() => preloadTab("settings")}
                  onClick={() => switchTab("settings")}
                  className={`nav-item sidebar-tip-anchor relative flex h-10 w-full items-center text-[13px] ${
                    activeTab === "settings" ? "active" : ""
                  }`}
                  aria-label="ตั้งค่า"
                >
                  <span className="relative flex h-10 w-[44px] shrink-0 items-center justify-center">
                    <HugeiconsIcon
                      icon={SlidersHorizontalIcon}
                      className="h-4 w-4"
                    />
                    {sidebarCollapsed && mobilePush.subscribed ? (
                      <span
                        className="absolute top-2 right-2.5 hidden h-1.5 w-1.5 rounded-full lg:block"
                        style={{
                          background: "var(--success)",
                          boxShadow: "0 0 6px rgba(48, 209, 88, 0.7)",
                        }}
                      />
                    ) : null}
                  </span>
                  <span className="min-w-0 flex-1 overflow-hidden">
                    <span className="sidebar-label flex items-center justify-between py-0.5 pr-3 whitespace-nowrap">
                      <span>{tx(locale, "ตั้งค่า", "Settings")}</span>
                      {mobilePush.subscribed ? (
                        <span
                          className="h-2 w-2 rounded-full"
                          title={tx(
                            locale,
                            "แจ้งเตือนมือถือเปิดอยู่",
                            "Mobile push enabled",
                          )}
                          style={{
                            background: "var(--success)",
                            boxShadow: "0 0 6px rgba(48, 209, 88, 0.7)",
                          }}
                        />
                      ) : null}
                    </span>
                  </span>
                  <span className="sidebar-tooltip" aria-hidden="true">
                    {tx(locale, "ตั้งค่า", "Settings")}
                  </span>
                </button>
              </div>
            </aside>

            {/* Main Workspace (locks to 100vh flex column on PC xl: for zero-scroll Overview) */}
            <main className="min-w-0 flex-1 overflow-y-auto p-4 pb-24 md:p-6 xl:flex xl:flex-col xl:p-4 xl:pb-4">
              {/* iPad & Mobile Always-Visible Horizontal Gemini Feed Strip (only mounts on < 1024px) */}
              {!isDesktop ? (
                <AgentFeed
                  variant="strip"
                  items={feedItems}
                  unreadCount={feedUnreadCount}
                  nextSession={overview?.next_session ?? null}
                  refreshing={feedRefreshing}
                  onRefresh={handleRefreshAll}
                  onOpenMessage={handleOpenFeedMessage}
                  onMarkAllRead={handleMarkAllFeedRead}
                  onJumpToDate={jumpToDateFromFeed}
                  onCustomizeBot={handleCustomizeBot}
                />
              ) : null}

              {/* Page Header (on mobile Overview, omit duplicate title so Calendar sits immediately below Gemini Feed) */}
              <div
                className={`mb-4 shrink-0 flex-col justify-between gap-2.5 sm:flex-row sm:items-center md:mb-5 xl:mb-3 ${
                  activeTab === "overview" ? "hidden md:flex" : "flex"
                }`}
              >
                <div>
                  <h1
                    id="pageTitle"
                    className="text-2xl leading-tight font-bold tracking-tight md:text-[26px] xl:text-2xl"
                  >
                    {TAB_TITLES[locale][activeTab]}
                  </h1>
                  <p
                    className="mt-0.5 text-xs md:text-[13px]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {tx(locale, "วันนี้", "Today")}{" "}
                    {formatThaiFullDate(today, locale)}
                    {overview?.now_time
                      ? tx(
                          locale,
                          ` · เวลา ${overview.now_time} (+07)`,
                          ` · ${overview.now_time} (+07)`,
                        )
                      : ""}{" "}
                    · {tx(locale, "ภาคเรียน", "Term")} {termLabel}
                  </p>
                </div>
                <div className="desktop-page-actions flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={openQuickSearch}
                    className="mac-btn-glass flex h-9 cursor-pointer items-center gap-2 px-3 text-[12px] font-medium"
                    style={{ color: "var(--text-secondary)" }}
                    title={tx(
                      locale,
                      "ค้นหาโฟลเดอร์ ไฟล์ หรือประวัติทั้งหมด (⌘K / Ctrl+K)",
                      "Quick Search all folders, files & archive (⌘K / Ctrl+K)",
                    )}
                  >
                    <RiSearchLine className="h-3.5 w-3.5" />
                    <span className="hidden xl:inline">
                      {tx(locale, "ค้นหาทั้งหมด", "Quick Search")}
                    </span>
                    <kbd
                      className="rounded px-1.5 py-0.5 font-mono text-[10px]"
                      style={{
                        background: "var(--bg-inset)",
                        color: "var(--text-tertiary)",
                      }}
                    >
                      ⌘K
                    </kbd>
                  </button>
                  <TopBarControls
                    isDark={isDark}
                    onToggleTheme={toggleTheme}
                  />
                  <button
                    type="button"
                    onClick={() => openModal("session")}
                    className="mac-btn-glass flex h-9 items-center gap-1.5 px-3.5 text-[12.5px] font-medium"
                  >
                    <HugeiconsIcon icon={Calendar03Icon} className="h-3.5 w-3.5" />
                    <span>{tx(locale, "เพิ่มคาบ", "Add Session")}</span>
                  </button>
                  <BloomActionMenu
                    onAddTask={() => openModal("task")}
                    onAddSession={() => openModal("session")}
                    onAddReminder={() => openModal("task", today, "reminder")}
                    onOpenCourses={() => switchTab("courses")}
                  />
                </div>
              </div>

              {/* Active View (only active tab mounts for crisp 60fps performance) */}
              {activeTab === "overview" ? (
                <OverviewTab
                  data={overview}
                  calYear={calYear}
                  calMonth={calMonth}
                  selectedDate={selectedDate}
                  onChangeMonth={handleChangeMonth}
                  onSelectDate={setSelectedDate}
                  onJumpToDate={jumpToDate}
                  onOpenAddSessionForDate={handleOpenAddSessionForDate}
                  onFilterTasksByCourse={handleFilterTasksByCourse}
                  onRefresh={handleRefreshAll}
                  onToast={showToast}
                />
              ) : activeTab === "tasks" ? (
                <Suspense
                  fallback={<div className="mac-card h-56 animate-pulse p-6" />}
                >
                  <TasksTab
                    data={tasksData}
                    activeCourseFilter={courseFilter}
                    onChangeCourseFilter={setCourseFilter}
                    onEditTask={openEditTask}
                    onRefresh={loadAll}
                    onToast={showToast}
                  />
                </Suspense>
              ) : activeTab === "courses" ? (
                <Suspense
                  fallback={<div className="mac-card h-56 animate-pulse p-6" />}
                >
                  <CoursesTab
                    data={coursesData}
                    jumpTarget={courseJumpTarget}
                    onOpenQuickSearch={openQuickSearch}
                    onFilterTasksByCourse={handleFilterTasksByCourse}
                    onRefresh={loadAll}
                    onToast={showToast}
                  />
                </Suspense>
              ) : activeTab === "proposals" ? (
                <Suspense
                  fallback={<div className="mac-card h-44 animate-pulse p-6" />}
                >
                  <ProposalsTab
                    data={proposalsData}
                    onRefresh={loadAll}
                    onToast={showToast}
                  />
                </Suspense>
              ) : (
                <Suspense
                  fallback={
                    <div className="mac-card p-6 text-sm" style={{ color: "var(--text-secondary)" }}>
                      กำลังโหลดหน้าตั้งค่าและ Agent Studio…
                    </div>
                  }
                >
                  <SettingsTab
                    isDark={isDark}
                    onToggleTheme={toggleTheme}
                    push={mobilePush}
                    overview={overview}
                    coursesData={coursesData}
                    workspace={workspace}
                    authUser={authUser}
                    isOwner={isOwner}
                    onRefresh={loadAll}
                    onRefreshWorkspace={loadWorkspace}
                    onSwitchToProposals={() => switchTab("proposals")}
                    onLogout={handleLogout}
                    onToast={showToast}
                  />
                </Suspense>
              )}
            </main>
          </div>

          {/* Floating GlassTabBar (Mobile only < 768px; placed outside .mac-window so position:fixed always locks to real viewport on iOS) */}
          <div
            className="glass-tabbar-wrap md:hidden"
            role="navigation"
            aria-label="GlassTabBar"
          >
            <div ref={tabBarRef} className="glass-tabbar">
              <div
                className="glass-tab-lens"
                aria-hidden="true"
                style={{
                  opacity: lensStyle.width > 0 ? 1 : 0,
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
                <span className="tab-label">
                  {tx(locale, "ภาพรวม", "Overview")}
                </span>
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
                <span className="tab-label">
                  {tx(locale, "งานและเตือน", "Tasks")}
                </span>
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
                <span className="tab-label">
                  {tx(locale, "วิชาและโปรเจกต์", "Courses")}
                </span>
              </button>

              <button
                ref={(el) => {
                  tabBtnRefs.current.proposals = el;
                }}
                type="button"
                onClick={() => switchTab("proposals")}
                className={`glass-tab-btn relative ${activeTab === "proposals" ? "active" : ""}`}
              >
                <span className="relative inline-flex">
                  <HugeiconsIcon icon={InboxCheckIcon} className="h-4 w-4" />
                  <NotificationBadge
                    count={pendingProposalsCount}
                    max={9}
                    tone="warning"
                    tight
                  />
                </span>
                <span className="tab-label">
                  {tx(locale, "อนุมัติ", "Proposals")}
                </span>
              </button>
            </div>
          </div>

          {/* Gmail-style Liquid Glass Message Reader (lazily loaded & mounted only when open) */}
          {activeMessageId ? (
            <Suspense fallback={null}>
              <MessageReaderModal
                items={readerItems.length > 0 ? readerItems : feedItems}
                activeId={activeMessageId}
                busy={readerBusy}
                resources={coursesData?.resources ?? []}
                courses={coursesList}
                onSelectId={handleSelectReaderId}
                onClose={() => setActiveMessageId(null)}
                onMarkUnread={handleReaderMarkUnread}
                onToggleStar={handleReaderToggleStar}
                onArchive={handleReaderArchive}
                onJumpToDate={jumpToDateFromFeed}
                onSwitchTab={switchTab}
                onFilterTasksByCourse={(code) => {
                  setCourseFilter(code);
                  switchTab("tasks");
                  showToast(`กรองงานวิชา ${code}`);
                }}
                onCustomizeBot={handleCustomizeBot}
                onToast={showToast}
              />
            </Suspense>
          ) : null}

          {/* Agent Creator Studio Modal (replaces legacy BotCustomizerModal; backed by D1 study_agents) */}
          {agentStudioOpen ? (
            <Suspense fallback={null}>
              <AgentStudioModal
                open={agentStudioOpen}
                initialSource={agentStudioSource}
                agents={workspace?.agents ?? []}
                defaultScope={workspace?.profile.workspace_mode ?? "personal"}
                onClose={() => {
                  setAgentStudioOpen(false);
                  setAgentStudioSource(undefined);
                }}
                onAgentsChanged={async () => {
                  await Promise.all([loadWorkspace(), loadAll({ silent: true })]);
                }}
                onToast={showToast}
              />
            </Suspense>
          ) : null}

          {/* Global Quick Search Command Palette (⌘K / Ctrl+K across active + archived folders & files) */}
          {quickSearchMounted ? (
            <Suspense fallback={null}>
              <GlobalQuickSearchModal
                open={quickSearchOpen}
                onClose={() => setQuickSearchOpen(false)}
                courses={coursesData?.courses ?? overview?.courses ?? []}
                resources={coursesData?.resources ?? []}
                tasks={tasksData?.tasks ?? overview?.all_tasks ?? []}
                projects={coursesData?.projects ?? overview?.projects ?? []}
                onOpenFolder={(code) => {
                  switchTab("courses");
                  setCourseJumpTarget({
                    courseCode: code,
                    seq: Date.now(),
                  });
                }}
                onOpenFile={(res) => {
                  if (res.course_code) {
                    switchTab("courses");
                    setCourseJumpTarget({
                      courseCode: res.course_code,
                      resourceId: res.id,
                      openA4: true,
                      seq: Date.now(),
                    });
                  } else if (res.url && /^https?:\/\//i.test(res.url)) {
                    window.open(res.url, "_blank", "noopener,noreferrer");
                  }
                }}
                onOpenTask={(task) => {
                  switchTab("tasks");
                  openEditTask(task);
                }}
                onOpenProjects={() => {
                  switchTab("courses");
                  setCourseJumpTarget(null);
                }}
              />
            </Suspense>
          ) : null}

          {/* Real All-Free StudyOS Settings Modal (lazily mounted on first open, shortcut ⌘,) */}
          {quickSettingsMounted ? (
            <Suspense fallback={null}>
              <StudySettingsModal
                isOpen={quickSettingsOpen}
                defaultPage="general"
                onClose={() => setQuickSettingsOpen(false)}
                isDark={isDark}
                onToggleTheme={toggleTheme}
                sidebarCollapsed={sidebarCollapsed}
                onToggleSidebar={toggleSidebarCollapsed}
                push={mobilePush}
                today={today}
                overview={overview}
                tasksData={tasksData}
                coursesData={coursesData}
                proposalsData={proposalsData}
                feedItems={feedItems}
                workspace={workspace}
                authUser={authUser}
                isOwner={isOwner}
                onRefreshAll={handleRefreshAll}
                onRefreshWorkspace={loadWorkspace}
                onOpenAgentCreator={() => {
                  setAgentStudioSource(undefined);
                  setAgentStudioOpen(true);
                }}
                onSwitchToProposals={() => switchTab("proposals")}
                onLogout={handleLogout}
                onToast={showToast}
              />
            </Suspense>
          ) : null}

          {/* Unified Liquid Glass Modal (lazily loaded & mounted only when open) */}
          {modalOpen ? (
            <Suspense fallback={null}>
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
            </Suspense>
          ) : null}
        </>
      )}
    </>
  );
}

export default App;
