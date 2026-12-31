import { memo } from "react";

import { detectAttachmentType } from "@/components/AttachmentCard";
import type { ResourceRow } from "@/lib/types";

interface CourseFolderCardProps {
  code: string;
  name: string;
  color: string;
  resources: ResourceRow[];
  selected: boolean;
  onSelect: () => void;
}

const SHEET_BADGE: Record<string, { label: string; bg: string }> = {
  pdf: { label: "PDF", bg: "#ef4444" },
  pptx: { label: "P", bg: "#f97316" },
  docx: { label: "W", bg: "#3b82f6" },
  xlsx: { label: "X", bg: "#16a34a" },
  drive: { label: "D", bg: "#10b981" },
  lms: { label: "L", bg: "#6366f1" },
  repo: { label: "</>", bg: "#8b5cf6" },
  note: { label: "N", bg: "#0ea5e9" },
  image: { label: "IMG", bg: "#ec4899" },
  link: { label: "↗", bg: "#64748b" },
};

/**
 * Interactive 3D Animated Course Folder (macOS style).
 * Hovering or selecting tilts the front flap in 3D and fans out up to 3 real document sheets from D1.
 */
export const CourseFolderCard = memo(function CourseFolderCard({
  code,
  name,
  color,
  resources,
  selected,
  onSelect,
}: CourseFolderCardProps) {
  const previewFiles = resources.slice(0, 3);
  const count = resources.length;

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      data-open={selected ? "true" : "false"}
      className={`study-folder group relative flex w-full cursor-pointer flex-col items-center rounded-2xl px-3 pt-7 pb-3 text-left outline-none ${
        selected ? "is-selected" : ""
      }`}
    >
      {/* 3D Folder Assembly */}
      <div className="folder-stage relative h-[86px] w-[124px]">
        {/* Folder Back Tab */}
        <div
          className="folder-tab absolute top-0 left-0 h-4 w-12 rounded-t-lg"
          style={{
            background: `linear-gradient(180deg, ${color}dd 0%, ${color}99 100%)`,
          }}
        />

        {/* Folder Back Plate */}
        <div
          className="folder-back absolute inset-x-0 top-2.5 bottom-0 rounded-xl"
          style={{
            background: `linear-gradient(160deg, ${color}cc 0%, ${color}77 100%)`,
            boxShadow: `inset 0 1px 0 rgba(255,255,255,0.35), 0 10px 24px -10px ${color}88`,
          }}
        />

        {/* Peeking Real Document Sheets (fan out smoothly on hover/open) */}
        <div className="folder-sheets pointer-events-none absolute inset-x-2 top-3 bottom-2">
          {(previewFiles.length > 0
            ? previewFiles
            : [
                {
                  id: `${code}-empty`,
                  title: "ยังไม่มีเอกสาร",
                  kind: "handout" as const,
                  url: "",
                },
              ]
          ).map((res, idx) => {
            const type = res.url
              ? detectAttachmentType(res.title, res.url, res.kind)
              : "note";
            const badge = SHEET_BADGE[type] ?? SHEET_BADGE.link;
            const slotClass =
              idx === 0
                ? "folder-sheet-0"
                : idx === 1
                  ? "folder-sheet-1"
                  : "folder-sheet-2";

            return (
              <div
                key={res.id}
                className={`folder-sheet ${slotClass} absolute inset-x-1 top-1 flex h-[54px] flex-col justify-between rounded-lg p-1.5`}
              >
                <div className="flex items-center gap-1">
                  <span
                    className="flex h-3.5 min-w-3.5 shrink-0 items-center justify-center rounded px-1 text-[7px] font-bold text-white"
                    style={{ background: badge.bg }}
                  >
                    {badge.label}
                  </span>
                  <span className="truncate text-[8px] font-semibold text-slate-700 dark:text-slate-200">
                    {res.title}
                  </span>
                </div>
                <div className="space-y-1 opacity-40">
                  <div className="h-1 w-4/5 rounded-full bg-slate-400 dark:bg-slate-500" />
                  <div className="h-1 w-3/5 rounded-full bg-slate-400 dark:bg-slate-500" />
                </div>
              </div>
            );
          })}
        </div>

        {/* Solid Specular 3D Front Flap (always sits in front of the tucked document sheets) */}
        <div
          className="folder-front absolute inset-x-0 top-5 bottom-0 flex flex-col justify-between rounded-xl p-2.5"
          style={{
            background: `linear-gradient(155deg, ${color}fc 0%, ${color}ea 100%)`,
            border: "1px solid rgba(255, 255, 255, 0.36)",
            boxShadow: `inset 0 1.5px 0 rgba(255, 255, 255, 0.5), 0 8px 20px -8px rgba(0, 0, 0, 0.45)`,
          }}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="rounded-md bg-black/22 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-tight text-white">
              {code}
            </span>
            <span className="rounded-full bg-white/22 px-1.5 py-0.5 text-[9.5px] font-bold text-white tabular-nums">
              {count} ไฟล์
            </span>
          </div>
          <div className="truncate text-[10.5px] font-semibold text-white/95 drop-shadow-xs">
            {name}
          </div>
        </div>
      </div>

      {/* Caption under folder */}
      <div className="mt-2.5 w-full text-center">
        <div className="truncate text-xs font-semibold">{name}</div>
        <div
          className="mt-0.5 text-[10.5px]"
          style={{ color: selected ? "var(--accent)" : "var(--text-tertiary)" }}
        >
          {selected ? "กำลังเปิดดูเอกสาร" : `${code} · ${count} เอกสาร`}
        </div>
      </div>
    </button>
  );
});
