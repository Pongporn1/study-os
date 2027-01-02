import {
  RiArchiveDrawerLine,
  RiBriefcase4Line,
  RiFilePdf2Line,
  RiFileTextLine,
  RiFilmLine,
  RiFolder3Line,
  RiInboxUnarchiveLine,
  RiLinksLine,
  RiPushpin2Fill,
  RiPushpin2Line,
  RiRocket2Line,
  RiUserSmileLine,
} from "@remixicon/react";
import { motion, useReducedMotion } from "motion/react";
import { memo, useMemo, useState } from "react";

import { detectAttachmentType } from "@/components/AttachmentCard";
import { tx, useLocale } from "@/lib/i18n";
import type { ResourceRow, SpaceKind } from "@/lib/types";

/** Unified smooth macOS / Apple-style folder silhouette in a 260×200 coordinate space. */
export const FOLDER_SILHOUETTE_PATH =
  "M 20 2 H 82 C 92 2 98 6 104 14 C 110 22 116 25 126 25 H 240 C 250 25 258 33 258 43 V 180 C 258 190 250 198 240 198 H 20 C 10 198 2 190 2 180 V 20 C 2 10 10 2 20 2 Z";

interface CourseFolderCardProps {
  code: string;
  name: string;
  term?: string;
  spaceKind?: SpaceKind;
  groupName?: string | null;
  pinned?: boolean;
  archived?: boolean;
  color: string;
  resources: ResourceRow[];
  selected: boolean;
  onSelect: () => void;
  onTogglePin?: () => void;
  onToggleArchive?: () => void;
}

interface PreviewCardVisual {
  label: string;
  gradient: string;
  accent: string;
  isVideo?: boolean;
  isPdf?: boolean;
  isDoc?: boolean;
  isDrive?: boolean;
}

function getPreviewVisual(res: ResourceRow, fallbackColor: string): PreviewCardVisual {
  const lower = res.title.toLowerCase();
  const mime = (res.mime_type ?? "").toLowerCase();

  if (mime.startsWith("video/") || /\.(mp4|mov|webm|m4v)$/i.test(lower)) {
    return {
      label: "MP4",
      gradient: "linear-gradient(145deg, #f43f5e 0%, #fb7185 45%, #be123c 100%)",
      accent: "#fda4af",
      isVideo: true,
    };
  }
  if (mime.includes("pdf") || lower.endsWith(".pdf")) {
    return {
      label: "PDF",
      gradient: "linear-gradient(145deg, #ef4444 0%, #f97316 100%)",
      accent: "#fecaca",
      isPdf: true,
    };
  }
  if (mime.includes("markdown") || lower.endsWith(".md")) {
    return {
      label: "MD",
      gradient: "linear-gradient(145deg, #6366f1 0%, #8b5cf6 100%)",
      accent: "#c4b5fd",
      isDoc: true,
    };
  }
  const kindType = res.url
    ? detectAttachmentType(res.title, res.url, res.kind)
    : "note";
  switch (kindType) {
    case "docx":
      return {
        label: "DOC",
        gradient: "linear-gradient(145deg, #2563eb 0%, #38bdf8 100%)",
        accent: "#bae6fd",
        isDoc: true,
      };
    case "pptx":
      return {
        label: "PPT",
        gradient: "linear-gradient(145deg, #ea580c 0%, #fbbf24 100%)",
        accent: "#fde68a",
        isPdf: true,
      };
    case "xlsx":
      return {
        label: "XLS",
        gradient: "linear-gradient(145deg, #16a34a 0%, #34d399 100%)",
        accent: "#a7f3d0",
        isDoc: true,
      };
    case "drive":
      return {
        label: "DRV",
        gradient: "linear-gradient(145deg, #059669 0%, #10b981 100%)",
        accent: "#a7f3d0",
        isDrive: true,
      };
    case "lms":
      return {
        label: "LMS",
        gradient: "linear-gradient(145deg, #4f46e5 0%, #06b6d4 100%)",
        accent: "#a5f3fc",
        isDoc: true,
      };
    default:
      return {
        label: "FILE",
        gradient: `linear-gradient(145deg, ${fallbackColor} 0%, #0f172a 100%)`,
        accent: "#e2e8f0",
        isDoc: true,
      };
  }
}

/** Picks up to 3 visually distinct resources so the frosted pocket glows with varied file art. */
function selectPreviewItems(resources: ResourceRow[]): ResourceRow[] {
  if (resources.length <= 3) return resources;
  const picked: ResourceRow[] = [];
  const seenBuckets = new Set<string>();
  const bucketOf = (r: ResourceRow): string => {
    const l = r.title.toLowerCase();
    const m = (r.mime_type ?? "").toLowerCase();
    if (m.startsWith("video/") || /\.(mp4|mov|webm)$/i.test(l)) return "vid";
    if (m.includes("pdf") || l.endsWith(".pdf")) return "pdf";
    if (m.includes("markdown") || l.endsWith(".md")) return "md";
    return r.category ?? r.kind ?? "other";
  };

  for (const r of resources) {
    if (r.kind === "drive_folder") continue;
    const b = bucketOf(r);
    if (!seenBuckets.has(b)) {
      seenBuckets.add(b);
      picked.push(r);
      if (picked.length === 3) return picked;
    }
  }
  for (const r of resources) {
    if (!picked.includes(r)) {
      picked.push(r);
      if (picked.length === 3) break;
    }
  }
  return picked;
}

const SPRING_FAST = {
  type: "spring" as const,
  stiffness: 380,
  damping: 28,
  mass: 0.8,
};

/**
 * Apple / Cosmos-style Frosted Glass Pocket Folder with dynamic 0/1/2/3+ fanning file previews.
 * Translucent lower frosted pocket lets tucked preview cards subtly bleed color & blur through.
 */
export const CourseFolderCard = memo(function CourseFolderCard({
  code,
  name,
  term,
  spaceKind = "course",
  groupName,
  pinned = false,
  archived = false,
  color,
  resources,
  selected,
  onSelect,
  onTogglePin,
  onToggleArchive,
}: CourseFolderCardProps) {
  const locale = useLocale();
  const reduceMotion = useReducedMotion();
  const [hovered, setHovered] = useState(false);

  const count = resources.length;
  const previewFiles = useMemo(() => selectPreviewItems(resources), [resources]);
  const fanned = hovered || selected;

  const spaceBadge =
    spaceKind === "work"
      ? { label: tx(locale, "งาน", "Work"), Icon: RiBriefcase4Line, tone: "#0ea5e9" }
      : spaceKind === "project"
        ? { label: tx(locale, "โปรเจกต์", "Project"), Icon: RiRocket2Line, tone: "#8b5cf6" }
        : spaceKind === "personal"
          ? { label: tx(locale, "ส่วนตัว", "Personal"), Icon: RiUserSmileLine, tone: "#10b981" }
          : null;

  // Arrange 3 cards as [left, center-hero, right] so center card renders on top like the reference
  const cardPose = (idx: number, total: number) => {
    if (total === 1) {
      return {
        zIndex: 3,
        rest: { x: 0, y: 2, rotate: 0, scale: 1 },
        hover: { x: 0, y: -10, rotate: 0, scale: 1.04 },
      };
    }
    if (total === 2) {
      if (idx === 0) {
        return {
          zIndex: 2,
          rest: { x: -24, y: 6, rotate: -7, scale: 0.94 },
          hover: { x: -32, y: -6, rotate: -10, scale: 0.98 },
        };
      }
      return {
        zIndex: 3,
        rest: { x: 24, y: 4, rotate: 7, scale: 0.96 },
        hover: { x: 32, y: -8, rotate: 10, scale: 1.0 },
      };
    }
    // 3 cards: idx 0 = left, idx 1 = center (hero on top!), idx 2 = right
    if (idx === 0) {
      return {
        zIndex: 2,
        rest: { x: -42, y: 11, rotate: -10, scale: 0.89 },
        hover: { x: -50, y: -1, rotate: -14, scale: 0.93 },
      };
    }
    if (idx === 1) {
      return {
        zIndex: 4,
        rest: { x: 0, y: 0, rotate: 0, scale: 1 },
        hover: { x: 0, y: -12, rotate: 0, scale: 1.05 },
      };
    }
    return {
      zIndex: 3,
      rest: { x: 42, y: 12, rotate: 10, scale: 0.89 },
      hover: { x: 50, y: 0, rotate: 14, scale: 0.93 },
    };
  };

  return (
    <motion.div
      layout={!reduceMotion}
      initial={reduceMotion ? false : { opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={reduceMotion ? undefined : { opacity: 0, scale: 0.92 }}
      transition={SPRING_FAST}
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      aria-pressed={selected}
      data-open={fanned ? "true" : "false"}
      className={`frosted-folder group relative aspect-[13/10] w-full cursor-pointer select-none outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-transparent ${
        selected ? "is-selected" : ""
      } ${archived ? "opacity-75 hover:opacity-100" : ""}`}
    >
      {/* Layer 1: Unified Smooth Folder Back Silhouette (SVG) */}
      <svg
        viewBox="0 0 260 200"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="frosted-folder-back pointer-events-none absolute inset-0 z-[1] h-full w-full"
      >
        <path
          d={FOLDER_SILHOUETTE_PATH}
          className="frosted-folder-back-fill"
          strokeWidth="1.25"
        />
      </svg>

      {/* Subtle course accent glow tucked deep inside the folder well */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-4 top-[18%] bottom-[22%] z-[2] rounded-2xl opacity-20 blur-xl transition-opacity duration-300 group-hover:opacity-35"
        style={{ background: color }}
      />

      {/* Top-Left Status Pills inside the folder tab */}
      <div className="pointer-events-none absolute top-[4%] left-[5%] z-20 flex items-center gap-1">
        {pinned && !onTogglePin ? (
          <span
            className="inline-flex h-4.5 w-4.5 items-center justify-center rounded-full"
            style={{
              background: "var(--warning-soft)",
              color: "var(--warning)",
            }}
            title={tx(locale, "ปักหมุดไว้ด้านบน", "Pinned")}
          >
            <RiPushpin2Fill className="h-2.5 w-2.5" />
          </span>
        ) : null}
        {archived ? (
          <span
            className="rounded-full px-1.5 py-0.2 text-[9px] font-bold"
            style={{
              background: "var(--bg-card)",
              color: "var(--text-tertiary)",
              border: "1px solid var(--border-outer)",
            }}
          >
            {tx(locale, "ประวัติ", "Archived")}
          </span>
        ) : spaceBadge ? (
          <span
            className="inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.2 text-[9px] font-bold"
            style={{
              background: `${spaceBadge.tone}24`,
              color: spaceBadge.tone,
            }}
          >
            <spaceBadge.Icon className="h-2.5 w-2.5" />
            <span>{spaceBadge.label}</span>
          </span>
        ) : (
          <span
            className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.2 font-mono text-[9.5px] font-bold"
            style={{
              color: "var(--text-secondary)",
            }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ background: color }}
            />
            <span>{code}</span>
          </span>
        )}
      </div>

      {/* Top-Right Quick Actions (Pin & Archive / Restore) */}
      {onTogglePin || onToggleArchive ? (
        <div
          className={`absolute top-[16%] right-[4.5%] z-30 flex items-center gap-1 transition-opacity duration-150 ${
            pinned || archived
              ? "opacity-95 sm:opacity-80 sm:group-hover:opacity-100"
              : "opacity-85 sm:opacity-0 sm:group-hover:opacity-100"
          }`}
        >
          {onTogglePin && !archived ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTogglePin();
              }}
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full shadow-xs transition-transform hover:scale-105"
              style={{
                background: pinned ? "var(--warning-soft)" : "var(--bg-card)",
                color: pinned ? "var(--warning)" : "var(--text-secondary)",
                border: "1px solid var(--border-outer)",
              }}
              title={
                pinned
                  ? tx(locale, "เลิกปักหมุด", "Unpin folder")
                  : tx(locale, "ปักหมุดโฟลเดอร์", "Pin folder")
              }
              aria-label={
                pinned
                  ? tx(locale, "เลิกปักหมุด", "Unpin folder")
                  : tx(locale, "ปักหมุดโฟลเดอร์", "Pin folder")
              }
            >
              {pinned ? (
                <RiPushpin2Fill className="h-3 w-3" />
              ) : (
                <RiPushpin2Line className="h-3 w-3" />
              )}
            </button>
          ) : null}
          {onToggleArchive ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleArchive();
              }}
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full shadow-xs transition-transform hover:scale-105"
              style={{
                background: "var(--bg-card)",
                color: archived ? "var(--success)" : "var(--text-secondary)",
                border: "1px solid var(--border-outer)",
              }}
              title={
                archived
                  ? tx(locale, "กู้คืนกลับมาใช้งาน", "Restore to active")
                  : tx(locale, "เก็บเข้าคลังประวัติ (Archive)", "Archive to history")
              }
              aria-label={
                archived
                  ? tx(locale, "กู้คืนกลับมาใช้งาน", "Restore to active")
                  : tx(locale, "เก็บเข้าคลังประวัติ", "Archive folder")
              }
            >
              {archived ? (
                <RiInboxUnarchiveLine className="h-3 w-3" />
              ) : (
                <RiArchiveDrawerLine className="h-3 w-3" />
              )}
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Layer 2: Dynamic Peeking File Preview Cards (0 = empty, 1 / 2 / 3 fanned behind frosted pocket) */}
      {previewFiles.length > 0 ? (
        <div className="pointer-events-none absolute inset-x-[6%] top-[16%] bottom-[16%] z-[5] flex items-start justify-center">
          {previewFiles.map((res, idx) => {
            const pose = cardPose(idx, previewFiles.length);
            const vis = getPreviewVisual(res, color);
            const isHero =
              previewFiles.length === 1 ||
              (previewFiles.length === 3 && idx === 1);

            return (
              <motion.div
                key={res.id}
                initial={
                  reduceMotion
                    ? false
                    : { opacity: 0, y: 24, scale: 0.85, rotate: 0 }
                }
                animate={
                  reduceMotion
                    ? { opacity: 1, ...pose.rest }
                    : { opacity: 1, ...(fanned ? pose.hover : pose.rest) }
                }
                transition={SPRING_FAST}
                style={{
                  zIndex: pose.zIndex,
                  background: vis.gradient,
                }}
                className={`frosted-preview-sheet absolute top-[4%] flex flex-col justify-between overflow-hidden rounded-[12px] p-2 text-white shadow-md ${
                  isHero ? "h-[68%] w-[52%]" : "h-[62%] w-[46%]"
                }`}
              >
                {/* Top miniature badge + icon */}
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-0.5 rounded-md bg-black/28 px-1.5 py-0.5 text-[7.5px] font-extrabold tracking-wider uppercase backdrop-blur-xs">
                    {vis.isVideo ? (
                      <RiFilmLine className="h-2.5 w-2.5" />
                    ) : vis.isPdf ? (
                      <RiFilePdf2Line className="h-2.5 w-2.5" />
                    ) : vis.isDrive ? (
                      <RiFolder3Line className="h-2.5 w-2.5" />
                    ) : vis.isDoc ? (
                      <RiFileTextLine className="h-2.5 w-2.5" />
                    ) : (
                      <RiLinksLine className="h-2.5 w-2.5" />
                    )}
                    <span>{vis.label}</span>
                  </span>
                  <span
                    className="h-1.5 w-1.5 rounded-full opacity-80"
                    style={{ background: vis.accent }}
                  />
                </div>

                {/* Miniature artwork / title peek */}
                <div className="space-y-1">
                  <div className="line-clamp-2 text-[8.5px] leading-tight font-semibold text-white/95 drop-shadow-xs">
                    {res.title}
                  </div>
                  <div className="flex items-center gap-1 opacity-55">
                    <div className="h-1 w-3/5 rounded-full bg-white" />
                    <div className="h-1 w-1/4 rounded-full bg-white/70" />
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      ) : null}

      {/* Layer 3: Signature Frosted Glass Lower Pocket (blurs & bleeds card colors underneath) */}
      <div className="frosted-folder-pocket absolute inset-x-[1.5px] bottom-[1.5px] z-[10] flex h-[54%] flex-col justify-end rounded-[16px] px-4 pb-3.5 pt-2.5">
        <div className="min-w-0">
          <div className="truncate text-[14.5px] leading-tight font-semibold tracking-tight">
            {name}
          </div>
          <div
            className="mt-0.5 flex items-center gap-1.5 truncate text-[12px] font-medium tabular-nums"
            style={{
              color: selected ? "var(--accent)" : "var(--text-secondary)",
            }}
          >
            <span>
              {count === 0
                ? tx(locale, "ว่างอยู่", "Empty")
                : tx(locale, `${count} ไฟล์`, `${count} ${count === 1 ? "file" : "files"}`)}
            </span>
            {groupName || term ? (
              <>
                <span className="opacity-45">·</span>
                <span className="truncate opacity-80">{groupName ?? term}</span>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </motion.div>
  );
});
