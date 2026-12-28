import { HugeiconsIcon } from "@hugeicons/react";
import {
  BookOpen01Icon,
  Calendar03Icon,
  CheckListIcon,
  Home03Icon,
  InboxCheckIcon,
  Logout01Icon,
  Moon02Icon,
  PlusSignIcon,
  Sun03Icon,
} from "@hugeicons/core-free-icons";
import { useCallback, useEffect, useState } from "react";

import { GlassButton, GlassSurfaceProvider } from "@/components/liquid-glass";
import {
  GlassTabBar,
  GlassTabBarPanel,
} from "@/components/liquid-glass/glass-tab-bar";
import { GlassToaster, toast } from "@/components/liquid-glass/glass-toast";
import { CoursesTab } from "@/components/CoursesTab";
import { LoginScreen } from "@/components/LoginScreen";
import { OverviewTab } from "@/components/OverviewTab";
import { ProposalsTab } from "@/components/ProposalsTab";
import { SessionDialog } from "@/components/SessionDialog";
import { TaskDialog } from "@/components/TaskDialog";
import { TasksTab } from "@/components/TasksTab";
import { Wallpaper } from "@/components/Wallpaper";
import { ApiError, studyApi } from "@/lib/api";
import { formatThaiDayHeading } from "@/lib/format";
import type {
  CoursesResponse,
  DashboardTab,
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

export function App() {
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== "undefined"
      ? document.documentElement.classList.contains("dark")
      : false,
  );
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [today, setToday] = useState(() => new Date().toISOString().slice(0, 10));

  const [activeTab, setActiveTab] = useState<DashboardTab>(() =>
    pathnameToTab(window.location.pathname),
  );
  const [activeWeek, setActiveWeek] = useState<string | undefined>(() => {
    const w = new URLSearchParams(window.location.search).get("week");
    return w || undefined;
  });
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
  const [loadingOverview, setLoadingOverview] = useState(false);

  // Dialog states
  const [taskDialogOpen, setTaskDialogOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskOverviewItem | null>(null);
  const [taskDefaultCourse, setTaskDefaultCourse] = useState<string | null>(null);
  const [taskDefaultType, setTaskDefaultType] = useState<TaskType>("assignment");
  const [sessionDialogOpen, setSessionDialogOpen] = useState(false);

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

  const navigateTab = useCallback((next: DashboardTab) => {
    setActiveTab(next);
    const targetPath = tabToPathname(next);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ tab: next }, "", targetPath);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setActiveTab(pathnameToTab(window.location.pathname));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const handleApiAuthError = useCallback((err: unknown) => {
    if (err instanceof ApiError && err.status === 401) {
      setAuthenticated(false);
      return true;
    }
    return false;
  }, []);

  const loadAllData = useCallback(
    async (weekOverride?: string) => {
      setLoadingOverview(true);
      try {
        const [ov, tk, cr, pr] = await Promise.all([
          studyApi.getOverview(weekOverride),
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
        if (!handleApiAuthError(err)) {
          toast.error("โหลดข้อมูล StudyOS ไม่สำเร็จ", {
            description: err instanceof Error ? err.message : String(err),
          });
        }
      } finally {
        setLoadingOverview(false);
      }
    },
    [handleApiAuthError],
  );

  const loadOverviewOnly = useCallback(
    async (weekOverride?: string) => {
      setLoadingOverview(true);
      try {
        const ov = await studyApi.getOverview(weekOverride);
        setOverview(ov);
        setToday(ov.today);
      } catch (err) {
        if (!handleApiAuthError(err)) {
          toast.error("โหลดตารางสัปดาห์ไม่สำเร็จ", {
            description: err instanceof Error ? err.message : String(err),
          });
        }
      } finally {
        setLoadingOverview(false);
      }
    },
    [handleApiAuthError],
  );

  useEffect(() => {
    let active = true;
    studyApi
      .getAuthStatus()
      .then((res) => {
        if (!active) return;
        setToday(res.today);
        setAuthenticated(res.authenticated);
        setAuthChecked(true);
      })
      .catch(() => {
        if (!active) return;
        setAuthenticated(false);
        setAuthChecked(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    void loadAllData(activeWeek);
  }, [authenticated, loadAllData]);

  const handleChangeWeek = useCallback(
    (nextWeek?: string) => {
      setActiveWeek(nextWeek);
      void loadOverviewOnly(nextWeek);
    },
    [loadOverviewOnly],
  );

  const handleRefreshAll = useCallback(async () => {
    await loadAllData(activeWeek);
  }, [loadAllData, activeWeek]);

  const handleLogout = async () => {
    try {
      await studyApi.logout();
      setAuthenticated(false);
      setOverview(null);
      setTasksData(null);
      setCoursesData(null);
      setProposalsData(null);
      toast.info("ออกจากระบบแล้ว");
    } catch (err) {
      toast.error("ออกจากระบบไม่สำเร็จ", {
        description: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const pendingProposalsCount =
    proposalsData?.pending_count ?? overview?.kpi.pending_proposals_count ?? 0;

  const openAddTask = (opts?: {
    courseCode?: string | null;
    type?: TaskType;
  }) => {
    setEditingTask(null);
    setTaskDefaultCourse(opts?.courseCode ?? null);
    setTaskDefaultType(opts?.type ?? "assignment");
    setTaskDialogOpen(true);
  };

  const openEditTask = (task: TaskOverviewItem) => {
    setEditingTask(task);
    setTaskDialogOpen(true);
  };

  const tabItems = [
    {
      value: "overview" as const,
      label: "ภาพรวม",
      icon: <HugeiconsIcon icon={Home03Icon} />,
    },
    {
      value: "tasks" as const,
      label: "งานและเตือน",
      icon: <HugeiconsIcon icon={CheckListIcon} />,
    },
    {
      value: "courses" as const,
      label: "วิชาและโปรเจกต์",
      icon: <HugeiconsIcon icon={BookOpen01Icon} />,
    },
    {
      value: "proposals" as const,
      label:
        pendingProposalsCount > 0 ? `อนุมัติ (${pendingProposalsCount})` : "อนุมัติ",
      icon: <HugeiconsIcon icon={InboxCheckIcon} />,
    },
  ];

  const coursesList = overview?.courses ?? coursesData?.courses ?? tasksData?.courses ?? [];
  const projectsList = coursesData?.projects ?? tasksData?.projects ?? [];

  return (
    <GlassSurfaceProvider surface="hybrid">
      <Wallpaper isDark={isDark} />
      <GlassToaster
        side="top"
        align="end"
        title="แจ้งเตือน StudyOS"
        aria-label="การแจ้งเตือน"
        labels={{ less: "ย่อ", clear: "ล้างทั้งหมด" }}
      />

      {!authChecked ? (
        <div className="flex min-h-dvh items-center justify-center p-6">
          <div className="rounded-full border border-white/40 bg-white/55 px-5 py-2.5 text-sm font-semibold text-neutral-800 backdrop-blur-xl dark:border-white/15 dark:bg-neutral-900/55 dark:text-white">
            กำลังเชื่อมต่อ StudyOS…
          </div>
        </div>
      ) : !authenticated ? (
        <LoginScreen
          todayLabel={formatThaiDayHeading(today)}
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
        <div className="relative min-h-dvh text-neutral-950 dark:text-white">
          {/* macOS Translucent Top Bar */}
          <header className="sticky top-0 z-30 border-b border-white/35 bg-white/45 backdrop-blur-xl dark:border-white/10 dark:bg-neutral-950/45">
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
              <button
                type="button"
                onClick={() => navigateTab("overview")}
                className="flex cursor-pointer items-center gap-2.5 text-left"
              >
                <img
                  src="/apple-touch-icon.png"
                  alt="StudyOS"
                  width={32}
                  height={32}
                  className="size-8 rounded-xl shadow-sm ring-1 ring-white/40"
                />
                <div className="leading-tight">
                  <div className="text-sm font-bold tracking-tight">StudyOS</div>
                  <div className="text-[11px] font-medium opacity-70">
                    {formatThaiDayHeading(today)}
                  </div>
                </div>
              </button>

              <div className="flex items-center gap-2">
                {pendingProposalsCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => navigateTab("proposals")}
                    className="hidden cursor-pointer items-center gap-1.5 rounded-full bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-900 ring-1 ring-amber-500/30 transition-colors hover:bg-amber-500/30 sm:inline-flex dark:text-amber-100"
                  >
                    <span className="size-2 rounded-full bg-amber-500" />
                    รออนุมัติ {pendingProposalsCount}
                  </button>
                ) : null}

                <GlassButton
                  size="sm"
                  aria-label="เพิ่มคาบเรียน"
                  className="hidden sm:inline-flex"
                  icon={<HugeiconsIcon icon={Calendar03Icon} />}
                  iconPosition="start"
                  onClick={() => setSessionDialogOpen(true)}
                >
                  คาบ
                </GlassButton>

                <GlassButton
                  size="sm"
                  material="tinted"
                  className="hidden bg-[#007AFF] text-white sm:inline-flex dark:bg-[#0A84FF]"
                  icon={<HugeiconsIcon icon={PlusSignIcon} />}
                  iconPosition="start"
                  onClick={() => openAddTask()}
                >
                  เพิ่มงาน
                </GlassButton>

                <GlassButton
                  size="sm"
                  aria-label={isDark ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด"}
                  className="w-8 !px-0"
                  onClick={toggleTheme}
                >
                  <HugeiconsIcon icon={isDark ? Sun03Icon : Moon02Icon} />
                </GlassButton>

                <GlassButton
                  size="sm"
                  aria-label="ออกจากระบบ"
                  className="w-8 !px-0"
                  onClick={() => void handleLogout()}
                >
                  <HugeiconsIcon icon={Logout01Icon} />
                </GlassButton>
              </div>
            </div>
          </header>

          {/* Main Workspace + Floating macOS Liquid Glass Tab Bar */}
          <main className="mx-auto max-w-6xl px-4 pt-5 pb-28 sm:px-6 sm:pt-7">
            <GlassTabBar
              aria-label="เมนูหลัก StudyOS"
              items={tabItems}
              value={activeTab}
              onValueChange={navigateTab}
              lens="liquid"
              className="fixed bottom-4 left-1/2 z-40 -translate-x-1/2"
              style={{ width: "min(416px, calc(100vw - 24px))" }}
            >
              <GlassTabBarPanel value="overview">
                <OverviewTab
                  data={overview}
                  loading={loadingOverview}
                  onChangeWeek={handleChangeWeek}
                  onRefresh={handleRefreshAll}
                  onOpenAddTask={() => openAddTask()}
                  onOpenAddSession={() => setSessionDialogOpen(true)}
                  onGoToTasks={() => navigateTab("tasks")}
                />
              </GlassTabBarPanel>

              <GlassTabBarPanel value="tasks">
                <TasksTab
                  data={tasksData}
                  activeCourseFilter={courseFilter}
                  onChangeCourseFilter={setCourseFilter}
                  onRefresh={handleRefreshAll}
                  onOpenAddTask={openAddTask}
                  onEditTask={openEditTask}
                />
              </GlassTabBarPanel>

              <GlassTabBarPanel value="courses">
                <CoursesTab
                  data={coursesData}
                  onRefresh={handleRefreshAll}
                  onFilterTasksByCourse={(code) => {
                    setCourseFilter(code);
                    navigateTab("tasks");
                  }}
                />
              </GlassTabBarPanel>

              <GlassTabBarPanel value="proposals">
                <ProposalsTab
                  data={proposalsData}
                  onRefresh={handleRefreshAll}
                />
              </GlassTabBarPanel>
            </GlassTabBar>
          </main>

          {/* Shared Add/Edit Task & Add Session Liquid Glass Dialogs */}
          <TaskDialog
            open={taskDialogOpen}
            onOpenChange={setTaskDialogOpen}
            today={today}
            courses={coursesList}
            projects={projectsList}
            editingTask={editingTask}
            defaultCourseCode={taskDefaultCourse}
            defaultType={taskDefaultType}
            onSaved={handleRefreshAll}
          />

          <SessionDialog
            open={sessionDialogOpen}
            onOpenChange={setSessionDialogOpen}
            today={today}
            courses={coursesList}
            onSaved={handleRefreshAll}
          />
        </div>
      )}
    </GlassSurfaceProvider>
  );
}

export default App;
