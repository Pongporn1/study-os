import {
  RiArrowDownSLine,
  RiArrowRightSLine,
  RiDeleteBinLine,
  RiExternalLinkLine,
  RiFileCopyLine,
  RiLayoutGridLine,
  RiListCheck2,
  RiSparkling2Line,
} from "@remixicon/react";
import { useMemo, useState } from "react";

import { SearchField } from "@/components/base/search-field/search-field";
import {
  CATEGORY_META,
  detectFileBadge,
  formatBytes,
  parseTags,
  resolveCategory,
} from "@/components/course-hub/resource-meta";
import { formatThaiDateShort, isSafeExternalUrl } from "@/lib/format";
import type { ResourceCategory, ResourceRow } from "@/lib/types";

interface CourseResourceBrowserProps {
  resources: ResourceRow[];
  readOnly?: boolean;
  onDeleteResource?: (id: string, title: string) => void;
  onToast: (msg: string, status?: "success" | "error" | "info") => void;
}

export function CourseResourceBrowser({
  resources,
  readOnly = false,
  onDeleteResource,
  onToast,
}: CourseResourceBrowserProps) {
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<
    "all" | ResourceCategory
  >("all");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>(
    {},
  );

  const geminiCount = useMemo(
    () => resources.filter((r) => r.organized_by === "gemini_mcp").length,
    [resources],
  );

  const availableCategories = useMemo(() => {
    const counts = new Map<ResourceCategory, number>();
    for (const r of resources) {
      const cat = resolveCategory(r);
      counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort(
      (a, b) => CATEGORY_META[a[0]].order - CATEGORY_META[b[0]].order,
    );
  }, [resources]);

  const groupedResources = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = resources.filter((r) => {
      const cat = resolveCategory(r);
      if (categoryFilter !== "all" && cat !== categoryFilter) return false;
      if (!q) return true;
      const tags = parseTags(r.tags_json).join(" ").toLowerCase();
      return (
        r.title.toLowerCase().includes(q) ||
        (r.summary ?? "").toLowerCase().includes(q) ||
        (r.subfolder ?? "").toLowerCase().includes(q) ||
        tags.includes(q)
      );
    });

    const map = new Map<ResourceCategory, ResourceRow[]>();
    for (const r of filtered) {
      const cat = resolveCategory(r);
      const list = map.get(cat) ?? [];
      list.push(r);
      map.set(cat, list);
    }
    return Array.from(map.entries()).sort(
      (a, b) => CATEGORY_META[a[0]].order - CATEGORY_META[b[0]].order,
    );
  }, [resources, search, categoryFilter]);

  const toggleGroup = (cat: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  const handleCopyPath = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      onToast(`คัดลอกพาธ "${url}" แล้ว`, "success");
    } catch {
      onToast(`พาธไฟล์: ${url}`, "info");
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar: Search + View Switcher + Single Gemini Status Pill */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 items-center gap-2.5">
          <div className="w-full sm:max-w-xs">
            <SearchField
              aria-label="ค้นหาเอกสารในรายวิชานี้"
              placeholder="ค้นหาชื่อไฟล์ สรุป หรือแท็ก…"
              value={search}
              onChange={setSearch}
              size="small"
            />
          </div>
          {geminiCount > 0 ? (
            <span
              className="hidden h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11px] font-medium md:inline-flex"
              style={{
                background: "var(--accent-soft)",
                color: "var(--accent)",
              }}
            >
              <RiSparkling2Line className="h-3 w-3" />
              <span>จัดระเบียบโดย Gemini AI</span>
            </span>
          ) : null}
        </div>

        {/* Clean List / Grid View Switcher */}
        <div
          className="inline-flex h-8 shrink-0 items-center self-start rounded-xl p-0.5 sm:self-auto"
          style={{
            background: "var(--bg-inset)",
            border: "1px solid var(--border-outer)",
          }}
          role="group"
          aria-label="รูปแบบการแสดงรายการไฟล์"
        >
          <button
            type="button"
            onClick={() => setViewMode("list")}
            className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[10px] px-2.5 text-xs font-semibold transition-colors"
            style={
              viewMode === "list"
                ? {
                    background: "var(--bg-card)",
                    color: "var(--text-primary)",
                    boxShadow: "0 1px 3px rgba(0,0,0,0.18)",
                  }
                : { color: "var(--text-tertiary)" }
            }
          >
            <RiListCheck2 className="h-3.5 w-3.5" />
            <span>รายการ</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("grid")}
            className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[10px] px-2.5 text-xs font-semibold transition-colors"
            style={
              viewMode === "grid"
                ? {
                    background: "var(--bg-card)",
                    color: "var(--text-primary)",
                    boxShadow: "0 1px 3px rgba(0,0,0,0.18)",
                  }
                : { color: "var(--text-tertiary)" }
            }
          >
            <RiLayoutGridLine className="h-3.5 w-3.5" />
            <span>การ์ด</span>
          </button>
        </div>
      </div>

      {/* Category Filter Strip */}
      {availableCategories.length > 1 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCategoryFilter("all")}
            className={`feed-filter-pill inline-flex items-center gap-1.5 ${
              categoryFilter === "all" ? "active" : ""
            }`}
          >
            <span>ทั้งหมด</span>
            <span className="tabular-nums opacity-75">{resources.length}</span>
          </button>
          {availableCategories.map(([cat, count]) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`feed-filter-pill inline-flex items-center gap-1.5 ${
                categoryFilter === cat ? "active" : ""
              }`}
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ background: CATEGORY_META[cat].dotColor }}
              />
              <span>{CATEGORY_META[cat].shortLabel}</span>
              <span className="tabular-nums opacity-75">{count}</span>
            </button>
          ))}
        </div>
      ) : null}

      {/* Categorized Sections */}
      {groupedResources.length === 0 ? (
        <div
          className="rounded-2xl py-10 text-center text-xs"
          style={{
            background: "var(--bg-inset)",
            color: "var(--text-tertiary)",
          }}
        >
          ไม่พบเอกสารที่ตรงกับเงื่อนไขการค้นหา
        </div>
      ) : (
        <div className="space-y-4">
          {groupedResources.map(([cat, items]) => {
            const meta = CATEGORY_META[cat];
            const isCollapsed = Boolean(collapsedGroups[cat]);
            // Find shared subfolder across all items in this group so we show it ONCE in the header instead of repeating on every row!
            const uniqueSubfolders = Array.from(
              new Set(items.map((x) => x.subfolder).filter(Boolean)),
            );
            const sharedSubfolder =
              uniqueSubfolders.length === 1 ? uniqueSubfolders[0] : null;

            return (
              <section
                key={cat}
                className="overflow-hidden rounded-2xl"
                style={{
                  background: "var(--bg-inset)",
                  border: "1px solid var(--border-outer)",
                }}
              >
                {/* Section Header Bar */}
                <button
                  type="button"
                  onClick={() => toggleGroup(cat)}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-[var(--bg-card-hover)]"
                  style={{
                    borderBottom: isCollapsed
                      ? "none"
                      : "1px solid var(--border-outer)",
                  }}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {isCollapsed ? (
                      <RiArrowRightSLine
                        className="h-4 w-4 shrink-0"
                        style={{ color: "var(--text-tertiary)" }}
                      />
                    ) : (
                      <RiArrowDownSLine
                        className="h-4 w-4 shrink-0"
                        style={{ color: "var(--text-tertiary)" }}
                      />
                    )}
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ background: meta.dotColor }}
                    />
                    <span className="truncate text-xs font-bold tracking-tight">
                      {meta.label}
                    </span>
                    <span
                      className="rounded-full px-2 py-0.5 text-[10.5px] font-semibold tabular-nums"
                      style={{
                        background: "var(--bg-card)",
                        color: "var(--text-secondary)",
                      }}
                    >
                      {items.length}
                    </span>
                  </div>
                  {sharedSubfolder ? (
                    <span
                      className="hidden truncate text-[11px] sm:inline"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      {sharedSubfolder}
                    </span>
                  ) : null}
                </button>

                {/* Group Content: Clean Finder List OR Balanced 2-Col Grid */}
                {!isCollapsed ? (
                  viewMode === "list" ? (
                    <div
                      className="divide-y"
                      style={{ borderColor: "var(--border-outer)" }}
                    >
                      {items.map((r) => {
                        const badge = detectFileBadge(r);
                        const sizeStr = formatBytes(r.file_size);
                        const modDate = r.modified_at
                          ? formatThaiDateShort(r.modified_at.slice(0, 10))
                          : null;
                        // Keep at most 2 concise tags, omitting redundant subfolder/generic tags
                        const compactTags = parseTags(r.tags_json)
                          .filter(
                            (t) =>
                              t.toLowerCase() !== "part 1" &&
                              t.toLowerCase() !== "video" &&
                              t.toLowerCase() !== "drive",
                          )
                          .slice(0, 2);
                        const safeUrl = isSafeExternalUrl(r.url);

                        return (
                          <div
                            key={r.id}
                            className="group flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-[var(--bg-card-hover)]"
                          >
                            {/* File Type Chip */}
                            <span
                              className="flex h-8 w-10 shrink-0 items-center justify-center rounded-lg text-[10px] font-extrabold tracking-wider"
                              style={{
                                background: badge.bg,
                                color: badge.color,
                              }}
                            >
                              {badge.ext}
                            </span>

                            {/* Title & Single-Line Summary */}
                            <div className="min-w-0 flex-1">
                              {safeUrl ? (
                                <a
                                  href={r.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="block truncate text-[13px] font-semibold hover:underline"
                                  title={r.title}
                                >
                                  {r.title}
                                </a>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => void handleCopyPath(r.url)}
                                  className="flex max-w-full cursor-pointer items-center gap-1.5 text-left text-[13px] font-semibold hover:underline"
                                  title={r.url}
                                >
                                  <span className="truncate">{r.title}</span>
                                  <RiFileCopyLine className="h-3 w-3 shrink-0 opacity-60" />
                                </button>
                              )}
                              {r.summary ? (
                                <p
                                  className="mt-0.5 truncate text-[11.5px]"
                                  style={{ color: "var(--text-secondary)" }}
                                  title={r.summary}
                                >
                                  {r.summary}
                                </p>
                              ) : null}
                            </div>

                            {/* Right-Aligned Tidy Metadata Columns (never wraps onto messy 2nd line!) */}
                            <div className="hidden shrink-0 items-center gap-2 lg:flex">
                              {compactTags.map((tag) => (
                                <span
                                  key={tag}
                                  className="rounded-md px-1.5 py-0.5 text-[10.5px] font-medium"
                                  style={{
                                    background: "var(--bg-card)",
                                    color: "var(--text-secondary)",
                                  }}
                                >
                                  {tag}
                                </span>
                              ))}
                            </div>

                            <div
                              className="hidden w-32 shrink-0 text-right text-[11px] tabular-nums sm:block"
                              style={{ color: "var(--text-tertiary)" }}
                            >
                              {sizeStr ?? ""}
                              {sizeStr && modDate ? " · " : ""}
                              {modDate ?? ""}
                            </div>

                            {/* Actions */}
                            <div className="flex shrink-0 items-center gap-1">
                              {safeUrl ? (
                                <a
                                  href={r.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`เปิด ${r.title}`}
                                  className="flex h-7 w-7 items-center justify-center rounded-lg transition-colors hover:bg-[var(--bg-card)]"
                                  style={{ color: "var(--text-secondary)" }}
                                >
                                  <RiExternalLinkLine className="h-3.5 w-3.5" />
                                </a>
                              ) : null}
                              {!readOnly && onDeleteResource ? (
                                <button
                                  type="button"
                                  onClick={() => onDeleteResource(r.id, r.title)}
                                  aria-label={`ลบ ${r.title}`}
                                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg opacity-0 transition-opacity group-hover:opacity-75 hover:!opacity-100"
                                  style={{ color: "var(--danger)" }}
                                >
                                  <RiDeleteBinLine className="h-3.5 w-3.5" />
                                </button>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-2.5 p-3 md:grid-cols-2">
                      {items.map((r) => {
                        const badge = detectFileBadge(r);
                        const sizeStr = formatBytes(r.file_size);
                        const modDate = r.modified_at
                          ? formatThaiDateShort(r.modified_at.slice(0, 10))
                          : null;
                        const safeUrl = isSafeExternalUrl(r.url);
                        const primaryTag = parseTags(r.tags_json)[0];

                        return (
                          <div
                            key={r.id}
                            className="group flex flex-col justify-between gap-2.5 rounded-xl p-3 transition-colors hover:bg-[var(--bg-card-hover)]"
                            style={{
                              background: "var(--bg-card)",
                              border: "1px solid var(--border-outer)",
                            }}
                          >
                            <div className="flex items-start gap-2.5">
                              <span
                                className="flex h-8 w-10 shrink-0 items-center justify-center rounded-lg text-[10px] font-extrabold tracking-wider"
                                style={{
                                  background: badge.bg,
                                  color: badge.color,
                                }}
                              >
                                {badge.ext}
                              </span>
                              <div className="min-w-0 flex-1">
                                {safeUrl ? (
                                  <a
                                    href={r.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="block truncate text-[13px] font-semibold hover:underline"
                                    title={r.title}
                                  >
                                    {r.title}
                                  </a>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => void handleCopyPath(r.url)}
                                    className="block max-w-full truncate text-left text-[13px] font-semibold hover:underline"
                                  >
                                    {r.title}
                                  </button>
                                )}
                                {r.summary ? (
                                  <p
                                    className="mt-0.5 line-clamp-2 text-[11.5px] leading-relaxed"
                                    style={{ color: "var(--text-secondary)" }}
                                  >
                                    {r.summary}
                                  </p>
                                ) : null}
                              </div>
                            </div>

                            <div
                              className="flex items-center justify-between gap-2 border-t pt-2 text-[11px]"
                              style={{
                                borderColor: "var(--border-outer)",
                                color: "var(--text-tertiary)",
                              }}
                            >
                              <div className="flex items-center gap-1.5 tabular-nums">
                                {primaryTag ? (
                                  <span
                                    className="rounded px-1.5 py-0.5 text-[10px] font-medium"
                                    style={{
                                      background: "var(--bg-inset)",
                                      color: "var(--text-secondary)",
                                    }}
                                  >
                                    {primaryTag}
                                  </span>
                                ) : null}
                                {sizeStr ? <span>{sizeStr}</span> : null}
                                {modDate ? <span>· {modDate}</span> : null}
                              </div>
                              <div className="flex items-center gap-1">
                                {safeUrl ? (
                                  <a
                                    href={r.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-semibold hover:underline"
                                    style={{ color: "var(--accent)" }}
                                  >
                                    <span>เปิด</span>
                                    <RiExternalLinkLine className="h-3 w-3" />
                                  </a>
                                ) : null}
                                {!readOnly && onDeleteResource ? (
                                  <button
                                    type="button"
                                    onClick={() => onDeleteResource(r.id, r.title)}
                                    aria-label={`ลบ ${r.title}`}
                                    className="ml-1 cursor-pointer opacity-0 transition-opacity group-hover:opacity-80"
                                    style={{ color: "var(--danger)" }}
                                  >
                                    <RiDeleteBinLine className="h-3.5 w-3.5" />
                                  </button>
                                ) : null}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )
                ) : null}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
