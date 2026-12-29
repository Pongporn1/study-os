import { HugeiconsIcon } from "@hugeicons/react";
import { Delete02Icon, PlusSignIcon } from "@hugeicons/core-free-icons";
import {
  RiCalendarLine,
  RiCheckLine,
  RiExternalLinkLine,
  RiFileCopyLine,
  RiFilePdf2Line,
  RiFilePpt2Line,
  RiFileTextLine,
  RiFilmLine,
  RiFolder3Line,
  RiFolderOpenLine,
  RiLinksLine,
  RiSparkling2Line,
  RiTaskLine,
} from "@remixicon/react";
import { useMemo, useState } from "react";

import { AttachmentCard } from "@/components/AttachmentCard";
import { CourseFolderCard } from "@/components/CourseFolderCard";
import { Chip } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { ButtonGroup, ButtonGroupItem } from "@/components/base/buttons/button-group";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { SearchField } from "@/components/base/search-field/search-field";
import { studyApi } from "@/lib/api";
import {
  courseAccentColor,
  formatThaiDateShort,
  isSafeExternalUrl,
  sessionStatusLabel,
  taskTypeLabel,
} from "@/lib/format";
import type {
  CourseListItem,
  CoursesResponse,
  ProjectStatus,
  ResourceCategory,
  ResourceKind,
  ResourceRow,
} from "@/lib/types";

const RESOURCE_KINDS: Array<{ id: ResourceKind; label: string }> = [
  { id: "handout", label: "Handout / Slides (ชีทประกอบ, สไลด์, PDF)" },
  { id: "syllabus", label: "Syllabus / LMS (ประมวลรายวิชา)" },
  { id: "drive_folder", label: "Google Drive Folder" },
  { id: "repo", label: "Repository (GitHub)" },
  { id: "mine_note", label: "MINE Book / โน้ตในเครื่อง" },
];

const CATEGORY_META: Record<
  ResourceCategory,
  { label: string; order: number; badgeColor: string }
> = {
  syllabus: { label: "ประมวลรายวิชา & LMS", order: 1, badgeColor: "#8b5cf6" },
  lecture_slides: { label: "สไลด์เลกเชอร์", order: 2, badgeColor: "#3b82f6" },
  handout: { label: "ชีทประกอบ / Handouts", order: 3, badgeColor: "#0ea5e9" },
  homework: { label: "การบ้าน / งานส่ง / Lab", order: 4, badgeColor: "#f59e0b" },
  exam_prep: { label: "เตรียมสอบ / ข้อสอบ", order: 5, badgeColor: "#ef4444" },
  recording: { label: "วิดีโอบันทึกการสอน", order: 6, badgeColor: "#ec4899" },
  notes: { label: "โน้ตสรุป / MINE Book", order: 7, badgeColor: "#10b981" },
  folder: { label: "โฟลเดอร์ Google Drive หลัก", order: 8, badgeColor: "#22c55e" },
  project: { label: "โปรเจกต์ / Repo", order: 9, badgeColor: "#6366f1" },
  other: { label: "เอกสารอื่นๆ", order: 10, badgeColor: "#64748b" },
};

function parseTags(raw?: string): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

function formatBytes(bytes?: number | null): string | null {
  if (!bytes || bytes <= 0) return null;
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${bytes} B`;
}

function resolveCategory(r: ResourceRow): ResourceCategory {
  if (r.category && r.category in CATEGORY_META) return r.category;
  const lower = r.title.toLowerCase();
  if (r.kind === "drive_folder") return "folder";
  if (r.kind === "syllabus") return "syllabus";
  if (r.kind === "mine_note") return "notes";
  if (r.kind === "repo") return "project";
  if (/\.(mp4|mov|mkv|webm)$/i.test(lower) || lower.includes("วิดีโอ")) {
    return "recording";
  }
  if (/\.(pptx|ppt)$/i.test(lower) || lower.includes("lecture")) {
    return "lecture_slides";
  }
  if (lower.includes("assignment") || lower.includes("ส่งงาน")) {
    return "homework";
  }
  return "handout";
}

function FileGlyph({ resource }: { resource: ResourceRow }) {
  const lower = resource.title.toLowerCase();
  const mime = (resource.mime_type ?? "").toLowerCase();
  if (mime.startsWith("video/") || /\.(mp4|mov|mkv|webm)$/i.test(lower)) {
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pink-500/15 text-pink-400">
        <RiFilmLine className="h-4.5 w-4.5" />
      </span>
    );
  }
  if (
    mime.includes("presentation") ||
    /\.(pptx|ppt)$/i.test(lower)
  ) {
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-500/15 text-orange-400">
        <RiFilePpt2Line className="h-4.5 w-4.5" />
      </span>
    );
  }
  if (mime.includes("pdf") || lower.endsWith(".pdf")) {
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-400">
        <RiFilePdf2Line className="h-4.5 w-4.5" />
      </span>
    );
  }
  if (resource.kind === "drive_folder") {
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
        <RiFolder3Line className="h-4.5 w-4.5" />
      </span>
    );
  }
  if (resource.kind === "syllabus" && resource.url.includes("instructure")) {
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400">
        <RiLinksLine className="h-4.5 w-4.5" />
      </span>
    );
  }
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
      <RiFileTextLine className="h-4.5 w-4.5" />
    </span>
  );
}

function buildGeminiOrganizePrompt(course: CourseListItem): string {
  const driveHint = course.drive_url
    ? `โฟลเดอร์ Google Drive: ${course.drive_url}`
    : `ค้นหาโฟลเดอร์รายวิชา "${course.code} ${course.name}" ใน Google Drive ของฉัน`;
  return `ช่วยตรวจสอบไฟล์ทั้งหมดใน ${driveHint} สำหรับวิชา ${course.code} (${course.name}) แล้วเรียก MCP tool manage_resources ด้วย action="bulk_organize", course_code="${course.code}", organized_by="gemini_mcp", replace_drive_catalog=true เพื่อจัดหมวดหมู่ (syllabus / lecture_slides / handout / homework / exam_prep / recording / notes), ใส่ subfolder, เขียน summary สั้นๆ ภาษาไทย, ใส่ tags (เช่น Midterm/Final/Week) พร้อม drive_file_id และลิงก์เปิดไฟล์ให้ครบทุกไฟล์`;
}

interface CoursesTabProps {
  data: CoursesResponse | null;
  onFilterTasksByCourse: (code: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, status?: "success" | "error" | "info") => void;
}

export function CoursesTab({
  data,
  onFilterTasksByCourse,
  onRefresh,
  onToast,
}: CoursesTabProps) {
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

  // Course Drive Knowledge Hub drawer state
  const [selectedFolderCode, setSelectedFolderCode] = useState<string | null>(
    null,
  );
  const [drawerView, setDrawerView] = useState<"files" | "sessions" | "tasks">(
    "files",
  );
  const [fileSearch, setFileSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<
    "all" | ResourceCategory
  >("all");
  const [driveLinkInput, setDriveLinkInput] = useState("");
  const [linkingDrive, setLinkingDrive] = useState(false);
  const [showLinkDriveInput, setShowLinkDriveInput] = useState(false);
  const [togglingTaskId, setTogglingTaskId] = useState<string | null>(null);

  const allResources = data?.resources ?? [];
  const allSessions = data?.sessions ?? [];
  const allTasks = data?.tasks ?? [];

  const activeCourse = useMemo(
    () => data?.courses.find((c) => c.code === selectedFolderCode) ?? null,
    [data, selectedFolderCode],
  );

  const activeCourseResources = useMemo(() => {
    if (!activeCourse) return [];
    return allResources.filter((r) => r.course_code === activeCourse.code);
  }, [allResources, activeCourse]);

  const activeCourseSessions = useMemo(() => {
    if (!activeCourse) return [];
    return allSessions.filter((s) => s.course_code === activeCourse.code);
  }, [allSessions, activeCourse]);

  const activeCourseTasks = useMemo(() => {
    if (!activeCourse) return [];
    return allTasks.filter((t) => t.course_code === activeCourse.code);
  }, [allTasks, activeCourse]);

  const availableCategories = useMemo(() => {
    const counts = new Map<ResourceCategory, number>();
    for (const r of activeCourseResources) {
      const cat = resolveCategory(r);
      counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort(
      (a, b) => CATEGORY_META[a[0]].order - CATEGORY_META[b[0]].order,
    );
  }, [activeCourseResources]);

  const groupedFilteredResources = useMemo(() => {
    const q = fileSearch.trim().toLowerCase();
    const filtered = activeCourseResources.filter((r) => {
      const cat = resolveCategory(r);
      if (categoryFilter !== "all" && cat !== categoryFilter) return false;
      if (!q) return true;
      const tags = parseTags(r.tags_json).join(" ").toLowerCase();
      return (
        r.title.toLowerCase().includes(q) ||
        (r.summary ?? "").toLowerCase().includes(q) ||
        (r.subfolder ?? "").toLowerCase().includes(q) ||
        tags.includes(q)
      );
    });

    const map = new Map<ResourceCategory, ResourceRow[]>();
    for (const r of filtered) {
      const cat = resolveCategory(r);
      const list = map.get(cat) ?? [];
      list.push(r);
      map.set(cat, list);
    }
    return Array.from(map.entries()).sort(
      (a, b) => CATEGORY_META[a[0]].order - CATEGORY_META[b[0]].order,
    );
  }, [activeCourseResources, fileSearch, categoryFilter]);

  if (!data) {
    return <div className="mac-card h-48 animate-pulse p-6" />;
  }

  const termLabel = data.courses[0]?.term ?? "2/2569";
  const generalResources = allResources.filter(
    (r) => !r.course_code && !r.project_id,
  );
  const geminiOrganizedCount = allResources.filter(
    (r) => r.organized_by === "gemini_mcp" || r.drive_file_id,
  ).length;

  const openFolder = (code: string) => {
    if (selectedFolderCode === code) {
      setSelectedFolderCode(null);
      return;
    }
    setSelectedFolderCode(code);
    setDrawerView("files");
    setFileSearch("");
    setCategoryFilter("all");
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
      // Extract Drive folder ID and register in drive_watched_folders too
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

  return (
    <div className="space-y-6">
      {/* Animated 3D Course Folders Shelf (Google Drive Database Hub) */}
      {data.courses.length > 0 ? (
        <div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                className="text-sm font-semibold tracking-wider uppercase"
                style={{ color: "var(--text-tertiary)" }}
              >
                คลังเอกสารรายวิชา · Google Drive ({allResources.length} ไฟล์)
              </h2>
              {geminiOrganizedCount > 0 ? (
                <Chip variant="caption" color="blue">
                  ซิงก์จาก Drive {geminiOrganizedCount} ไฟล์
                </Chip>
              ) : null}
            </div>
            {selectedFolderCode ? (
              <button
                type="button"
                onClick={() => setSelectedFolderCode(null)}
                className="mac-btn-glass px-2.5 py-1 text-[11px] font-medium"
              >
                ปิดโฟลเดอร์
              </button>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {data.courses.map((c) => {
              const courseRes = allResources.filter(
                (r) => r.course_code === c.code,
              );
              const isSelected = selectedFolderCode === c.code;
              return (
                <CourseFolderCard
                  key={c.code}
                  code={c.code}
                  name={c.name}
                  color={courseAccentColor(c.code)}
                  resources={courseRes}
                  selected={isSelected}
                  onSelect={() => openFolder(c.code)}
                />
              );
            })}
          </div>

          {/* Opened Course Drive Knowledge Hub */}
          {activeCourse ? (
            <div
              className="mac-card mt-3.5 space-y-4 p-4 md:p-5"
              style={{ borderColor: courseAccentColor(activeCourse.code) }}
            >
              {/* Course Header & Actions */}
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="rounded-full px-2.5 py-0.5 text-xs font-bold text-white"
                      style={{
                        background: courseAccentColor(activeCourse.code),
                      }}
                    >
                      {activeCourse.code}
                    </span>
                    <h3 className="text-base font-bold tracking-tight">
                      {activeCourse.name}
                    </h3>
                    <Chip variant="caption" color="gray">
                      {activeCourse.term}
                    </Chip>
                  </div>
                  <div
                    className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {activeCourse.instructor ? (
                      <span>{activeCourse.instructor}</span>
                    ) : null}
                    {activeCourse.room ? (
                      <span>· ห้อง {activeCourse.room}</span>
                    ) : null}
                    {activeCourse.schedule_summary ? (
                      <span>· {activeCourse.schedule_summary}</span>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {isSafeExternalUrl(activeCourse.drive_url) ? (
                    <a
                      href={activeCourse.drive_url!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mac-btn-glass flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold"
                    >
                      <RiFolderOpenLine className="h-3.5 w-3.5 text-emerald-400" />
                      <span>เปิด Google Drive</span>
                      <RiExternalLinkLine className="h-3 w-3 opacity-70" />
                    </a>
                  ) : (
                    <Button
                      variant="secondary"
                      size="xs"
                      leadingIcon={RiFolder3Line}
                      onClick={() => setShowLinkDriveInput((v) => !v)}
                    >
                      ผูกโฟลเดอร์ Drive
                    </Button>
                  )}

                  {isSafeExternalUrl(activeCourse.lms_url) ? (
                    <a
                      href={activeCourse.lms_url!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mac-btn-glass flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold"
                    >
                      <RiLinksLine className="h-3.5 w-3.5 text-indigo-400" />
                      <span>LMS</span>
                    </a>
                  ) : null}

                  <Button
                    variant="secondary"
                    size="xs"
                    leadingIcon={RiSparkling2Line}
                    onClick={() => void handleCopyGeminiPrompt(activeCourse)}
                    title="คัดลอกคำสั่งให้ Gemini AI ที่ต่อ MCP จัดระเบียบไฟล์จาก Google Drive วิชานี้อัตโนมัติ"
                  >
                    ให้ Gemini MCP จัดระเบียบ
                  </Button>

                  <Button
                    variant="primary"
                    size="xs"
                    leadingIcon={RiCheckLine}
                    onClick={() => {
                      setRTitle("");
                      setRUrl("");
                      setRSummary("");
                      setRKind("handout");
                      setResourceModal({
                        courseCode: activeCourse.code,
                        targetLabel: `วิชา ${activeCourse.code}`,
                      });
                    }}
                  >
                    + แนบเอกสาร
                  </Button>
                </div>
              </div>

              {/* Optional inline Drive Folder Linker (e.g. for 261441) */}
              {showLinkDriveInput ? (
                <div
                  className="flex flex-wrap items-center gap-2 rounded-2xl p-3"
                  style={{
                    background: "var(--bg-inset)",
                    border: "1px solid var(--border-subtle)",
                  }}
                >
                  <input
                    type="url"
                    value={driveLinkInput}
                    onChange={(e) => setDriveLinkInput(e.target.value)}
                    placeholder="วางลิงก์โฟลเดอร์ Google Drive ของวิชานี้ (https://drive.google.com/drive/folders/...)"
                    className="glass-input min-w-[240px] flex-1 px-3 py-1.5 text-xs"
                  />
                  <Button
                    variant="primary"
                    size="xs"
                    loading={linkingDrive}
                    onClick={() => void handleLinkCourseDrive(activeCourse)}
                  >
                    บันทึกโฟลเดอร์ Drive
                  </Button>
                </div>
              ) : null}

              {/* Sub-View Switcher: Files / Sessions / Tasks */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-t pt-3" style={{ borderColor: "var(--border-outer)" }}>
                <ButtonGroup size="small" aria-label="มุมมองข้อมูลรายวิชา">
                  <ButtonGroupItem
                    selected={drawerView === "files"}
                    onClick={() => setDrawerView("files")}
                  >
                    <RiFolderOpenLine className="h-3.5 w-3.5" />
                    <span>ไฟล์จาก Drive ({activeCourseResources.length})</span>
                  </ButtonGroupItem>
                  <ButtonGroupItem
                    selected={drawerView === "sessions"}
                    onClick={() => setDrawerView("sessions")}
                  >
                    <RiCalendarLine className="h-3.5 w-3.5" />
                    <span>คาบเรียน ({activeCourseSessions.length})</span>
                  </ButtonGroupItem>
                  <ButtonGroupItem
                    selected={drawerView === "tasks"}
                    onClick={() => setDrawerView("tasks")}
                  >
                    <RiTaskLine className="h-3.5 w-3.5" />
                    <span>งาน & สอบ ({activeCourseTasks.length})</span>
                  </ButtonGroupItem>
                </ButtonGroup>

                {drawerView === "files" ? (
                  <div className="w-full sm:w-64">
                    <SearchField
                      aria-label="ค้นหาไฟล์ในวิชานี้"
                      placeholder="ค้นหาชื่อไฟล์ สรุป หรือแท็ก…"
                      value={fileSearch}
                      onChange={setFileSearch}
                      size="small"
                    />
                  </div>
                ) : null}
              </div>

              {/* VIEW 1: Real Organized Google Drive Files */}
              {drawerView === "files" ? (
                <div className="space-y-4">
                  {/* Category Filter Pills */}
                  {availableCategories.length > 1 ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setCategoryFilter("all")}
                        className={`feed-filter-pill ${
                          categoryFilter === "all" ? "active" : ""
                        }`}
                      >
                        ทั้งหมด ({activeCourseResources.length})
                      </button>
                      {availableCategories.map(([cat, count]) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setCategoryFilter(cat)}
                          className={`feed-filter-pill flex items-center gap-1.5 ${
                            categoryFilter === cat ? "active" : ""
                          }`}
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ background: CATEGORY_META[cat].badgeColor }}
                          />
                          <span>
                            {CATEGORY_META[cat].label} ({count})
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {groupedFilteredResources.length === 0 ? (
                    <div
                      className="rounded-2xl py-6 text-center text-xs"
                      style={{
                        background: "var(--bg-inset)",
                        color: "var(--text-tertiary)",
                      }}
                    >
                      ไม่พบไฟล์ที่ตรงกับเงื่อนไข — กด “ให้ Gemini MCP จัดระเบียบ” เพื่อดึงและจัดหมวดไฟล์จาก Google Drive
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {groupedFilteredResources.map(([cat, items]) => (
                        <div key={cat} className="space-y-2">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ background: CATEGORY_META[cat].badgeColor }}
                            />
                            <span className="text-xs font-bold">
                              {CATEGORY_META[cat].label}
                            </span>
                            <span
                              className="text-[11px] tabular-nums"
                              style={{ color: "var(--text-tertiary)" }}
                            >
                              ({items.length})
                            </span>
                          </div>

                          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                            {items.map((r) => {
                              const tags = parseTags(r.tags_json);
                              const sizeStr = formatBytes(r.file_size);
                              const modDate = r.modified_at
                                ? r.modified_at.slice(0, 10)
                                : null;
                              const safeUrl = isSafeExternalUrl(r.url);
                              return (
                                <div
                                  key={r.id}
                                  className="group flex items-start gap-3 rounded-2xl p-3 transition-colors hover:bg-[var(--bg-card-hover)]"
                                  style={{
                                    background: "var(--bg-inset)",
                                    border: "1px solid var(--border-outer)",
                                  }}
                                >
                                  <FileGlyph resource={r} />

                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-start justify-between gap-2">
                                      {safeUrl ? (
                                        <a
                                          href={r.url}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="text-[13px] leading-snug font-semibold break-words hover:underline"
                                        >
                                          {r.title}
                                        </a>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            try {
                                              await navigator.clipboard.writeText(
                                                r.url,
                                              );
                                              onToast(
                                                `คัดลอกพาธ "${r.url}" แล้ว`,
                                                "success",
                                              );
                                            } catch {
                                              onToast(`พาธ: ${r.url}`, "info");
                                            }
                                          }}
                                          className="flex items-center gap-1 text-left text-[13px] leading-snug font-semibold break-words hover:underline"
                                        >
                                          <span>{r.title}</span>
                                          <RiFileCopyLine className="h-3 w-3 shrink-0 opacity-60" />
                                        </button>
                                      )}

                                      <div className="flex shrink-0 items-center gap-1">
                                        {safeUrl ? (
                                          <a
                                            href={r.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            aria-label={`เปิด ${r.title}`}
                                            className="rounded-lg p-1 opacity-60 transition-opacity hover:opacity-100"
                                          >
                                            <RiExternalLinkLine className="h-3.5 w-3.5" />
                                          </a>
                                        ) : null}
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void handleDeleteResource(r.id, r.title)
                                          }
                                          aria-label={`ลบ ${r.title}`}
                                          className="rounded-lg p-1 opacity-0 transition-opacity group-hover:opacity-75 hover:!opacity-100"
                                          style={{ color: "var(--danger)" }}
                                        >
                                          <HugeiconsIcon
                                            icon={Delete02Icon}
                                            className="h-3.5 w-3.5"
                                          />
                                        </button>
                                      </div>
                                    </div>

                                    {r.summary ? (
                                      <p
                                        className="mt-1 text-[11.5px] leading-relaxed"
                                        style={{ color: "var(--text-secondary)" }}
                                      >
                                        {r.summary}
                                      </p>
                                    ) : null}

                                    <div
                                      className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10.5px]"
                                      style={{ color: "var(--text-tertiary)" }}
                                    >
                                      {r.subfolder ? (
                                        <span
                                          className="rounded-md px-1.5 py-0.5 font-medium"
                                          style={{ background: "var(--bg-card)" }}
                                        >
                                          📁 {r.subfolder}
                                        </span>
                                      ) : null}
                                      {sizeStr ? (
                                        <span className="tabular-nums">
                                          {sizeStr}
                                        </span>
                                      ) : null}
                                      {modDate ? (
                                        <span className="tabular-nums">
                                          · อัปเดต {formatThaiDateShort(modDate)}
                                        </span>
                                      ) : null}
                                      {r.organized_by === "gemini_mcp" ? (
                                        <span
                                          className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-semibold"
                                          style={{
                                            background: "var(--accent-soft)",
                                            color: "var(--accent)",
                                          }}
                                        >
                                          <RiSparkling2Line className="h-2.5 w-2.5" />
                                          <span>Gemini AI</span>
                                        </span>
                                      ) : null}
                                      {tags.map((tag) => (
                                        <span
                                          key={tag}
                                          className="rounded-md px-1.5 py-0.5 font-medium"
                                          style={{
                                            background: "var(--bg-card)",
                                            color: "var(--text-secondary)",
                                          }}
                                        >
                                          #{tag}
                                        </span>
                                      ))}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}

              {/* VIEW 2: All Real Sessions of this Course */}
              {drawerView === "sessions" ? (
                <div className="max-h-[420px] space-y-1.5 overflow-y-auto pr-1">
                  {activeCourseSessions.length === 0 ? (
                    <div
                      className="rounded-2xl py-6 text-center text-xs"
                      style={{
                        background: "var(--bg-inset)",
                        color: "var(--text-tertiary)",
                      }}
                    >
                      ยังไม่มีตารางคาบเรียนของวิชานี้ในฐานข้อมูล
                    </div>
                  ) : (
                    activeCourseSessions.map((s) => (
                      <div
                        key={s.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2.5"
                        style={{
                          background: "var(--bg-inset)",
                          border: "1px solid var(--border-outer)",
                        }}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-semibold tabular-nums">
                              {formatThaiDateShort(s.date)}
                            </span>
                            {s.start_time ? (
                              <span
                                className="font-mono text-[11px] tabular-nums"
                                style={{ color: "var(--text-tertiary)" }}
                              >
                                {s.start_time}
                                {s.end_time ? `–${s.end_time}` : ""}
                              </span>
                            ) : null}
                            <Chip
                              variant="caption"
                              color={
                                s.status === "exam"
                                  ? "rose"
                                  : s.status === "no_class"
                                    ? "gray"
                                    : s.status === "self_study"
                                      ? "yellow"
                                      : "blue"
                              }
                            >
                              {sessionStatusLabel(s.status)}
                            </Chip>
                          </div>
                          <div className="mt-0.5 text-xs font-semibold">
                            {s.title}
                          </div>
                          {s.override_note || s.readings ? (
                            <div
                              className="mt-0.5 text-[11px]"
                              style={{ color: "var(--text-secondary)" }}
                            >
                              {s.override_note ?? s.readings}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : null}

              {/* VIEW 3: All Real Tasks & Exams of this Course */}
              {drawerView === "tasks" ? (
                <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
                  {activeCourseTasks.length === 0 ? (
                    <div
                      className="rounded-2xl py-6 text-center text-xs"
                      style={{
                        background: "var(--bg-inset)",
                        color: "var(--text-tertiary)",
                      }}
                    >
                      ไม่มีงานหรือตารางสอบค้างในวิชานี้
                    </div>
                  ) : (
                    activeCourseTasks.map((t) => {
                      const isDone = t.status === "done";
                      return (
                        <div
                          key={t.id}
                          className="flex items-start justify-between gap-3 rounded-xl px-3 py-2.5"
                          style={{
                            background: "var(--bg-inset)",
                            border: "1px solid var(--border-outer)",
                          }}
                        >
                          <div className="flex min-w-0 flex-1 items-start gap-2.5">
                            <div className="pt-0.5">
                              <Checkbox
                                size="sm"
                                isSelected={isDone}
                                isDisabled={togglingTaskId === t.id}
                                onChange={() => void handleToggleCourseTask(t.id)}
                                aria-label={`สลับสถานะ ${t.title}`}
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div
                                className={`text-xs font-semibold ${
                                  isDone ? "line-through opacity-60" : ""
                                }`}
                              >
                                {t.title}
                              </div>
                              <div
                                className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]"
                                style={{ color: "var(--text-secondary)" }}
                              >
                                <span>{taskTypeLabel(t.type)}</span>
                                {t.weight_pct !== null ? (
                                  <span className="font-semibold tabular-nums">
                                    · {t.weight_pct}%
                                  </span>
                                ) : null}
                                {t.due_at ? (
                                  <span className="font-mono tabular-nums">
                                    · ส่ง {formatThaiDateShort(t.due_at.slice(0, 10))}{" "}
                                    {t.due_at.slice(11, 16)}
                                  </span>
                                ) : null}
                              </div>
                              {t.notes ? (
                                <div
                                  className="mt-0.5 text-[11px]"
                                  style={{ color: "var(--text-tertiary)" }}
                                >
                                  {t.notes}
                                </div>
                              ) : null}
                            </div>
                          </div>
                          <Chip
                            variant="caption"
                            color={
                              isDone
                                ? "lime"
                                : t.is_overdue
                                  ? "rose"
                                  : t.type === "exam"
                                    ? "orange"
                                    : "gray"
                            }
                          >
                            {isDone
                              ? "เสร็จแล้ว"
                              : t.is_overdue
                                ? "เกินกำหนด"
                                : t.days_remaining !== null
                                  ? `อีก ${t.days_remaining} วัน`
                                  : "เปิดอยู่"}
                          </Chip>
                        </div>
                      );
                    })
                  )}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Courses Summary Grid */}
      <div>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2
            className="text-sm font-semibold tracking-wider uppercase"
            style={{ color: "var(--text-tertiary)" }}
          >
            รายวิชาภาคเรียน {termLabel} ({data.courses.length} วิชา)
          </h2>
          <button
            type="button"
            onClick={() => setCourseModal(true)}
            className="mac-btn-glass flex items-center gap-1 px-3 py-1.5 text-xs font-medium"
          >
            <HugeiconsIcon icon={PlusSignIcon} className="h-3.5 w-3.5" />
            <span>เพิ่มรายวิชา</span>
          </button>
        </div>

        <div id="coursesGrid" className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {data.courses.map((c) => {
            const color = courseAccentColor(c.code);
            const courseRes = allResources.filter(
              (r) => r.course_code === c.code,
            );
            const driveFilesCount = courseRes.filter(
              (r) => r.drive_file_id,
            ).length;
            const previewRes = courseRes.slice(0, 6);
            const hiddenCount = Math.max(0, courseRes.length - previewRes.length);

            return (
              <div key={c.code} className="mac-card mac-card-interactive p-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="rounded-full px-2.5 py-1 text-xs font-bold text-white"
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
                        Drive {driveFilesCount} ไฟล์
                      </Chip>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openFolder(c.code)}
                      className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                      style={{
                        background: "var(--bg-inset)",
                        color: "var(--text-primary)",
                      }}
                    >
                      เปิดคลัง ({courseRes.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => onFilterTasksByCourse(c.code)}
                      className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                      style={{
                        background: "var(--accent-soft)",
                        color: "var(--accent)",
                      }}
                    >
                      งานค้าง {c.open_tasks_count}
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
                      <HugeiconsIcon icon={Delete02Icon} className="h-3.5 w-3.5" />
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
                      className="text-[11px]"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      {c.instructor ?? "CMU"}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCopyGeminiPrompt(c)}
                        className="mac-btn-glass flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-medium"
                        title="คัดลอกคำสั่งให้ Gemini MCP จัดระเบียบไฟล์จาก Drive"
                      >
                        <RiSparkling2Line className="h-3 w-3 text-text-brand" />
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
                        <HugeiconsIcon icon={PlusSignIcon} className="h-3 w-3" />
                        <span>แนบเอกสาร</span>
                      </button>
                    </div>
                  </div>

                  {/* Course Attachment Cards Preview + "+N More" button */}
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
                                  onToast(`คัดลอกพาธ "${r.url}" แล้ว`, "success");
                                } catch {
                                  onToast(`พาธไฟล์: ${r.url}`, "info");
                                }
                              }
                            : undefined
                        }
                        onRemove={() => void handleDeleteResource(r.id, r.title)}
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
      </div>

      {/* Projects Section */}
      <div>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2
            className="text-sm font-semibold tracking-wider uppercase"
            style={{ color: "var(--text-tertiary)" }}
          >
            โปรเจกต์ที่กำลังทำ ({data.projects.length} โปรเจกต์)
          </h2>
          <button
            type="button"
            onClick={() => setProjectModal(true)}
            className="mac-btn-glass flex items-center gap-1 px-3 py-1.5 text-xs font-medium"
          >
            <HugeiconsIcon icon={PlusSignIcon} className="h-3.5 w-3.5" />
            <span>เพิ่มโปรเจกต์</span>
          </button>
        </div>

        <div id="projectsGrid" className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {data.projects.map((p) => {
            const projRes = allResources.filter((r) => r.project_id === p.id);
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
                      <HugeiconsIcon icon={Delete02Icon} className="h-3.5 w-3.5" />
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
      </div>

      {/* Shared / General Attachments Section */}
      {generalResources.length > 0 ? (
        <div>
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
        </div>
      ) : null}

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
}
