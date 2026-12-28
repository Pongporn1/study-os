import { Field, FieldLabel } from "@ui-sdk/react/field";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Alert02Icon,
  BookOpen01Icon,
  CloudIcon,
  Delete02Icon,
  Folder01Icon,
  Link01Icon,
  LinkSquare01Icon,
  PlusSignIcon,
} from "@hugeicons/core-free-icons";
import { useState } from "react";

import {
  GlassBadge,
  GlassButton,
  GlassCard,
  GlassTabs,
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
import { courseBadgeStyle, isSafeExternalUrl } from "@/lib/format";
import type {
  CoursesResponse,
  ProjectStatus,
  ResourceKind,
} from "@/lib/types";

interface CoursesTabProps {
  data: CoursesResponse | null;
  onRefresh: () => Promise<void>;
  onFilterTasksByCourse: (courseCode: string) => void;
}

const PROJECT_STATUS_OPTIONS: Array<{ value: ProjectStatus; label: string }> = [
  { value: "active", label: "Active (กำลังทำ)" },
  { value: "paused", label: "Paused (พักไว้)" },
  { value: "done", label: "Done (เสร็จแล้ว)" },
];

const RESOURCE_KIND_OPTIONS: Array<{ value: ResourceKind; label: string }> = [
  { value: "syllabus", label: "Syllabus" },
  { value: "handout", label: "Handout" },
  { value: "slides", label: "Slides" },
  { value: "repo", label: "Repo" },
  { value: "drive", label: "Google Drive" },
  { value: "lms", label: "LMS / Mango" },
  { value: "note", label: "Note" },
];

export function CoursesTab({
  data,
  onRefresh,
  onFilterTasksByCourse,
}: CoursesTabProps) {
  const [subTab, setSubTab] = useState<"courses" | "projects" | "resources">(
    "courses",
  );
  const [askDelete] = useState(() => createConfirm());
  const [deletePrompt, setDeletePrompt] = useState({ title: "", desc: "" });

  // Course modal state
  const [courseOpen, setCourseOpen] = useState(false);
  const [cCode, setCCode] = useState("");
  const [cTerm, setCTerm] = useState("2/2569");
  const [cName, setCName] = useState("");
  const [cInstructor, setCInstructor] = useState("");
  const [cRoom, setCRoom] = useState("");
  const [cSummary, setCSummary] = useState("");
  const [cLms, setCLms] = useState("");
  const [cDrive, setCDrive] = useState("");
  const [savingCourse, setSavingCourse] = useState(false);

  // Project modal state
  const [projectOpen, setProjectOpen] = useState(false);
  const [pName, setPName] = useState("");
  const [pStatus, setPStatus] = useState<ProjectStatus>("active");
  const [pCourse, setPCourse] = useState<string | null>(null);
  const [pRepo, setPRepo] = useState("");
  const [pMilestone, setPMilestone] = useState("");
  const [pNotes, setPNotes] = useState("");
  const [savingProject, setSavingProject] = useState(false);

  // Resource modal state
  const [resourceOpen, setResourceOpen] = useState(false);
  const [rTitle, setRTitle] = useState("");
  const [rKind, setRKind] = useState<ResourceKind>("handout");
  const [rCourse, setRCourse] = useState<string | null>(null);
  const [rProject, setRProject] = useState<string | null>(null);
  const [rUrl, setRUrl] = useState("");
  const [savingResource, setSavingResource] = useState(false);

  // Drive Watch modal state
  const [watchOpen, setWatchOpen] = useState(false);
  const [wCourse, setWCourse] = useState<string | null>(null);
  const [wFolderId, setWFolderId] = useState("");
  const [wLabel, setWLabel] = useState("");
  const [savingWatch, setSavingWatch] = useState(false);

  if (!data) {
    return (
      <div className="rounded-[28px] border border-white/40 bg-white/50 p-6 text-sm opacity-70 backdrop-blur-xl dark:border-white/10 dark:bg-neutral-900/50">
        กำลังโหลดข้อมูลรายวิชาและโปรเจกต์…
      </div>
    );
  }

  const courseSelectOptions = [
    { value: "__none__", label: "ไม่ระบุวิชา" },
    ...data.courses.map((c) => ({ value: c.code, label: `${c.code} · ${c.name}` })),
  ];
  const requiredCourseOptions = data.courses.map((c) => ({
    value: c.code,
    label: `${c.code} · ${c.name}`,
  }));
  const projectSelectOptions = [
    { value: "__none__", label: "ไม่ระบุโปรเจกต์" },
    ...data.projects.map((p) => ({ value: p.id, label: p.name })),
  ];

  const handleSaveCourse = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!cCode.trim() || !cName.trim() || !cTerm.trim()) return;
    setSavingCourse(true);
    try {
      await studyApi.upsertCourse({
        code: cCode.trim(),
        term: cTerm.trim(),
        name: cName.trim(),
        instructor: cInstructor.trim() || null,
        room: cRoom.trim() || null,
        schedule_summary: cSummary.trim() || null,
        lms_url: cLms.trim() || null,
        drive_url: cDrive.trim() || null,
      });
      toast.success("บันทึกรายวิชาเรียบร้อย", { description: `${cCode.trim()} ${cName.trim()}` });
      setCourseOpen(false);
      setCCode("");
      setCName("");
      setCInstructor("");
      setCRoom("");
      setCSummary("");
      setCLms("");
      setCDrive("");
      await onRefresh();
    } catch (err) {
      toast.error("บันทึกรายวิชาไม่สำเร็จ", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSavingCourse(false);
    }
  };

  const handleSaveProject = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!pName.trim()) return;
    setSavingProject(true);
    try {
      await studyApi.upsertProject({
        name: pName.trim(),
        status: pStatus,
        course_code: pCourse && pCourse !== "__none__" ? pCourse : null,
        repo_url: pRepo.trim() || null,
        next_milestone: pMilestone.trim() || null,
        notes: pNotes.trim() || null,
      });
      toast.success("บันทึกโปรเจกต์เรียบร้อย", { description: pName.trim() });
      setProjectOpen(false);
      setPName("");
      setPRepo("");
      setPMilestone("");
      setPNotes("");
      await onRefresh();
    } catch (err) {
      toast.error("บันทึกโปรเจกต์ไม่สำเร็จ", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSavingProject(false);
    }
  };

  const handleSaveResource = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!rTitle.trim() || !rUrl.trim()) return;
    setSavingResource(true);
    try {
      await studyApi.upsertResource({
        title: rTitle.trim(),
        kind: rKind,
        course_code: rCourse && rCourse !== "__none__" ? rCourse : null,
        project_id: rProject && rProject !== "__none__" ? rProject : null,
        url: rUrl.trim(),
      });
      toast.success("บันทึกลิงก์เอกสารแล้ว", { description: rTitle.trim() });
      setResourceOpen(false);
      setRTitle("");
      setRUrl("");
      await onRefresh();
    } catch (err) {
      toast.error("บันทึกลิงก์ไม่สำเร็จ", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSavingResource(false);
    }
  };

  const handleSaveWatch = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const course = wCourse ?? data.courses[0]?.code;
    if (!course || !wFolderId.trim() || !wLabel.trim()) return;
    setSavingWatch(true);
    try {
      await studyApi.upsertDriveWatch({
        course_code: course,
        folder_id: wFolderId.trim(),
        label: wLabel.trim(),
      });
      toast.success("เพิ่มโฟลเดอร์ Drive แล้ว", { description: wLabel.trim() });
      setWatchOpen(false);
      setWFolderId("");
      setWLabel("");
      await onRefresh();
    } catch (err) {
      toast.error("เพิ่มโฟลเดอร์ Drive ไม่สำเร็จ", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSavingWatch(false);
    }
  };

  const confirmAndRun = async (
    title: string,
    desc: string,
    fn: () => Promise<unknown>,
    okMsg: string,
  ) => {
    setDeletePrompt({ title, desc });
    if (!(await askDelete())) return;
    try {
      await fn();
      toast.success(okMsg);
      await onRefresh();
    } catch (err) {
      toast.error("ลบไม่สำเร็จ", {
        description: err instanceof Error ? err.message : String(err),
      });
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-950 sm:text-3xl dark:text-white">
            วิชาและโปรเจกต์
          </h1>
          <p className="mt-0.5 text-sm font-medium text-neutral-700/85 dark:text-white/70">
            จัดการรายวิชา โปรเจกต์ ลิงก์เอกสาร และโฟลเดอร์ Google Drive
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {subTab === "courses" ? (
            <GlassButton
              size="md"
              material="tinted"
              className="bg-[#007AFF] text-white dark:bg-[#0A84FF]"
              icon={<HugeiconsIcon icon={PlusSignIcon} />}
              iconPosition="start"
              onClick={() => setCourseOpen(true)}
            >
              เพิ่มรายวิชา
            </GlassButton>
          ) : subTab === "projects" ? (
            <GlassButton
              size="md"
              material="tinted"
              className="bg-[#007AFF] text-white dark:bg-[#0A84FF]"
              icon={<HugeiconsIcon icon={PlusSignIcon} />}
              iconPosition="start"
              onClick={() => setProjectOpen(true)}
            >
              เพิ่มโปรเจกต์
            </GlassButton>
          ) : (
            <>
              <GlassButton
                size="md"
                icon={<HugeiconsIcon icon={CloudIcon} />}
                iconPosition="start"
                onClick={() => {
                  setWCourse(data.courses[0]?.code ?? null);
                  setWatchOpen(true);
                }}
              >
                เพิ่มโฟลเดอร์ Drive
              </GlassButton>
              <GlassButton
                size="md"
                material="tinted"
                className="bg-[#007AFF] text-white dark:bg-[#0A84FF]"
                icon={<HugeiconsIcon icon={Link01Icon} />}
                iconPosition="start"
                onClick={() => setResourceOpen(true)}
              >
                เพิ่มลิงก์
              </GlassButton>
            </>
          )}
        </div>
      </div>

      <div>
        <GlassTabs
          aria-label="หมวดวิชาและโปรเจกต์"
          size="md"
          value={subTab}
          onValueChange={(v) => {
            if (v === "courses" || v === "projects" || v === "resources") {
              setSubTab(v);
            }
          }}
          options={[
            { value: "courses", label: `รายวิชา (${data.courses.length})` },
            { value: "projects", label: `โปรเจกต์ (${data.projects.length})` },
            {
              value: "resources",
              label: `ลิงก์และ Drive (${data.resources.length + data.drive_watches.length})`,
            },
          ]}
        />
      </div>

      {subTab === "courses" ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {data.courses.map((c) => {
            const style = courseBadgeStyle(c.code);
            return (
              <GlassCard
                key={c.code}
                className="relative flex flex-col justify-between gap-3 rounded-[28px] p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <GlassBadge
                      className={`w-[68px] ${style.bg}`}
                      dotColor={style.dot}
                      speed={0.26}
                    >
                      {c.code}
                    </GlassBadge>
                    <span className="rounded-full bg-current/8 px-2.5 py-0.5 text-xs font-semibold opacity-75">
                      {c.term}
                    </span>
                    {c.room ? (
                      <span className="rounded-full bg-current/8 px-2.5 py-0.5 text-xs font-medium opacity-75">
                        ห้อง {c.room}
                      </span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    aria-label={`ลบวิชา ${c.code}`}
                    onClick={() =>
                      void confirmAndRun(
                        `ลบวิชา ${c.code} หรือไม่?`,
                        `${c.name} และคาบเรียนที่ผูกกับวิชานี้จะถูกลบออก`,
                        () => studyApi.deleteCourse(c.code),
                        `ลบวิชา ${c.code} แล้ว`,
                      )
                    }
                    className="grid size-8 cursor-pointer place-items-center rounded-full bg-current/6 opacity-70 transition-colors hover:bg-rose-500/20 hover:text-rose-600 hover:opacity-100"
                  >
                    <HugeiconsIcon icon={Delete02Icon} className="size-4" />
                  </button>
                </div>

                <div>
                  <h3 className="text-base font-bold leading-snug">{c.name}</h3>
                  {c.instructor ? (
                    <p className="mt-1 text-xs opacity-75">อาจารย์: {c.instructor}</p>
                  ) : null}
                  {c.schedule_summary ? (
                    <p className="mt-0.5 text-xs opacity-75">
                      {c.schedule_summary}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-current/10 pt-3 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-current/8 px-2.5 py-1 font-semibold tabular-nums">
                      {c.sessions_count} คาบ
                    </span>
                    <button
                      type="button"
                      onClick={() => onFilterTasksByCourse(c.code)}
                      className="cursor-pointer rounded-full bg-sky-500/15 px-2.5 py-1 font-semibold text-sky-700 transition-colors hover:bg-sky-500/25 dark:text-sky-200"
                    >
                      งานค้าง {c.open_tasks_count}
                    </button>
                  </div>

                  <div className="flex items-center gap-2.5 font-semibold">
                    {isSafeExternalUrl(c.lms_url) ? (
                      <a
                        href={c.lms_url!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-sky-600 hover:underline dark:text-sky-300"
                      >
                        <HugeiconsIcon icon={LinkSquare01Icon} className="size-3.5" />
                        LMS
                      </a>
                    ) : null}
                    {isSafeExternalUrl(c.drive_url) ? (
                      <a
                        href={c.drive_url!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-sky-600 hover:underline dark:text-sky-300"
                      >
                        <HugeiconsIcon icon={CloudIcon} className="size-3.5" />
                        Drive
                      </a>
                    ) : null}
                  </div>
                </div>
              </GlassCard>
            );
          })}
        </div>
      ) : subTab === "projects" ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {data.projects.map((p) => (
            <GlassCard
              key={p.id}
              className="flex flex-col justify-between gap-3 rounded-[28px] p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                      p.status === "done"
                        ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-200"
                        : p.status === "paused"
                          ? "bg-amber-500/20 text-amber-800 dark:text-amber-200"
                          : "bg-sky-500/20 text-sky-700 dark:text-sky-200"
                    }`}
                  >
                    {p.status}
                  </span>
                  {p.course_code ? (
                    <span className="rounded-full bg-current/8 px-2.5 py-0.5 font-mono text-xs font-bold">
                      {p.course_code}
                    </span>
                  ) : null}
                  <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-800 tabular-nums dark:text-amber-200">
                    งานค้าง {p.open_tasks_count}
                  </span>
                </div>
                <button
                  type="button"
                  aria-label={`ลบโปรเจกต์ ${p.name}`}
                  onClick={() =>
                    void confirmAndRun(
                      `ลบโปรเจกต์ ${p.name} หรือไม่?`,
                      "โปรเจกต์นี้จะถูกลบออก (งานที่ผูกไว้จะยังคงอยู่)",
                      () => studyApi.deleteProject(p.id),
                      `ลบโปรเจกต์ ${p.name} แล้ว`,
                    )
                  }
                  className="grid size-8 cursor-pointer place-items-center rounded-full bg-current/6 opacity-70 transition-colors hover:bg-rose-500/20 hover:text-rose-600 hover:opacity-100"
                >
                  <HugeiconsIcon icon={Delete02Icon} className="size-4" />
                </button>
              </div>

              <div>
                <h3 className="text-base font-bold">{p.name}</h3>
                {p.next_milestone ? (
                  <p className="mt-1 text-xs font-medium opacity-80">
                    Next milestone: {p.next_milestone}
                  </p>
                ) : null}
                {p.notes ? (
                  <p className="mt-1 text-xs opacity-70">{p.notes}</p>
                ) : null}
              </div>

              {isSafeExternalUrl(p.repo_url) ? (
                <div className="border-t border-current/10 pt-2.5 text-xs font-semibold">
                  <a
                    href={p.repo_url!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-sky-600 hover:underline dark:text-sky-300"
                  >
                    <HugeiconsIcon icon={LinkSquare01Icon} className="size-3.5" />
                    เปิด Repository
                  </a>
                </div>
              ) : null}
            </GlassCard>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section className="flex flex-col gap-3 rounded-[28px] border border-white/45 bg-white/55 p-5 backdrop-blur-xl dark:border-white/12 dark:bg-neutral-900/55">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">ลิงก์เอกสารและโน้ต</h2>
              <span className="rounded-full bg-current/10 px-2.5 py-0.5 text-xs font-bold tabular-nums">
                {data.resources.length}
              </span>
            </div>
            {data.resources.length === 0 ? (
              <p className="text-xs opacity-65">ยังไม่มีลิงก์หรือเอกสาร</p>
            ) : (
              <div className="flex flex-col gap-2">
                {data.resources.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-start justify-between gap-3 rounded-2xl bg-white/60 p-3 ring-1 ring-black/[0.06] dark:bg-white/[0.05] dark:ring-white/[0.08]"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="rounded-full bg-current/10 px-2 py-0.5 font-semibold">
                          {r.kind}
                        </span>
                        {r.course_code ? (
                          <span className="rounded-full bg-sky-500/15 px-2 py-0.5 font-mono font-bold text-sky-700 dark:text-sky-200">
                            {r.course_code}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 text-sm font-semibold">{r.title}</p>
                      {isSafeExternalUrl(r.url) ? (
                        <a
                          href={r.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-0.5 inline-flex items-center gap-1 text-xs text-sky-600 hover:underline dark:text-sky-300"
                        >
                          <HugeiconsIcon icon={LinkSquare01Icon} className="size-3" />
                          เปิดลิงก์
                        </a>
                      ) : (
                        <p className="mt-0.5 truncate font-mono text-xs opacity-65">
                          {r.url}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label={`ลบลิงก์ ${r.title}`}
                      onClick={() =>
                        void confirmAndRun(
                          "ลบลิงก์เอกสารนี้หรือไม่?",
                          r.title,
                          () => studyApi.deleteResource(r.id),
                          "ลบลิงก์แล้ว",
                        )
                      }
                      className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full bg-current/6 opacity-70 hover:bg-rose-500/20 hover:text-rose-600"
                    >
                      <HugeiconsIcon icon={Delete02Icon} className="size-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="flex flex-col gap-3 rounded-[28px] border border-white/45 bg-white/55 p-5 backdrop-blur-xl dark:border-white/12 dark:bg-neutral-900/55">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">โฟลเดอร์ Google Drive ที่ติดตาม</h2>
              <span className="rounded-full bg-current/10 px-2.5 py-0.5 text-xs font-bold tabular-nums">
                {data.drive_watches.length}
              </span>
            </div>
            {data.drive_watches.length === 0 ? (
              <p className="text-xs opacity-65">
                ยังไม่มีโฟลเดอร์ Drive ที่เฝ้าดูไฟล์ใหม่
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {data.drive_watches.map((w) => (
                  <div
                    key={w.id}
                    className="flex items-start justify-between gap-3 rounded-2xl bg-white/60 p-3 ring-1 ring-black/[0.06] dark:bg-white/[0.05] dark:ring-white/[0.08]"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="rounded-full bg-sky-500/15 px-2 py-0.5 font-mono font-bold text-sky-700 dark:text-sky-200">
                          {w.course_code}
                        </span>
                        <span className="truncate font-mono opacity-65">
                          {w.folder_id}
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-semibold">{w.label}</p>
                      <p className="mt-0.5 text-xs opacity-65">
                        ตรวจล่าสุด: {w.last_checked_at ?? "ยังไม่เคยตรวจ"}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`ลบโฟลเดอร์ ${w.label}`}
                      onClick={() =>
                        void confirmAndRun(
                          "ลบโฟลเดอร์ที่ติดตามหรือไม่?",
                          w.label,
                          () => studyApi.deleteDriveWatch(w.id),
                          "ลบโฟลเดอร์ติดตามแล้ว",
                        )
                      }
                      className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full bg-current/6 opacity-70 hover:bg-rose-500/20 hover:text-rose-600"
                    >
                      <HugeiconsIcon icon={Delete02Icon} className="size-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Add Course Dialog */}
      <GlassDialog open={courseOpen} onOpenChange={setCourseOpen}>
        <GlassDialogContent className="w-[min(32rem,calc(100%-1.5rem))] max-h-[90dvh]">
          <GlassDialogIcon>
            <HugeiconsIcon icon={BookOpen01Icon} />
          </GlassDialogIcon>
          <GlassDialogTitle>เพิ่มหรือแก้ไขรายวิชา</GlassDialogTitle>
          <form onSubmit={handleSaveCourse} className="flex min-h-0 flex-1 flex-col gap-3">
            <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-1 py-1">
              <div className="grid grid-cols-2 gap-3">
                <Field name="code" className="flex flex-col gap-1">
                  <FieldLabel className="text-xs font-semibold opacity-75">รหัสวิชา</FieldLabel>
                  <GlassInput size="md" required placeholder="261499" value={cCode} onValueChange={setCCode} className="w-full" />
                </Field>
                <Field name="term" className="flex flex-col gap-1">
                  <FieldLabel className="text-xs font-semibold opacity-75">เทอม</FieldLabel>
                  <GlassInput size="md" required value={cTerm} onValueChange={setCTerm} className="w-full" />
                </Field>
              </div>
              <Field name="name" className="flex flex-col gap-1">
                <FieldLabel className="text-xs font-semibold opacity-75">ชื่อวิชา</FieldLabel>
                <GlassInput size="md" required placeholder="Computer Engineering Project" value={cName} onValueChange={setCName} className="w-full" />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field name="instructor" className="flex flex-col gap-1">
                  <FieldLabel className="text-xs font-semibold opacity-75">อาจารย์ผู้สอน</FieldLabel>
                  <GlassInput size="md" placeholder="ชื่ออาจารย์" value={cInstructor} onValueChange={setCInstructor} className="w-full" />
                </Field>
                <Field name="room" className="flex flex-col gap-1">
                  <FieldLabel className="text-xs font-semibold opacity-75">ห้องเรียน</FieldLabel>
                  <GlassInput size="md" placeholder="413A" value={cRoom} onValueChange={setCRoom} className="w-full" />
                </Field>
              </div>
              <Field name="schedule_summary" className="flex flex-col gap-1">
                <FieldLabel className="text-xs font-semibold opacity-75">เวลาเรียนโดยสรุป</FieldLabel>
                <GlassInput size="md" placeholder="Mon & Thu 09:30–11:00" value={cSummary} onValueChange={setCSummary} className="w-full" />
              </Field>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field name="lms_url" className="flex flex-col gap-1">
                  <FieldLabel className="text-xs font-semibold opacity-75">LMS URL</FieldLabel>
                  <GlassInput size="md" type="url" placeholder="https://..." value={cLms} onValueChange={setCLms} className="w-full" />
                </Field>
                <Field name="drive_url" className="flex flex-col gap-1">
                  <FieldLabel className="text-xs font-semibold opacity-75">Drive URL</FieldLabel>
                  <GlassInput size="md" type="url" placeholder="https://..." value={cDrive} onValueChange={setCDrive} className="w-full" />
                </Field>
              </div>
            </div>
            <GlassDialogFooter>
              <GlassDialogClose disabled={savingCourse}>ยกเลิก</GlassDialogClose>
              <GlassDialogClose type="submit" variant="solid" disabled={savingCourse}>
                {savingCourse ? "กำลังบันทึก…" : "บันทึกรายวิชา"}
              </GlassDialogClose>
            </GlassDialogFooter>
          </form>
        </GlassDialogContent>
      </GlassDialog>

      {/* Add Project Dialog */}
      <GlassDialog open={projectOpen} onOpenChange={setProjectOpen}>
        <GlassDialogContent className="w-[min(32rem,calc(100%-1.5rem))] max-h-[90dvh]">
          <GlassDialogIcon>
            <HugeiconsIcon icon={Folder01Icon} />
          </GlassDialogIcon>
          <GlassDialogTitle>เพิ่มหรือแก้ไขโปรเจกต์</GlassDialogTitle>
          <form onSubmit={handleSaveProject} className="flex min-h-0 flex-1 flex-col gap-3">
            <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-1 py-1">
              <Field name="p_name" className="flex flex-col gap-1">
                <FieldLabel className="text-xs font-semibold opacity-75">ชื่อโปรเจกต์</FieldLabel>
                <GlassInput size="md" required placeholder="StudyOS" value={pName} onValueChange={setPName} className="w-full" />
              </Field>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <GlassSelect
                  label="สถานะ"
                  options={PROJECT_STATUS_OPTIONS}
                  value={pStatus}
                  onValueChange={(v) => {
                    if (v) setPStatus(v as ProjectStatus);
                  }}
                  className="w-full"
                />
                <GlassSelect
                  label="เชื่อมรายวิชา"
                  options={courseSelectOptions}
                  value={pCourse ?? "__none__"}
                  onValueChange={(v) => setPCourse(v === "__none__" ? null : v)}
                  className="w-full"
                />
              </div>
              <Field name="p_repo" className="flex flex-col gap-1">
                <FieldLabel className="text-xs font-semibold opacity-75">GitHub / Repo URL</FieldLabel>
                <GlassInput size="md" type="url" placeholder="https://github.com/..." value={pRepo} onValueChange={setPRepo} className="w-full" />
              </Field>
              <Field name="p_milestone" className="flex flex-col gap-1">
                <FieldLabel className="text-xs font-semibold opacity-75">Milestone ถัดไป</FieldLabel>
                <GlassInput size="md" placeholder="เป้าหมายถัดไป" value={pMilestone} onValueChange={setPMilestone} className="w-full" />
              </Field>
              <Field name="p_notes" className="flex flex-col gap-1">
                <FieldLabel className="text-xs font-semibold opacity-75">โน้ตเพิ่มเติม</FieldLabel>
                <GlassInput size="md" placeholder="รายละเอียด" value={pNotes} onValueChange={setPNotes} className="w-full" />
              </Field>
            </div>
            <GlassDialogFooter>
              <GlassDialogClose disabled={savingProject}>ยกเลิก</GlassDialogClose>
              <GlassDialogClose type="submit" variant="solid" disabled={savingProject}>
                {savingProject ? "กำลังบันทึก…" : "บันทึกโปรเจกต์"}
              </GlassDialogClose>
            </GlassDialogFooter>
          </form>
        </GlassDialogContent>
      </GlassDialog>

      {/* Add Resource Dialog */}
      <GlassDialog open={resourceOpen} onOpenChange={setResourceOpen}>
        <GlassDialogContent className="w-[min(32rem,calc(100%-1.5rem))] max-h-[90dvh]">
          <GlassDialogIcon>
            <HugeiconsIcon icon={Link01Icon} />
          </GlassDialogIcon>
          <GlassDialogTitle>เพิ่มลิงก์เอกสาร / โน้ต</GlassDialogTitle>
          <form onSubmit={handleSaveResource} className="flex min-h-0 flex-1 flex-col gap-3">
            <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-1 py-1">
              <Field name="r_title" className="flex flex-col gap-1">
                <FieldLabel className="text-xs font-semibold opacity-75">ชื่อเอกสาร / ลิงก์</FieldLabel>
                <GlassInput size="md" required placeholder="Syllabus 2/2569" value={rTitle} onValueChange={setRTitle} className="w-full" />
              </Field>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <GlassSelect
                  label="ประเภท"
                  options={RESOURCE_KIND_OPTIONS}
                  value={rKind}
                  onValueChange={(v) => {
                    if (v) setRKind(v as ResourceKind);
                  }}
                  className="w-full"
                />
                <GlassSelect
                  label="รายวิชา"
                  options={courseSelectOptions}
                  value={rCourse ?? "__none__"}
                  onValueChange={(v) => setRCourse(v === "__none__" ? null : v)}
                  className="w-full"
                />
              </div>
              <GlassSelect
                label="โปรเจกต์"
                options={projectSelectOptions}
                value={rProject ?? "__none__"}
                onValueChange={(v) => setRProject(v === "__none__" ? null : v)}
                className="w-full"
              />
              <Field name="r_url" className="flex flex-col gap-1">
                <FieldLabel className="text-xs font-semibold opacity-75">URL หรือ Path</FieldLabel>
                <GlassInput size="md" required placeholder="https://..." value={rUrl} onValueChange={setRUrl} className="w-full" />
              </Field>
            </div>
            <GlassDialogFooter>
              <GlassDialogClose disabled={savingResource}>ยกเลิก</GlassDialogClose>
              <GlassDialogClose type="submit" variant="solid" disabled={savingResource}>
                {savingResource ? "กำลังบันทึก…" : "บันทึกลิงก์"}
              </GlassDialogClose>
            </GlassDialogFooter>
          </form>
        </GlassDialogContent>
      </GlassDialog>

      {/* Add Drive Watch Dialog */}
      <GlassDialog open={watchOpen} onOpenChange={setWatchOpen}>
        <GlassDialogContent>
          <GlassDialogIcon>
            <HugeiconsIcon icon={CloudIcon} />
          </GlassDialogIcon>
          <GlassDialogTitle>เพิ่มโฟลเดอร์ Google Drive</GlassDialogTitle>
          <form onSubmit={handleSaveWatch} className="flex flex-col gap-3.5">
            <GlassSelect
              label="รายวิชา"
              options={requiredCourseOptions}
              value={wCourse ?? data.courses[0]?.code ?? null}
              onValueChange={setWCourse}
              className="w-full"
            />
            <Field name="w_folder" className="flex flex-col gap-1">
              <FieldLabel className="text-xs font-semibold opacity-75">Google Drive Folder ID</FieldLabel>
              <GlassInput size="md" required placeholder="1NyGlxSSx9B1yfM_..." value={wFolderId} onValueChange={setWFolderId} className="w-full" />
            </Field>
            <Field name="w_label" className="flex flex-col gap-1">
              <FieldLabel className="text-xs font-semibold opacity-75">ชื่อเรียกโฟลเดอร์</FieldLabel>
              <GlassInput size="md" required placeholder="261449 Lecture Slides" value={wLabel} onValueChange={setWLabel} className="w-full" />
            </Field>
            <GlassDialogFooter>
              <GlassDialogClose disabled={savingWatch}>ยกเลิก</GlassDialogClose>
              <GlassDialogClose type="submit" variant="solid" disabled={savingWatch}>
                {savingWatch ? "กำลังบันทึก…" : "เพิ่มโฟลเดอร์"}
              </GlassDialogClose>
            </GlassDialogFooter>
          </form>
        </GlassDialogContent>
      </GlassDialog>

      {/* Confirm Delete Alert */}
      <GlassDialog alert controller={askDelete.controller}>
        <GlassDialogContent>
          <GlassDialogIcon>
            <HugeiconsIcon icon={Alert02Icon} />
          </GlassDialogIcon>
          <GlassDialogTitle>{deletePrompt.title}</GlassDialogTitle>
          <GlassDialogDescription>{deletePrompt.desc}</GlassDialogDescription>
          <GlassDialogFooter>
            <GlassDialogClose>ยกเลิก</GlassDialogClose>
            <GlassDialogClose variant="solid" value="confirm">
              ลบรายการ
            </GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </div>
  );
}
