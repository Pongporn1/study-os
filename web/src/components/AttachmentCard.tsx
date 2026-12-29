import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { memo } from "react";

import { isSafeExternalUrl } from "@/lib/format";
import type { ResourceKind } from "@/lib/types";

export type AttachmentType =
  | "pdf"
  | "pptx"
  | "docx"
  | "xlsx"
  | "image"
  | "drive"
  | "lms"
  | "repo"
  | "note"
  | "link";

export interface AttachmentCardProps {
  title: string;
  subtitle?: string;
  href?: string | null;
  kind?: ResourceKind | AttachmentType | string;
  previewImageUrl?: string | null;
  size?: "md" | "sm";
  onClick?: () => void;
  onRemove?: () => void;
  className?: string;
}

const TYPE_META: Record<
  Exclude<AttachmentType, "image">,
  {
    badge: string;
    bg: string;
    label: string;
    smallText?: boolean;
  }
> = {
  pdf: { badge: "PDF", bg: "#ef4444", label: "PDF", smallText: true },
  pptx: { badge: "P", bg: "#f97316", label: "Slides" },
  docx: { badge: "W", bg: "#3b82f6", label: "Document" },
  xlsx: { badge: "X", bg: "#16a34a", label: "Spreadsheet" },
  drive: { badge: "D", bg: "#10b981", label: "Google Drive" },
  lms: { badge: "L", bg: "#6366f1", label: "LMS" },
  repo: { badge: "</>", bg: "#8b5cf6", label: "Repository", smallText: true },
  note: { badge: "N", bg: "#0ea5e9", label: "Note" },
  link: { badge: "↗", bg: "#64748b", label: "Link" },
};

export function detectAttachmentType(
  title: string,
  href?: string | null,
  kind?: ResourceKind | AttachmentType | string,
): AttachmentType {
  const lower = `${title} ${href ?? ""}`.toLowerCase();

  if (/\.(png|jpe?g|webp|gif|avif|svg)(\?|#|$)/i.test(lower)) return "image";
  if (/\.pdf(\?|#|$)/i.test(lower)) return "pdf";
  if (/\.(pptx?|key)(\?|#|$)/i.test(lower) || /\bslides?\b/i.test(title)) {
    return "pptx";
  }
  if (/\.(docx?|rtf)(\?|#|$)/i.test(lower)) return "docx";
  if (
    /\.(xlsx?|csv|numbers)(\?|#|$)/i.test(lower) ||
    lower.includes("docs.google.com/spreadsheets") ||
    /\bsheet\b/i.test(title)
  ) {
    return "xlsx";
  }

  if (lower.includes("docs.google.com/presentation")) return "pptx";
  if (lower.includes("docs.google.com/document")) return "docx";
  if (lower.includes("github.com") || lower.includes("gitlab.com")) return "repo";
  if (lower.includes("mango") || lower.includes("canvas") || lower.includes("instructure.com")) {
    return "lms";
  }
  if (lower.includes("drive.google.com/drive/folders")) return "drive";

  if (kind) {
    if (
      kind === "pdf" ||
      kind === "pptx" ||
      kind === "docx" ||
      kind === "xlsx" ||
      kind === "image" ||
      kind === "drive" ||
      kind === "lms" ||
      kind === "repo" ||
      kind === "note" ||
      kind === "link"
    ) {
      return kind;
    }
    if (kind === "drive_folder") return "drive";
    if (kind === "mine_note") return "note";
    if (kind === "syllabus" || kind === "handout") return "pdf";
  }

  if (lower.includes("drive.google.com")) return "drive";
  return "link";
}

export function attachmentDefaultSubtitle(
  type: AttachmentType,
  kind?: ResourceKind | AttachmentType | string,
): string {
  if (kind === "mine_note") return "MINE Book · โน้ตในเครื่อง";
  if (kind === "drive_folder") return "Google Drive Folder";
  if (kind === "syllabus") {
    return type === "lms" ? "CMU LMS · Syllabus" : "PDF · Syllabus";
  }
  if (kind === "handout") {
    if (type === "pptx") return "Slides · สไลด์เรียน";
    if (type === "xlsx") return "Sheet · ตารางกิจกรรม";
    if (type === "lms") return "CMU LMS · เอกสาร";
    return "PDF · Handout";
  }
  if (type === "image") return "Image";
  return TYPE_META[type].label;
}

export const AttachmentCard = memo(function AttachmentCard({
  title,
  subtitle,
  href,
  kind,
  previewImageUrl,
  size = "md",
  onClick,
  onRemove,
  className = "",
}: AttachmentCardProps) {
  const type = detectAttachmentType(title, href, kind);
  const safeHref = isSafeExternalUrl(href) ? href! : null;
  const resolvedSubtitle = subtitle ?? attachmentDefaultSubtitle(type, kind);
  const isCompact = size === "sm";

  const showImg =
    (previewImageUrl && isSafeExternalUrl(previewImageUrl)) ||
    (type === "image" && safeHref);
  const imgSrc =
    previewImageUrl && isSafeExternalUrl(previewImageUrl)
      ? previewImageUrl
      : safeHref;

  const badgeMeta = type === "image" ? TYPE_META.link : TYPE_META[type];

  const innerContent = (
    <>
      {/* Media Tile */}
      <span
        className={`attachment-media flex shrink-0 items-center justify-center overflow-hidden ${
          isCompact ? "h-8 w-8 rounded-[9px]" : "h-10 w-10 rounded-[11px]"
        }`}
      >
        {showImg && imgSrc ? (
          <img
            src={imgSrc}
            alt={title}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        ) : (
          <span
            className={`flex items-center justify-center rounded-[6px] font-bold tracking-tight text-white shadow-sm ${
              isCompact
                ? badgeMeta.smallText
                  ? "h-5 w-5 text-[7.5px]"
                  : "h-5 w-5 text-[10px]"
                : badgeMeta.smallText
                  ? "h-6 w-6 text-[8.5px]"
                  : "h-6 w-6 text-xs"
            }`}
            style={{ background: badgeMeta.bg }}
          >
            {badgeMeta.badge}
          </span>
        )}
      </span>

      {/* Title & Metadata */}
      <span className="min-w-0 flex-1 text-left">
        <span
          className={`block truncate leading-tight font-semibold ${
            isCompact ? "text-[11.5px]" : "text-[13px]"
          }`}
          style={{ color: "var(--text-primary)" }}
        >
          {title}
        </span>
        <span
          className={`mt-0.5 block truncate leading-tight ${
            isCompact ? "text-[10px]" : "text-[11px]"
          }`}
          style={{ color: "var(--text-tertiary)" }}
        >
          {resolvedSubtitle}
        </span>
      </span>
    </>
  );

  const cardClass = `attachment-card relative inline-flex min-w-0 max-w-full items-center ${
    isCompact
      ? "gap-2 rounded-xl px-2 py-1.5"
      : "gap-2.5 rounded-2xl p-2 pr-3.5"
  } ${onRemove ? "pr-8" : ""} ${className}`;

  return (
    <div className="group relative inline-flex max-w-full">
      {safeHref ? (
        <a
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer"
          className={cardClass}
          title={`${title} — ${resolvedSubtitle}`}
        >
          {innerContent}
        </a>
      ) : onClick ? (
        <button
          type="button"
          onClick={onClick}
          className={cardClass}
          title={`${title} — ${resolvedSubtitle}`}
        >
          {innerContent}
        </button>
      ) : (
        <div className={cardClass} title={`${title} — ${resolvedSubtitle}`}>
          {innerContent}
        </div>
      )}

      {onRemove ? (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onRemove();
          }}
          aria-label={`ลบเอกสารแนบ ${title}`}
          title="ลบเอกสารแนบ"
          className="attachment-remove-btn absolute top-1.5 right-1.5 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full opacity-70 transition-opacity hover:opacity-100 md:opacity-0 md:group-hover:opacity-100"
        >
          <HugeiconsIcon icon={Cancel01Icon} className="h-3 w-3" />
        </button>
      ) : null}
    </div>
  );
});
