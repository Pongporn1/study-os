import { HugeiconsIcon } from "@hugeicons/react";
import { Delete02Icon, PlusSignIcon } from "@hugeicons/core-free-icons";
import {
  RiArchiveDrawerLine,
  RiArrowLeftLine,
  RiBookOpenLine,
  RiBriefcase4Line,
  RiFolderOpenLine,
  RiGlobalLine,
  RiInboxUnarchiveLine,
  RiLayoutGridLine,
  RiListCheck2,
  RiPushpin2Fill,
  RiPushpin2Line,
  RiRocket2Line,
  RiSearchLine,
  RiShareForwardLine,
  RiSparkling2Line,
  RiUserSmileLine,
} from "@remixicon/react";
import { AnimatePresence, LayoutGroup } from "motion/react";
import { memo, useDeferredValue, useEffect, useMemo, useState } from "react";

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
import { NewCollectionFolderCard } from "@/components/NewCollectionFolderCard";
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
  SpaceKind,
} from "@/lib/types";

export interface CourseJumpTarget {
  courseCode: string;
  resourceId?: string;
  openA4?: boolean;
  seq: number;
}

interface CoursesTabProps {
  data: CoursesResponse | null;
  jumpTarget?: CourseJumpTarget | null;
  onOpenQuickSearch?: () => void;
  onFilterTasksByCourse: (code: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, status?: "success" | "error" | "info") => void;
}

const SPACE_KIND_OPTIONS: ReadonlyArray<{
  id: SpaceKind;
  th: string;
  en: string;
  color: string;
}> = [
  { id: "course", th: "วิชาเรียน", en: "Course", color: "#0a84ff" },
  { id: "work", th: "งาน / อาชีพ", en: "Work", color: "#0ea5e9" },
  { id: "project", th: "โปรเจกต์", en: "Project", color: "#8b5cf6" },
  { id: "personal", th: "ส่วนตัว", en: "Personal", color: "#10b981" },
];

function spaceKindLabel(kind: SpaceKind | undefined, locale: "th" | "en"): string {
  const found = SPACE_KIND_OPTIONS.find((x) => x.id === (kind ?? "course"));
  return found ? (locale === "en" ? found.en : found.th) : locale === "en" ? "Course" : "วิชาเรียน";
}

function spaceKindColor(kind: SpaceKind | undefined): string {
  const found = SPACE_KIND_OPTIONS.find((x) => x.id === (kind ?? "course"));
  return found?.color ?? "#0a84ff";
}

export const CoursesTab = memo(function CoursesTab({
  data,
  jumpTarget,
  onOpenQuickSearch,
  onFilterTasksByCourse,
  onRefresh,
  onToast,
}: CoursesTabProps) {
  const locale = useLocale();

  // Create Space / Course Modal State
  const [courseModal, setCourseModal] = useState(false);
  const [cSpaceKind, setCSpaceKind] = useState<SpaceKind>("course");
  const [cCode, setCCode] = useState("");
  const [cTerm, setCTerm] = useState("2/2569");
  const [cGroup, setCGroup] = useState("");
  const [cName, setCName] = useState("");
  const [cInstructor, setCInstructor] = useState("");
  const [cRoom, setCRoom] = useState("");
  const [cSchedule, setCSchedule] = useState("");
  const [cDriveUrl, setCDriveUrl] = useState("");

  // Create Project Modal State
  const [projectModal, setProjectModal] = useState(false);
  const [pName, setPName] = useState("");
  const [pStatus, setPStatus] = useState<ProjectStatus>("active");
  const [pMilestone, setPMilestone] = useState("");
  const [pNotes, setPNotes] = useState("");
  const [pRepo, setPRepo] = useState("");

  // Attach Resource Modal State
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

  // Vault Lifecycle, Term, Space Filter, Search, Sort & Shelf View
  const [lifecycleTab, setLifecycleTab] = useState<"active" | "archived" | "all">(
    "active",
  );
  const [termFilter, setTermFilter] = useState<string>("all");
  const [spaceFilter, setSpaceFilter] = useState<"all" | SpaceKind>("all");
  const [vaultQuery, setVaultQuery] = useState("");
  const deferredVaultQuery = useDeferredValue(vaultQuery);
  const [sortBy, setSortBy] = useState<"pinned" | "code" | "files" | "updated">(
    "pinned",
  );
  const [shelfView, setShelfView] = useState<"folders" | "list">("folders");
  const [busyCourseCode, setBusyCourseCode] = useState<string | null>(null);
  const [archivingTerm, setArchivingTerm] = useState(false);

  // Opened Course Hub Workspace State
  const [selectedFolderCode, setSelectedFolderCode] = useState<string | null>(
    null,
  );
  const [drawerView, setDrawerView] = useState<CourseHubTabId>("files");
  const [focusResourceSignal, setFocusResourceSignal] = useState<{
    resourceId: string;
    openA4?: boolean;
    seq: number;
  } | null>(null);
  const [driveLinkInput, setDriveLinkInput] = useState("");
  const [linkingDrive, setLinkingDrive] = useState(false);
  const [showLinkDriveInput, setShowLinkDriveInput] = useState(false);
  const [togglingTaskId, setTogglingTaskId] = useState<string | null>(null);

  // Public Share Sheet modal state
  const [shareCourseCode, setShareCourseCode] = useState<string | null>(null);

  // Deep-link from Global Quick Search (Cmd/Ctrl+K)
  useEffect(() => {
    if (!jumpTarget) return;
    setSelectedFolderCode(jumpTarget.courseCode);
    setDrawerView("files");
    setShowLinkDriveInput(false);
    if (jumpTarget.resourceId) {
      setFocusResourceSignal({
        resourceId: jumpTarget.resourceId,
        openA4: jumpTarget.openA4,
        seq: jumpTarget.seq,
      });
    }
  }, [jumpTarget]);

  const allCourses = data?.courses ?? [];
  const allResources = data?.resources ?? [];
  const allSessions = data?.sessions ?? [];
  const allTasks = data?.tasks ?? [];

  const {
    resourcesByCourse,
    resourcesByProject,
    generalResources,
    geminiOrganizedCount,
  } = useMemo(() => {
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

  const activeCount = useMemo(
    () => allCourses.filter((c) => c.archived !== 1).length,
    [allCourses],
  );
  const archivedCount = useMemo(
    () => allCourses.filter((c) => c.archived === 1).length,
    [allCourses],
  );

  // Courses matching current lifecycle tab (Active / Archived / All)
  const lifecycleCourses = useMemo(
    () =>
      allCourses.filter((c) => {
        if (lifecycleTab === "active") return c.archived !== 1;
        if (lifecycleTab === "archived") return c.archived === 1;
        return true;
      }),
    [allCourses, lifecycleTab],
  );

  // Unique terms and space kinds present in current lifecycle tab
  const availableTerms = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of lifecycleCourses) {
      counts.set(c.term, (counts.get(c.term) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort(([a], [b]) =>
      b.localeCompare(a, "th", { numeric: true }),
    );
  }, [lifecycleCourses]);

  const availableSpaceKinds = useMemo(() => {
    const set = new Set<SpaceKind>();
    for (const c of allCourses) {
      set.add(c.space_kind ?? "course");
    }
    return SPACE_KIND_OPTIONS.filter((opt) => set.has(opt.id));
  }, [allCourses]);

  // Reset term filter if selected term no longer exists in the switched lifecycle tab
  useEffect(() => {
    if (
      termFilter !== "all" &&
      !availableTerms.some(([t]) => t === termFilter)
    ) {
      setTermFilter("all");
    }
  }, [termFilter, availableTerms]);

  const filteredVaultCourses = useMemo(() => {
    const q = deferredVaultQuery.trim().toLowerCase();
    const list = lifecycleCourses.filter((c) => {
      if (termFilter !== "all" && c.term !== termFilter) return false;
      if (spaceFilter !== "all" && (c.space_kind ?? "course") !== spaceFilter) {
        return false;
      }
      if (!q) return true;
      return [
        c.code,
        c.name,
        c.term,
        c.group_name ?? "",
        c.instructor ?? "",
        c.room ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });

    return [...list].sort((a, b) => {
      // Pinned always rises first in default mode
      if (sortBy === "pinned") {
        const pinDiff = (b.pinned ?? 0) - (a.pinned ?? 0);
        if (pinDiff !== 0) return pinDiff;
        const archDiff = (a.archived ?? 0) - (b.archived ?? 0);
        if (archDiff !== 0) return archDiff;
        return a.code.localeCompare(b.code, "th", { numeric: true });
      }
      if (sortBy === "files") {
        const diff =
          (resourcesByCourse.get(b.code)?.length ?? 0) -
          (resourcesByCourse.get(a.code)?.length ?? 0);
        return diff !== 0 ? diff : a.code.localeCompare(b.code);
      }
      if (sortBy === "updated") {
        return b.updated_at.localeCompare(a.updated_at);
      }
      return a.code.localeCompare(b.code, "th", { numeric: true });
    });
  }, [
    lifecycleCourses,
    termFilter,
    spaceFilter,
    deferredVaultQuery,
    sortBy,
    resourcesByCourse,
  ]);

  // Switcher bar list when inside a folder: show active folders + current folder (if archived)
  const switcherCourses = useMemo(() => {
    const activeOnes = allCourses.filter((c) => c.archived !== 1);
    const current = allCourses.find((c) => c.code === selectedFolderCode);
    if (current && current.archived === 1) {
      return [current, ...activeOnes];
    }
    return activeOnes.length > 0 ? activeOnes : allCourses;
  }, [allCourses, selectedFolderCode]);

  const activeCourse = useMemo(
    () => allCourses.find((c) => c.code === selectedFolderCode) ?? null,
    [allCourses, selectedFolderCode],
  );

  const shareModalCourse = useMemo(
    () => allCourses.find((c) => c.code === shareCourseCode) ?? null,
    [allCourses, shareCourseCode],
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

  const openFolder = (code: string) => {
    setSelectedFolderCode(code);
    setDrawerView("files");
    setShowLinkDriveInput(false);
    setDriveLinkInput("");
  };

  const handleTogglePin = async (course: CourseListItem) => {
    const nextPinned = course.pinned !== 1;
    setBusyCourseCode(course.code);
    try {
      await studyApi.patchCourseMeta(course.code, { pinned: nextPinned });
      onToast(
        nextPinned
          ? tx(locale, `ปักหมุด "${course.code}" ไว้ด้านบนแล้ว`, `Pinned "${course.code}"`)
          : tx(locale, `เลิกปักหมุด "${course.code}" แล้ว`, `Unpinned "${course.code}"`),
        "success",
      );
      await onRefresh();
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "อัปเดตการปักหมุดไม่สำเร็จ",
        "error",
      );
    } finally {
      setBusyCourseCode(null);
    }
  };

  const handleToggleArchive = async (course: CourseListItem) => {
    const nextArchived = course.archived !== 1;
    setBusyCourseCode(course.code);
    try {
      await studyApi.patchCourseMeta(course.code, { archived: nextArchived });
      onToast(
        nextArchived
          ? tx(
              locale,
              `เก็บ "${course.code}" เข้าคลังประวัติแล้ว (ค้นหาและกู้คืนได้ตลอดผ่าน ⌘K)`,
              `Archived "${course.code}" to history (always searchable via ⌘K)`,
            )
          : tx(
              locale,
              `กู้คืน "${course.code}" กลับมาใช้งานแล้ว`,
              `Restored "${course.code}" to active workspace`,
            ),
        "info",
      );
      if (nextArchived && selectedFolderCode === course.code) {
        setSelectedFolderCode(null);
      }
      await onRefresh();
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "เปลี่ยนสถานะคลังประวัติไม่สำเร็จ",
        "error",
      );
    } finally {
      setBusyCourseCode(null);
    }
  };

  const handleArchiveTermBatch = async (term: string, archive: boolean) => {
    const confirmMsg = archive
      ? tx(
          locale,
          `เก็บทุกโฟลเดอร์ในช่วง "${term}" เข้าคลังประวัติหรือไม่?\nไฟล์ เอกสาร และประวัติทั้งหมดจะยังอยู่ครบและค้นหาได้ตลอดผ่าน ⌘K`,
          `Archive all folders in "${term}" to history?\nAll files and history remain safely searchable anytime via ⌘K.`,
        )
      : tx(
          locale,
          `กู้คืนทุกโฟลเดอร์ในช่วง "${term}" กลับมาใช้งานหรือไม่?`,
          `Restore all folders in "${term}" back to active workspace?`,
        );
    if (!window.confirm(confirmMsg)) return;
    setArchivingTerm(true);
    try {
      const res = await studyApi.archiveCoursesByTerm(term, archive);
      onToast(
        archive
          ? tx(
              locale,
              `เก็บ ${res.updated_count} โฟลเดอร์ของ "${term}" เข้าคลังประวัติเรียบร้อย`,
              `Archived ${res.updated_count} folders in "${term}"`,
            )
          : tx(
              locale,
              `กู้คืน ${res.updated_count} โฟลเดอร์ของ "${term}" เรียบร้อย`,
              `Restored ${res.updated_count} folders in "${term}"`,
            ),
        "success",
      );
      await onRefresh();
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "ดำเนินการไม่สำเร็จ",
        "error",
      );
    } finally {
      setArchivingTerm(false);
    }
  };

  const handleCopyGeminiPrompt = async (course: CourseListItem) => {
    try {
      await navigator.clipboard.writeText(buildGeminiOrganizePrompt(course));
      onToast(
        `คัดลอกคำสั่งจัดระเบียบ "${course.code}" แล้ว — วางใน Gemini MCP ได้เลย`,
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
      onToast(`ผูกโฟลเดอร์ Google Drive กับ "${course.code}" แล้ว`, "success");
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

  const handleQuickCreateFolder = async (payload: {
    code: string;
    name: string;
    term: string;
    spaceKind: SpaceKind;
  }) => {
    try {
      await studyApi.upsertCourse({
        code: payload.code,
        term: payload.term,
        space_kind: payload.spaceKind,
        name: payload.name,
      });
      onToast(
        tx(
          locale,
          `สร้างโฟลเดอร์ "${payload.name}" เรียบร้อย`,
          `Created "${payload.name}"`,
        ),
        "success",
      );
      await onRefresh();
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "สร้างโฟลเดอร์ไม่สำเร็จ",
        "error",
      );
      throw err;
    }
  };

  const handleSaveCourse = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!cCode.trim() || !cName.trim()) return;
    try {
      await studyApi.upsertCourse({
        code: cCode.trim(),
        term: cTerm.trim() || (cSpaceKind === "course" ? "2/2569" : "2027"),
        space_kind: cSpaceKind,
        group_name: cGroup.trim() || null,
        name: cName.trim(),
        instructor: cInstructor.trim() || null,
        room: cRoom.trim() || null,
        schedule_summary: cSchedule.trim() || null,
        drive_url: cDriveUrl.trim() || null,
      });
      setCourseModal(false);
      setCCode("");
      setCName("");
      setCGroup("");
      setCInstructor("");
      setCRoom("");
      setCSchedule("");
      setCDriveUrl("");
      onToast(
        tx(locale, "สร้างโฟลเดอร์พื้นที่ทำงานเรียบร้อย", "Workspace folder created"),
        "success",
      );
      await onRefresh();
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "บันทึกโฟลเดอร์ไม่สำเร็จ",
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

  const batchTargetTerm =
    termFilter !== "all"
      ? termFilter
      : availableTerms.length === 1
        ? availableTerms[0]?.[0]
        : null;

  return (
    <div className={activeCourse ? "space-y-2.5" : "space-y-5"}>
      {/* Focused Workspace Mode: slim 1-row switcher + full-height Folder/File Hub */}
      {activeCourse ? (
        <section className="space-y-2.5">
          {/* Ultra-slim Course / Space Switcher Strip */}
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedFolderCode(null)}
              className="mac-btn-glass inline-flex h-7.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[11.5px] font-semibold"
            >
              <RiArrowLeftLine className="h-3.5 w-3.5" />
              <span>{tx(locale, "คลังทั้งหมด", "All Folders")}</span>
            </button>
            <span
              className="mx-0.5 h-4 w-px shrink-0"
              style={{ background: "var(--border-outer)" }}
            />
            {switcherCourses.map((c) => {
              const count = (resourcesByCourse.get(c.code) ?? []).length;
              const isCurrent = c.code === activeCourse.code;
              const accent = courseAccentColor(c.code);
              return (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => {
                    if (!isCurrent) openFolder(c.code);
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
                  {c.pinned === 1 ? (
                    <RiPushpin2Fill
                      className="h-3 w-3 shrink-0"
                      style={{ color: "var(--warning)" }}
                    />
                  ) : (
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ background: accent }}
                    />
                  )}
                  <span>{c.code}</span>
                  {c.archived === 1 ? (
                    <span className="text-[9.5px] opacity-65">
                      ({tx(locale, "ประวัติ", "Arch")})
                    </span>
                  ) : null}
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
            {onOpenQuickSearch ? (
              <button
                type="button"
                onClick={onOpenQuickSearch}
                className="mac-btn-glass ml-auto inline-flex h-7.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium"
                title={tx(locale, "ค้นหาข้ามทุกโฟลเดอร์ (⌘K)", "Quick Search (⌘K)")}
              >
                <RiSearchLine className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">⌘K</span>
              </button>
            ) : null}
          </div>

          {/* Focused Course Hub Workspace */}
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
              onTogglePin={() => void handleTogglePin(activeCourse)}
              onToggleArchive={() => void handleToggleArchive(activeCourse)}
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
                  targetLabel: `${activeCourse.code}`,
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
                focusResourceSignal={focusResourceSignal}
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
          {/* === Scalable Future-Proof Folder Vault (Student Courses -> Graduation History -> Career Workspaces) === */}
          <section className="space-y-3">
            {/* Vault Top Header: Title + Lifecycle Tabs (Active / Archive History / All) + Quick Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  className="text-xs font-bold tracking-wider uppercase"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  {tx(
                    locale,
                    `คลังโฟลเดอร์ & พื้นที่ทำงาน (${allResources.length} ไฟล์)`,
                    `Folder & Workspace Vault (${allResources.length} files)`,
                  )}
                </h2>
                {geminiOrganizedCount > 0 ? (
                  <Chip variant="caption" color="blue">
                    {tx(
                      locale,
                      `Drive ${geminiOrganizedCount} ไฟล์`,
                      `${geminiOrganizedCount} Drive files`,
                    )}
                  </Chip>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {onOpenQuickSearch ? (
                  <button
                    type="button"
                    onClick={onOpenQuickSearch}
                    className="mac-btn-glass inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-xs font-medium"
                  >
                    <RiSearchLine className="h-3.5 w-3.5" />
                    <span>{tx(locale, "ค้นหาข้ามทุกโฟลเดอร์", "Search All")}</span>
                    <kbd
                      className="hidden rounded px-1 py-0.2 font-mono text-[10px] sm:inline"
                      style={{
                        background: "var(--bg-inset)",
                        color: "var(--text-tertiary)",
                      }}
                    >
                      ⌘K
                    </kbd>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    setCSpaceKind("course");
                    setCourseModal(true);
                  }}
                  className="mac-btn-primary inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-xs font-semibold"
                >
                  <HugeiconsIcon icon={PlusSignIcon} className="h-3.5 w-3.5" />
                  <span>{tx(locale, "สร้างโฟลเดอร์ / วิชา", "New Folder")}</span>
                </button>
              </div>
            </div>

            {/* Smart Filter Bar: Lifecycle Status + Term Filter + Space Kind + Search + Sort + 3D/List Toggle */}
            <div
              className="flex flex-col gap-2.5 rounded-2xl p-2.5 sm:p-3"
              style={{
                background: "var(--bg-card)",
                border: "1px solid var(--border-outer)",
              }}
            >
              {/* Row 1: Lifecycle Tabs (Active / Archive History / All) + Term Pills + Batch Archive Term */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {/* Active vs Archived History Segmented Switch */}
                  <div
                    className="inline-flex h-8 items-center rounded-xl p-0.5"
                    style={{
                      background: "var(--bg-inset)",
                      border: "1px solid var(--border-outer)",
                    }}
                    role="tablist"
                    aria-label={tx(locale, "สถานะคลังโฟลเดอร์", "Folder lifecycle")}
                  >
                    {(
                      [
                        {
                          id: "active",
                          label: tx(locale, "ใช้งานอยู่", "Active"),
                          count: activeCount,
                        },
                        {
                          id: "archived",
                          label: tx(locale, "ประวัติที่เก็บไว้", "Archive"),
                          count: archivedCount,
                        },
                        {
                          id: "all",
                          label: tx(locale, "ทั้งหมด", "All"),
                          count: allCourses.length,
                        },
                      ] as const
                    ).map((tab) => {
                      const active = lifecycleTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setLifecycleTab(tab.id)}
                          className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[9px] px-2.5 text-[11.5px] font-semibold transition-colors"
                          style={
                            active
                              ? {
                                  background: "var(--bg-elevated)",
                                  color: "var(--text-primary)",
                                  boxShadow: "0 1px 2px rgba(0,0,0,0.2)",
                                }
                              : { color: "var(--text-secondary)" }
                          }
                        >
                          <span>{tab.label}</span>
                          <span
                            className="rounded-full px-1.5 py-0.2 text-[10px] tabular-nums"
                            style={{
                              background: active
                                ? "var(--accent-soft)"
                                : "rgba(148,163,184,0.14)",
                              color: active
                                ? "var(--accent)"
                                : "var(--text-tertiary)",
                            }}
                          >
                            {tab.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Term / Period Pills */}
                  {availableTerms.length > 0 ? (
                    <div className="no-scrollbar flex items-center gap-1 overflow-x-auto">
                      <button
                        type="button"
                        onClick={() => setTermFilter("all")}
                        className={`feed-filter-pill shrink-0 ${
                          termFilter === "all" ? "active" : ""
                        }`}
                      >
                        {tx(locale, "ทุกเทอม/ช่วงเวลา", "All Periods")}
                      </button>
                      {availableTerms.map(([term, count]) => (
                        <button
                          key={term}
                          type="button"
                          onClick={() => setTermFilter(term)}
                          className={`feed-filter-pill inline-flex shrink-0 items-center gap-1 ${
                            termFilter === term ? "active" : ""
                          }`}
                        >
                          <span>{term}</span>
                          <span className="tabular-nums opacity-70">{count}</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>

                {/* 1-Click Archive / Restore Entire Term (smooth graduation & semester transition) */}
                {batchTargetTerm && lifecycleTab !== "all" ? (
                  <button
                    type="button"
                    disabled={archivingTerm}
                    onClick={() =>
                      void handleArchiveTermBatch(
                        batchTargetTerm,
                        lifecycleTab === "active",
                      )
                    }
                    className="mac-btn-glass inline-flex h-7.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-2.5 text-[11px] font-semibold"
                    style={{
                      color:
                        lifecycleTab === "active"
                          ? "var(--text-secondary)"
                          : "var(--success)",
                    }}
                    title={
                      lifecycleTab === "active"
                        ? tx(
                            locale,
                            "จบเทอมแล้ว? เก็บทั้งเทอมเข้าคลังประวัติ (ข้อมูลไม่หาย ค้นหาได้ตลอด)",
                            "Finished this term? Archive all folders in this period safely to history",
                          )
                        : tx(
                            locale,
                            "กู้คืนทั้งเทอมกลับมาใช้งาน",
                            "Restore all folders in this period",
                          )
                    }
                  >
                    {lifecycleTab === "active" ? (
                      <>
                        <RiArchiveDrawerLine className="h-3.5 w-3.5" />
                        <span>
                          {tx(
                            locale,
                            `เก็บ "${batchTargetTerm}" เข้าประวัติ`,
                            `Archive "${batchTargetTerm}"`,
                          )}
                        </span>
                      </>
                    ) : (
                      <>
                        <RiInboxUnarchiveLine className="h-3.5 w-3.5" />
                        <span>
                          {tx(
                            locale,
                            `กู้คืน "${batchTargetTerm}"`,
                            `Restore "${batchTargetTerm}"`,
                          )}
                        </span>
                      </>
                    )}
                  </button>
                ) : null}
              </div>

              {/* Row 2: Search Folders + Space Kind Filter + Sort + 3D/Compact List Toggle */}
              <div className="flex flex-wrap items-center gap-2">
                <div
                  className="flex h-8 min-w-[180px] flex-1 items-center gap-1.5 rounded-xl px-2.5 sm:max-w-xs"
                  style={{
                    background: "var(--bg-inset)",
                    border: "1px solid var(--border-outer)",
                  }}
                >
                  <RiSearchLine
                    className="h-3.5 w-3.5 shrink-0"
                    style={{ color: "var(--text-tertiary)" }}
                  />
                  <input
                    type="text"
                    value={vaultQuery}
                    onChange={(e) => setVaultQuery(e.target.value)}
                    placeholder={tx(
                      locale,
                      "กรองโฟลเดอร์ ชื่อวิชา กลุ่ม หรือผู้สอน…",
                      "Filter folders, courses, groups, or teams…",
                    )}
                    className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-[var(--text-tertiary)]"
                  />
                </div>

                {/* Space Kind Filter (appears when user has work/project/personal folders alongside courses) */}
                {availableSpaceKinds.length > 1 ? (
                  <div className="no-scrollbar flex items-center gap-1 overflow-x-auto">
                    <button
                      type="button"
                      onClick={() => setSpaceFilter("all")}
                      className={`feed-filter-pill shrink-0 ${
                        spaceFilter === "all" ? "active" : ""
                      }`}
                    >
                      {tx(locale, "ทุกประเภท", "All Types")}
                    </button>
                    {availableSpaceKinds.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSpaceFilter(opt.id)}
                        className={`feed-filter-pill inline-flex shrink-0 items-center gap-1 ${
                          spaceFilter === opt.id ? "active" : ""
                        }`}
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ background: opt.color }}
                        />
                        <span>{locale === "en" ? opt.en : opt.th}</span>
                      </button>
                    ))}
                  </div>
                ) : null}

                <div className="ml-auto flex items-center gap-1.5">
                  <select
                    value={sortBy}
                    onChange={(e) =>
                      setSortBy(
                        e.target.value as "pinned" | "code" | "files" | "updated",
                      )
                    }
                    aria-label={tx(locale, "เรียงลำดับโฟลเดอร์", "Sort folders")}
                    className="mac-input h-8 rounded-xl px-2.5 text-[11.5px] font-medium"
                  >
                    <option value="pinned">
                      {tx(locale, "เรียง: ปักหมุดก่อน", "Sort: Pinned first")}
                    </option>
                    <option value="code">
                      {tx(locale, "เรียง: รหัส A–Z", "Sort: Code A–Z")}
                    </option>
                    <option value="files">
                      {tx(locale, "เรียง: ไฟล์มากสุด", "Sort: Most files")}
                    </option>
                    <option value="updated">
                      {tx(locale, "เรียง: อัปเดตล่าสุด", "Sort: Recently updated")}
                    </option>
                  </select>

                  <div
                    className="inline-flex h-8 items-center rounded-xl p-0.5"
                    style={{
                      background: "var(--bg-inset)",
                      border: "1px solid var(--border-outer)",
                    }}
                    role="group"
                    aria-label={tx(locale, "รูปแบบการแสดงโฟลเดอร์", "Folder view mode")}
                  >
                    <button
                      type="button"
                      onClick={() => setShelfView("folders")}
                      className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[9px] px-2.5 text-[11.5px] font-semibold transition-colors"
                      style={
                        shelfView === "folders"
                          ? {
                              background: "var(--bg-card)",
                              color: "var(--text-primary)",
                              boxShadow: "0 1px 2px rgba(0,0,0,0.18)",
                            }
                          : { color: "var(--text-tertiary)" }
                      }
                    >
                      <RiLayoutGridLine className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">
                        {tx(locale, "โฟลเดอร์", "Folders")}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShelfView("list")}
                      className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[9px] px-2.5 text-[11.5px] font-semibold transition-colors"
                      style={
                        shelfView === "list"
                          ? {
                              background: "var(--bg-card)",
                              color: "var(--text-primary)",
                              boxShadow: "0 1px 2px rgba(0,0,0,0.18)",
                            }
                          : { color: "var(--text-tertiary)" }
                      }
                    >
                      <RiListCheck2 className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">
                        {tx(locale, "รายการ", "List")}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Folder Vault Body: Frosted Glass Pocket Folders OR High-Density Compact List View */}
            {filteredVaultCourses.length === 0 &&
            (lifecycleTab === "archived" ||
              shelfView === "list" ||
              deferredVaultQuery.trim().length > 0) ? (
              <div
                className="mac-card flex flex-col items-center justify-center gap-2.5 py-12 text-center"
                style={{ color: "var(--text-tertiary)" }}
              >
                {lifecycleTab === "archived" ? (
                  <>
                    <RiArchiveDrawerLine className="h-8 w-8 opacity-45" />
                    <div className="space-y-1">
                      <p className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                        {tx(locale, "ยังไม่มีประวัติที่เก็บเข้าคลัง", "No archived history yet")}
                      </p>
                      <p className="max-w-md text-xs">
                        {tx(
                          locale,
                          "เมื่อเรียนจบเทอมหรือจบการศึกษา กดไอคอน Archive บนโฟลเดอร์หรือปุ่มเก็บทั้งเทอม เพื่อย้ายมาเก็บเป็นประวัติที่ค้นหาได้ตลอดเวลา",
                          "When you finish a semester or graduate, archive folders here to keep all documents searchable forever without cluttering your active workspace.",
                        )}
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <RiFolderOpenLine className="h-8 w-8 opacity-45" />
                    <p className="text-xs">
                      {tx(
                        locale,
                        "ไม่พบโฟลเดอร์ที่ตรงกับตัวกรองปัจจุบัน",
                        "No folders match your current filters.",
                      )}
                    </p>
                  </>
                )}
              </div>
            ) : shelfView === "folders" ? (
              <LayoutGroup>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  <AnimatePresence mode="popLayout">
                    {filteredVaultCourses.map((c) => {
                      const courseRes = resourcesByCourse.get(c.code) ?? [];
                      return (
                        <CourseFolderCard
                          key={c.code}
                          code={c.code}
                          name={c.name}
                          term={c.term}
                          spaceKind={c.space_kind}
                          groupName={c.group_name}
                          pinned={c.pinned === 1}
                          archived={c.archived === 1}
                          color={courseAccentColor(c.code)}
                          resources={courseRes}
                          selected={false}
                          onSelect={() => openFolder(c.code)}
                          onTogglePin={() => void handleTogglePin(c)}
                          onToggleArchive={() => void handleToggleArchive(c)}
                        />
                      );
                    })}
                  </AnimatePresence>

                  {lifecycleTab !== "archived" ? (
                    <NewCollectionFolderCard
                      existingCodes={allCourses.map((c) => c.code)}
                      defaultTerm={
                        termFilter !== "all"
                          ? termFilter
                          : availableTerms[0]?.[0] ?? "2/2569"
                      }
                      defaultSpaceKind={
                        spaceFilter !== "all" ? spaceFilter : "course"
                      }
                      onQuickCreate={handleQuickCreateFolder}
                      onOpenAdvancedModal={(prefill) => {
                        setCSpaceKind(
                          spaceFilter !== "all" ? spaceFilter : "course",
                        );
                        setCCode(prefill.code);
                        setCName(prefill.name);
                        setCourseModal(true);
                      }}
                    />
                  ) : null}
                </div>
              </LayoutGroup>
            ) : (
              /* High-Density Scalable Compact List (built for 20–100+ courses & work folders) */
              <div
                id="coursesGrid"
                className="mac-card divide-y overflow-hidden"
                style={{ borderColor: "var(--border-outer)" }}
              >
                {filteredVaultCourses.map((c) => {
                  const color = courseAccentColor(c.code);
                  const courseRes = resourcesByCourse.get(c.code) ?? [];
                  const share = shareByCourse.get(c.code);
                  const isShared = Boolean(share?.enabled);
                  const isPinned = c.pinned === 1;
                  const isArchived = c.archived === 1;
                  const isBusy = busyCourseCode === c.code;

                  return (
                    <div
                      key={c.code}
                      className={`group flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-[var(--bg-card-hover)] ${
                        isArchived ? "opacity-75 hover:opacity-100" : ""
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => openFolder(c.code)}
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
                      >
                        <span
                          className="inline-flex h-7 min-w-[68px] shrink-0 items-center justify-center rounded-lg px-2 font-mono text-[11px] font-bold text-white"
                          style={{ background: color }}
                        >
                          {c.code}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {isPinned ? (
                              <RiPushpin2Fill
                                className="h-3.5 w-3.5 shrink-0"
                                style={{ color: "var(--warning)" }}
                              />
                            ) : null}
                            <span className="truncate text-[13px] font-semibold">
                              {c.name}
                            </span>
                            <span
                              className="rounded-md px-1.5 py-0.2 text-[10px] font-semibold"
                              style={{
                                background: `${spaceKindColor(c.space_kind)}20`,
                                color: spaceKindColor(c.space_kind),
                              }}
                            >
                              {spaceKindLabel(c.space_kind, locale)}
                            </span>
                            {isShared ? (
                              <span
                                className="inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.2 text-[10px] font-semibold"
                                style={{
                                  background: "var(--success-soft)",
                                  color: "var(--success)",
                                }}
                              >
                                <RiGlobalLine className="h-2.5 w-2.5" />
                                <span>{tx(locale, "แชร์อยู่", "Shared")}</span>
                              </span>
                            ) : null}
                          </div>
                          <div
                            className="mt-0.5 truncate text-[11px]"
                            style={{ color: "var(--text-tertiary)" }}
                          >
                            {c.term}
                            {c.group_name ? ` · ${c.group_name}` : ""}
                            {c.instructor ? ` · ${c.instructor}` : ""}
                            {c.schedule_summary ? ` · ${c.schedule_summary}` : ""}
                          </div>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openFolder(c.code)}
                          className="cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold tabular-nums transition-colors hover:opacity-85"
                          style={{
                            background: "var(--bg-inset)",
                            color: "var(--text-primary)",
                          }}
                        >
                          {courseRes.length} {tx(locale, "ไฟล์", "files")}
                        </button>
                        {c.open_tasks_count > 0 ? (
                          <button
                            type="button"
                            onClick={() => onFilterTasksByCourse(c.code)}
                            className="cursor-pointer rounded-lg px-2 py-1 text-[11px] font-semibold tabular-nums"
                            style={{
                              background: "var(--accent-soft)",
                              color: "var(--accent)",
                            }}
                          >
                            {tx(locale, `ค้าง ${c.open_tasks_count}`, `${c.open_tasks_count} open`)}
                          </button>
                        ) : null}
                        {!isArchived ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleTogglePin(c)}
                            className="mac-btn-glass flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg"
                            style={
                              isPinned ? { color: "var(--warning)" } : undefined
                            }
                            title={isPinned ? tx(locale, "เลิกปักหมุด", "Unpin") : tx(locale, "ปักหมุด", "Pin")}
                          >
                            {isPinned ? (
                              <RiPushpin2Fill className="h-3.5 w-3.5" />
                            ) : (
                              <RiPushpin2Line className="h-3.5 w-3.5" />
                            )}
                          </button>
                        ) : null}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleArchive(c)}
                          className="mac-btn-glass flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg"
                          style={
                            isArchived ? { color: "var(--success)" } : undefined
                          }
                          title={
                            isArchived
                              ? tx(locale, "กู้คืนกลับมาใช้งาน", "Restore")
                              : tx(locale, "เก็บเข้าคลังประวัติ", "Archive")
                          }
                        >
                          {isArchived ? (
                            <RiInboxUnarchiveLine className="h-3.5 w-3.5" />
                          ) : (
                            <RiArchiveDrawerLine className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShareCourseCode(c.code)}
                          className="mac-btn-glass flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg"
                          title={tx(locale, "แชร์สาธารณะ", "Share publicly")}
                        >
                          <RiShareForwardLine className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyGeminiPrompt(c)}
                          className="mac-btn-glass hidden h-7 w-7 cursor-pointer items-center justify-center rounded-lg sm:flex"
                          title={tx(locale, "คัดลอกคำสั่ง Gemini จัดระเบียบ", "Copy Gemini organize prompt")}
                        >
                          <RiSparkling2Line className="h-3.5 w-3.5 text-sky-400" />
                        </button>
                        <button
                          type="button"
                          aria-label={`ลบ ${c.code}`}
                          onClick={async () => {
                            if (
                              !window.confirm(
                                tx(
                                  locale,
                                  `ลบ "${c.code}" ถาวรหรือไม่? (ถ้าอยากเก็บไว้เป็นประวัติแนะนำใช้ปุ่ม Archive แทน)`,
                                  `Permanently delete "${c.code}"? (Use Archive instead if you want to keep its history.)`,
                                ),
                              )
                            ) {
                              return;
                            }
                            await studyApi.deleteCourse(c.code);
                            onToast(`ลบ "${c.code}" แล้ว`, "info");
                            await onRefresh();
                          }}
                          className="mac-btn-glass flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg"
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
              </div>
            )}
          </section>

          {/* Projects Section */}
          <section>
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <h2
                className="text-xs font-bold tracking-wider uppercase"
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

            <div id="projectsGrid" className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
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
                className="mb-2.5 text-xs font-bold tracking-wider uppercase"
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

      {/* Create New Space / Course Folder Modal (Supports Courses + Work / Project / Personal Life) */}
      {courseModal ? (
        <div
          className="mac-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCourseModal(false);
          }}
        >
          <div className="glass-dialog-panel w-full max-w-md p-5 md:p-6">
            <h3 className="text-base font-bold">
              {tx(locale, "สร้างโฟลเดอร์ / พื้นที่ทำงานใหม่", "Create New Space / Folder")}
            </h3>
            <p
              className="mt-0.5 text-xs"
              style={{ color: "var(--text-secondary)" }}
            >
              {tx(
                locale,
                "รองรับทั้งวิชาเรียนมหาวิทยาลัย งานบริษัท โปรเจกต์ และคลังความรู้ส่วนตัว",
                "Works for university courses, career/work spaces, projects, or personal knowledge vaults.",
              )}
            </p>
            <form onSubmit={handleSaveCourse} className="mt-4 space-y-3">
              {/* Space Type Selector */}
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {SPACE_KIND_OPTIONS.map((opt) => {
                  const active = cSpaceKind === opt.id;
                  const Icon =
                    opt.id === "work"
                      ? RiBriefcase4Line
                      : opt.id === "project"
                        ? RiRocket2Line
                        : opt.id === "personal"
                          ? RiUserSmileLine
                          : RiBookOpenLine;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setCSpaceKind(opt.id);
                        if (opt.id !== "course" && cTerm === "2/2569") {
                          setCTerm("2027");
                        } else if (opt.id === "course" && cTerm === "2027") {
                          setCTerm("2/2569");
                        }
                      }}
                      className="flex cursor-pointer items-center justify-center gap-1 rounded-xl px-2 py-2 text-[11px] font-semibold transition-colors"
                      style={
                        active
                          ? {
                              background: `${opt.color}24`,
                              color: opt.color,
                              border: `1px solid ${opt.color}`,
                            }
                          : {
                              background: "var(--bg-inset)",
                              color: "var(--text-secondary)",
                              border: "1px solid var(--border-outer)",
                            }
                      }
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span>{locale === "en" ? opt.en : opt.th}</span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <input
                  required
                  value={cCode}
                  onChange={(e) => setCCode(e.target.value)}
                  placeholder={
                    cSpaceKind === "course"
                      ? "รหัสวิชา (เช่น 261499)"
                      : cSpaceKind === "work"
                        ? "รหัสงาน (เช่น ENG-CORE)"
                        : "รหัสสั้น (เช่น RUST-LAB)"
                  }
                  className="mac-input px-3 py-2 text-sm"
                />
                <input
                  required
                  value={cTerm}
                  onChange={(e) => setCTerm(e.target.value)}
                  placeholder={
                    cSpaceKind === "course"
                      ? "เทอม (เช่น 2/2569)"
                      : "ช่วงเวลา / ปี (เช่น 2027 · Q1)"
                  }
                  className="mac-input px-3 py-2 text-sm"
                />
              </div>
              <input
                required
                value={cName}
                onChange={(e) => setCName(e.target.value)}
                placeholder={
                  cSpaceKind === "course"
                    ? "ชื่อรายวิชา"
                    : cSpaceKind === "work"
                      ? "ชื่องาน / แผนก / บริษัท"
                      : "ชื่อโฟลเดอร์ / โปรเจกต์"
                }
                className="mac-input w-full px-3 py-2 text-sm"
              />
              <input
                value={cGroup}
                onChange={(e) => setCGroup(e.target.value)}
                placeholder={
                  cSpaceKind === "course"
                    ? "กลุ่ม/ชั้นปี เช่น ปี 3, วิชาแกน (ไม่บังคับ)"
                    : "กลุ่ม/แผนก เช่น Backend Team, งานประจำ (ไม่บังคับ)"
                }
                className="mac-input w-full px-3 py-2 text-sm"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  value={cInstructor}
                  onChange={(e) => setCInstructor(e.target.value)}
                  placeholder={
                    cSpaceKind === "course"
                      ? "อาจารย์ผู้สอน"
                      : "หัวหน้าทีม / เจ้าของงาน"
                  }
                  className="mac-input px-3 py-2 text-sm"
                />
                <input
                  value={cRoom}
                  onChange={(e) => setCRoom(e.target.value)}
                  placeholder={
                    cSpaceKind === "course"
                      ? "ห้องเรียน"
                      : "ทีม / แพลตฟอร์ม"
                  }
                  className="mac-input px-3 py-2 text-sm"
                />
              </div>
              <input
                value={cSchedule}
                onChange={(e) => setCSchedule(e.target.value)}
                placeholder={
                  cSpaceKind === "course"
                    ? "สรุปเวลาเรียน (เช่น Mon & Thu 09:30–11:00)"
                    : "จังหวะประชุม / รอบสปรินต์ (ไม่บังคับ)"
                }
                className="mac-input w-full px-3 py-2 text-sm"
              />
              <input
                type="url"
                value={cDriveUrl}
                onChange={(e) => setCDriveUrl(e.target.value)}
                placeholder="ลิงก์โฟลเดอร์ Google Drive (ไม่บังคับ)"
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
                  {tx(locale, "สร้างโฟลเดอร์", "Create Folder")}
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
