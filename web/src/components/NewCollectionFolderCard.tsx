import { RiAddLine, RiEqualizerLine, RiLoader4Line } from "@remixicon/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { memo, useEffect, useRef, useState } from "react";

import { FOLDER_SILHOUETTE_PATH } from "@/components/CourseFolderCard";
import { tx, useLocale } from "@/lib/i18n";
import type { SpaceKind } from "@/lib/types";

interface QuickCreateFolderPayload {
  code: string;
  name: string;
  term: string;
  spaceKind: SpaceKind;
}

interface NewCollectionFolderCardProps {
  existingCodes: string[];
  defaultTerm: string;
  defaultSpaceKind: SpaceKind;
  onQuickCreate: (payload: QuickCreateFolderPayload) => Promise<void>;
  onOpenAdvancedModal?: (prefill: { code: string; name: string }) => void;
}

/**
 * Parses a single quick-input string into { code, name }:
 * - "261499 AI Systems" -> code: "261499", name: "AI Systems"
 * - "CS-101 Algorithms" -> code: "CS-101", name: "Algorithms"
 * - "Retro tech"        -> code: "RETRO-TECH", name: "Retro tech"
 * - "เตรียมสอบ Final"   -> code: "COL-FINAL" (or unique slug), name: "เตรียมสอบ Final"
 */
function parseQuickFolderInput(
  rawInput: string,
  existingCodes: string[],
): { code: string; name: string } {
  const trimmed = rawInput.trim();
  const existingSet = new Set(existingCodes.map((c) => c.toUpperCase()));

  let baseCode = "";
  let name = trimmed;

  // Check if user started with an explicit course code (e.g. "261499 Software Eng" or "CS101 Intro")
  const leadingCode = /^([A-Za-z0-9][A-Za-z0-9_-]{2,11})\s+(.+)$/.exec(trimmed);
  if (leadingCode && /\d/.test(leadingCode[1]!)) {
    baseCode = leadingCode[1]!.toUpperCase();
    name = leadingCode[2]!.trim();
  } else {
    const asciiSlug = trimmed
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 14);
    baseCode = asciiSlug.length >= 2 ? asciiSlug : `SPACE-${Date.now().toString(36).slice(-4).toUpperCase()}`;
  }

  let candidate = baseCode;
  let suffix = 2;
  while (existingSet.has(candidate.toUpperCase())) {
    candidate = `${baseCode.slice(0, 11)}-${suffix}`;
    suffix += 1;
  }

  return { code: candidate, name };
}

const SPRING_LAYOUT = {
  type: "spring" as const,
  stiffness: 360,
  damping: 30,
  mass: 0.85,
};

/**
 * Dashed folder-shaped "+ New collection" card that morphs in-place into an inline
 * frosted-folder creator (matching the tactile Apple/Cosmos collection flow).
 */
export const NewCollectionFolderCard = memo(function NewCollectionFolderCard({
  existingCodes,
  defaultTerm,
  defaultSpaceKind,
  onQuickCreate,
  onOpenAdvancedModal,
}: NewCollectionFolderCardProps) {
  const locale = useLocale();
  const reduceMotion = useReducedMotion();
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!editing) return;
    const id = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(id);
  }, [editing]);

  const handleCancel = () => {
    if (saving) return;
    setEditing(false);
    setDraftName("");
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = draftName.trim();
    if (!trimmed || saving) return;

    const { code, name } = parseQuickFolderInput(trimmed, existingCodes);
    setSaving(true);
    try {
      await onQuickCreate({
        code,
        name,
        term: defaultTerm,
        spaceKind: defaultSpaceKind,
      });
      setDraftName("");
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const handleOpenAdvanced = () => {
    if (!onOpenAdvancedModal) return;
    const trimmed = draftName.trim();
    const prefill = trimmed
      ? parseQuickFolderInput(trimmed, existingCodes)
      : { code: "", name: "" };
    setEditing(false);
    setDraftName("");
    onOpenAdvancedModal(prefill);
  };

  return (
    <motion.div
      layout={!reduceMotion}
      transition={SPRING_LAYOUT}
      className="relative aspect-[13/10] w-full select-none"
    >
      <AnimatePresence mode="popLayout" initial={false}>
        {!editing ? (
          <motion.button
            key="dashed-trigger"
            type="button"
            initial={reduceMotion ? false : { opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            onClick={() => setEditing(true)}
            className="new-collection-folder group relative flex h-full w-full cursor-pointer flex-col justify-end p-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            {/* Dashed Folder Silhouette */}
            <svg
              viewBox="0 0 260 200"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full"
            >
              <path
                d={FOLDER_SILHOUETTE_PATH}
                className="new-collection-folder-path"
                strokeWidth="1.65"
                strokeDasharray="7 6"
                strokeLinecap="round"
              />
            </svg>

            <div className="relative z-10 flex flex-col items-start gap-1.5 pb-0.5 pl-0.5">
              <span
                className="flex h-6 w-6 items-center justify-center rounded-lg transition-transform duration-200 group-hover:scale-110"
                style={{ color: "var(--text-primary)" }}
              >
                <RiAddLine className="h-5 w-5" />
              </span>
              <span
                className="text-[14px] font-medium tracking-tight"
                style={{ color: "var(--text-primary)" }}
              >
                {tx(locale, "สร้างโฟลเดอร์ใหม่", "New collection")}
              </span>
            </div>
          </motion.button>
        ) : (
          <motion.form
            key="inline-creator"
            initial={reduceMotion ? false : { opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            onSubmit={(e) => void handleSubmit(e)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                handleCancel();
              }
            }}
            className="frosted-folder relative flex h-full w-full flex-col justify-end"
          >
            {/* Solid Morphed Folder Back Plate */}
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

            {/* Optional subtle advanced-settings button in top-right shoulder */}
            {onOpenAdvancedModal ? (
              <button
                type="button"
                onClick={handleOpenAdvanced}
                disabled={saving}
                className="absolute top-[15%] right-[4.5%] z-20 inline-flex h-6 cursor-pointer items-center gap-1 rounded-full px-2 text-[10px] font-semibold opacity-75 transition-opacity hover:opacity-100"
                style={{
                  background: "var(--bg-card)",
                  color: "var(--text-secondary)",
                  border: "1px solid var(--border-outer)",
                }}
                title={tx(
                  locale,
                  "เปิดฟอร์มเต็ม (ใส่อาจารย์ / ห้องเรียน / ลิงก์ Drive)",
                  "Open full form (instructor, room, Drive URL)",
                )}
              >
                <RiEqualizerLine className="h-3 w-3" />
                <span>{tx(locale, "ละเอียด", "More")}</span>
              </button>
            ) : null}

            {/* Morphed Frosted Front Pocket containing inline input + Create / Cancel pills */}
            <div className="frosted-folder-pocket relative z-[10] mx-[1.5px] mb-[1.5px] flex h-[67%] flex-col justify-center gap-2.5 rounded-[16px] px-3.5 py-3">
              <input
                ref={inputRef}
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                disabled={saving}
                placeholder={tx(
                  locale,
                  "ชื่อโฟลเดอร์ หรือ รหัส+ชื่อวิชา…",
                  "Collection name…",
                )}
                aria-label={tx(locale, "ชื่อโฟลเดอร์ใหม่", "New collection name")}
                className="new-collection-input h-9 w-full rounded-xl px-3 text-[13px] font-medium outline-none"
              />

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="submit"
                  disabled={saving || !draftName.trim()}
                  className="new-collection-create-btn inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full text-[13px] font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {saving ? (
                    <RiLoader4Line className="h-3.5 w-3.5 animate-spin" />
                  ) : null}
                  <span>{tx(locale, "สร้าง", "Create")}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCancel}
                  disabled={saving}
                  className="new-collection-cancel-btn inline-flex h-9 cursor-pointer items-center justify-center rounded-full text-[13px] font-semibold transition-colors"
                >
                  {tx(locale, "ยกเลิก", "Cancel")}
                </button>
              </div>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </motion.div>
  );
});
