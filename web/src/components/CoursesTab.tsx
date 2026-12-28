import { HugeiconsIcon } from "@hugeicons/react";
import {
  CloudIcon,
  Delete02Icon,
  LinkSquare01Icon,
  Notification01Icon,
  PlusSignIcon,
  RefreshIcon,
  SentIcon,
} from "@hugeicons/core-free-icons";
import { useState } from "react";

import { studyApi } from "@/lib/api";
import { courseAccentColor, isSafeExternalUrl } from "@/lib/format";
import type { CoursesResponse, ProjectStatus } from "@/lib/types";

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

  const [opsOutput, setOpsOutput] = useState<string | null>(null);
  const [opsMode, setOpsMode] = useState<"sync" | "drive" | "morning" | null>(
    null,
  );
  const [opsBusy, setOpsBusy] = useState(false);
  const [alertText, setAlertText] = useState("");

  if (!data) {
    return <div className="mac-card h-48 animate-pulse p-6" />;
  }

  const termLabel = data.courses[0]?.term ?? "2/2569";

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

  const runOps = async (
    kind: "sync" | "drive" | "morning",
    dryRun: boolean,
  ) => {
    setOpsBusy(true);
    try {
      if (kind === "sync") {
        const res = await studyApi.syncCalendar(dryRun);
        setOpsOutput(
          `[Calendar ${dryRun ? "Dry-Run" : "APPLIED"}] created=${res.created} updated=${res.updated} deleted=${res.deleted} skipped=${res.skipped}`,
        );
        setOpsMode(dryRun ? "sync" : null);
        onToast(dryRun ? "พรีวิว Calendar Sync แล้ว" : "ซิงก์ Calendar สำเร็จ");
      } else if (kind === "drive") {
        const res = await studyApi.checkDrive(dryRun);
        setOpsOutput(
          `[Drive ${dryRun ? "Dry-Run" : "APPLIED"}] folders=${res.checked_folders} new_files=${res.total_new_files}`,
        );
        setOpsMode(dryRun ? "drive" : null);
        onToast(dryRun ? "ตรวจ Drive Dry-Run แล้ว" : "อัปเดต Drive สำเร็จ");
      } else {
        const res = await studyApi.runMorningNotify(dryRun);
        const text = res.messages.map((m) => m.text).join("\n---\n");
        setOpsOutput(text || `sent=${res.sent_count}`);
        setOpsMode(dryRun ? "morning" : null);
        onToast(dryRun ? "พรีวิว Morning Digest แล้ว" : "ส่ง Morning Digest แล้ว");
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : "ดำเนินการไม่สำเร็จ");
    } finally {
      setOpsBusy(false);
    }
  };

  const handleSendAlert = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!alertText.trim()) return;
    setOpsBusy(true);
    try {
      const res = await studyApi.sendCustomAlert({
        message: alertText.trim(),
        channel: "all",
        dry_run: false,
      });
      setOpsOutput(`[Alert] sent=${res.sent_count}\n${res.text}`);
      setAlertText("");
      onToast(
        res.sent_count > 0 ? "ส่งแจ้งเตือนเรียบร้อย" : "พรีวิวข้อความแล้ว",
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : "ส่งไม่สำเร็จ");
    } finally {
      setOpsBusy(false);
    }
  };

  return (
    <div className="space-y-6">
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
                  className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-[11px]"
                  style={{
                    borderColor: "var(--border-outer)",
                    color: "var(--text-tertiary)",
                  }}
                >
                  <span>{c.instructor ?? "CMU"}</span>
                  <div className="flex items-center gap-3 font-semibold">
                    {isSafeExternalUrl(c.lms_url) ? (
                      <a
                        href={c.lms_url!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 hover:underline"
                        style={{ color: "var(--accent)" }}
                      >
                        <HugeiconsIcon
                          icon={LinkSquare01Icon}
                          className="h-3 w-3"
                        />
                        LMS
                      </a>
                    ) : null}
                    {isSafeExternalUrl(c.drive_url) ? (
                      <a
                        href={c.drive_url!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 hover:underline"
                        style={{ color: "var(--accent)" }}
                      >
                        <HugeiconsIcon icon={CloudIcon} className="h-3 w-3" />
                        Drive
                      </a>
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
          {data.projects.map((p) => (
            <div
              key={p.id}
              className="mac-card mac-card-interactive flex items-center justify-between gap-3 p-4"
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold">{p.name}</div>
                <div
                  className="mt-0.5 truncate text-xs"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {p.notes ?? p.next_milestone ?? "Personal Project"}
                </div>
                {isSafeExternalUrl(p.repo_url) ? (
                  <a
                    href={p.repo_url!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold hover:underline"
                    style={{ color: "var(--accent)" }}
                  >
                    <HugeiconsIcon icon={LinkSquare01Icon} className="h-3 w-3" />
                    Repository
                  </a>
                ) : null}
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
          ))}
        </div>
      </div>

      {/* Sync, Drive & Alerts Utility Card */}
      <div className="mac-card p-4 md:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <HugeiconsIcon
              icon={RefreshIcon}
              className="h-4 w-4"
              style={{ color: "var(--accent)" }}
            />
            <span>ซิงก์ปฏิทิน · ตรวจ Google Drive · แจ้งเตือน</span>
          </div>
          <span
            className="text-[11px]"
            style={{ color: "var(--text-tertiary)" }}
          >
            {data.resources.length} ลิงก์ · {data.drive_watches.length} โฟลเดอร์ Drive
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={opsBusy}
            onClick={() => void runOps("sync", true)}
            className="mac-btn-glass flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold"
          >
            <HugeiconsIcon icon={RefreshIcon} className="h-3.5 w-3.5" />
            <span>Sync Calendar (Dry-Run)</span>
          </button>
          <button
            type="button"
            disabled={opsBusy}
            onClick={() => void runOps("drive", true)}
            className="mac-btn-glass flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold"
          >
            <HugeiconsIcon icon={CloudIcon} className="h-3.5 w-3.5" />
            <span>ตรวจ Drive</span>
          </button>
          <button
            type="button"
            disabled={opsBusy}
            onClick={() => void runOps("morning", true)}
            className="mac-btn-glass flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold"
          >
            <HugeiconsIcon icon={Notification01Icon} className="h-3.5 w-3.5" />
            <span>พรีวิว Morning Digest</span>
          </button>
          {opsMode ? (
            <button
              type="button"
              disabled={opsBusy}
              onClick={() => void runOps(opsMode, false)}
              className="mac-btn-primary px-4 py-1.5 text-xs font-semibold"
            >
              ยืนยัน Apply
            </button>
          ) : null}
        </div>

        {opsOutput ? (
          <pre
            className="mt-3 max-h-40 overflow-auto rounded-2xl p-3 font-mono text-[11px] whitespace-pre-wrap"
            style={{
              background: "var(--bg-inset)",
              color: "var(--text-primary)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            {opsOutput}
          </pre>
        ) : null}

        <form onSubmit={handleSendAlert} className="mt-3 flex gap-2">
          <input
            type="text"
            value={alertText}
            onChange={(e) => setAlertText(e.target.value)}
            placeholder="ส่งข้อความแจ้งเตือนด่วนเข้า Telegram / Discord..."
            className="mac-input flex-1 px-3.5 py-2 text-xs"
          />
          <button
            type="submit"
            disabled={opsBusy || !alertText.trim()}
            className="mac-btn-primary flex items-center gap-1.5 px-4 py-2 text-xs font-semibold"
          >
            <HugeiconsIcon icon={SentIcon} className="h-3.5 w-3.5" />
            <span>ส่ง</span>
          </button>
        </form>
      </div>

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
    </div>
  );
}
