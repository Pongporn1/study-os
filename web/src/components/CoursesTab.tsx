import { HugeiconsIcon } from "@hugeicons/react";
import { Delete02Icon, PlusSignIcon } from "@hugeicons/core-free-icons";
import {
  RiArrowLeftLine,
  RiFolderOpenLine,
  RiGlobalLine,
  RiShareForwardLine,
  RiSparkling2Line,
} from "@remixicon/react";
import { memo, useMemo, useState } from "react";

import { AttachmentCard } from "@/components/AttachmentCard";
import { Chip } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { CourseHeroHeader } from "@/components/course-hub/CourseHeroHeader";
import {
  CourseHubTabs,
  type CourseHubTabId,
} from "@/components/course-hub/CourseHubTabs";
import { CourseResourceBrowser } from "@/components/course-hub/CourseResourceBrowser";
import { CourseSessionsTimeline } from "@/components/course-hub/CourseSessionsTimeline";
import { CourseShareModal } from "@/components/course-hub/CourseShareModal";
import { CourseTasksBoard } from "@/components/course-hub/CourseTasksBoard";
import {
  buildGeminiOrganizePrompt,
  RESOURCE_KINDS,
} from "@/components/course-hub/resource-meta";
import { CourseFolderCard } from "@/components/CourseFolderCard";
import { studyApi } from "@/lib/api";
import { courseAccentColor, isSafeExternalUrl } from "@/lib/format";
import { tx, useLocale } from "@/lib/i18n";
import type {
  CourseListItem,
  CourseShareDto,
  CoursesResponse,
  ProjectStatus,
  ResourceKind,
  ResourceRow,
} from "@/lib/types";

interface CoursesTabProps {
  data: CoursesResponse | null;
  onFilterTasksByCourse: (code: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, status?: "success" | "error" | "info") => void;
}

export const CoursesTab = memo(function CoursesTab({
  data,
  onFilterTasksByCourse,
  onRefresh,
  onToast,
}: CoursesTabProps) {
  const locale = useLocale();
  const [courseModal, setCourseModal] = useState(false);
  const [cCode, setCCode] = useState("");
  const [cTerm, setCTerm] = useState("2/2569");
  const [cName, setCName] = useState("");
  const [cInstructor, setCInstructor] = useState("");
  const [cRoom, setCRoom] = useState("");
  const [cSchedule, setCSchedule] = useState("");
  const [cDriveUrl, setCDriveUrl] = useState("");

  const [projectModal, setProjectModal] = useState(false);
  const [pName, setPName] = useState("");
  const [pStatus, setPStatus] = useState<ProjectStatus>("active");
  const [pMilestone, setPMilestone] = useState("");
  const [pNotes, setPNotes] = useState("");
  const [pRepo, setPRepo] = useState("");

  const [resourceModal, setResourceModal] = useState<{
    courseCode?: string;
    projectId?: string;
    targetLabel: string;
  } | null>(null);
  const [rTitle, setRTitle] = useState("");
  const [rKind, setRKind] = useState<ResourceKind>("handout");
  const [rUrl, setRUrl] = useState("");
  const [rSummary, setRSummary] = useState("");
  const [savingResource, setSavingResource] = useState(false);

  // Opened Course Hub panel state
  const [selectedFolderCode, setSelectedFolderCode] = useState<string | null>(
    null,
  );
  const [drawerView, setDrawerView] = useState<CourseHubTabId>("files");
  const [driveLinkInput, setDriveLinkInput] = useState("");
  const [linkingDrive, setLinkingDrive] = useState(false);
  const [showLinkDriveInput, setShowLinkDriveInput] = useState(false);
  const [togglingTaskId, setTogglingTaskId] = useState<string | null>(null);

  // Public Share Sheet modal state
  const [shareCourseCode, setShareCourseCode] = useState<string | null>(null);

  const allResources = data?.resources ?? [];
  const allSessions = data?.sessions ?? [];
  const allTasks = data?.tasks ?? [];

  const { resourcesByCourse, resourcesByProject, generalResources, geminiOrganizedCount } =
    useMemo(() => {
      const byCourse = new Map<string, ResourceRow[]>();
      const byProject = new Map<string, ResourceRow[]>();
      const general: ResourceRow[] = [];
      let geminiCount = 0;
      for (const r of allResources) {
        if (r.organized_by === "gemini_mcp" || r.drive_file_id) {
          geminiCount += 1;
        }
        if (r.course_code) {
          const list = byCourse.get(r.course_code);
          if (list) list.push(r);
          else byCourse.set(r.course_code, [r]);
        } else if (r.project_id) {
          const list = byProject.get(r.project_id);
          if (list) list.push(r);
          else byProject.set(r.project_id, [r]);
        } else {
          general.push(r);
        }
      }
      return {
        resourcesByCourse: byCourse,
        resourcesByProject: byProject,
        generalResources: general,
        geminiOrganizedCount: geminiCount,
      };
    }, [allResources]);

  const shareByCourse = useMemo(() => {
    const map = new Map<string, CourseShareDto>();
    for (const s of data?.course_shares ?? []) {
      map.set(s.course_code, s);
    }
    return map;
  }, [data]);

  const activeCourse = useMemo(
    () => data?.courses.find((c) => c.code === selectedFolderCode) ?? null,
    [data, selectedFolderCode],
  );

  const shareModalCourse = useMemo(
    () => data?.courses.find((c) => c.code === shareCourseCode) ?? null,
    [data, shareCourseCode],
  );

  const activeCourseResources = useMemo(
    () =>
      activeCourse ? (resourcesByCourse.get(activeCourse.code) ?? []) : [],
    [resourcesByCourse, activeCourse],
  );

  const activeCourseSessions = useMemo(
    () =>
      activeCourse
        ? allSessions.filter((s) => s.course_code === activeCourse.code)
        : [],
    [allSessions, activeCourse],
  );

  const activeCourseTasks = useMemo(
    () =>
      activeCourse
        ? allTasks.filter((t) => t.course_code === activeCourse.code)
        : [],
    [allTasks, activeCourse],
  );

  if (!data) {
    return <div className="mac-card h-48 animate-pulse p-6" />;
  }

  const termLabel = data.courses[0]?.term ?? "2/2569";

  const openFolder = (code: string) => {
    if (selectedFolderCode === code) {
      setSelectedFolderCode(null);
      return;
    }
    setSelectedFolderCode(code);
    setDrawerView("files");
    setShowLinkDriveInput(false);
    setDriveLinkInput("");
  };

  const handleCopyGeminiPrompt = async (course: CourseListItem) => {
    try {
      await navigator.clipboard.writeText(buildGeminiOrganizePrompt(course));
      onToast(
        `คัดลอกคำสั่งจัดระเบียบวิชา ${course.code} แล้ว — วางใน Gemini MCP ได้เลย`,
        "success",
      );
    } catch {
      onToast("ไม่สามารถคัดลอกคำสั่งได้", "error");
    }
  };

  const handleLinkCourseDrive = async (course: CourseListItem) => {
    const raw = driveLinkInput.trim();
    if (!raw) return;
    setLinkingDrive(true);
    try {
      await studyApi.upsertCourse({
        code: course.code,
        name: course.name,
        term: course.term,
        drive_url: raw,
      });
      const folderMatch = /\/folders\/([a-zA-Z0-9_-]+)/.exec(raw);
      if (folderMatch && folderMatch[1]) {
        await studyApi.upsertDriveWatch({
          id: `${course.code}-drive-main`,
          course_code: course.code,
          folder_id: folderMatch[1],
          label: `${course.code} ${course.name} (Google Drive)`,
        });
      }
      setShowLinkDriveInput(false);
      setDriveLinkInput("");
      onToast(`ผูกโฟลเดอร์ Google Drive กับวิชา ${course.code} แล้ว`, "success");
      await onRefresh();
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "ผูกโฟลเดอร์ Drive ไม่สำเร็จ",
        "error",
      );
    } finally {
      setLinkingDrive(false);
    }
  };

  const handleToggleCourseTask = async (taskId: string) => {
    setTogglingTaskId(taskId);
    try {
      const res = await studyApi.toggleTask(taskId);
      onToast(
        res.task.status === "done"
          ? "ทำเครื่องหมายงานเสร็จแล้ว"
          : "เปิดงานกลับมาทำใหม่แล้ว",
        "success",
      );
      await onRefresh();
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "อัปเดตสถานะงานไม่สำเร็จ",
        "error",
      );
    } finally {
      setTogglingTaskId(null);
    }
  };

  const handleSaveResource = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!resourceModal || !rTitle.trim() || !rUrl.trim() || savingResource)
      return;
    setSavingResource(true);
    try {
      await studyApi.upsertResource({
        course_code: resourceModal.courseCode ?? null,
        project_id: resourceModal.projectId ?? null,
        title: rTitle.trim(),
        kind: rKind,
        url: rUrl.trim(),
        ...(rSummary.trim() ? { summary: rSummary.trim() } : {}),
      });
      setResourceModal(null);
      setRTitle("");
      setRUrl("");
      setRSummary("");
      setRKind("handout");
      onToast("แนบไฟล์/ลิงก์เรียบร้อย", "success");
      await onRefresh();
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "แนบเอกสารไม่สำเร็จ",
        "error",
      );
    } finally {
      setSavingResource(false);
    }
  };

  const handleDeleteResource = async (id: string, title: string) => {
    if (!window.confirm(`ลบเอกสารแนบ "${title}" หรือไม่?`)) return;
    try {
      await studyApi.deleteResource(id);
      onToast(`ลบ "${title}" แล้ว`, "info");
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "ลบเอกสารไม่สำเร็จ", "error");
    }
  };

  const handleSaveCourse = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!cCode.trim() || !cName.trim()) return;
    try {
      await studyApi.upsertCourse({
        code: cCode.trim(),
        term: cTerm.trim() || "2/2569",
        name: cName.trim(),
        instructor: cInstructor.trim() || null,
        room: cRoom.trim() || null,
        schedule_summary: cSchedule.trim() || null,
        drive_url: cDriveUrl.trim() || null,
      });
      setCourseModal(false);
      setCCode("");
      setCName("");
      setCInstructor("");
      setCRoom("");
      setCSchedule("");
      setCDriveUrl("");
      onToast("บันทึกรายวิชาเรียบร้อย", "success");
      await onRefresh();
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "บันทึกรายวิชาไม่สำเร็จ",
        "error",
      );
    }
  };

  const handleSaveProject = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!pName.trim()) return;
    try {
      await studyApi.upsertProject({
        name: pName.trim(),
        status: pStatus,
        next_milestone: pMilestone.trim() || null,
        notes: pNotes.trim() || null,
        repo_url: pRepo.trim() || null,
      });
      setProjectModal(false);
      setPName("");
      setPMilestone("");
      setPNotes("");
      setPRepo("");
      onToast("บันทึกโปรเจกต์เรียบร้อย", "success");
      await onRefresh();
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "บันทึกโปรเจกต์ไม่สำเร็จ",
        "error",
      );
    }
  };

  const activeShare = activeCourse
    ? (shareByCourse.get(activeCourse.code) ?? null)
    : null;

  return (
    <div className={activeCourse ? "space-y-2.5" : "space-y-6"}>
      {/* Focused Course Workspace Mode: slim 1-row switcher + full-height Folder/File Hub */}
      {activeCourse ? (
        <section className="space-y-2.5">
          {/* Ultra-slim Course Switcher Strip (replaces 190px 3D folder shelf while inside a course) */}
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedFolderCode(null)}
              className="mac-btn-glass inline-flex h-7.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[11.5px] font-semibold"
            >
              <RiArrowLeftLine className="h-3.5 w-3.5" />
              <span>{tx(locale, "คลังวิชาทั้งหมด", "All Courses")}</span>
            </button>
            <span
              className="mx-0.5 h-4 w-px shrink-0"
              style={{ background: "var(--border-outer)" }}
            />
            {data.courses.map((c) => {
              const count = (resourcesByCourse.get(c.code) ?? []).length;
              const isCurrent = c.code === activeCourse.code;
              const accent = courseAccentColor(c.code);
              return (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => {
                    if (!isCurrent) {
                      setSelectedFolderCode(c.code);
                      setDrawerView("files");
                      setShowLinkDriveInput(false);
                      setDriveLinkInput("");
                    }
                  }}
                  className="inline-flex h-7.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[11.5px] font-semibold transition-colors"
                  style={
                    isCurrent
                      ? {
                          background: "var(--bg-elevated)",
                          color: "var(--text-primary)",
                          border: `1px solid ${accent}`,
                          boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
                        }
                      : {
                          background: "var(--bg-inset)",
                          color: "var(--text-secondary)",
                          border: "1px solid var(--border-outer)",
                        }
                  }
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ background: accent }}
                  />
                  <span>{c.code}</span>
                  <span
                    className="rounded-full px-1.5 py-0.2 text-[10px] tabular-nums"
                    style={{
                      background: isCurrent
                        ? "var(--accent-soft)"
                        : "var(--bg-card)",
                      color: isCurrent
                        ? "var(--accent)"
                        : "var(--text-tertiary)",
                    }}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Focused Course Hub Workspace (compact header + inline tabs + full-height folders & files) */}
          <div
            className="mac-card space-y-2.5 p-3 md:p-4"
            style={{
              borderTopWidth: "2px",
              borderTopColor: courseAccentColor(activeCourse.code),
            }}
          >
            <CourseHeroHeader
              course={activeCourse}
              resourceCount={activeCourseResources.length}
              sessionsCount={activeCourseSessions.length}
              openTasksCount={activeCourse.open_tasks_count}
              share={activeShare}
              tabsSlot={
                <CourseHubTabs
                  activeTab={drawerView}
                  onChange={setDrawerView}
                  tabs={[
                    {
                      id: "files",
                      label: tx(locale, "ไฟล์", "Files"),
                      count: activeCourseResources.length,
                    },
                    {
                      id: "sessions",
                      label: tx(locale, "คาบเรียน", "Sessions"),
                      count: activeCourseSessions.length,
                    },
                    {
                      id: "tasks",
                      label: tx(locale, "งาน & สอบ", "Tasks"),
                      count: activeCourseTasks.length,
                    },
                  ]}
                />
              }
              onOpenShare={() => setShareCourseCode(activeCourse.code)}
              onCopyGeminiPrompt={() =>
                void handleCopyGeminiPrompt(activeCourse)
              }
              onToggleLinkDrive={() => setShowLinkDriveInput((v) => !v)}
              onOpenAddResource={() => {
                setRTitle("");
                setRUrl("");
                setRSummary("");
                setRKind("handout");
                setResourceModal({
                  courseCode: activeCourse.code,
                  targetLabel: `วิชา ${activeCourse.code}`,
                });
              }}
            />

            {/* Inline Google Drive Folder Link Input */}
            {showLinkDriveInput ? (
              <div
                className="flex flex-col gap-2 rounded-xl p-2.5 sm:flex-row sm:items-center"
                style={{
                  background: "var(--bg-inset)",
                  border: "1px solid var(--border-outer)",
                }}
              >
                <input
                  type="url"
                  value={driveLinkInput}
                  onChange={(e) => setDriveLinkInput(e.target.value)}
                  placeholder="วางลิงก์โฟลเดอร์ Google Drive (https://drive.google.com/drive/folders/...)"
                  className="mac-input min-w-0 flex-1 px-3 py-1.5 text-xs"
                />
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    variant="primary"
                    size="small"
                    disabled={linkingDrive || !driveLinkInput.trim()}
                    onClick={() => void handleLinkCourseDrive(activeCourse)}
                  >
                    {linkingDrive ? "กำลังบันทึก…" : "บันทึกโฟลเดอร์"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="small"
                    onClick={() => setShowLinkDriveInput(false)}
                  >
                    ยกเลิก
                  </Button>
                </div>
              </div>
            ) : null}

            {/* Modular Tab Content */}
            {drawerView === "files" ? (
              <CourseResourceBrowser
                resources={activeCourseResources}
                viewportMode="app"
                onDeleteResource={(id, title) =>
                  void handleDeleteResource(id, title)
                }
                onToast={onToast}
              />
            ) : null}

            {drawerView === "sessions" ? (
              <CourseSessionsTimeline
                sessions={activeCourseSessions}
                today={data.today}
              />
            ) : null}

            {drawerView === "tasks" ? (
              <CourseTasksBoard
                tasks={activeCourseTasks}
                togglingTaskId={togglingTaskId}
                onToggleTask={(taskId) => void handleToggleCourseTask(taskId)}
              />
            ) : null}
          </div>
        </section>
      ) : (
        <>
          {/* Animated 3D Course Folders Shelf (Google Drive Database Hub Overview) */}
          {data.courses.length > 0 ? (
            <section>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h2
                    className="text-sm font-semibold tracking-wider uppercase"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    {tx(
                      locale,
                      `คลังเอกสารรายวิชา · Google Drive (${allResources.length} ไฟล์)`,
                      `Course Drive Vault (${allResources.length} files)`,
                    )}
                  </h2>
                  {geminiOrganizedCount > 0 ? (
                    <Chip variant="caption" color="blue">
                      {tx(
                        locale,
                        `ซิงก์จาก Drive ${geminiOrganizedCount} ไฟล์`,
                        `${geminiOrganizedCount} synced from Drive`,
                      )}
                    </Chip>
                  ) : null}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {data.courses.map((c) => {
                  const courseRes = resourcesByCourse.get(c.code) ?? [];
                  return (
                    <CourseFolderCard
                      key={c.code}
                      code={c.code}
                      name={c.name}
                      color={courseAccentColor(c.code)}
                      resources={courseRes}
                      selected={false}
                      onSelect={() => openFolder(c.code)}
                    />
                  );
                })}
              </div>
            </section>
          ) : null}

      {/* Courses Summary Grid */}
      <section>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2
            className="text-sm font-semibold tracking-wider uppercase"
            style={{ color: "var(--text-tertiary)" }}
          >
            {tx(
              locale,
              `รายวิชาภาคเรียน ${termLabel} (${data.courses.length} วิชา)`,
              `Term ${termLabel} Courses (${data.courses.length})`,
            )}
          </h2>
          <button
            type="button"
            onClick={() => setCourseModal(true)}
            className="mac-btn-glass flex items-center gap-1 px-3 py-1.5 text-xs font-medium"
          >
            <HugeiconsIcon icon={PlusSignIcon} className="h-3.5 w-3.5" />
            <span>{tx(locale, "เพิ่มรายวิชา", "Add Course")}</span>
          </button>
        </div>

        <div id="coursesGrid" className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {data.courses.map((c) => {
            const color = courseAccentColor(c.code);
            const courseRes = resourcesByCourse.get(c.code) ?? [];
            const driveFilesCount = courseRes.filter(
              (r) => r.drive_file_id,
            ).length;
            const share = shareByCourse.get(c.code);
            const isShared = Boolean(share?.enabled);
            const previewRes = courseRes.slice(0, 4);
            const hiddenCount = Math.max(0, courseRes.length - previewRes.length);

            return (
              <div key={c.code} className="mac-card mac-card-interactive p-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="rounded-full px-2.5 py-0.5 text-xs font-bold text-white"
                      style={{ background: color }}
                    >
                      {c.code}
                    </span>
                    <span
                      className="text-[11px]"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      {c.term}
                    </span>
                    {driveFilesCount > 0 ? (
                      <Chip variant="caption" color="lime">
                        Drive {driveFilesCount}
                      </Chip>
                    ) : null}
                    {isShared ? (
                      <button
                        type="button"
                        onClick={() => setShareCourseCode(c.code)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold"
                        style={{
                          background: "var(--success-soft)",
                          color: "var(--success)",
                        }}
                        title="กำลังเปิดแชร์สาธารณะ (คลิกเพื่อจัดการ)"
                      >
                        <RiGlobalLine className="h-3 w-3" />
                        <span>{tx(locale, "แชร์อยู่", "Shared")}</span>
                      </button>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShareCourseCode(c.code)}
                      className="mac-btn-glass inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold"
                      title={tx(
                        locale,
                        "แชร์รายวิชานี้ให้คนอื่นดูโดยไม่ต้องล็อกอิน",
                        "Share this course publicly without login",
                      )}
                    >
                      <RiShareForwardLine className="h-3 w-3" />
                      <span>{tx(locale, "แชร์", "Share")}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openFolder(c.code)}
                      className="cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold"
                      style={{
                        background: "var(--bg-inset)",
                        color: "var(--text-primary)",
                      }}
                    >
                      {tx(locale, `เปิดคลัง (${courseRes.length})`, `Files (${courseRes.length})`)}
                    </button>
                    <button
                      type="button"
                      onClick={() => onFilterTasksByCourse(c.code)}
                      className="cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold"
                      style={{
                        background: "var(--accent-soft)",
                        color: "var(--accent)",
                      }}
                    >
                      {tx(locale, `งานค้าง ${c.open_tasks_count}`, `Open ${c.open_tasks_count}`)}
                    </button>
                    <button
                      type="button"
                      aria-label={`ลบวิชา ${c.code}`}
                      onClick={async () => {
                        if (!window.confirm(`ลบรายวิชา ${c.code} หรือไม่?`))
                          return;
                        await studyApi.deleteCourse(c.code);
                        onToast(`ลบรายวิชา ${c.code} แล้ว`, "info");
                        await onRefresh();
                      }}
                      className="mac-btn-glass flex h-7 w-7 items-center justify-center"
                    >
                      <HugeiconsIcon
                        icon={Delete02Icon}
                        className="h-3.5 w-3.5"
                      />
                    </button>
                  </div>
                </div>

                <div className="text-sm font-semibold">{c.name}</div>
                {c.schedule_summary || c.room ? (
                  <div
                    className="mt-1 text-xs"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {c.schedule_summary ?? ""}
                    {c.room ? ` · ห้อง ${c.room}` : ""}
                  </div>
                ) : null}

                <div
                  className="mt-3 border-t pt-2.5"
                  style={{ borderColor: "var(--border-outer)" }}
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span
                      className="truncate text-[11px]"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      {c.instructor ?? "CMU"}
                    </span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCopyGeminiPrompt(c)}
                        className="mac-btn-glass flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-medium"
                        title="คัดลอกคำสั่งให้ Gemini MCP จัดระเบียบไฟล์จาก Drive"
                      >
                        <RiSparkling2Line className="h-3 w-3 text-sky-400" />
                        <span>Gemini จัดระเบียบ</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRTitle("");
                          setRUrl("");
                          setRSummary("");
                          setRKind("handout");
                          setResourceModal({
                            courseCode: c.code,
                            targetLabel: `วิชา ${c.code}`,
                          });
                        }}
                        className="mac-btn-glass flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-medium"
                      >
                        <HugeiconsIcon
                          icon={PlusSignIcon}
                          className="h-3 w-3"
                        />
                        <span>แนบเอกสาร</span>
                      </button>
                    </div>
                  </div>

                  {/* Course Attachment Preview + "+N More" */}
                  <div className="flex flex-wrap gap-2">
                    {previewRes.map((r) => (
                      <AttachmentCard
                        key={r.id}
                        title={r.title}
                        href={r.url}
                        kind={r.kind}
                        size="sm"
                        onClick={
                          !isSafeExternalUrl(r.url)
                            ? async () => {
                                try {
                                  await navigator.clipboard.writeText(r.url);
                                  onToast(
                                    `คัดลอกพาธ "${r.url}" แล้ว`,
                                    "success",
                                  );
                                } catch {
                                  onToast(`พาธไฟล์: ${r.url}`, "info");
                                }
                              }
                            : undefined
                        }
                        onRemove={() =>
                          void handleDeleteResource(r.id, r.title)
                        }
                        className="w-[204px]"
                      />
                    ))}
                    {hiddenCount > 0 ? (
                      <button
                        type="button"
                        onClick={() => openFolder(c.code)}
                        className="mac-btn-glass flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold"
                        style={{ color: "var(--accent)" }}
                      >
                        <RiFolderOpenLine className="h-3.5 w-3.5" />
                        <span>ดูอีก +{hiddenCount} ไฟล์ในคลัง</span>
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Projects Section */}
      <section>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2
            className="text-sm font-semibold tracking-wider uppercase"
            style={{ color: "var(--text-tertiary)" }}
          >
            {tx(
              locale,
              `โปรเจกต์ที่กำลังทำ (${data.projects.length} โปรเจกต์)`,
              `Active Projects (${data.projects.length})`,
            )}
          </h2>
          <button
            type="button"
            onClick={() => setProjectModal(true)}
            className="mac-btn-glass flex items-center gap-1 px-3 py-1.5 text-xs font-medium"
          >
            <HugeiconsIcon icon={PlusSignIcon} className="h-3.5 w-3.5" />
            <span>{tx(locale, "เพิ่มโปรเจกต์", "Add Project")}</span>
          </button>
        </div>

        <div id="projectsGrid" className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {data.projects.map((p) => {
            const projRes = resourcesByProject.get(p.id) ?? [];
            return (
              <div
                key={p.id}
                className="mac-card mac-card-interactive flex flex-col justify-between gap-3 p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold">{p.name}</div>
                    <div
                      className="mt-0.5 truncate text-xs"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {p.notes ?? p.next_milestone ?? "Personal Project"}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      className="rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase"
                      style={{
                        background: "var(--accent-soft)",
                        color: "var(--accent)",
                      }}
                    >
                      {p.status}
                    </span>
                    <button
                      type="button"
                      aria-label={`ลบโปรเจกต์ ${p.name}`}
                      onClick={async () => {
                        if (!window.confirm(`ลบโปรเจกต์ ${p.name} หรือไม่?`))
                          return;
                        await studyApi.deleteProject(p.id);
                        onToast(`ลบโปรเจกต์ ${p.name} แล้ว`, "info");
                        await onRefresh();
                      }}
                      className="mac-btn-glass flex h-7 w-7 items-center justify-center"
                    >
                      <HugeiconsIcon
                        icon={Delete02Icon}
                        className="h-3.5 w-3.5"
                      />
                    </button>
                  </div>
                </div>

                {/* Project Attachments */}
                <div
                  className="flex flex-wrap items-center gap-2 border-t pt-2.5"
                  style={{ borderColor: "var(--border-outer)" }}
                >
                  {isSafeExternalUrl(p.repo_url) ? (
                    <AttachmentCard
                      title={`${p.name}.git`}
                      subtitle="GitHub Repository"
                      href={p.repo_url}
                      kind="repo"
                      size="sm"
                      className="w-[186px]"
                    />
                  ) : null}
                  {projRes.map((r) => (
                    <AttachmentCard
                      key={r.id}
                      title={r.title}
                      href={r.url}
                      kind={r.kind}
                      size="sm"
                      onRemove={() => void handleDeleteResource(r.id, r.title)}
                      className="w-[186px]"
                    />
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setRTitle("");
                      setRUrl("");
                      setRSummary("");
                      setRKind("repo");
                      setResourceModal({
                        projectId: p.id,
                        targetLabel: `โปรเจกต์ ${p.name}`,
                      });
                    }}
                    className="mac-btn-glass flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium"
                  >
                    <HugeiconsIcon icon={PlusSignIcon} className="h-3 w-3" />
                    <span>แนบไฟล์/ลิงก์</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Shared / General Attachments Section */}
      {generalResources.length > 0 ? (
        <section>
          <h2
            className="mb-3 text-sm font-semibold tracking-wider uppercase"
            style={{ color: "var(--text-tertiary)" }}
          >
            ไฟล์และเอกสารแนบ ({generalResources.length})
          </h2>
          <div className="flex flex-wrap gap-2.5">
            {generalResources.map((r) => (
              <AttachmentCard
                key={r.id}
                title={r.title}
                href={r.url}
                kind={r.kind}
                onRemove={() => void handleDeleteResource(r.id, r.title)}
                className="w-[228px]"
              />
            ))}
          </div>
        </section>
      ) : null}
        </>
      )}

      {/* Public Course Share Sheet Modal */}
      <CourseShareModal
        course={shareModalCourse}
        share={
          shareModalCourse
            ? (shareByCourse.get(shareModalCourse.code) ?? null)
            : null
        }
        onClose={() => setShareCourseCode(null)}
        onUpdated={async () => {
          await onRefresh();
        }}
        onToast={onToast}
      />

      {/* Add Course Modal */}
      {courseModal ? (
        <div
          className="mac-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCourseModal(false);
          }}
        >
          <div className="glass-dialog-panel w-full max-w-md p-5 md:p-6">
            <h3 className="text-base font-bold">เพิ่มรายวิชาใหม่</h3>
            <form onSubmit={handleSaveCourse} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  required
                  value={cCode}
                  onChange={(e) => setCCode(e.target.value)}
                  placeholder="รหัสวิชา (261499)"
                  className="mac-input px-3 py-2 text-sm"
                />
                <input
                  required
                  value={cTerm}
                  onChange={(e) => setCTerm(e.target.value)}
                  placeholder="เทอม (2/2569)"
                  className="mac-input px-3 py-2 text-sm"
                />
              </div>
              <input
                required
                value={cName}
                onChange={(e) => setCName(e.target.value)}
                placeholder="ชื่อรายวิชา"
                className="mac-input w-full px-3 py-2 text-sm"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  value={cInstructor}
                  onChange={(e) => setCInstructor(e.target.value)}
                  placeholder="อาจารย์ผู้สอน"
                  className="mac-input px-3 py-2 text-sm"
                />
                <input
                  value={cRoom}
                  onChange={(e) => setCRoom(e.target.value)}
                  placeholder="ห้องเรียน"
                  className="mac-input px-3 py-2 text-sm"
                />
              </div>
              <input
                value={cSchedule}
                onChange={(e) => setCSchedule(e.target.value)}
                placeholder="สรุปเวลาเรียน (เช่น Mon & Thu 09:30–11:00)"
                className="mac-input w-full px-3 py-2 text-sm"
              />
              <input
                type="url"
                value={cDriveUrl}
                onChange={(e) => setCDriveUrl(e.target.value)}
                placeholder="ลิงก์โฟลเดอร์ Google Drive ของวิชานี้ (ไม่บังคับ)"
                className="mac-input w-full px-3 py-2 text-sm"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCourseModal(false)}
                  className="mac-btn-glass px-4 py-2 text-xs font-semibold"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="mac-btn-primary px-5 py-2 text-xs font-semibold"
                >
                  บันทึกรายวิชา
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Add Project Modal */}
      {projectModal ? (
        <div
          className="mac-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setProjectModal(false);
          }}
        >
          <div className="glass-dialog-panel w-full max-w-md p-5 md:p-6">
            <h3 className="text-base font-bold">เพิ่มโปรเจกต์ใหม่</h3>
            <form onSubmit={handleSaveProject} className="mt-4 space-y-3">
              <input
                required
                value={pName}
                onChange={(e) => setPName(e.target.value)}
                placeholder="ชื่อโปรเจกต์"
                className="mac-input w-full px-3 py-2 text-sm"
              />
              <select
                value={pStatus}
                onChange={(e) => setPStatus(e.target.value as ProjectStatus)}
                className="mac-input w-full px-3 py-2 text-sm"
              >
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="done">Done</option>
              </select>
              <input
                value={pMilestone}
                onChange={(e) => setPMilestone(e.target.value)}
                placeholder="Milestone ถัดไป"
                className="mac-input w-full px-3 py-2 text-sm"
              />
              <input
                value={pNotes}
                onChange={(e) => setPNotes(e.target.value)}
                placeholder="รายละเอียด / Tech Stack"
                className="mac-input w-full px-3 py-2 text-sm"
              />
              <input
                type="url"
                value={pRepo}
                onChange={(e) => setPRepo(e.target.value)}
                placeholder="GitHub URL (ไม่บังคับ)"
                className="mac-input w-full px-3 py-2 text-sm"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setProjectModal(false)}
                  className="mac-btn-glass px-4 py-2 text-xs font-semibold"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="mac-btn-primary px-5 py-2 text-xs font-semibold"
                >
                  บันทึกโปรเจกต์
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Add Resource / Attachment Modal */}
      {resourceModal ? (
        <div
          className="mac-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setResourceModal(null);
          }}
        >
          <div className="glass-dialog-panel w-full max-w-md p-5 md:p-6">
            <h3 className="text-base font-bold">
              แนบเอกสาร / ลิงก์ ({resourceModal.targetLabel})
            </h3>
            <form onSubmit={handleSaveResource} className="mt-4 space-y-3">
              <input
                required
                value={rTitle}
                onChange={(e) => setRTitle(e.target.value)}
                placeholder="ชื่อไฟล์หรือเอกสาร (เช่น week05-slides.pptx, syllabus.pdf)"
                className="mac-input w-full px-3 py-2 text-sm"
              />
              <select
                value={rKind}
                onChange={(e) => setRKind(e.target.value as ResourceKind)}
                className="mac-input w-full px-3 py-2 text-sm"
              >
                {RESOURCE_KINDS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
              </select>
              <input
                required
                type="text"
                value={rUrl}
                onChange={(e) => setRUrl(e.target.value)}
                placeholder="URL (https://...) หรือพาธโฟลเดอร์ในเครื่อง"
                className="mac-input w-full px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={rSummary}
                onChange={(e) => setRSummary(e.target.value)}
                placeholder="สรุปสั้นๆ ของไฟล์นี้ (ไม่บังคับ)"
                className="mac-input w-full px-3 py-2 text-sm"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResourceModal(null)}
                  className="mac-btn-glass px-4 py-2 text-xs font-semibold"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={savingResource}
                  className="mac-btn-primary px-5 py-2 text-xs font-semibold"
                >
                  {savingResource ? "กำลังบันทึก…" : "แนบเอกสาร"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
});
