import {
  RiErrorWarningLine,
  RiExternalLinkLine,
  RiFilePdf2Line,
  RiFullscreenLine,
  RiLoader4Line,
} from "@remixicon/react";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist/types/src/display/api";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

import { tx, useLocale } from "@/lib/i18n";

// Configure same-origin bundled PDF.js worker once
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

// Standard ISO 216 A4 ratio (210mm x 297mm)
const A4_WIDTH_PX = 794;
const A4_RATIO = 297 / 210; // ~1.4142857

export interface A4PdfViewerProps {
  mediaUrl: string;
  title: string;
  variant: "inline" | "modal";
  zoom?: number;
  viewLayout?: "scroll" | "single";
  currentPage?: number;
  jumpSignal?: { page: number; seq: number } | null;
  onTotalPagesChange?: (total: number) => void;
  onCurrentPageChange?: (page: number) => void;
  onOpenModal?: () => void;
  onSwitchToNative?: () => void;
  externalUrl?: string | null;
}

interface PdfPageSheetProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  totalPages: number;
  targetWidth: number;
  defaultAspect: number;
  scrollRoot: HTMLDivElement | null;
  showPageCaption: boolean;
  eager?: boolean;
  registerPageEl?: (pageNumber: number, el: HTMLDivElement | null) => void;
  onClickSheet?: () => void;
}

const PdfPageSheet = memo(function PdfPageSheet({
  pdfDoc,
  pageNumber,
  totalPages,
  targetWidth,
  defaultAspect,
  scrollRoot,
  showPageCaption,
  eager = false,
  registerPageEl,
  onClickSheet,
}: PdfPageSheetProps) {
  const locale = useLocale();
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [inView, setInView] = useState(eager);
  const [aspect, setAspect] = useState<number>(defaultAspect);
  const [rendered, setRendered] = useState(false);

  const setCombinedRef = useCallback(
    (el: HTMLDivElement | null) => {
      wrapperRef.current = el;
      registerPageEl?.(pageNumber, el);
    },
    [pageNumber, registerPageEl],
  );

  // Lazy-activate pages within 750px of the visible scroll container
  useEffect(() => {
    if (eager) {
      setInView(true);
      return;
    }
    const el = wrapperRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setInView(true);
            observer.disconnect();
            break;
          }
        }
      },
      {
        root: scrollRoot,
        rootMargin: "750px 0px",
        threshold: 0.01,
      },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [eager, scrollRoot]);

  // Render crisp HiDPI PDF page onto white A4 canvas
  useEffect(() => {
    if (!inView || targetWidth <= 0) return;

    let cancelled = false;
    let renderTask: RenderTask | null = null;

    const renderPage = async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const unscaled = page.getViewport({ scale: 1 });
        const pageAspect =
          unscaled.width > 0 ? unscaled.height / unscaled.width : A4_RATIO;
        setAspect(pageAspect);

        const cssWidth = Math.max(180, Math.round(targetWidth));
        const scale = cssWidth / unscaled.width;
        const viewport = page.getViewport({ scale });

        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2.25);
        canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
        canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas.getContext("2d", { alpha: false });
        if (!ctx) return;

        // Paint crisp white paper base first (prevents dark flash during zoom redraw)
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        renderTask = page.render({
          canvas,
          canvasContext: ctx,
          viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
        });

        await renderTask.promise;
        if (!cancelled) {
          setRendered(true);
        }
      } catch (err) {
        if (
          err &&
          typeof err === "object" &&
          "name" in err &&
          (err as { name?: string }).name === "RenderingCancelledException"
        ) {
          return;
        }
        // Keep paper sheet visible even if a single page hiccups
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // Ignore cancellation races
        }
      }
    };
  }, [pdfDoc, pageNumber, targetWidth, inView]);

  const sheetWidth = Math.max(180, Math.round(targetWidth));
  const sheetHeight = Math.round(sheetWidth * aspect);

  return (
    <div
      ref={setCombinedRef}
      data-pdf-page={pageNumber}
      className="flex flex-col items-center"
    >
      <div
        onClick={onClickSheet}
        role={onClickSheet ? "button" : undefined}
        tabIndex={onClickSheet ? 0 : undefined}
        onKeyDown={
          onClickSheet
            ? (e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onClickSheet();
                }
              }
            : undefined
        }
        aria-label={
          onClickSheet
            ? tx(
                locale,
                `เปิดหน้า ${pageNumber} ในหน้าต่างกระดาษ A4`,
                `Open page ${pageNumber} in A4 paper modal`,
              )
            : undefined
        }
        className={`relative overflow-hidden rounded-[4px] bg-white transition-shadow duration-200 ${
          onClickSheet ? "cursor-zoom-in hover:ring-2 hover:ring-[var(--accent)]" : ""
        }`}
        style={{
          width: `${sheetWidth}px`,
          minHeight: `${sheetHeight}px`,
          boxShadow:
            "0 22px 48px -16px rgba(0, 0, 0, 0.45), 0 6px 16px -4px rgba(0, 0, 0, 0.22), 0 0 0 1px rgba(15, 23, 42, 0.08)",
        }}
      >
        <canvas ref={canvasRef} className="block bg-white" />
        {!rendered ? (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white text-slate-400">
            <RiLoader4Line className="h-5 w-5 animate-spin opacity-60" />
            <span className="text-[11px] font-medium tabular-nums">
              {tx(locale, `กำลังเรนเดอร์หน้า ${pageNumber}…`, `Rendering page ${pageNumber}…`)}
            </span>
          </div>
        ) : null}
      </div>

      {showPageCaption ? (
        <div
          className="mt-2.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10.5px] font-medium tabular-nums select-none"
          style={{
            background: "rgba(15, 23, 42, 0.52)",
            color: "rgba(241, 245, 249, 0.85)",
            border: "1px solid rgba(255, 255, 255, 0.1)",
          }}
        >
          <span>
            {tx(
              locale,
              `แผ่นที่ ${pageNumber} / ${totalPages}`,
              `Page ${pageNumber} of ${totalPages}`,
            )}
          </span>
        </div>
      ) : null}
    </div>
  );
});

export const A4PdfViewer = memo(function A4PdfViewer({
  mediaUrl,
  title,
  variant,
  zoom = 1,
  viewLayout = "scroll",
  currentPage = 1,
  jumpSignal,
  onTotalPagesChange,
  onCurrentPageChange,
  onOpenModal,
  onSwitchToNative,
  externalUrl,
}: A4PdfViewerProps) {
  const locale = useLocale();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const pageElsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const onTotalPagesChangeRef = useRef(onTotalPagesChange);
  onTotalPagesChangeRef.current = onTotalPagesChange;
  const [scrollRoot, setScrollRoot] = useState<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(
    variant === "modal" ? 840 : 540,
  );
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [defaultAspect, setDefaultAspect] = useState<number>(A4_RATIO);
  const [loadingDoc, setLoadingDoc] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const setScrollContainerRef = useCallback((el: HTMLDivElement | null) => {
    scrollRef.current = el;
    setScrollRoot(el);
  }, []);

  const registerPageEl = useCallback(
    (pageNumber: number, el: HTMLDivElement | null) => {
      if (el) {
        pageElsRef.current.set(pageNumber, el);
      } else {
        pageElsRef.current.delete(pageNumber);
      }
    },
    [],
  );

  // Track container width cleanly for responsive A4 sheet fitting on PC / iPad / Mobile
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => {
      const next = el.clientWidth;
      if (next > 0) setContainerWidth(next);
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Load PDF document via same-origin Range-aware proxy
  useEffect(() => {
    let active = true;
    setLoadingDoc(true);
    setLoadError(null);
    setPdfDoc(null);
    setNumPages(0);

    const loadingTask = pdfjsLib.getDocument({
      url: mediaUrl,
      withCredentials: true,
      rangeChunkSize: 65536,
    });

    loadingTask.promise
      .then(async (doc) => {
        if (!active) return;
        try {
          const p1 = await doc.getPage(1);
          const vp = p1.getViewport({ scale: 1 });
          if (active && vp.width > 0) {
            setDefaultAspect(vp.height / vp.width);
          }
        } catch {
          // Keep ISO A4 aspect default
        }
        if (!active) return;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        onTotalPagesChangeRef.current?.(doc.numPages);
        setLoadingDoc(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof Error ? err.message : "Failed to load PDF document",
        );
        setLoadingDoc(false);
      });

    return () => {
      active = false;
      void loadingTask.destroy();
    };
  }, [mediaUrl]);

  // Smooth jump to requested page in continuous scroll mode
  useEffect(() => {
    if (!jumpSignal || viewLayout !== "scroll") return;
    const targetEl = pageElsRef.current.get(jumpSignal.page);
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [jumpSignal, viewLayout]);

  // Track active page while scrolling in modal continuous mode
  useEffect(() => {
    if (variant !== "modal" || viewLayout !== "scroll" || !onCurrentPageChange) {
      return;
    }
    const container = scrollRef.current;
    if (!container || numPages <= 1) return;

    let rafId = 0;
    const handleScroll = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        const containerRect = container.getBoundingClientRect();
        const anchorY = containerRect.top + containerRect.height * 0.3;
        let bestPage = 1;
        let bestDist = Number.POSITIVE_INFINITY;
        for (const [pageNo, el] of pageElsRef.current.entries()) {
          const rect = el.getBoundingClientRect();
          const midY = rect.top + rect.height * 0.5;
          const dist = Math.abs(midY - anchorY);
          if (dist < bestDist) {
            bestDist = dist;
            bestPage = pageNo;
          }
        }
        onCurrentPageChange(bestPage);
      });
    };

    container.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      container.removeEventListener("scroll", handleScroll);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [variant, viewLayout, numPages, onCurrentPageChange]);

  const sheetWidth = useMemo(() => {
    const horizontalPad = variant === "modal" ? (containerWidth < 640 ? 24 : 56) : 32;
    const maxBase = variant === "modal" ? A4_WIDTH_PX : 520;
    const fitWidth = Math.max(220, Math.min(containerWidth - horizontalPad, maxBase));
    return Math.round(fitWidth * zoom);
  }, [containerWidth, variant, zoom]);

  const pageNumbers = useMemo(() => {
    if (numPages <= 0) return [];
    if (viewLayout === "single") {
      const clamped = Math.max(1, Math.min(currentPage, numPages));
      return [clamped];
    }
    // In compact inline preview, cap initial stack at 15 pages to stay ultra-snappy (all pages open in A4 modal!)
    const cap = variant === "inline" ? Math.min(numPages, 15) : numPages;
    return Array.from({ length: cap }, (_, i) => i + 1);
  }, [numPages, viewLayout, currentPage, variant]);

  const deskBackground =
    variant === "modal"
      ? "radial-gradient(ellipse 80% 55% at 50% 0%, rgba(56, 189, 248, 0.08), transparent 65%), linear-gradient(180deg, rgba(15, 19, 30, 0.94) 0%, rgba(9, 12, 20, 0.97) 100%)"
      : "radial-gradient(ellipse 90% 60% at 50% 0%, rgba(99, 102, 241, 0.07), transparent 70%), linear-gradient(180deg, rgba(15, 23, 42, 0.24) 0%, rgba(15, 23, 42, 0.38) 100%)";

  if (loadError) {
    return (
      <div
        className="flex h-full min-h-[340px] flex-col items-center justify-center gap-3 px-6 text-center"
        style={{ background: deskBackground }}
      >
        <div
          className="flex h-12 w-12 items-center justify-center rounded-2xl"
          style={{
            background: "var(--warning-soft)",
            color: "var(--warning)",
          }}
        >
          <RiErrorWarningLine className="h-6 w-6" />
        </div>
        <div className="max-w-sm space-y-1">
          <p className="text-sm font-semibold text-white">
            {tx(
              locale,
              "ไม่สามารถเรนเดอร์กระดาษ A4 ของไฟล์นี้ได้",
              "Could not render A4 pages for this PDF",
            )}
          </p>
          <p className="text-xs text-slate-300/80">{loadError}</p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {onSwitchToNative ? (
            <button
              type="button"
              onClick={onSwitchToNative}
              className="mac-btn-primary inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold"
            >
              <RiFilePdf2Line className="h-3.5 w-3.5" />
              <span>
                {tx(locale, "เปิดด้วยตัวอ่านเบราว์เซอร์", "Open Browser PDF Viewer")}
              </span>
            </button>
          ) : null}
          {externalUrl ? (
            <a
              href={externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3.5 text-xs font-semibold text-white hover:bg-white/15"
            >
              <RiExternalLinkLine className="h-3.5 w-3.5" />
              <span>{tx(locale, "เปิดใน Google Drive", "Open in Google Drive")}</span>
            </a>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <div
        ref={setScrollContainerRef}
        className={`no-scrollbar relative min-h-0 flex-1 overflow-auto ${
          variant === "modal"
            ? "px-3 py-5 sm:px-7 sm:py-7"
            : "px-3 py-4 pb-16 sm:px-4"
        }`}
        style={{ background: deskBackground }}
      >
        {loadingDoc ? (
          /* Authentic A4 Paper Loading Skeleton */
          <div className="flex flex-col items-center">
            <div
              className="relative flex flex-col items-center justify-center gap-3 overflow-hidden rounded-[4px] bg-white"
              style={{
                width: `${sheetWidth}px`,
                aspectRatio: "210 / 297",
                boxShadow:
                  "0 22px 48px -16px rgba(0, 0, 0, 0.45), 0 0 0 1px rgba(15, 23, 42, 0.08)",
              }}
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-500/10 text-rose-500">
                <RiLoader4Line className="h-5 w-5 animate-spin" />
              </div>
              <div className="space-y-1 px-6 text-center">
                <p className="truncate text-xs font-semibold text-slate-700">
                  {title}
                </p>
                <p className="text-[11px] text-slate-400">
                  {tx(locale, "กำลังจัดหน้ากระดาษ A4…", "Preparing A4 paper sheets…")}
                </p>
              </div>
            </div>
          </div>
        ) : pdfDoc ? (
          <div
            className={`mx-auto flex w-max min-w-full flex-col items-center ${
              variant === "modal" ? "gap-6 pb-8" : "gap-4 pb-4"
            }`}
          >
            {pageNumbers.map((pageNo) => (
              <PdfPageSheet
                key={`${mediaUrl}-p${pageNo}`}
                pdfDoc={pdfDoc}
                pageNumber={pageNo}
                totalPages={numPages}
                targetWidth={sheetWidth}
                defaultAspect={defaultAspect}
                scrollRoot={scrollRoot}
                showPageCaption={variant === "modal" ? viewLayout === "scroll" : numPages > 1}
                eager={pageNo <= 2 || viewLayout === "single"}
                registerPageEl={registerPageEl}
                onClickSheet={variant === "inline" ? onOpenModal : undefined}
              />
            ))}

            {variant === "inline" && numPages > 15 && onOpenModal ? (
              <button
                type="button"
                onClick={onOpenModal}
                className="mt-1 inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-4 py-1.5 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/20"
              >
                <RiFullscreenLine className="h-3.5 w-3.5" />
                <span>
                  {tx(
                    locale,
                    `ดูครบทั้ง ${numPages} หน้าในหน้าต่างกระดาษ A4`,
                    `View all ${numPages} pages in A4 modal`,
                  )}
                </span>
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Floating Liquid Glass CTA Pill in Inline Right Pane */}
      {variant === "inline" && onOpenModal && !loadingDoc ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3">
          <button
            type="button"
            onClick={onOpenModal}
            className="pointer-events-auto inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold text-white shadow-xl backdrop-blur-xl transition-transform duration-150 hover:scale-[1.02] active:scale-[0.98]"
            style={{
              background:
                "linear-gradient(135deg, rgba(15, 23, 42, 0.86), rgba(30, 41, 59, 0.88))",
              border: "1px solid rgba(255, 255, 255, 0.22)",
              boxShadow:
                "0 12px 32px -6px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.25)",
            }}
          >
            <RiFullscreenLine className="h-3.5 w-3.5 text-sky-400" />
            <span>
              {tx(locale, "เปิดอ่านแบบกระดาษ A4", "Open A4 Paper Reader")}
            </span>
            {numPages > 0 ? (
              <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10.5px] tabular-nums text-sky-200">
                {numPages} {tx(locale, "หน้า", "p")}
              </span>
            ) : null}
          </button>
        </div>
      ) : null}
    </div>
  );
});

export default A4PdfViewer;
