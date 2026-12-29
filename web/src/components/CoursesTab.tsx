import { HugeiconsIcon } from "@hugeicons/react";
import { Delete02Icon, PlusSignIcon } from "@hugeicons/core-free-icons";
import { useState } from "react";

import { AttachmentCard } from "@/components/AttachmentCard";
import { CourseFolderCard } from "@/components/CourseFolderCard";
import { studyApi } from "@/lib/api";
import { courseAccentColor, isSafeExternalUrl } from "@/lib/format";
import type {
  CoursesResponse,
  ProjectStatus,
  ResourceKind,
} from "@/lib/types";

const RESOURCE_KINDS: Array<{ id: ResourceKind; label: string }> = [
  { id: "handout", label: "Handout / Slides (ชีทประกอบ, สไลด์, PDF)" },
  { id: "syllabus", label: "Syllabus / LMS (ประมวลรายวิชา)" },
  { id: "drive_folder", label: "Google Drive Folder" },
  { id: "repo", label: "Repository (GitHub)" },
  { id: "mine_note", label: "MINE Book / โน้ตในเครื่อง" },
];

interface CoursesTabProps {
  data: CoursesResponse | null;
  onFilterTasksByCourse: (code: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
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
  const [savingResource, setSavingResource] = useState(false);
  const [selectedFolderCode, setSelectedFolderCode] = useState<string | null>(
    null,
  );

  if (!data) {
    return <div className="mac-card h-48 animate-pulse p-6" />;
  }

  const termLabel = data.courses[0]?.term ?? "2/2569";
  const allResources = data.resources ?? [];
  const generalResources = allResources.filter(
    (r) => !r.course_code && !r.project_id,
  );

  const handleSaveResource = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!resourceModal || !rTitle.trim() || !rUrl.trim() || savingResource) return;
    setSavingResource(true);
    try {
      await studyApi.upsertResource({
        course_code: resourceModal.courseCode ?? null,
        project_id: resourceModal.projectId ?? null,
        title: rTitle.trim(),
        kind: rKind,
        url: rUrl.trim(),
      });
      setResourceModal(null);
      setRTitle("");
      setRUrl("");
      setRKind("handout");
      onToast("แนบไฟล์/ลิงก์เรียบร้อย");
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "แนบเอกสารไม่สำเร็จ");
    } finally {
      setSavingResource(false);
    }
  };

  const handleDeleteResource = async (id: string, title: string) => {
    if (!window.confirm(`ลบเอกสารแนบ "${title}" หรือไม่?`)) return;
    try {
      await studyApi.deleteResource(id);
      onToast(`ลบ "${title}" แล้ว`);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "ลบเอกสารไม่สำเร็จ");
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
      });
      setCourseModal(false);
      setCCode("");
      setCName("");
      setCInstructor("");
      setCRoom("");
      setCSchedule("");
      onToast("บันทึกรายวิชาเรียบร้อย");
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "บันทึกรายวิชาไม่สำเร็จ");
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
      onToast("บันทึกโปรเจกต์เรียบร้อย");
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "บันทึกโปรเจกต์ไม่สำเร็จ");
    }
  };

  return (
    <div className="space-y-6">
      {/* Animated 3D Course Folders Shelf */}
      {data.courses.length > 0 ? (
        <div>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2
              className="text-sm font-semibold tracking-wider uppercase"
              style={{ color: "var(--text-tertiary)" }}
            >
              โฟลเดอร์เอกสารรายวิชา ({allResources.length} ไฟล์)
            </h2>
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
                  onSelect={() =>
                    setSelectedFolderCode((prev) =>
                      prev === c.code ? null : c.code,
                    )
                  }
                />
              );
            })}
          </div>

          {/* Opened Folder Contents Panel */}
          {selectedFolderCode ? (
            (() => {
              const activeCourse = data.courses.find(
                (c) => c.code === selectedFolderCode,
              );
              if (!activeCourse) return null;
              const folderRes = allResources.filter(
                (r) => r.course_code === activeCourse.code,
              );
              return (
                <div
                  className="mac-card mt-3.5 p-4"
                  style={{ borderColor: courseAccentColor(activeCourse.code) }}
                >
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="rounded-full px-2.5 py-0.5 text-xs font-bold text-white"
                        style={{
                          background: courseAccentColor(activeCourse.code),
                        }}
                      >
                        {activeCourse.code}
                      </span>
                      <span className="text-sm font-semibold">
                        {activeCourse.name} ({folderRes.length} เอกสาร)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setRTitle("");
                        setRUrl("");
                        setRKind("handout");
                        setResourceModal({
                          courseCode: activeCourse.code,
                          targetLabel: `วิชา ${activeCourse.code}`,
                        });
                      }}
                      className="mac-btn-primary flex items-center gap-1 px-3 py-1.5 text-xs font-semibold"
                    >
                      <HugeiconsIcon icon={PlusSignIcon} className="h-3.5 w-3.5" />
                      <span>แนบเอกสารเข้าโฟลเดอร์</span>
                    </button>
                  </div>

                  {folderRes.length === 0 ? (
                    <div
                      className="rounded-xl py-4 text-center text-xs"
                      style={{
                        background: "var(--bg-inset)",
                        color: "var(--text-tertiary)",
                      }}
                    >
                      ยังไม่มีไฟล์ในโฟลเดอร์นี้ กด “แนบเอกสารเข้าโฟลเดอร์” เพื่อเพิ่ม PDF / Slides / Drive ได้เลย
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {folderRes.map((r) => (
                        <AttachmentCard
                          key={r.id}
                          title={r.title}
                          href={r.url}
                          kind={r.kind}
                          onClick={
                            !isSafeExternalUrl(r.url)
                              ? async () => {
                                  try {
                                    await navigator.clipboard.writeText(r.url);
                                    onToast(`คัดลอกพาธ "${r.url}" แล้ว`);
                                  } catch {
                                    onToast(`พาธไฟล์: ${r.url}`);
                                  }
                                }
                              : undefined
                          }
                          onRemove={() =>
                            void handleDeleteResource(r.id, r.title)
                          }
                          className="w-full sm:w-[238px]"
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })()
          ) : null}
        </div>
      ) : null}

      {/* Courses Section */}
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
                  </div>
                  <div className="flex items-center gap-1.5">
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
                        if (!window.confirm(`ลบรายวิชา ${c.code} หรือไม่?`)) return;
                        await studyApi.deleteCourse(c.code);
                        onToast(`ลบรายวิชา ${c.code} แล้ว`);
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
                    <button
                      type="button"
                      onClick={() => {
                        setRTitle("");
                        setRUrl("");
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

                  {/* Course Attachment Cards (deduplicated LMS, Google Drive, Syllabuses, Slides, Handouts, MINE Book) */}
                  {(() => {
                    const courseRes = allResources.filter(
                      (r) => r.course_code === c.code,
                    );
                    const resUrls = new Set(courseRes.map((r) => r.url));
                    const showFallbackLms =
                      isSafeExternalUrl(c.lms_url) && !resUrls.has(c.lms_url!);
                    const showFallbackDrive =
                      isSafeExternalUrl(c.drive_url) &&
                      !resUrls.has(c.drive_url!);
                    const hasAny =
                      showFallbackLms ||
                      showFallbackDrive ||
                      courseRes.length > 0;
                    if (!hasAny) return null;

                    return (
                      <div className="flex flex-wrap gap-2">
                        {showFallbackLms ? (
                          <AttachmentCard
                            title={`${c.code}-lms`}
                            subtitle="CMU LMS / Mango"
                            href={c.lms_url}
                            kind="lms"
                            size="sm"
                            className="w-[178px]"
                          />
                        ) : null}
                        {showFallbackDrive ? (
                          <AttachmentCard
                            title={`${c.code}-drive`}
                            subtitle="Google Drive"
                            href={c.drive_url}
                            kind="drive_folder"
                            size="sm"
                            className="w-[178px]"
                          />
                        ) : null}
                        {courseRes.map((r) => (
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
                                      onToast(`คัดลอกพาธ "${r.url}" แล้ว`);
                                    } catch {
                                      onToast(`พาธไฟล์: ${r.url}`);
                                    }
                                  }
                                : undefined
                            }
                            onRemove={() => void handleDeleteResource(r.id, r.title)}
                            className="w-[204px]"
                          />
                        ))}
                      </div>
                    );
                  })()}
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
                        if (!window.confirm(`ลบโปรเจกต์ ${p.name} หรือไม่?`)) return;
                        await studyApi.deleteProject(p.id);
                        onToast(`ลบโปรเจกต์ ${p.name} แล้ว`);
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
                placeholder="URL (https://...) หรือพาธโฟลเดอร์ในเครื่อง (เช่น prob-stat-261306/)"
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
