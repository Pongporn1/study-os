import {
  RiErrorWarningLine,
  RiExternalLinkLine,
  RiFileWord2Line,
  RiFullscreenLine,
  RiLoader4Line,
} from "@remixicon/react";
import { memo, useEffect, useMemo, useRef, useState } from "react";

import { tx, useLocale } from "@/lib/i18n";

const A4_WIDTH_PX = 794;
const A4_RATIO = 297 / 210;
const MAX_DOCX_CACHE_ENTRIES = 12;

// Bounded LRU in-memory cache for converted & sanitized DOCX HTML
const docxHtmlCache = new Map<string, string>();

function getCachedDocxHtml(key: string): string | undefined {
  const value = docxHtmlCache.get(key);
  if (value === undefined) return undefined;
  // Refresh LRU recency on hit
  docxHtmlCache.delete(key);
  docxHtmlCache.set(key, value);
  return value;
}

function setCachedDocxHtml(key: string, html: string): void {
  docxHtmlCache.delete(key);
  docxHtmlCache.set(key, html);
  while (docxHtmlCache.size > MAX_DOCX_CACHE_ENTRIES) {
    const oldestKey = docxHtmlCache.keys().next().value;
    if (oldestKey === undefined) break;
    docxHtmlCache.delete(oldestKey);
  }
}

const ALLOWED_TAGS = new Set([
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "p",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "sub",
  "sup",
  "ul",
  "ol",
  "li",
  "blockquote",
  "pre",
  "code",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
  "hr",
  "span",
  "div",
  "a",
  "img",
]);

function sanitizeDocxHtml(rawHtml: string): string {
  if (typeof DOMParser === "undefined") return "";
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, "text/html");

  const cleanNode = (node: Node): Node | null => {
    if (node.nodeType === Node.TEXT_NODE) {
      return document.createTextNode(node.textContent ?? "");
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return null;
    }

    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (
      tag === "script" ||
      tag === "style" ||
      tag === "iframe" ||
      tag === "object" ||
      tag === "embed" ||
      tag === "svg"
    ) {
      return null;
    }

    const targetTag = ALLOWED_TAGS.has(tag) ? tag : "span";
    const out = document.createElement(targetTag);

    if (targetTag === "a") {
      const href = (el.getAttribute("href") ?? "").trim();
      if (/^(https?:\/\/|mailto:)/i.test(href)) {
        out.setAttribute("href", href);
        out.setAttribute("target", "_blank");
        out.setAttribute("rel", "noopener noreferrer");
      }
    } else if (targetTag === "img") {
      const src = (el.getAttribute("src") ?? "").trim();
      if (/^data:image\/(png|jpeg|jpg|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(src)) {
        out.setAttribute("src", src);
        const alt = el.getAttribute("alt");
        if (alt) out.setAttribute("alt", alt.slice(0, 200));
      } else {
        return null;
      }
    } else if (targetTag === "td" || targetTag === "th") {
      const colspan = el.getAttribute("colspan");
      const rowspan = el.getAttribute("rowspan");
      if (colspan && /^\d+$/.test(colspan)) out.setAttribute("colspan", colspan);
      if (rowspan && /^\d+$/.test(rowspan)) out.setAttribute("rowspan", rowspan);
    }

    for (const child of Array.from(el.childNodes)) {
      const cleaned = cleanNode(child);
      if (cleaned) out.appendChild(cleaned);
    }
    return out;
  };

  const container = document.createElement("div");
  for (const child of Array.from(doc.body.childNodes)) {
    const cleaned = cleanNode(child);
    if (cleaned) container.appendChild(cleaned);
  }
  return container.innerHTML;
}

export interface A4DocxViewerProps {
  mediaUrl: string;
  title: string;
  variant: "inline" | "modal";
  zoom?: number;
  onOpenModal?: () => void;
  onSwitchToDrive?: () => void;
  externalUrl?: string | null;
}

export const A4DocxViewer = memo(function A4DocxViewer({
  mediaUrl,
  title,
  variant,
  zoom = 1,
  onOpenModal,
  onSwitchToDrive,
  externalUrl,
}: A4DocxViewerProps) {
  const locale = useLocale();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(
    variant === "modal" ? 840 : 540,
  );
  const [html, setHtml] = useState<string | null>(
    () => getCachedDocxHtml(mediaUrl) ?? null,
  );
  const [loading, setLoading] = useState<boolean>(
    () => !docxHtmlCache.has(mediaUrl),
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => {
      if (el.clientWidth > 0) setContainerWidth(el.clientWidth);
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const cached = getCachedDocxHtml(mediaUrl);
    if (cached !== undefined) {
      setHtml(cached);
      setLoading(false);
      setError(null);
      return;
    }

    let active = true;
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const run = async () => {
      try {
        const res = await fetch(mediaUrl, {
          credentials: "include",
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const arrayBuffer = await res.arrayBuffer();
        if (!active || controller.signal.aborted) return;
        const mammothMod = await import("mammoth/mammoth.browser.min.js");
        const mammoth = mammothMod.default ?? (mammothMod as unknown as typeof mammothMod.default);
        const result = await mammoth.convertToHtml({ arrayBuffer });
        const safe = sanitizeDocxHtml(result.value);
        setCachedDocxHtml(mediaUrl, safe);
        if (active) {
          setHtml(safe);
          setLoading(false);
        }
      } catch (err) {
        if (
          !active ||
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError") ||
          (err instanceof Error && err.name === "AbortError")
        ) {
          return;
        }
        setError(
          err instanceof Error ? err.message : "Failed to render Word document",
        );
        setLoading(false);
      }
    };

    void run();
    return () => {
      active = false;
      controller.abort();
    };
  }, [mediaUrl]);

  const sheetWidth = useMemo(() => {
    const horizontalPad = variant === "modal" ? (containerWidth < 640 ? 24 : 56) : 32;
    const maxBase = variant === "modal" ? A4_WIDTH_PX : 520;
    const fitWidth = Math.max(240, Math.min(containerWidth - horizontalPad, maxBase));
    return Math.round(fitWidth * zoom);
  }, [containerWidth, variant, zoom]);

  const deskBackground =
    variant === "modal"
      ? "radial-gradient(ellipse 80% 55% at 50% 0%, rgba(14, 165, 233, 0.09), transparent 65%), linear-gradient(180deg, rgba(15, 19, 30, 0.94) 0%, rgba(9, 12, 20, 0.97) 100%)"
      : "radial-gradient(ellipse 90% 60% at 50% 0%, rgba(14, 165, 233, 0.07), transparent 70%), linear-gradient(180deg, rgba(15, 23, 42, 0.24) 0%, rgba(15, 23, 42, 0.38) 100%)";

  if (error) {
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
            {tx(locale, "ไม่สามารถแสดงไฟล์ Word นี้ได้", "Could not render Word document")}
          </p>
          <p className="text-xs text-slate-300/80">{error}</p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {onSwitchToDrive ? (
            <button
              type="button"
              onClick={onSwitchToDrive}
              className="mac-btn-primary inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold"
            >
              <RiFileWord2Line className="h-3.5 w-3.5" />
              <span>{tx(locale, "เปิดด้วย Google Drive Viewer", "Open Google Drive Viewer")}</span>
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
        ref={scrollRef}
        className={`no-scrollbar relative min-h-0 flex-1 overflow-auto ${
          variant === "modal"
            ? "px-3 py-5 sm:px-7 sm:py-7"
            : "px-3 py-4 pb-16 sm:px-4"
        }`}
        style={{ background: deskBackground }}
      >
        <div className="mx-auto flex w-max min-w-full flex-col items-center pb-6">
          <article
            onClick={variant === "inline" ? onOpenModal : undefined}
            className={`a4-word-paper relative rounded-[4px] bg-white text-slate-900 ${
              variant === "inline" && onOpenModal
                ? "cursor-zoom-in hover:ring-2 hover:ring-[var(--accent)]"
                : ""
            }`}
            style={{
              width: `${sheetWidth}px`,
              minHeight: `${Math.round(sheetWidth * A4_RATIO)}px`,
              padding:
                variant === "modal"
                  ? "clamp(24px, 5vw, 64px) clamp(22px, 6vw, 72px)"
                  : "24px 28px",
              boxShadow:
                "0 22px 48px -16px rgba(0, 0, 0, 0.45), 0 6px 16px -4px rgba(0, 0, 0, 0.22), 0 0 0 1px rgba(15, 23, 42, 0.08)",
            }}
          >
            {loading ? (
              <div className="flex min-h-[380px] flex-col items-center justify-center gap-3 text-center">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600">
                  <RiLoader4Line className="h-5 w-5 animate-spin" />
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-slate-700">{title}</p>
                  <p className="text-[11px] text-slate-400">
                    {tx(
                      locale,
                      "กำลังแปลงเอกสาร Word ลงกระดาษ A4…",
                      "Rendering Word document onto A4 paper…",
                    )}
                  </p>
                </div>
              </div>
            ) : html && html.trim().length > 0 ? (
              <div
                className="a4-paper-prose"
                // Strictly sanitized via DOMParser allowlist above
                dangerouslySetInnerHTML={{ __html: html }}
              />
            ) : (
              <div className="flex min-h-[320px] items-center justify-center text-xs text-slate-400">
                {tx(locale, "เอกสารนี้ไม่มีข้อความที่แสดงได้", "No displayable text found in this document.")}
              </div>
            )}
          </article>
        </div>
      </div>

      {variant === "inline" && onOpenModal && !loading ? (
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
          </button>
        </div>
      ) : null}
    </div>
  );
});

export default A4DocxViewer;
