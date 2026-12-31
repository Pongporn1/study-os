import {
  RiCheckLine,
  RiCloseLine,
  RiDeleteBinLine,
  RiExternalLinkLine,
  RiFileCopyLine,
  RiFilePdf2Line,
  RiFileTextLine,
  RiFilmLine,
  RiFolder3Line,
  RiFullscreenExitLine,
  RiFullscreenLine,
  RiInformationLine,
  RiLoader4Line,
  RiRefreshLine,
} from "@remixicon/react";
import {
  Fragment,
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import { A4DocumentModal } from "@/components/course-hub/A4DocumentModal";
import {
  detectFileBadge,
  formatBytes,
  parseTags,
} from "@/components/course-hub/resource-meta";
import { studyApi } from "@/lib/api";
import { formatThaiDateShort, isSafeExternalUrl } from "@/lib/format";
import { tx, useLocale } from "@/lib/i18n";
import type { ResourcePreviewResponse, ResourceRow } from "@/lib/types";

const LazyA4PdfViewer = lazy(() => import("@/components/course-hub/A4PdfViewer"));
const LazyA4DocxViewer = lazy(() => import("@/components/course-hub/A4DocxViewer"));

export function isA4DocumentResource(r: ResourceRow): boolean {
  const lower = r.title.toLowerCase();
  const mime = (r.mime_type ?? "").toLowerCase();
  return (
    mime === "application/pdf" ||
    lower.endsWith(".pdf") ||
    mime ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    mime === "application/msword" ||
    lower.endsWith(".docx") ||
    lower.endsWith(".doc")
  );
}

interface ResourceContentPreviewProps {
  resource: ResourceRow;
  allResources: ResourceRow[];
  readOnly?: boolean;
  /** Public course share token so friends can stream videos, A4 PDFs, Word & Markdown without login */
  publicShareToken?: string;
  /** Fill parent flex container height instead of clamping to 600px */
  fillParent?: boolean;
  /** Incrementing signal from explicit user clicks to open the A4 popup modal immediately */
  openModalSeq?: number;
  /** Render only the popup modal portal (used when previewing from List / Grid views) */
  modalOnly?: boolean;
  onModalClose?: () => void;
  onSelectResource?: (resourceId: string) => void;
  onDeleteResource?: (id: string, title: string) => void;
  onToast: (msg: string, status?: "success" | "error" | "info") => void;
}

// Client-side in-memory cache for instant switching between files
const previewCache = new Map<string, ResourcePreviewResponse>();

function extractDriveIdClient(r: ResourceRow): string | null {
  if (r.drive_file_id && /^[a-zA-Z0-9_-]{10,}$/.test(r.drive_file_id)) {
    return r.drive_file_id;
  }
  const patterns = [
    /\/file\/d\/([a-zA-Z0-9_-]{10,})/,
    /\/folders\/([a-zA-Z0-9_-]{10,})/,
    /\/(?:document|spreadsheets|presentation)\/d\/([a-zA-Z0-9_-]{10,})/,
  ];
  for (const re of patterns) {
    const m = re.exec(r.url);
    if (m?.[1]) return m[1];
  }
  return null;
}

function buildPublicFallbackPreview(r: ResourceRow): ResourcePreviewResponse {
  const fileId = extractDriveIdClient(r);
  const isFolder =
    r.kind === "drive_folder" ||
    r.mime_type === "application/vnd.google-apps.folder" ||
    r.url.includes("/drive/folders/");
  if (fileId && !isFolder) {
    const embedUrl = r.url.includes("docs.google.com/document/d/")
      ? `https://docs.google.com/document/d/${encodeURIComponent(fileId)}/preview`
      : r.url.includes("docs.google.com/spreadsheets/d/")
        ? `https://docs.google.com/spreadsheets/d/${encodeURIComponent(fileId)}/preview`
        : r.url.includes("docs.google.com/presentation/d/")
          ? `https://docs.google.com/presentation/d/${encodeURIComponent(fileId)}/preview`
          : `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`;
    const lowerTitle = r.title.toLowerCase();
    const lowerMime = (r.mime_type ?? "").toLowerCase();
    const isPdf = lowerMime === "application/pdf" || lowerTitle.endsWith(".pdf");
    const isDocx =
      lowerMime ===
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
      lowerTitle.endsWith(".docx");
    return {
      id: r.id,
      title: r.title,
      mode: isPdf ? "pdf" : isDocx ? "docx" : "embed",
      file_id: fileId,
      url: r.url,
      embed_url: embedUrl,
      mime_type: r.mime_type ?? null,
    };
  }
  return {
    id: r.id,
    title: r.title,
    mode: isFolder ? "folder" : "external",
    file_id: fileId,
    url: r.url,
    mime_type: r.mime_type ?? null,
    items: [],
    summary: r.summary ?? null,
  };
}

/**
 * Lightly prettifies inline LaTeX math expressions so formulas in Calculus / Prob & Stat
 * checklists read naturally without needing a heavy MathJax/KaTeX bundle.
 */
function prettifyMath(raw: string): string {
  let out = raw.trim();
  // Common fractions & binomials (handle simple single-level braces)
  out = out.replace(/\\binom\{([^{}]+)\}\{([^{}]+)\}/g, "C($1, $2)");
  out = out.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "($1)/($2)");
  out = out.replace(/\\text\{([^{}]+)\}/g, "$1");
  out = out.replace(/\\left|\\right|\\;|\\,|\\!/g, "");
  const replacements: Array<[RegExp, string]> = [
    [/\\implies/g, "⇒"],
    [/\\Rightarrow/g, "⇒"],
    [/\\to\b/g, "→"],
    [/\\le\b/g, "≤"],
    [/\\ge\b/g, "≥"],
    [/\\neq\b/g, "≠"],
    [/\\pm\b/g, "±"],
    [/\\times\b/g, "×"],
    [/\\cdot\b/g, "·"],
    [/\\infty\b/g, "∞"],
    [/\\int\b/g, "∫"],
    [/\\sum\b/g, "∑"],
    [/\\partial\b/g, "∂"],
    [/\\nabla\b/g, "∇"],
    [/\\alpha\b/g, "α"],
    [/\\beta\b/g, "β"],
    [/\\lambda\b/g, "λ"],
    [/\\mu\b/g, "μ"],
    [/\\sigma\b/g, "σ"],
    [/\\mid\b/g, "|"],
    [/\\in\b/g, "∈"],
    [/\\cup\b/g, "∪"],
    [/\\cap\b/g, "∩"],
    [/\\dots\b/g, "…"],
    [/\\sin\b/g, "sin"],
    [/\\cos\b/g, "cos"],
    [/\\ln\b/g, "ln"],
  ];
  for (const [re, rep] of replacements) {
    out = out.replace(re, rep);
  }
  out = out.replace(/\^\{([^{}]+)\}/g, "^($1)");
  out = out.replace(/_\{([^{}]+)\}/g, "_$1");
  return out;
}

function renderInlineMarkdown(text: string): ReactNode[] {
  // Tokenize links, inline code, inline math ($...$), bold (**...**), and italic (*...*)
  const tokenRe =
    /(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|`([^`]+)`|\$([^$]+)\$|\*\*([^*]+)\*\*|\*([^*]+)\*)/g;
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    if (match[2] && match[3]) {
      nodes.push(
        <a
          key={`ln-${keyIdx++}`}
          href={match[3]}
          target="_blank"
          rel="noopener noreferrer"
          className="underline decoration-dotted underline-offset-2 hover:opacity-80"
          style={{ color: "var(--accent)" }}
        >
          {match[2]}
        </a>,
      );
    } else if (match[4] !== undefined) {
      nodes.push(
        <code
          key={`cd-${keyIdx++}`}
          className="rounded-md px-1.5 py-0.5 font-mono text-[11.5px]"
          style={{
            background: "var(--bg-inset)",
            border: "1px solid var(--border-subtle)",
            color: "var(--text-primary)",
          }}
        >
          {match[4]}
        </code>,
      );
    } else if (match[5] !== undefined) {
      nodes.push(
        <span
          key={`ma-${keyIdx++}`}
          className="rounded px-1 py-0.5 font-serif text-[13px] tracking-wide"
          style={{
            background: "var(--accent-soft)",
            color: "var(--text-primary)",
          }}
        >
          {prettifyMath(match[5])}
        </span>,
      );
    } else if (match[6] !== undefined) {
      nodes.push(
        <strong key={`b-${keyIdx++}`} className="font-semibold">
          {renderInlineMarkdown(match[6])}
        </strong>,
      );
    } else if (match[7] !== undefined) {
      nodes.push(
        <em
          key={`i-${keyIdx++}`}
          className="italic"
          style={{ color: "var(--text-secondary)" }}
        >
          {match[7]}
        </em>,
      );
    }
    lastIndex = tokenRe.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function loadCheckState(resourceId: string): Record<number, boolean> {
  try {
    const raw = localStorage.getItem(`study-os-md-checks:${resourceId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object"
      ? (parsed as Record<number, boolean>)
      : {};
  } catch {
    return {};
  }
}

function saveCheckState(resourceId: string, state: Record<number, boolean>): void {
  try {
    localStorage.setItem(
      `study-os-md-checks:${resourceId}`,
      JSON.stringify(state),
    );
  } catch {
    // Ignore storage quota errors
  }
}

const MarkdownContentView = memo(function MarkdownContentView({
  resourceId,
  content,
  readOnly,
}: {
  resourceId: string;
  content: string;
  readOnly?: boolean;
}) {
  const [checks, setChecks] = useState<Record<number, boolean>>(() =>
    loadCheckState(resourceId),
  );

  useEffect(() => {
    setChecks(loadCheckState(resourceId));
  }, [resourceId]);

  const toggleCheck = useCallback(
    (idx: number, defaultVal: boolean) => {
      if (readOnly) return;
      setChecks((prev) => {
        const current = prev[idx] ?? defaultVal;
        const next = { ...prev, [idx]: !current };
        saveCheckState(resourceId, next);
        return next;
      });
    },
    [resourceId, readOnly],
  );

  const parsed = useMemo(() => {
    const lines = content.replace(/\r\n/g, "\n").split("\n");
    const elements: ReactNode[] = [];
    let i = 0;
    let checkCounter = 0;
    let checkedTotal = 0;
    let blockKey = 0;

    const isTableSep = (line: string) =>
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(line.trim());

    while (i < lines.length) {
      const line = lines[i] ?? "";
      const trimmed = line.trim();

      if (!trimmed) {
        i += 1;
        continue;
      }

      // Fenced code block
      if (trimmed.startsWith("```")) {
        const codeLines: string[] = [];
        i += 1;
        while (i < lines.length && !(lines[i] ?? "").trim().startsWith("```")) {
          codeLines.push(lines[i] ?? "");
          i += 1;
        }
        i += 1;
        elements.push(
          <pre
            key={`pre-${blockKey++}`}
            className="overflow-x-auto rounded-xl p-3 font-mono text-[11.5px] leading-relaxed"
            style={{
              background: "var(--bg-inset)",
              border: "1px solid var(--border-outer)",
              color: "var(--text-primary)",
            }}
          >
            {codeLines.join("\n")}
          </pre>,
        );
        continue;
      }

      // Horizontal rule
      if (/^([-*_]){3,}$/.test(trimmed)) {
        elements.push(
          <hr
            key={`hr-${blockKey++}`}
            className="my-3"
            style={{ borderColor: "var(--border-outer)" }}
          />,
        );
        i += 1;
        continue;
      }

      // Headings
      const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
      if (headingMatch && headingMatch[1] && headingMatch[2]) {
        const level = headingMatch[1].length;
        const text = headingMatch[2];
        if (level === 1) {
          elements.push(
            <h1
              key={`h1-${blockKey++}`}
              className="text-base leading-snug font-bold tracking-tight sm:text-[17px]"
            >
              {renderInlineMarkdown(text)}
            </h1>,
          );
        } else if (level === 2) {
          elements.push(
            <h2
              key={`h2-${blockKey++}`}
              className="mt-4 border-b pb-1.5 text-[14px] font-bold tracking-tight"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              {renderInlineMarkdown(text)}
            </h2>,
          );
        } else {
          elements.push(
            <h3
              key={`h3-${blockKey++}`}
              className="mt-3 text-[13px] font-semibold"
              style={{ color: "var(--accent)" }}
            >
              {renderInlineMarkdown(text)}
            </h3>,
          );
        }
        i += 1;
        continue;
      }

      // Blockquote
      if (trimmed.startsWith(">")) {
        const quoteLines: string[] = [];
        while (i < lines.length && (lines[i] ?? "").trim().startsWith(">")) {
          quoteLines.push((lines[i] ?? "").trim().replace(/^>\s?/, ""));
          i += 1;
        }
        elements.push(
          <blockquote
            key={`bq-${blockKey++}`}
            className="rounded-xl border-l-2 px-3.5 py-2.5 text-xs leading-relaxed"
            style={{
              background: "var(--accent-soft)",
              borderColor: "var(--accent)",
              color: "var(--text-primary)",
            }}
          >
            {quoteLines.map((ql, idx) => (
              <p key={idx} className={idx > 0 ? "mt-1" : ""}>
                {renderInlineMarkdown(ql)}
              </p>
            ))}
          </blockquote>,
        );
        continue;
      }

      // GFM Table
      if (
        trimmed.includes("|") &&
        i + 1 < lines.length &&
        isTableSep(lines[i + 1] ?? "")
      ) {
        const splitRow = (row: string) =>
          row
            .trim()
            .replace(/^\|/, "")
            .replace(/\|$/, "")
            .split("|")
            .map((c) => c.trim());
        const headers = splitRow(line);
        i += 2;
        const bodyRows: string[][] = [];
        while (
          i < lines.length &&
          (lines[i] ?? "").trim().includes("|") &&
          (lines[i] ?? "").trim() !== ""
        ) {
          bodyRows.push(splitRow(lines[i] ?? ""));
          i += 1;
        }
        elements.push(
          <div
            key={`tbl-${blockKey++}`}
            className="overflow-x-auto rounded-xl border"
            style={{ borderColor: "var(--border-outer)" }}
          >
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr style={{ background: "var(--bg-inset)" }}>
                  {headers.map((h, hi) => (
                    <th
                      key={hi}
                      className="border-b px-3 py-2 font-semibold whitespace-nowrap"
                      style={{
                        borderColor: "var(--border-outer)",
                        color: "var(--text-secondary)",
                      }}
                    >
                      {renderInlineMarkdown(h)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {bodyRows.map((row, ri) => (
                  <tr
                    key={ri}
                    className="border-b last:border-b-0"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    {headers.map((_, ci) => {
                      const cell = row[ci] ?? "";
                      const isCellCheck = /^\[( |x|X)\]$/.test(cell);
                      if (isCellCheck) {
                        const myIdx = checkCounter++;
                        const def = cell.toLowerCase() === "[x]";
                        const isChecked = checks[myIdx] ?? def;
                        if (isChecked) checkedTotal += 1;
                        return (
                          <td key={ci} className="px-3 py-2">
                            <button
                              type="button"
                              onClick={() => toggleCheck(myIdx, def)}
                              className="flex h-4 w-4 cursor-pointer items-center justify-center rounded border transition-colors"
                              style={{
                                borderColor: isChecked
                                  ? "var(--success)"
                                  : "var(--border-outer)",
                                background: isChecked
                                  ? "var(--success)"
                                  : "transparent",
                                color: "#fff",
                              }}
                              aria-label="สลับสถานะเช็กลิสต์"
                            >
                              {isChecked ? (
                                <RiCheckLine className="h-3 w-3" />
                              ) : null}
                            </button>
                          </td>
                        );
                      }
                      return (
                        <td key={ci} className="px-3 py-2 align-top leading-relaxed">
                          {renderInlineMarkdown(cell)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>,
        );
        continue;
      }

      // Checklist / Bullet / Ordered list
      if (/^([-*•]|\d+\.)\s+/.test(trimmed)) {
        const listItems: ReactNode[] = [];
        const isOrdered = /^\d+\.\s+/.test(trimmed);
        while (
          i < lines.length &&
          /^([-*•]|\d+\.)\s+/.test((lines[i] ?? "").trim())
        ) {
          const itemLine = (lines[i] ?? "").trim();
          const checkMatch = /^[-*•]\s+\[( |x|X)\]\s+(.*)$/.exec(itemLine);
          if (checkMatch && checkMatch[1] !== undefined && checkMatch[2] !== undefined) {
            const myIdx = checkCounter++;
            const defaultVal = checkMatch[1].toLowerCase() === "x";
            const isChecked = checks[myIdx] ?? defaultVal;
            if (isChecked) checkedTotal += 1;
            const itemText = checkMatch[2];
            listItems.push(
              <li key={`chk-${myIdx}`} className="flex items-start gap-2.5">
                <button
                  type="button"
                  onClick={() => toggleCheck(myIdx, defaultVal)}
                  className="mt-0.5 flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded border transition-colors"
                  style={{
                    borderColor: isChecked
                      ? "var(--success)"
                      : "var(--border-outer)",
                    background: isChecked ? "var(--success)" : "transparent",
                    color: "#fff",
                  }}
                  aria-pressed={isChecked}
                >
                  {isChecked ? <RiCheckLine className="h-3 w-3" /> : null}
                </button>
                <span
                  className={`flex-1 leading-relaxed ${
                    isChecked ? "line-through opacity-55" : ""
                  }`}
                >
                  {renderInlineMarkdown(itemText)}
                </span>
              </li>,
            );
          } else {
            const body = itemLine.replace(/^([-*•]|\d+\.)\s+/, "");
            listItems.push(
              <li
                key={`li-${i}`}
                className="flex items-start gap-2 leading-relaxed"
              >
                <span
                  className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ background: "var(--accent)", opacity: 0.7 }}
                />
                <span className="flex-1">{renderInlineMarkdown(body)}</span>
              </li>,
            );
          }
          i += 1;
        }
        const Tag = isOrdered ? "ol" : "ul";
        elements.push(
          <Tag key={`lst-${blockKey++}`} className="space-y-1.5 text-[12.5px]">
            {listItems}
          </Tag>,
        );
        continue;
      }

      // Paragraph
      const paraLines: string[] = [];
      while (
        i < lines.length &&
        (lines[i] ?? "").trim() !== "" &&
        !/^(#{1,4}\s|```|>|([-*_]){3,}$|([-*•]|\d+\.)\s+)/.test(
          (lines[i] ?? "").trim(),
        )
      ) {
        paraLines.push((lines[i] ?? "").trim());
        i += 1;
      }
      elements.push(
        <p
          key={`p-${blockKey++}`}
          className="text-[12.5px] leading-relaxed"
          style={{ color: "var(--text-primary)" }}
        >
          {paraLines.map((pl, idx) => (
            <Fragment key={idx}>
              {idx > 0 ? <br /> : null}
              {renderInlineMarkdown(pl)}
            </Fragment>
          ))}
        </p>,
      );
    }

    return { elements, checkTotal: checkCounter, checkedTotal };
  }, [content, checks, toggleCheck]);

  return (
    <div className="space-y-3">
      {parsed.checkTotal > 0 ? (
        <div
          className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-[11.5px]"
          style={{
            background: "var(--bg-inset)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          <span style={{ color: "var(--text-secondary)" }}>
            ความคืบหน้าเช็กลิสต์ (คลิกติ๊กได้ทันที)
          </span>
          <span
            className="rounded-full px-2 py-0.5 font-semibold tabular-nums"
            style={{
              background:
                parsed.checkedTotal === parsed.checkTotal
                  ? "var(--success-soft)"
                  : "var(--accent-soft)",
              color:
                parsed.checkedTotal === parsed.checkTotal
                  ? "var(--success)"
                  : "var(--accent)",
            }}
          >
            {parsed.checkedTotal} / {parsed.checkTotal}
          </span>
        </div>
      ) : null}
      {parsed.elements}
    </div>
  );
});

function renderDriveMimeIcon(mimeType: string, name: string): ReactNode {
  const lower = name.toLowerCase();
  const mime = mimeType.toLowerCase();
  if (mime === "application/vnd.google-apps.folder") {
    return <RiFolder3Line className="h-4 w-4 shrink-0 text-emerald-400" />;
  }
  if (mime.startsWith("video/") || /\.(mp4|mov|mkv|webm)$/.test(lower)) {
    return <RiFilmLine className="h-4 w-4 shrink-0 text-pink-400" />;
  }
  if (mime.includes("pdf") || lower.endsWith(".pdf")) {
    return <RiFilePdf2Line className="h-4 w-4 shrink-0 text-rose-400" />;
  }
  return <RiFileTextLine className="h-4 w-4 shrink-0 text-violet-400" />;
}

export const ResourceContentPreview = memo(function ResourceContentPreview({
  resource,
  allResources,
  readOnly = false,
  publicShareToken,
  fillParent = false,
  openModalSeq = 0,
  modalOnly = false,
  onModalClose,
  onSelectResource,
  onDeleteResource,
  onToast,
}: ResourceContentPreviewProps) {
  const locale = useLocale();
  const canFetchLivePreview = !readOnly || Boolean(publicShareToken);
  const cacheKey = `${publicShareToken ?? "auth"}:${resource.id}`;
  const [preview, setPreview] = useState<ResourcePreviewResponse | null>(() =>
    !canFetchLivePreview
      ? buildPublicFallbackPreview(resource)
      : (previewCache.get(cacheKey) ?? null),
  );
  const [loading, setLoading] = useState<boolean>(
    () => canFetchLivePreview && !previewCache.has(cacheKey),
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showInfo, setShowInfo] = useState(false);
  const [expanded, setExpanded] = useState(Boolean(modalOnly || openModalSeq > 0));
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [pdfUseDriveFallback, setPdfUseDriveFallback] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastHandledSeqRef = useRef<number>(openModalSeq);

  const closeModal = useCallback(() => {
    setExpanded(false);
    onModalClose?.();
  }, [onModalClose]);

  useEffect(() => {
    if (openModalSeq > 0 && openModalSeq !== lastHandledSeqRef.current) {
      lastHandledSeqRef.current = openModalSeq;
      setExpanded(true);
    }
  }, [openModalSeq]);

  const loadPreview = useCallback(
    async (force = false) => {
      if (!canFetchLivePreview) {
        setPreview(buildPublicFallbackPreview(resource));
        setLoading(false);
        setErrorMsg(null);
        return;
      }
      if (!force) {
        const cached = previewCache.get(cacheKey);
        if (cached) {
          setPreview(cached);
          setLoading(false);
          setErrorMsg(null);
          return;
        }
      }
      setLoading(true);
      setErrorMsg(null);
      try {
        const data = publicShareToken
          ? await studyApi.getPublicResourcePreview(publicShareToken, resource.id)
          : await studyApi.getResourcePreview(resource.id);
        previewCache.set(cacheKey, data);
        setPreview(data);
      } catch (err) {
        const fallback = buildPublicFallbackPreview(resource);
        setPreview(fallback);
        setErrorMsg(
          err instanceof Error ? err.message : "โหลดเนื้อหาไฟล์ไม่สำเร็จ",
        );
      } finally {
        setLoading(false);
      }
    },
    [resource, canFetchLivePreview, publicShareToken, cacheKey],
  );

  useEffect(() => {
    setShowInfo(false);
    setPdfUseDriveFallback(false);
    void loadPreview(false);
  }, [loadPreview]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, preview?.media_url, expanded]);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeModal();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded, closeModal]);

  const badge = detectFileBadge(resource);
  const safeUrl = isSafeExternalUrl(resource.url);
  const sizeStr = formatBytes(resource.file_size);
  const modDate = resource.modified_at
    ? formatThaiDateShort(resource.modified_at.slice(0, 10))
    : null;
  const tags = parseTags(resource.tags_json);

  // Lookup map from drive_file_id -> StudyOS resource id so clicking a file inside a Drive folder opens its preview directly
  const resourceByDriveId = useMemo(() => {
    const map = new Map<string, ResourceRow>();
    for (const r of allResources) {
      if (r.drive_file_id) map.set(r.drive_file_id, r);
    }
    return map;
  }, [allResources]);

  const handleCopy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      onToast(tx(locale, "คัดลอกแล้ว", "Copied"), "success");
    } catch {
      onToast(value, "info");
    }
  };

  const renderContentSurface = (isFull: boolean) => {
    const heightClass = isFull
      ? "h-[calc(92dvh-64px)]"
      : fillParent
        ? "min-h-0 flex-1"
        : "h-[min(600px,calc(100dvh-265px))] min-h-[380px]";

    if (loading) {
      return (
        <div
          className={`flex ${heightClass} flex-col items-center justify-center gap-2 text-xs`}
          style={{ color: "var(--text-tertiary)" }}
        >
          <RiLoader4Line className="h-5 w-5 animate-spin" />
          <span>{tx(locale, "กำลังโหลดเนื้อหาไฟล์…", "Loading file content…")}</span>
        </div>
      );
    }

    if (!preview) return null;

    if (preview.mode === "markdown" && preview.content !== undefined) {
      return (
        <div
          className={`no-scrollbar ${heightClass} overflow-y-auto px-5 py-4`}
          style={{ background: "var(--bg-card)" }}
        >
          <MarkdownContentView
            resourceId={resource.id}
            content={preview.content}
            readOnly={false}
          />
          {preview.truncated ? (
            <p
              className="mt-4 rounded-lg px-3 py-2 text-[11px]"
              style={{
                background: "var(--warning-soft)",
                color: "var(--warning)",
              }}
            >
              {tx(
                locale,
                "ไฟล์มีขนาดใหญ่ แสดงเฉพาะ 256 KB แรก — กดปุ่มเปิดไฟล์ต้นฉบับเพื่อดูทั้งหมด",
                "Large file truncated at 256 KB — open the original file to view everything.",
              )}
            </p>
          ) : null}
        </div>
      );
    }

    if (preview.mode === "text" && preview.content !== undefined) {
      return (
        <div
          className={`no-scrollbar ${heightClass} overflow-y-auto p-4`}
          style={{ background: "var(--bg-card)" }}
        >
          <pre
            className="font-mono text-[12px] leading-relaxed whitespace-pre-wrap break-words"
            style={{ color: "var(--text-primary)" }}
          >
            {preview.content}
          </pre>
        </div>
      );
    }

    if (preview.mode === "video" && preview.media_url) {
      const speeds = [1, 1.25, 1.5, 1.75, 2];
      return (
        <div
          className={`flex ${heightClass} flex-col overflow-hidden bg-black`}
        >
          <div className="relative flex min-h-0 flex-1 items-center justify-center bg-black">
            <video
              ref={videoRef}
              key={`${preview.media_url}-${isFull ? "full" : "inline"}`}
              src={preview.media_url}
              controls
              playsInline
              preload="metadata"
              onLoadedMetadata={(e) => {
                e.currentTarget.playbackRate = playbackRate;
              }}
              className="h-full w-full bg-black object-contain"
            />
          </div>
          <div
            className="flex flex-wrap items-center justify-between gap-2 border-t px-3.5 py-2 text-[11px]"
            style={{
              background: "var(--bg-inset)",
              borderColor: "var(--border-outer)",
              color: "var(--text-secondary)",
            }}
          >
            <div className="flex items-center gap-1.5">
              <span>{tx(locale, "ความเร็ว:", "Speed:")}</span>
              {speeds.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setPlaybackRate(sp)}
                  className="cursor-pointer rounded-md px-2 py-0.5 font-semibold tabular-nums transition-colors"
                  style={{
                    background:
                      playbackRate === sp
                        ? "var(--accent)"
                        : "var(--bg-card)",
                    color:
                      playbackRate === sp ? "#fff" : "var(--text-secondary)",
                  }}
                >
                  {sp}x
                </button>
              ))}
            </div>
            {safeUrl ? (
              <a
                href={resource.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium hover:underline"
                style={{ color: "var(--text-tertiary)" }}
              >
                <span>{tx(locale, "เปิดใน Drive", "Open in Drive")}</span>
                <RiExternalLinkLine className="h-3 w-3" />
              </a>
            ) : null}
          </div>
        </div>
      );
    }

    if (preview.mode === "image" && preview.media_url) {
      return (
        <div
          className={`flex ${heightClass} items-center justify-center overflow-auto p-4`}
          style={{ background: "var(--bg-card)" }}
        >
          <img
            src={preview.media_url}
            alt={resource.title}
            className="max-h-full max-w-full rounded-xl object-contain"
          />
        </div>
      );
    }

    if (preview.mode === "pdf" && (preview.media_url || preview.embed_url)) {
      if (!isFull && expanded) {
        return (
          <div
            className={`flex ${heightClass} w-full flex-col items-center justify-center gap-2 text-xs`}
            style={{
              background: "rgba(15, 23, 42, 0.24)",
              color: "var(--text-secondary)",
            }}
          >
            <RiFilePdf2Line className="h-7 w-7 text-rose-400 opacity-80" />
            <span>
              {tx(
                locale,
                "กำลังเปิดอ่านในหน้าต่างกระดาษ A4…",
                "Open in A4 paper popup modal…",
              )}
            </span>
          </div>
        );
      }

      if (preview.media_url && !pdfUseDriveFallback) {
        return (
          <div className={`flex ${heightClass} w-full flex-col overflow-hidden`}>
            <Suspense
              fallback={
                <div
                  className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 text-xs"
                  style={{
                    background: "rgba(15, 23, 42, 0.28)",
                    color: "var(--text-secondary)",
                  }}
                >
                  <RiLoader4Line className="h-5 w-5 animate-spin" />
                  <span>
                    {tx(locale, "กำลังจัดหน้ากระดาษ A4…", "Preparing A4 paper sheets…")}
                  </span>
                </div>
              }
            >
              <LazyA4PdfViewer
                mediaUrl={preview.media_url}
                title={resource.title}
                variant="inline"
                onOpenModal={() => setExpanded(true)}
                onSwitchToNative={() => setPdfUseDriveFallback(true)}
                externalUrl={safeUrl ? resource.url : null}
              />
            </Suspense>
          </div>
        );
      }

      const src =
        pdfUseDriveFallback && preview.embed_url
          ? preview.embed_url
          : (preview.media_url ?? preview.embed_url!);
      return (
        <div
          className={`relative flex ${heightClass} w-full flex-col overflow-hidden`}
          style={{ background: "rgba(15, 23, 42, 0.26)" }}
        >
          <div className="flex min-h-0 flex-1 justify-center overflow-auto p-3 pb-14">
            <div
              className="h-full w-full max-w-[540px] overflow-hidden rounded-[4px] bg-white"
              style={{
                boxShadow:
                  "0 18px 42px -14px rgba(0, 0, 0, 0.42), 0 0 0 1px rgba(15, 23, 42, 0.08)",
              }}
            >
              <iframe
                key={src}
                src={src}
                title={resource.title}
                className="h-full w-full border-0"
                allow="autoplay; fullscreen"
                loading="lazy"
              />
            </div>
          </div>
          <div className="pointer-events-none absolute inset-x-0 bottom-3 flex items-center justify-center gap-2 px-3">
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="pointer-events-auto inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold text-white shadow-xl backdrop-blur-xl transition-transform duration-150 hover:scale-[1.02]"
              style={{
                background:
                  "linear-gradient(135deg, rgba(15, 23, 42, 0.88), rgba(30, 41, 59, 0.9))",
                border: "1px solid rgba(255, 255, 255, 0.22)",
              }}
            >
              <RiFullscreenLine className="h-3.5 w-3.5 text-sky-400" />
              <span>
                {tx(locale, "เปิดอ่านแบบกระดาษ A4", "Open A4 Paper Reader")}
              </span>
            </button>
            {preview.media_url ? (
              <button
                type="button"
                onClick={() => setPdfUseDriveFallback(false)}
                className="pointer-events-auto cursor-pointer rounded-full border border-white/15 bg-slate-900/80 px-3 py-2 text-[11px] font-medium text-sky-300 backdrop-blur-md hover:bg-slate-900"
              >
                {tx(locale, "กลับไปโหมด A4", "Back to A4 mode")}
              </button>
            ) : null}
          </div>
        </div>
      );
    }

    if (preview.mode === "docx" && (preview.media_url || preview.embed_url)) {
      if (!isFull && expanded) {
        return (
          <div
            className={`flex ${heightClass} w-full flex-col items-center justify-center gap-2 text-xs`}
            style={{
              background: "rgba(15, 23, 42, 0.24)",
              color: "var(--text-secondary)",
            }}
          >
            <RiFileTextLine className="h-7 w-7 text-sky-400 opacity-80" />
            <span>
              {tx(
                locale,
                "กำลังเปิดอ่านเอกสาร Word ในหน้าต่างกระดาษ A4…",
                "Open in A4 paper popup modal…",
              )}
            </span>
          </div>
        );
      }

      if (preview.media_url && !pdfUseDriveFallback) {
        return (
          <div className={`flex ${heightClass} w-full flex-col overflow-hidden`}>
            <Suspense
              fallback={
                <div
                  className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 text-xs"
                  style={{
                    background: "rgba(15, 23, 42, 0.28)",
                    color: "var(--text-secondary)",
                  }}
                >
                  <RiLoader4Line className="h-5 w-5 animate-spin" />
                  <span>
                    {tx(
                      locale,
                      "กำลังแปลงเอกสาร Word ลงกระดาษ A4…",
                      "Preparing Word A4 paper view…",
                    )}
                  </span>
                </div>
              }
            >
              <LazyA4DocxViewer
                mediaUrl={preview.media_url}
                title={resource.title}
                variant="inline"
                onOpenModal={() => setExpanded(true)}
                onSwitchToDrive={
                  preview.embed_url
                    ? () => setPdfUseDriveFallback(true)
                    : undefined
                }
                externalUrl={safeUrl ? resource.url : null}
              />
            </Suspense>
          </div>
        );
      }
      if (preview.embed_url) {
        return (
          <div
            className={`relative flex ${heightClass} w-full flex-col overflow-hidden`}
            style={{ background: "rgba(15, 23, 42, 0.26)" }}
          >
            <iframe
              key={preview.embed_url}
              src={preview.embed_url}
              title={resource.title}
              className="min-h-0 w-full flex-1 border-0"
              allow="autoplay; fullscreen"
              loading="lazy"
            />
          </div>
        );
      }
    }

    if (preview.mode === "embed" && preview.embed_url) {
      return (
        <div
          className={`relative ${heightClass} w-full overflow-hidden`}
          style={{ background: "var(--bg-card)" }}
        >
          <iframe
            key={preview.embed_url}
            src={preview.embed_url}
            title={resource.title}
            className="h-full w-full border-0"
            allow="autoplay; fullscreen"
            loading="lazy"
          />
        </div>
      );
    }

    if (preview.mode === "folder") {
      const items = preview.items ?? [];
      return (
        <div
          className={`no-scrollbar ${heightClass} overflow-y-auto p-4`}
          style={{ background: "var(--bg-card)" }}
        >
          {items.length > 0 ? (
            <div className="space-y-1.5">
              {items.map((item) => {
                const matched = resourceByDriveId.get(item.id);
                const itemSize = formatBytes(item.size);
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 transition-colors hover:bg-[var(--bg-inset)]"
                    style={{ border: "1px solid var(--border-subtle)" }}
                  >
                    {matched && onSelectResource ? (
                      <button
                        type="button"
                        onClick={() => onSelectResource(matched.id)}
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"
                      >
                        {renderDriveMimeIcon(item.mimeType, item.name)}
                        <span className="truncate text-xs font-medium">
                          {item.name}
                        </span>
                      </button>
                    ) : (
                      <a
                        href={item.webViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-w-0 flex-1 items-center gap-2.5"
                      >
                        {renderDriveMimeIcon(item.mimeType, item.name)}
                        <span className="truncate text-xs font-medium">
                          {item.name}
                        </span>
                      </a>
                    )}
                    <div className="flex shrink-0 items-center gap-2">
                      {itemSize ? (
                        <span
                          className="text-[11px] tabular-nums"
                          style={{ color: "var(--text-tertiary)" }}
                        >
                          {itemSize}
                        </span>
                      ) : null}
                      <a
                        href={item.webViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-[var(--bg-card-hover)]"
                        style={{ color: "var(--text-secondary)" }}
                        aria-label={`เปิด ${item.name}`}
                      >
                        <RiExternalLinkLine className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div
              className="flex h-full flex-col items-center justify-center gap-3 text-center text-xs"
              style={{ color: "var(--text-secondary)" }}
            >
              <RiFolder3Line className="h-8 w-8 text-emerald-400 opacity-80" />
              <p className="max-w-sm leading-relaxed">
                {resource.summary ||
                  tx(
                    locale,
                    "คลิกชื่อไฟล์ย่อยจากแถบโฟลเดอร์ด้านซ้ายเพื่ออ่านเนื้อหา หรือเปิดโฟลเดอร์นี้บน Google Drive",
                    "Select a file on the left to preview its content, or open this folder in Google Drive.",
                  )}
              </p>
              {safeUrl ? (
                <a
                  href={resource.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mac-btn-primary inline-flex h-8 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold"
                >
                  <RiExternalLinkLine className="h-3.5 w-3.5" />
                  <span>{tx(locale, "เปิดโฟลเดอร์ใน Drive", "Open in Drive")}</span>
                </a>
              ) : null}
            </div>
          )}
        </div>
      );
    }

    // External link (Mango Canvas / GitHub / MINE local path)
    return (
      <div
        className={`flex ${heightClass} flex-col items-center justify-center gap-3 px-6 text-center`}
        style={{ background: "var(--bg-card)" }}
      >
        <span
          className="flex h-12 w-12 items-center justify-center rounded-2xl text-xs font-extrabold tracking-wider"
          style={{ background: badge.bg, color: badge.color }}
        >
          {badge.ext}
        </span>
        <div className="max-w-md space-y-1.5">
          <p className="text-sm font-semibold">{resource.title}</p>
          {resource.summary ? (
            <p
              className="text-xs leading-relaxed"
              style={{ color: "var(--text-secondary)" }}
            >
              {resource.summary}
            </p>
          ) : null}
          {errorMsg ? (
            <p className="text-[11px]" style={{ color: "var(--warning)" }}>
              {errorMsg}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {safeUrl ? (
            <a
              href={resource.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mac-btn-primary inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold"
            >
              <RiExternalLinkLine className="h-3.5 w-3.5" />
              <span>{tx(locale, "เปิดหน้าเอกสาร", "Open Link")}</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={() => void handleCopy(resource.url)}
              className="mac-btn-glass inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold"
            >
              <RiFileCopyLine className="h-3.5 w-3.5" />
              <span>{tx(locale, "คัดลอกพาธ", "Copy Path")}: {resource.url}</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  const renderHeaderBar = (isFull: boolean) => (
    <div
      className="flex shrink-0 items-center justify-between gap-2 border-b px-3 py-1.5"
      style={{
        borderColor: "var(--border-outer)",
        background: "var(--bg-inset)",
      }}
    >
      <div className="flex min-w-0 items-center gap-2">
        <span
          className="inline-flex h-6 shrink-0 items-center justify-center rounded-md px-1.5 text-[10px] font-extrabold tracking-wider"
          style={{ background: badge.bg, color: badge.color }}
        >
          {badge.ext}
        </span>
        <span className="truncate text-xs font-semibold sm:text-[13px]">
          {resource.title}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {canFetchLivePreview ? (
          <button
            type="button"
            onClick={() => void loadPreview(true)}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-[var(--bg-card)]"
            style={{ color: "var(--text-secondary)" }}
            title={tx(locale, "โหลดเนื้อหาใหม่", "Reload content")}
            aria-label={tx(locale, "โหลดเนื้อหาใหม่", "Reload content")}
          >
            <RiRefreshLine className="h-3.5 w-3.5" />
          </button>
        ) : null}

        <button
          type="button"
          onClick={() => setShowInfo((prev) => !prev)}
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-[var(--bg-card)]"
          style={{
            color: showInfo ? "var(--accent)" : "var(--text-secondary)",
            background: showInfo ? "var(--accent-soft)" : "transparent",
          }}
          title={tx(locale, "รายละเอียดไฟล์", "File details")}
          aria-label={tx(locale, "รายละเอียดไฟล์", "File details")}
        >
          <RiInformationLine className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => (isFull ? closeModal() : setExpanded(true))}
          className={`flex h-7 cursor-pointer items-center justify-center gap-1 rounded-lg transition-colors hover:bg-[var(--bg-card)] ${
            !isFull && isA4DocumentResource(resource)
              ? "px-2 text-[11px] font-semibold"
              : "w-7"
          }`}
          style={
            !isFull && isA4DocumentResource(resource)
              ? {
                  background: "var(--accent-soft)",
                  color: "var(--accent)",
                }
              : { color: "var(--text-secondary)" }
          }
          title={
            isFull
              ? tx(locale, "ย่อกลับ", "Exit fullscreen")
              : isA4DocumentResource(resource)
                ? tx(locale, "เปิดอ่านแบบกระดาษ A4", "Open A4 paper popup")
                : tx(locale, "ขยายเต็มจอ", "Expand preview")
          }
          aria-label={
            isFull
              ? tx(locale, "ย่อกลับ", "Exit fullscreen")
              : isA4DocumentResource(resource)
                ? tx(locale, "เปิดอ่านแบบกระดาษ A4", "Open A4 paper popup")
                : tx(locale, "ขยายเต็มจอ", "Expand preview")
          }
        >
          {isFull ? (
            <RiFullscreenExitLine className="h-3.5 w-3.5" />
          ) : (
            <RiFullscreenLine className="h-3.5 w-3.5" />
          )}
          {!isFull && isA4DocumentResource(resource) ? (
            <span className="hidden sm:inline">
              {tx(locale, "อ่าน A4", "A4 Popup")}
            </span>
          ) : null}
        </button>

        {safeUrl ? (
          <a
            href={resource.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition-colors hover:bg-[var(--bg-card)]"
            style={{ color: "var(--accent)" }}
            title={tx(locale, "เปิดไฟล์ต้นฉบับ", "Open original file")}
          >
            <RiExternalLinkLine className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              {tx(locale, "เปิด", "Open")}
            </span>
          </a>
        ) : null}

        {isFull ? (
          <button
            type="button"
            onClick={closeModal}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-[var(--bg-card)]"
            style={{ color: "var(--text-secondary)" }}
            aria-label={tx(locale, "ปิด", "Close")}
          >
            <RiCloseLine className="h-4 w-4" />
          </button>
        ) : null}
      </div>
    </div>
  );

  const renderOptionalInfoDrawer = () =>
    showInfo ? (
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2 text-[11px]"
        style={{
          borderColor: "var(--border-outer)",
          background: "var(--bg-inset)",
          color: "var(--text-secondary)",
        }}
      >
        <div className="flex flex-wrap items-center gap-2">
          {resource.subfolder ? <span>📁 {resource.subfolder}</span> : null}
          {sizeStr ? <span>· {sizeStr}</span> : null}
          {modDate ? <span>· {modDate}</span> : null}
          {tags.map((t) => (
            <span
              key={t}
              className="rounded-full px-1.5 py-0.5 text-[10px]"
              style={{ background: "var(--bg-card)" }}
            >
              #{t}
            </span>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleCopy(resource.url)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 font-medium hover:bg-[var(--bg-card)]"
          >
            <RiFileCopyLine className="h-3 w-3" />
            <span>{tx(locale, "คัดลอกลิงก์", "Copy")}</span>
          </button>
          {!readOnly && onDeleteResource ? (
            <button
              type="button"
              onClick={() => onDeleteResource(resource.id, resource.title)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 font-medium hover:bg-[var(--bg-card)]"
              style={{ color: "var(--danger)" }}
            >
              <RiDeleteBinLine className="h-3 w-3" />
              <span>{tx(locale, "ลบ", "Delete")}</span>
            </button>
          ) : null}
        </div>
      </div>
    ) : null;

  const useA4Modal =
    isA4DocumentResource(resource) ||
    preview?.mode === "pdf" ||
    preview?.mode === "docx" ||
    preview?.mode === "markdown";

  return (
    <>
      {!modalOnly ? (
        <div className="flex h-full flex-col overflow-hidden rounded-2xl">
          {renderHeaderBar(false)}
          {renderOptionalInfoDrawer()}
          {renderContentSurface(false)}
        </div>
      ) : null}

      {useA4Modal ? (
        <A4DocumentModal
          open={expanded}
          onClose={closeModal}
          resource={resource}
          preview={preview}
          loading={loading}
          markdownContent={
            preview?.mode === "markdown" && preview.content !== undefined ? (
              <MarkdownContentView
                resourceId={resource.id}
                content={preview.content}
                readOnly={false}
              />
            ) : undefined
          }
        />
      ) : expanded && typeof document !== "undefined" ? (
        createPortal(
          <div
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-3 backdrop-blur-md sm:p-6"
            onClick={closeModal}
          >
            <div
              className="flex w-full max-w-5xl flex-col overflow-hidden rounded-2xl shadow-2xl"
              style={{
                background: "var(--bg-card)",
                border: "1px solid var(--border-outer)",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {renderHeaderBar(true)}
              {renderOptionalInfoDrawer()}
              {renderContentSurface(true)}
            </div>
          </div>,
          document.body,
        )
      ) : null}
    </>
  );
});
