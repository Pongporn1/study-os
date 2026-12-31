import {
  RiAddLine,
  RiArrowLeftSLine,
  RiArrowRightSLine,
  RiBookOpenLine,
  RiCloseLine,
  RiDownloadLine,
  RiExternalLinkLine,
  RiFileCopy2Line,
  RiFileList2Line,
  RiLoader4Line,
  RiSubtractLine,
} from "@remixicon/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import { detectFileBadge, formatBytes } from "@/components/course-hub/resource-meta";
import { isSafeExternalUrl } from "@/lib/format";
import { tx, useLocale } from "@/lib/i18n";
import type { ResourcePreviewResponse, ResourceRow } from "@/lib/types";

const LazyA4PdfViewer = lazy(() => import("@/components/course-hub/A4PdfViewer"));
const LazyA4DocxViewer = lazy(() => import("@/components/course-hub/A4DocxViewer"));

export interface A4DocumentModalProps {
  open: boolean;
  onClose: () => void;
  resource: ResourceRow;
  preview: ResourcePreviewResponse | null;
  loading?: boolean;
  /** Optional custom body when expanding Markdown or non-binary document inside A4 paper frame */
  markdownContent?: ReactNode;
}

const MIN_ZOOM = 0.6;
const MAX_ZOOM = 2.0;
const ZOOM_STEP = 0.15;

export const A4DocumentModal = memo(function A4DocumentModal({
  open,
  onClose,
  resource,
  preview,
  loading = false,
  markdownContent,
}: A4DocumentModalProps) {
  const locale = useLocale();
  const reducedMotion = Boolean(useReducedMotion());
  const [zoom, setZoom] = useState<number>(1);
  const [viewLayout, setViewLayout] = useState<"scroll" | "single">("scroll");
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(0);
  const [pageInput, setPageInput] = useState<string>("1");
  const [jumpSignal, setJumpSignal] = useState<{ page: number; seq: number } | null>(
    null,
  );
  const [fallbackMode, setFallbackMode] = useState<"a4" | "native" | "drive">("a4");

  // Reset per-document viewer state when opening or switching file
  useEffect(() => {
    if (!open) return;
    setZoom(1);
    setViewLayout("scroll");
    setCurrentPage(1);
    setTotalPages(0);
    setPageInput("1");
    setJumpSignal(null);
    setFallbackMode("a4");
  }, [open, resource.id]);

  // Keep page input synchronized with live page scroll
  useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);

  // Lock background scroll while modal is open
  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  const goToPage = useCallback(
    (nextPage: number) => {
      if (totalPages <= 0) return;
      const clamped = Math.max(1, Math.min(nextPage, totalPages));
      setCurrentPage(clamped);
      setPageInput(String(clamped));
      setJumpSignal((prev) => ({ page: clamped, seq: (prev?.seq ?? 0) + 1 }));
    },
    [totalPages],
  );

  const zoomIn = useCallback(() => {
    setZoom((z) => Math.min(MAX_ZOOM, Math.round((z + ZOOM_STEP) * 100) / 100));
  }, []);

  const zoomOut = useCallback(() => {
    setZoom((z) => Math.max(MIN_ZOOM, Math.round((z - ZOOM_STEP) * 100) / 100));
  }, []);

  // Keyboard shortcuts inside A4 modal
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);

      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (isTyping) return;

      if (e.key === "ArrowRight" || e.key === "PageDown") {
        if (totalPages > 1) {
          e.preventDefault();
          goToPage(currentPage + 1);
        }
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        if (totalPages > 1) {
          e.preventDefault();
          goToPage(currentPage - 1);
        }
      } else if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        zoomIn();
      } else if (e.key === "-") {
        e.preventDefault();
        zoomOut();
      } else if (e.key === "0") {
        e.preventDefault();
        setZoom(1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose, totalPages, currentPage, goToPage, zoomIn, zoomOut]);

  if (typeof document === "undefined") return null;

  const badge = detectFileBadge(resource);
  const safeUrl = isSafeExternalUrl(resource.url);
  const sizeStr = formatBytes(resource.file_size);
  const isPdf =
    preview?.mode === "pdf" ||
    resource.title.toLowerCase().endsWith(".pdf") ||
    (resource.mime_type ?? "").toLowerCase() === "application/pdf";
  const isDocx =
    preview?.mode === "docx" ||
    resource.title.toLowerCase().endsWith(".docx") ||
    (resource.mime_type ?? "").toLowerCase() ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  const hasMediaStream = Boolean(preview?.media_url);
  const downloadUrl = preview?.media_url
    ? `${preview.media_url}?download=1`
    : null;

  const cycleViewerFallback = () => {
    if (isPdf) {
      setFallbackMode((m) =>
        m === "a4"
          ? hasMediaStream
            ? "native"
            : "drive"
          : m === "native" && preview?.embed_url
            ? "drive"
            : "a4",
      );
    } else if (isDocx && preview?.embed_url) {
      setFallbackMode((m) => (m === "a4" ? "drive" : "a4"));
    }
  };

  const renderModalBody = () => {
    if (loading || !preview) {
      return (
        <div
          className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6"
          style={{
            background:
              "linear-gradient(180deg, rgba(15, 19, 30, 0.94) 0%, rgba(9, 12, 20, 0.97) 100%)",
          }}
        >
          <div
            className="flex w-full max-w-[440px] flex-col items-center justify-center gap-3 rounded-[4px] bg-white p-8 shadow-2xl"
            style={{ aspectRatio: "210 / 297" }}
          >
            <RiLoader4Line className="h-6 w-6 animate-spin text-sky-500" />
            <p className="text-xs font-medium text-slate-500">
              {tx(locale, "กำลังโหลดเอกสารแบบกระดาษ A4…", "Loading A4 document…")}
            </p>
          </div>
        </div>
      );
    }

    // 1. PDF — Canvas A4 Paper Sheets (default) or Browser Native / Drive Fallback
    if (isPdf) {
      if (fallbackMode === "a4" && preview.media_url) {
        return (
          <Suspense
            fallback={
              <div className="flex min-h-0 flex-1 items-center justify-center bg-slate-950/90 text-xs text-slate-300">
                <RiLoader4Line className="mr-2 h-4 w-4 animate-spin" />
                {tx(locale, "กำลังเปิดหน้ากระดาษ A4…", "Preparing A4 viewer…")}
              </div>
            }
          >
            <LazyA4PdfViewer
              mediaUrl={preview.media_url}
              title={resource.title}
              variant="modal"
              zoom={zoom}
              viewLayout={viewLayout}
              currentPage={currentPage}
              jumpSignal={jumpSignal}
              onTotalPagesChange={setTotalPages}
              onCurrentPageChange={setCurrentPage}
              onSwitchToNative={() =>
                setFallbackMode(preview.media_url ? "native" : "drive")
              }
              externalUrl={safeUrl ? resource.url : null}
            />
          </Suspense>
        );
      }

      const iframeSrc =
        fallbackMode === "native" && preview.media_url
          ? preview.media_url
          : (preview.embed_url ?? preview.media_url);

      if (iframeSrc) {
        return (
          <div
            className="no-scrollbar flex min-h-0 flex-1 justify-center overflow-auto p-3 sm:p-6"
            style={{
              background:
                "linear-gradient(180deg, rgba(15, 19, 30, 0.94) 0%, rgba(9, 12, 20, 0.97) 100%)",
            }}
          >
            <div
              className="h-full w-full max-w-[820px] overflow-hidden rounded-[6px] bg-white"
              style={{
                boxShadow:
                  "0 24px 60px -14px rgba(0, 0, 0, 0.58), 0 0 0 1px rgba(255,255,255,0.1)",
              }}
            >
              <iframe
                key={iframeSrc}
                src={iframeSrc}
                title={resource.title}
                className="h-full w-full border-0"
                allow="autoplay; fullscreen"
              />
            </div>
          </div>
        );
      }
    }

    // 2. Word (.docx) — Crisp White A4 Paper Sheet via Mammoth or Drive Fallback
    if (isDocx) {
      if (fallbackMode === "a4" && preview.media_url) {
        return (
          <Suspense
            fallback={
              <div className="flex min-h-0 flex-1 items-center justify-center bg-slate-950/90 text-xs text-slate-300">
                <RiLoader4Line className="mr-2 h-4 w-4 animate-spin" />
                {tx(locale, "กำลังเปิดเอกสาร Word แบบ A4…", "Preparing Word A4 viewer…")}
              </div>
            }
          >
            <LazyA4DocxViewer
              mediaUrl={preview.media_url}
              title={resource.title}
              variant="modal"
              zoom={zoom}
              onSwitchToDrive={
                preview.embed_url ? () => setFallbackMode("drive") : undefined
              }
              externalUrl={safeUrl ? resource.url : null}
            />
          </Suspense>
        );
      }
    }

    // 3. Markdown / Google Docs expanded into A4 Paper Reading Sheet
    if (markdownContent) {
      return (
        <div
          className="no-scrollbar min-h-0 flex-1 overflow-auto px-3 py-5 sm:px-7 sm:py-7"
          style={{
            background:
              "radial-gradient(ellipse 80% 55% at 50% 0%, rgba(139, 92, 246, 0.09), transparent 65%), linear-gradient(180deg, rgba(15, 19, 30, 0.94) 0%, rgba(9, 12, 20, 0.97) 100%)",
          }}
        >
          <div className="mx-auto flex w-full justify-center pb-6">
            <article
              className="a4-markdown-sheet w-full max-w-[794px] rounded-[4px] bg-white px-6 py-7 text-slate-900 sm:px-12 sm:py-12"
              style={{
                minHeight: "min(1080px, 82dvh)",
                boxShadow:
                  "0 22px 48px -16px rgba(0, 0, 0, 0.45), 0 6px 16px -4px rgba(0, 0, 0, 0.22), 0 0 0 1px rgba(15, 23, 42, 0.08)",
                // Override CSS variables inside the white A4 paper sheet so Markdown headings, tables & badges have crisp print contrast
                ["--text-primary" as string]: "#0f172a",
                ["--text-secondary" as string]: "#475569",
                ["--text-tertiary" as string]: "#64748b",
                ["--bg-inset" as string]: "#f8fafc",
                ["--bg-card" as string]: "#ffffff",
                ["--border-outer" as string]: "#e2e8f0",
                ["--border-subtle" as string]: "#e2e8f0",
                ["--accent" as string]: "#0066cc",
                ["--accent-soft" as string]: "rgba(0, 102, 204, 0.09)",
              }}
            >
              {markdownContent}
            </article>
          </div>
        </div>
      );
    }

    // 4. Legacy .doc or Google Docs/Slides/Sheets embed framed cleanly as A4 paper
    if (preview.embed_url) {
      return (
        <div
          className="no-scrollbar flex min-h-0 flex-1 justify-center overflow-auto p-3 sm:p-6"
          style={{
            background:
              "linear-gradient(180deg, rgba(15, 19, 30, 0.94) 0%, rgba(9, 12, 20, 0.97) 100%)",
          }}
        >
          <div
            className="h-full w-full max-w-[820px] overflow-hidden rounded-[6px] bg-white"
            style={{
              boxShadow:
                "0 24px 60px -14px rgba(0, 0, 0, 0.58), 0 0 0 1px rgba(255,255,255,0.1)",
            }}
          >
            <iframe
              key={preview.embed_url}
              src={preview.embed_url}
              title={resource.title}
              className="h-full w-full border-0"
              allow="autoplay; fullscreen"
            />
          </div>
        </div>
      );
    }

    return null;
  };

  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div
          key="a4-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reducedMotion ? 0.08 : 0.18, ease: "easeOut" }}
          className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/76 p-1.5 backdrop-blur-md sm:p-4 md:p-6"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label={resource.title}
        >
          <motion.div
            key="a4-modal-window"
            initial={
              reducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.96, y: 12 }
            }
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              reducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.97, y: 8 }
            }
            transition={
              reducedMotion
                ? { duration: 0.1 }
                : { type: "spring", stiffness: 380, damping: 32, mass: 0.85 }
            }
            onClick={(e) => e.stopPropagation()}
            className="flex h-[95dvh] w-full max-w-[1040px] flex-col overflow-hidden rounded-2xl sm:h-[92dvh] sm:rounded-[22px]"
            style={{
              background: "rgba(18, 23, 36, 0.94)",
              border: "1px solid rgba(255, 255, 255, 0.15)",
              boxShadow:
                "0 36px 96px -18px rgba(0, 0, 0, 0.78), inset 0 1px 0 rgba(255, 255, 255, 0.16)",
            }}
          >
            {/* Floating macOS Liquid Glass Document Toolbar */}
            <header
              className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2.5 sm:px-4"
              style={{
                borderColor: "rgba(255, 255, 255, 0.1)",
                background:
                  "linear-gradient(180deg, rgba(30, 38, 58, 0.88) 0%, rgba(20, 26, 40, 0.92) 100%)",
              }}
            >
              {/* Left: File badge + title + A4 paper pill */}
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <span
                  className="inline-flex h-7 shrink-0 items-center justify-center rounded-lg px-2 text-[10.5px] font-extrabold tracking-wider"
                  style={{ background: badge.bg, color: badge.color }}
                >
                  {badge.ext}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-white sm:text-[13.5px]">
                    {resource.title}
                  </div>
                  <div className="flex items-center gap-1.5 text-[10.5px] text-slate-400 tabular-nums">
                    <span className="rounded bg-white/10 px-1.5 py-0.2 font-semibold text-sky-300">
                      A4
                    </span>
                    {totalPages > 0 ? (
                      <span>
                        {totalPages} {tx(locale, "หน้า", "pages")}
                      </span>
                    ) : null}
                    {sizeStr ? <span>· {sizeStr}</span> : null}
                  </div>
                </div>
              </div>

              {/* Center: Page Jump + Zoom + Single/Scroll Controls (when A4 canvas/word is active) */}
              {fallbackMode === "a4" &&
              ((isPdf && hasMediaStream) || (isDocx && hasMediaStream)) ? (
                <div className="order-3 flex w-full flex-wrap items-center justify-center gap-1.5 border-t border-white/10 pt-2 sm:order-2 sm:w-auto sm:border-t-0 sm:pt-0">
                  {isPdf && totalPages > 0 ? (
                    <div className="inline-flex items-center gap-0.5 rounded-xl border border-white/12 bg-black/30 p-0.5 text-xs text-slate-200">
                      <button
                        type="button"
                        onClick={() => goToPage(currentPage - 1)}
                        disabled={currentPage <= 1}
                        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35"
                        aria-label={tx(locale, "หน้าก่อนหน้า", "Previous page")}
                      >
                        <RiArrowLeftSLine className="h-4 w-4" />
                      </button>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const parsed = Number.parseInt(pageInput, 10);
                          if (Number.isFinite(parsed)) goToPage(parsed);
                        }}
                        className="flex items-center gap-1 px-1 text-[11.5px] tabular-nums"
                      >
                        <input
                          type="text"
                          inputMode="numeric"
                          value={pageInput}
                          onChange={(e) =>
                            setPageInput(e.target.value.replace(/[^\d]/g, ""))
                          }
                          onBlur={() => {
                            const parsed = Number.parseInt(pageInput, 10);
                            if (Number.isFinite(parsed)) goToPage(parsed);
                            else setPageInput(String(currentPage));
                          }}
                          className="w-8 rounded-md bg-white/10 px-1 py-0.5 text-center text-[11.5px] font-semibold text-white outline-none focus:ring-1 focus:ring-sky-400"
                          aria-label={tx(locale, "เลขหน้า", "Page number")}
                        />
                        <span className="text-slate-400">/ {totalPages}</span>
                      </form>
                      <button
                        type="button"
                        onClick={() => goToPage(currentPage + 1)}
                        disabled={currentPage >= totalPages}
                        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35"
                        aria-label={tx(locale, "หน้าถัดไป", "Next page")}
                      >
                        <RiArrowRightSLine className="h-4 w-4" />
                      </button>
                    </div>
                  ) : null}

                  {/* Zoom Control Pill */}
                  <div className="inline-flex items-center gap-0.5 rounded-xl border border-white/12 bg-black/30 p-0.5 text-xs text-slate-200">
                    <button
                      type="button"
                      onClick={zoomOut}
                      disabled={zoom <= MIN_ZOOM}
                      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35"
                      title={tx(locale, "ย่อขนาด (-)", "Zoom out (-)")}
                      aria-label={tx(locale, "ย่อขนาด", "Zoom out")}
                    >
                      <RiSubtractLine className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setZoom(1)}
                      className="min-w-[46px] cursor-pointer rounded-lg px-1.5 py-1 text-[11px] font-semibold tabular-nums transition-colors hover:bg-white/10"
                      title={tx(locale, "พอดีกระดาษ A4 (0)", "Fit A4 width (0)")}
                    >
                      {Math.round(zoom * 100)}%
                    </button>
                    <button
                      type="button"
                      onClick={zoomIn}
                      disabled={zoom >= MAX_ZOOM}
                      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35"
                      title={tx(locale, "ขยายขนาด (+)", "Zoom in (+)")}
                      aria-label={tx(locale, "ขยายขนาด", "Zoom in")}
                    >
                      <RiAddLine className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Scroll vs Single A4 Page Toggle (PDF only) */}
                  {isPdf && totalPages > 1 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setViewLayout((m) => (m === "scroll" ? "single" : "scroll"))
                      }
                      className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-white/12 bg-black/30 px-2.5 text-[11px] font-semibold text-slate-200 transition-colors hover:bg-white/10"
                      title={
                        viewLayout === "scroll"
                          ? tx(locale, "สลับเป็นดูทีละแผ่น A4", "Switch to single A4 sheet")
                          : tx(locale, "สลับเป็นเลื่อนต่อเนื่อง", "Switch to continuous scroll")
                      }
                    >
                      {viewLayout === "scroll" ? (
                        <>
                          <RiFileCopy2Line className="h-3.5 w-3.5 text-sky-400" />
                          <span className="hidden md:inline">
                            {tx(locale, "เลื่อนต่อเนื่อง", "Scroll")}
                          </span>
                        </>
                      ) : (
                        <>
                          <RiBookOpenLine className="h-3.5 w-3.5 text-amber-400" />
                          <span className="hidden md:inline">
                            {tx(locale, "ทีละแผ่น A4", "Single A4")}
                          </span>
                        </>
                      )}
                    </button>
                  ) : null}
                </div>
              ) : null}

              {/* Right: Mode Fallback, Download, Open Drive, Close */}
              <div className="order-2 flex shrink-0 items-center gap-1 sm:order-3">
                {(isPdf || isDocx) && (hasMediaStream || preview?.embed_url) ? (
                  <button
                    type="button"
                    onClick={cycleViewerFallback}
                    className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl border border-white/12 bg-white/8 px-2.5 text-[11px] font-medium text-slate-200 transition-colors hover:bg-white/15"
                    title={tx(
                      locale,
                      "สลับโหมดตัวอ่าน (A4 / เบราว์เซอร์ / Drive)",
                      "Switch viewer mode (A4 / Browser / Drive)",
                    )}
                  >
                    <RiFileList2Line className="h-3.5 w-3.5 text-sky-300" />
                    <span className="hidden lg:inline">
                      {fallbackMode === "a4"
                        ? tx(locale, "กระดาษ A4", "A4 Paper")
                        : fallbackMode === "native"
                          ? tx(locale, "ตัวอ่านเบราว์เซอร์", "Browser PDF")
                          : "Drive"}
                    </span>
                  </button>
                ) : null}

                {downloadUrl ? (
                  <a
                    href={downloadUrl}
                    download={resource.title}
                    className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/12 bg-white/8 text-slate-200 transition-colors hover:bg-white/15"
                    title={tx(locale, "ดาวน์โหลดไฟล์", "Download file")}
                    aria-label={tx(locale, "ดาวน์โหลดไฟล์", "Download file")}
                  >
                    <RiDownloadLine className="h-3.5 w-3.5" />
                  </a>
                ) : null}

                {safeUrl ? (
                  <a
                    href={resource.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-8 items-center gap-1 rounded-xl border border-white/12 bg-white/8 px-2.5 text-[11px] font-semibold text-sky-300 transition-colors hover:bg-white/15"
                    title={tx(locale, "เปิดใน Google Drive", "Open in Google Drive")}
                  >
                    <RiExternalLinkLine className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Drive</span>
                  </a>
                ) : null}

                <button
                  type="button"
                  onClick={onClose}
                  className="ml-0.5 flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl bg-white/10 text-white transition-colors hover:bg-rose-500/80"
                  title={tx(locale, "ปิด (Esc)", "Close (Esc)")}
                  aria-label={tx(locale, "ปิดหน้าต่าง", "Close modal")}
                >
                  <RiCloseLine className="h-4 w-4" />
                </button>
              </div>
            </header>

            {/* A4 Paper Reading Desk Body */}
            {renderModalBody()}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
});
