import {
  RiArchiveDrawerLine,
  RiBookOpenLine,
  RiBriefcase4Line,
  RiCheckboxCircleLine,
  RiCloseLine,
  RiCornerDownLeftLine,
  RiFilePdf2Line,
  RiFileTextLine,
  RiFileWord2Line,
  RiFilmLine,
  RiFolder3Line,
  RiFolderOpenLine,
  RiPushpin2Fill,
  RiRocket2Line,
  RiSearchLine,
  RiUserSmileLine,
} from "@remixicon/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  memo,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import { detectFileBadge, parseTags } from "@/components/course-hub/resource-meta";
import { isA4DocumentResource } from "@/components/course-hub/ResourceContentPreview";
import { courseAccentColor, formatThaiDateShort } from "@/lib/format";
import { tx, useLocale } from "@/lib/i18n";
import type {
  CourseListItem,
  ProjectWithOpenTasks,
  ResourceRow,
  SpaceKind,
  TaskOverviewItem,
} from "@/lib/types";

type SearchScope = "all" | "folders" | "files" | "tasks";

export interface GlobalQuickSearchModalProps {
  open: boolean;
  onClose: () => void;
  courses: CourseListItem[];
  resources: ResourceRow[];
  tasks: TaskOverviewItem[];
  projects: ProjectWithOpenTasks[];
  onOpenFolder: (courseCode: string) => void;
  onOpenFile: (resource: ResourceRow) => void;
  onOpenTask: (task: TaskOverviewItem) => void;
  onOpenProjects: () => void;
}

interface SearchResultItem {
  id: string;
  kind: "folder" | "file" | "task" | "project";
  title: string;
  subtitle: string;
  badge?: string;
  badgeColor?: string;
  archived?: boolean;
  pinned?: boolean;
  score: number;
  icon: ReactNode;
  onSelect: () => void;
}

function renderSpaceIcon(kind: SpaceKind | undefined, color: string): ReactNode {
  switch (kind) {
    case "work":
      return <RiBriefcase4Line className="h-4 w-4 shrink-0" style={{ color }} />;
    case "project":
      return <RiRocket2Line className="h-4 w-4 shrink-0" style={{ color }} />;
    case "personal":
      return <RiUserSmileLine className="h-4 w-4 shrink-0" style={{ color }} />;
    default:
      return <RiFolderOpenLine className="h-4 w-4 shrink-0" style={{ color }} />;
  }
}

function renderResourceResultIcon(r: ResourceRow): ReactNode {
  const badge = detectFileBadge(r);
  switch (badge.ext) {
    case "PDF":
      return <RiFilePdf2Line className="h-4 w-4 shrink-0 text-rose-400" />;
    case "DOC":
      return <RiFileWord2Line className="h-4 w-4 shrink-0 text-sky-400" />;
    case "MP4":
      return <RiFilmLine className="h-4 w-4 shrink-0 text-pink-400" />;
    case "DRV":
      return <RiFolder3Line className="h-4 w-4 shrink-0 text-emerald-400" />;
    default:
      return <RiFileTextLine className="h-4 w-4 shrink-0 text-violet-400" />;
  }
}

export const GlobalQuickSearchModal = memo(function GlobalQuickSearchModal({
  open,
  onClose,
  courses,
  resources,
  tasks,
  projects,
  onOpenFolder,
  onOpenFile,
  onOpenTask,
  onOpenProjects,
}: GlobalQuickSearchModalProps) {
  const locale = useLocale();
  const reducedMotion = Boolean(useReducedMotion());
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [scope, setScope] = useState<SearchScope>("all");
  const [includeArchived, setIncludeArchived] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setScope("all");
    setActiveIndex(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, [open]);

  const courseByCode = useMemo(() => {
    const map = new Map<string, CourseListItem>();
    for (const c of courses) map.set(c.code, c);
    return map;
  }, [courses]);

  const fileCountByCourse = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of resources) {
      if (r.course_code) {
        map.set(r.course_code, (map.get(r.course_code) ?? 0) + 1);
      }
    }
    return map;
  }, [resources]);

  const results = useMemo<SearchResultItem[]>(() => {
    const q = deferredQuery.trim().toLowerCase();
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
    const items: SearchResultItem[] = [];

    const matchScore = (haystack: string, titleLower: string): number => {
      if (tokens.length === 0) return 1;
      for (const tok of tokens) {
        if (!haystack.includes(tok)) return 0;
      }
      if (titleLower === q) return 100;
      if (titleLower.startsWith(q)) return 80;
      if (titleLower.includes(q)) return 60;
      return 35;
    };

    // 1. Folders (Courses / Work / Project / Personal Spaces — Active + Archived history)
    if (scope === "all" || scope === "folders") {
      for (const c of courses) {
        const isArchived = c.archived === 1;
        if (isArchived && !includeArchived) continue;
        const isPinned = c.pinned === 1;
        const haystack = [
          c.code,
          c.name,
          c.term,
          c.group_name ?? "",
          c.instructor ?? "",
          c.space_kind ?? "course",
        ]
          .join(" ")
          .toLowerCase();
        const baseScore = matchScore(haystack, `${c.code} ${c.name}`.toLowerCase());
        if (baseScore <= 0) continue;
        const count = fileCountByCourse.get(c.code) ?? 0;
        const accent = courseAccentColor(c.code);
        items.push({
          id: `folder:${c.code}`,
          kind: "folder",
          title: `${c.code} · ${c.name}`,
          subtitle: [
            c.term,
            c.group_name,
            `${count} ${tx(locale, "ไฟล์", "files")}`,
            c.open_tasks_count > 0
              ? `${c.open_tasks_count} ${tx(locale, "งานค้าง", "open")}`
              : null,
          ]
            .filter(Boolean)
            .join(" · "),
          badge:
            c.space_kind === "work"
              ? tx(locale, "งาน", "Work")
              : c.space_kind === "project"
                ? tx(locale, "โปรเจกต์", "Project")
                : c.space_kind === "personal"
                  ? tx(locale, "ส่วนตัว", "Personal")
                  : tx(locale, "โฟลเดอร์", "Course"),
          badgeColor: accent,
          archived: isArchived,
          pinned: isPinned,
          score: baseScore + (isPinned ? 20 : 0) + (isArchived ? -12 : 10),
          icon: renderSpaceIcon(c.space_kind, accent),
          onSelect: () => {
            onOpenFolder(c.code);
            onClose();
          },
        });
      }
    }

    // 2. Files & Documents across ALL folders (including archived courses' files!)
    if (scope === "all" || scope === "files") {
      for (const r of resources) {
        const parentCourse = r.course_code ? courseByCode.get(r.course_code) : null;
        const isArchived = parentCourse?.archived === 1;
        if (isArchived && !includeArchived) continue;
        const tagsText = parseTags(r.tags_json).join(" ");
        const haystack = [
          r.title,
          r.course_code ?? "",
          parentCourse?.name ?? "",
          r.subfolder ?? "",
          r.summary ?? "",
          tagsText,
        ]
          .join(" ")
          .toLowerCase();
        const baseScore = matchScore(haystack, r.title.toLowerCase());
        if (baseScore <= 0) continue;
        // When query is empty, prioritize recent A4 docs & guides without flooding the list
        if (tokens.length === 0 && scope === "all" && items.length >= 12) continue;
        const badge = detectFileBadge(r);
        items.push({
          id: `file:${r.id}`,
          kind: "file",
          title: r.title,
          subtitle: [
            r.course_code,
            r.subfolder,
            isA4DocumentResource(r) ? tx(locale, "เปิดอ่านแบบ A4", "A4 Popup") : null,
          ]
            .filter(Boolean)
            .join(" · "),
          badge: badge.ext,
          badgeColor: badge.color,
          archived: isArchived,
          score: baseScore + (isArchived ? -10 : 4),
          icon: renderResourceResultIcon(r),
          onSelect: () => {
            onOpenFile(r);
            onClose();
          },
        });
      }
    }

    // 3. Tasks & Exams
    if (scope === "all" || scope === "tasks") {
      for (const t of tasks) {
        const parentCourse = t.course_code ? courseByCode.get(t.course_code) : null;
        const isArchived = parentCourse?.archived === 1;
        if (isArchived && !includeArchived) continue;
        const haystack = [
          t.title,
          t.course_code ?? "",
          t.type,
          t.notes ?? "",
        ]
          .join(" ")
          .toLowerCase();
        const baseScore = matchScore(haystack, t.title.toLowerCase());
        if (baseScore <= 0) continue;
        if (tokens.length === 0 && t.status === "done") continue;
        items.push({
          id: `task:${t.id}`,
          kind: "task",
          title: t.title,
          subtitle: [
            t.course_code,
            t.due_at ? formatThaiDateShort(t.due_at.slice(0, 10), locale) : null,
            t.status === "done" ? tx(locale, "เสร็จแล้ว", "Done") : null,
          ]
            .filter(Boolean)
            .join(" · "),
          badge: t.type === "exam" ? tx(locale, "สอบ", "Exam") : tx(locale, "งาน", "Task"),
          badgeColor: t.type === "exam" ? "#ef4444" : "#f59e0b",
          archived: isArchived,
          score: baseScore + (t.status === "done" ? -15 : 5),
          icon: (
            <RiCheckboxCircleLine
              className="h-4 w-4 shrink-0"
              style={{
                color: t.status === "done" ? "var(--success)" : "var(--warning)",
              }}
            />
          ),
          onSelect: () => {
            onOpenTask(t);
            onClose();
          },
        });
      }
    }

    // 4. Projects
    if (scope === "all" || scope === "folders") {
      for (const p of projects) {
        const haystack = [p.name, p.course_code ?? "", p.next_milestone ?? "", p.notes ?? ""]
          .join(" ")
          .toLowerCase();
        const baseScore = matchScore(haystack, p.name.toLowerCase());
        if (baseScore <= 0) continue;
        items.push({
          id: `proj:${p.id}`,
          kind: "project",
          title: p.name,
          subtitle: p.next_milestone || p.notes || tx(locale, "โปรเจกต์", "Project"),
          badge: tx(locale, "โปรเจกต์", "Project"),
          badgeColor: "#8b5cf6",
          score: baseScore,
          icon: <RiRocket2Line className="h-4 w-4 shrink-0 text-violet-400" />,
          onSelect: () => {
            onOpenProjects();
            onClose();
          },
        });
      }
    }

    return items.sort((a, b) => b.score - a.score).slice(0, 32);
  }, [
    deferredQuery,
    scope,
    includeArchived,
    courses,
    resources,
    tasks,
    projects,
    courseByCode,
    fileCountByCourse,
    locale,
    onOpenFolder,
    onOpenFile,
    onOpenTask,
    onOpenProjects,
    onClose,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [deferredQuery, scope, includeArchived]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((idx) => (results.length > 0 ? (idx + 1) % results.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((idx) =>
          results.length > 0 ? (idx - 1 + results.length) % results.length : 0,
        );
      } else if (e.key === "Enter") {
        const picked = results[activeIndex];
        if (picked) {
          e.preventDefault();
          picked.onSelect();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, results, activeIndex, onClose]);

  if (typeof document === "undefined") return null;

  const archivedCoursesCount = courses.filter((c) => c.archived === 1).length;

  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div
          key="cmdk-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reducedMotion ? 0.06 : 0.14 }}
          className="fixed inset-0 z-[140] flex items-start justify-center bg-slate-950/65 px-3 pt-[8vh] backdrop-blur-md sm:pt-[11vh]"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label={tx(locale, "ค้นหาเร็วข้ามทุกโฟลเดอร์", "Global Quick Search")}
        >
          <motion.div
            key="cmdk-panel"
            initial={
              reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -10 }
            }
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: -6 }
            }
            transition={
              reducedMotion
                ? { duration: 0.08 }
                : { type: "spring", stiffness: 420, damping: 32, mass: 0.8 }
            }
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[76dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl shadow-2xl"
            style={{
              background: "var(--bg-card)",
              border: "1px solid var(--border-strong)",
              backdropFilter: "blur(24px) saturate(170%)",
              WebkitBackdropFilter: "blur(24px) saturate(170%)",
            }}
          >
            {/* Spotlight Search Input Row */}
            <div
              className="flex items-center gap-2.5 border-b px-4 py-3"
              style={{ borderColor: "var(--border-outer)" }}
            >
              <RiSearchLine
                className="h-4.5 w-4.5 shrink-0"
                style={{ color: "var(--accent)" }}
              />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={tx(
                  locale,
                  "ค้นหาโฟลเดอร์ รายวิชา ไฟล์ PDF/วิดีโอ งาน หรือประวัติเก่าทั้งหมด…",
                  "Search folders, courses, PDFs, videos, tasks, or archived history…",
                )}
                className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[var(--text-tertiary)]"
                style={{ color: "var(--text-primary)" }}
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--bg-inset)]"
                  style={{ color: "var(--text-tertiary)" }}
                  aria-label="Clear"
                >
                  <RiCloseLine className="h-4 w-4" />
                </button>
              ) : null}
              <kbd
                className="hidden rounded-md px-1.5 py-0.5 font-mono text-[10px] sm:inline"
                style={{
                  background: "var(--bg-inset)",
                  color: "var(--text-tertiary)",
                  border: "1px solid var(--border-outer)",
                }}
              >
                ESC
              </kbd>
            </div>

            {/* Scope Filters + Include Archive Toggle */}
            <div
              className="flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2"
              style={{
                borderColor: "var(--border-outer)",
                background: "var(--bg-inset)",
              }}
            >
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: "all", label: tx(locale, "ทั้งหมด", "All") },
                    { id: "folders", label: tx(locale, "โฟลเดอร์", "Folders") },
                    { id: "files", label: tx(locale, "ไฟล์เอกสาร", "Files") },
                    { id: "tasks", label: tx(locale, "งาน & สอบ", "Tasks") },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setScope(tab.id)}
                    className={`feed-filter-pill ${scope === tab.id ? "active" : ""}`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setIncludeArchived((v) => !v)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors"
                style={{
                  background: includeArchived ? "var(--accent-soft)" : "var(--bg-card)",
                  color: includeArchived ? "var(--accent)" : "var(--text-tertiary)",
                  border: "1px solid var(--border-outer)",
                }}
              >
                <RiArchiveDrawerLine className="h-3 w-3" />
                <span>
                  {tx(locale, "รวมประวัติเก่า", "Include Archive")}
                  {archivedCoursesCount > 0 ? ` (${archivedCoursesCount})` : ""}
                </span>
              </button>
            </div>

            {/* Results List */}
            <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto p-2">
              {results.length === 0 ? (
                <div
                  className="flex flex-col items-center justify-center gap-2 py-12 text-center text-xs"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  <RiBookOpenLine className="h-7 w-7 opacity-40" />
                  <span>
                    {tx(
                      locale,
                      `ไม่พบรายการที่ตรงกับ "${query}"`,
                      `No matches found for "${query}"`,
                    )}
                  </span>
                </div>
              ) : (
                <div className="space-y-0.5">
                  {results.map((item, idx) => {
                    const active = idx === activeIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={item.onSelect}
                        className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors"
                        style={{
                          background: active ? "var(--bg-elevated)" : "transparent",
                        }}
                      >
                        <div
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                          style={{
                            background: "var(--bg-inset)",
                            border: "1px solid var(--border-outer)",
                          }}
                        >
                          {item.icon}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-[13px] font-semibold">
                              {item.title}
                            </span>
                            {item.pinned ? (
                              <RiPushpin2Fill
                                className="h-3 w-3 shrink-0"
                                style={{ color: "var(--warning)" }}
                              />
                            ) : null}
                            {item.archived ? (
                              <span
                                className="shrink-0 rounded px-1.5 py-0.2 text-[9.5px] font-semibold"
                                style={{
                                  background: "var(--bg-inset)",
                                  color: "var(--text-tertiary)",
                                  border: "1px solid var(--border-outer)",
                                }}
                              >
                                {tx(locale, "ประวัติ", "Archived")}
                              </span>
                            ) : null}
                          </div>
                          {item.subtitle ? (
                            <div
                              className="truncate text-[11px]"
                              style={{ color: "var(--text-tertiary)" }}
                            >
                              {item.subtitle}
                            </div>
                          ) : null}
                        </div>
                        {item.badge ? (
                          <span
                            className="hidden shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold sm:inline"
                            style={{
                              background: `${item.badgeColor ?? "#64748b"}20`,
                              color: item.badgeColor ?? "var(--text-secondary)",
                            }}
                          >
                            {item.badge}
                          </span>
                        ) : null}
                        {active ? (
                          <RiCornerDownLeftLine
                            className="h-3.5 w-3.5 shrink-0 opacity-60"
                            style={{ color: "var(--text-secondary)" }}
                          />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer Keyboard Hints */}
            <div
              className="flex items-center justify-between gap-2 border-t px-4 py-2 text-[10.5px]"
              style={{
                borderColor: "var(--border-outer)",
                background: "var(--bg-inset)",
                color: "var(--text-tertiary)",
              }}
            >
              <div className="flex items-center gap-3">
                <span>↑↓ {tx(locale, "เลื่อน", "Navigate")}</span>
                <span>↵ {tx(locale, "เปิดทันที", "Open")}</span>
                <span>ESC {tx(locale, "ปิด", "Close")}</span>
              </div>
              <span className="tabular-nums">
                {results.length} {tx(locale, "รายการ", "results")}
              </span>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
});

export default GlobalQuickSearchModal;
