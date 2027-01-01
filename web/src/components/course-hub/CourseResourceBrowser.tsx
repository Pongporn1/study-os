import {
  RiArrowDownSLine,
  RiArrowRightSLine,
  RiCalendarLine,
  RiCodeSSlashLine,
  RiDeleteBinLine,
  RiExternalLinkLine,
  RiFileCopyLine,
  RiFileExcel2Line,
  RiFilePdf2Line,
  RiFilePpt2Line,
  RiFileTextLine,
  RiFileWord2Line,
  RiFilmLine,
  RiFolder3Line,
  RiFolderOpenLine,
  RiGitBranchLine,
  RiHardDrive2Line,
  RiLayoutGridLine,
  RiLinksLine,
  RiListCheck2,
  RiNodeTree,
  RiSparkling2Line,
  RiStickyNoteLine,
} from "@remixicon/react";
import { memo, useDeferredValue, useEffect, useMemo, useState, type ReactNode } from "react";

import { SearchField } from "@/components/base/search-field/search-field";
import {
  CATEGORY_META,
  detectFileBadge,
  formatBytes,
  getCategoryLabel,
  getCategoryShortLabel,
  parseTags,
  resolveCategory,
} from "@/components/course-hub/resource-meta";
import {
  isA4DocumentResource,
  ResourceContentPreview,
} from "@/components/course-hub/ResourceContentPreview";
import {
  FileTree,
  FileTreeFile,
  FileTreeFolder,
} from "@/components/motion/file-tree";
import { formatThaiDateShort, isSafeExternalUrl } from "@/lib/format";
import { tx, useLocale, type AppLocale } from "@/lib/i18n";
import type { ResourceCategory, ResourceRow } from "@/lib/types";

interface CourseResourceBrowserProps {
  resources: ResourceRow[];
  readOnly?: boolean;
  /** When viewing via a public share link, routes preview & media requests through share-scoped public endpoints */
  publicShareToken?: string;
  /** Adjusts full-height workspace calculation for main app vs full-screen public share page */
  viewportMode?: "app" | "public";
  /** Optional deep-link signal (e.g. from Cmd+K Global Quick Search) to focus a file and optionally open A4 modal */
  focusResourceSignal?: {
    resourceId: string;
    openA4?: boolean;
    seq: number;
  } | null;
  onDeleteResource?: (id: string, title: string) => void;
  onToast: (msg: string, status?: "success" | "error" | "info") => void;
}

interface SubfolderBucket {
  id: string;
  label: string;
  items: ResourceRow[];
}

interface CategoryTreeGroup {
  id: string;
  category: ResourceCategory;
  label: string;
  dotColor: string;
  items: ResourceRow[];
  /** Nested subfolder nodes (used when a category has real multi-file subfolders). */
  subfolders: SubfolderBucket[];
  /** Items directly inside the category folder (not wrapped in a redundant single-item subfolder). */
  directItems: ResourceRow[];
}

function renderFileIcon(r: ResourceRow): ReactNode {
  const badge = detectFileBadge(r);
  const cls = "size-4 shrink-0";
  switch (badge.ext) {
    case "PDF":
      return <RiFilePdf2Line className={`${cls} text-rose-400`} />;
    case "MD":
      return <RiFileTextLine className={`${cls} text-violet-400`} />;
    case "MP4":
      return <RiFilmLine className={`${cls} text-pink-400`} />;
    case "PPT":
      return <RiFilePpt2Line className={`${cls} text-orange-400`} />;
    case "DOC":
      return <RiFileWord2Line className={`${cls} text-sky-400`} />;
    case "XLS":
      return <RiFileExcel2Line className={`${cls} text-emerald-400`} />;
    case "DRV":
      return <RiFolder3Line className={`${cls} text-emerald-400`} />;
    case "GIT":
      return <RiCodeSSlashLine className={`${cls} text-violet-400`} />;
    case "LMS":
      return <RiLinksLine className={`${cls} text-indigo-400`} />;
    case "NOTE":
      return <RiStickyNoteLine className={`${cls} text-cyan-400`} />;
    default:
      return <RiFileTextLine className={`${cls} text-slate-400`} />;
  }
}

function extractLeadingNum(s: string): number | null {
  const m = /^\s*0*(\d+)(?:[\s._\-·)]|$)/.exec(s);
  return m ? Number.parseInt(m[1]!, 10) : null;
}

function extractSequenceNum(title: string): number | null {
  // 1. Explicit EP / Episode number anywhere in title (keeps EP 1..11 ordered even when Thai prefixes differ)
  const epMatch =
    /(?:^|[\s_\-·([/])(?:ep|episode)\s*[-_.]?\s*0*(\d+)(?:\b|(?=\D)|$)/i.exec(
      title,
    );
  if (epMatch) return Number.parseInt(epMatch[1]!, 10);

  // 2. Leading sequence number (e.g. "01 [Part 1] ...", "00_แผน...", "02 - ...")
  const lead = extractLeadingNum(title);
  if (lead !== null) return lead;

  // 3. Explicit clip/video/handout/chapter number (e.g. "คลิป 01", "วิดีโอ 1", "ho00")
  const namedMatch =
    /(?:^|[\s_\-·([/])(?:คลิป|วิดีโอ|ตอน(?:ที่)?|ho)\s*[-_.]?\s*0*(\d+)(?:\b|(?=\D)|$)/i.exec(
      title,
    );
  if (namedMatch) return Number.parseInt(namedMatch[1]!, 10);

  return null;
}

function resourceSortBucket(r: ResourceRow): number {
  const titleLower = r.title.toLowerCase();
  if (
    titleLower.endsWith(".md") ||
    (r.mime_type ?? "").toLowerCase().includes("markdown")
  ) {
    return 0;
  }
  if (
    r.kind === "drive_folder" ||
    r.mime_type === "application/vnd.google-apps.folder"
  ) {
    return 2;
  }
  return 1;
}

function compareSubfoldersSmart(a: string, b: string): number {
  const na = extractLeadingNum(a);
  const nb = extractLeadingNum(b);
  if (na !== null && nb !== null && na !== nb) return na - nb;
  if (na !== null && nb === null) return -1;
  if (na === null && nb !== null) return 1;
  return a.localeCompare(b, "th", { numeric: true, sensitivity: "base" });
}

function compareResourcesSmart(a: ResourceRow, b: ResourceRow): number {
  const ba = resourceSortBucket(a);
  const bb = resourceSortBucket(b);
  if (ba !== bb) return ba - bb;

  const seqA = extractSequenceNum(a.title);
  const seqB = extractSequenceNum(b.title);
  if (seqA !== null && seqB !== null && seqA !== seqB) {
    return seqA - seqB;
  }
  if (seqA !== null && seqB === null) return -1;
  if (seqA === null && seqB !== null) return 1;

  return a.title.localeCompare(b.title, "th", {
    numeric: true,
    sensitivity: "base",
  });
}

function buildCategoryTreeGroups(
  grouped: Array<[ResourceCategory, ResourceRow[]]>,
  locale: AppLocale,
): CategoryTreeGroup[] {
  return grouped.map(([cat, items]) => {
    const meta = CATEGORY_META[cat];
    const folderId = `cat:${cat}`;
    const catLabel = getCategoryLabel(cat, locale);

    // Bucket by subfolder
    const subMap = new Map<string, ResourceRow[]>();
    const noSub: ResourceRow[] = [];
    for (const item of items) {
      const sf = item.subfolder?.trim();
      if (sf) {
        const list = subMap.get(sf) ?? [];
        list.push(item);
        subMap.set(sf, list);
      } else {
        noSub.push(item);
      }
    }

    const subEntries = Array.from(subMap.entries());
    // Nest subfolders only when at least one subfolder holds >= 2 files
    // (avoids redundant 1-file wrapper folders like Syllabus having 1 PDF + 1 LMS)
    const hasMultiFileSubfolder = subEntries.some(([, list]) => list.length >= 2);
    const shouldNest =
      hasMultiFileSubfolder &&
      (subEntries.length >= 2 || items.length >= 3);

    if (!shouldNest) {
      const sortedItems = [...items].sort(compareResourcesSmart);
      return {
        id: folderId,
        category: cat,
        label: catLabel,
        dotColor: meta.dotColor,
        items: sortedItems,
        subfolders: [],
        directItems: sortedItems,
      };
    }

    const subfolders: SubfolderBucket[] = subEntries
      .sort(([a], [b]) => compareSubfoldersSmart(a, b))
      .map(([label, list]) => ({
        id: `sub:${cat}:${label}`,
        label,
        items: [...list].sort(compareResourcesSmart),
      }));

    const sortedDirect = [...noSub].sort(compareResourcesSmart);
    const orderedAll = [
      ...subfolders.flatMap((sf) => sf.items),
      ...sortedDirect,
    ];

    return {
      id: folderId,
      category: cat,
      label: catLabel,
      dotColor: meta.dotColor,
      items: orderedAll,
      subfolders,
      directItems: sortedDirect,
    };
  });
}

export const CourseResourceBrowser = memo(function CourseResourceBrowser({
  resources,
  readOnly = false,
  publicShareToken,
  viewportMode = "app",
  focusResourceSignal,
  onDeleteResource,
  onToast,
}: CourseResourceBrowserProps) {
  const locale = useLocale();
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [categoryFilter, setCategoryFilter] = useState<
    "all" | ResourceCategory
  >("all");
  const [viewMode, setViewMode] = useState<"tree" | "list" | "grid">("tree");
  const [collapsedGroups, setCollapsedGroups] = useState<
    Record<string, boolean>
  >({});

  // FileTree controlled state
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  // Explicit user click on a PDF/Word document pops open the A4 Paper Popup Modal
  const [a4PopupSignal, setA4PopupSignal] = useState<{
    resourceId: string;
    seq: number;
  } | null>(null);
  // Quick A4 / preview popup when clicking documents in List or Grid view
  const [listModalResource, setListModalResource] = useState<ResourceRow | null>(
    null,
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
    const q = deferredSearch.trim().toLowerCase();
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
    return Array.from(map.entries())
      .map<[ResourceCategory, ResourceRow[]]>(([cat, list]) => [
        cat,
        [...list].sort((a, b) => {
          const sfA = a.subfolder?.trim() ?? "";
          const sfB = b.subfolder?.trim() ?? "";
          if (sfA !== sfB) {
            if (!sfA) return 1;
            if (!sfB) return -1;
            const sfCmp = compareSubfoldersSmart(sfA, sfB);
            if (sfCmp !== 0) return sfCmp;
          }
          return compareResourcesSmart(a, b);
        }),
      ])
      .sort(
        (a, b) => CATEGORY_META[a[0]].order - CATEGORY_META[b[0]].order,
      );
  }, [resources, deferredSearch, categoryFilter]);

  const treeGroups = useMemo(
    () => buildCategoryTreeGroups(groupedResources, locale),
    [groupedResources, locale],
  );

  const allFolderIds = useMemo(() => {
    const ids: string[] = [];
    for (const g of treeGroups) {
      ids.push(g.id);
      for (const sf of g.subfolders) {
        ids.push(sf.id);
      }
    }
    return ids;
  }, [treeGroups]);

  const resourceById = useMemo(() => {
    const map = new Map<string, ResourceRow>();
    for (const r of resources) {
      map.set(r.id, r);
    }
    return map;
  }, [resources]);

  // Initialize default expanded folders + select first visible file cleanly when dataset or filter changes
  useEffect(() => {
    if (treeGroups.length === 0) {
      setSelectedNodeId(null);
      return;
    }

    const searching =
      deferredSearch.trim().length > 0 || categoryFilter !== "all";
    if (searching) {
      setExpandedIds(allFolderIds);
    } else {
      // Expand ALL top-level category folders + subfolders so folders & files are immediately visible
      const defaults: string[] = [];
      for (const g of treeGroups) {
        defaults.push(g.id);
        const subsToOpen =
          resources.length <= 45 ? g.subfolders : g.subfolders.slice(0, 3);
        for (const sf of subsToOpen) {
          defaults.push(sf.id);
        }
      }
      setExpandedIds((prev) => {
        const stillValid = prev.filter((id) => allFolderIds.includes(id));
        return stillValid.length > 0 ? stillValid : defaults;
      });
    }

    setSelectedNodeId((prev) => {
      if (prev) {
        if (prev.startsWith("file:")) {
          const rid = prev.slice(5);
          if (
            treeGroups.some((g) => g.items.some((item) => item.id === rid))
          ) {
            return prev;
          }
        } else if (allFolderIds.includes(prev)) {
          return prev;
        }
      }
      const firstFile =
        treeGroups[0]?.directItems[0] ??
        treeGroups[0]?.subfolders[0]?.items[0] ??
        treeGroups[0]?.items[0];
      return firstFile ? `file:${firstFile.id}` : treeGroups[0]?.id ?? null;
    });
  }, [treeGroups, allFolderIds, deferredSearch, categoryFilter]);

  // Honor deep-link focus requests from Global Quick Search (Cmd/Ctrl+K)
  useEffect(() => {
    if (!focusResourceSignal) return;
    const item = resourceById.get(focusResourceSignal.resourceId);
    if (!item) return;
    setSearch("");
    setCategoryFilter("all");
    setViewMode("tree");
    setExpandedIds(allFolderIds);
    setSelectedNodeId(`file:${item.id}`);
    if (focusResourceSignal.openA4 && isA4DocumentResource(item)) {
      setA4PopupSignal((prev) => ({
        resourceId: item.id,
        seq: (prev?.seq ?? 0) + 1,
      }));
    }
  }, [focusResourceSignal, resourceById, allFolderIds]);

  const selectedFile = useMemo(() => {
    if (!selectedNodeId?.startsWith("file:")) return null;
    return resourceById.get(selectedNodeId.slice(5)) ?? null;
  }, [selectedNodeId, resourceById]);

  const selectedFolderSummary = useMemo(() => {
    if (!selectedNodeId || selectedNodeId.startsWith("file:")) return null;
    for (const g of treeGroups) {
      if (g.id === selectedNodeId) {
        return {
          title: g.label,
          breadcrumb: "หมวดหมู่หลัก",
          dotColor: g.dotColor,
          items: g.items,
        };
      }
      for (const sf of g.subfolders) {
        if (sf.id === selectedNodeId) {
          return {
            title: sf.label,
            breadcrumb: g.label,
            dotColor: g.dotColor,
            items: sf.items,
          };
        }
      }
    }
    return null;
  }, [selectedNodeId, treeGroups]);

  const toggleGroup = (cat: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  const handleCopyPath = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      onToast(`คัดลอกลิงก์/พาธ "${url}" แล้ว`, "success");
    } catch {
      onToast(`พาธไฟล์: ${url}`, "info");
    }
  };

  const handleUserSelectNode = (nodeId: string) => {
    setSelectedNodeId(nodeId);
    if (nodeId.startsWith("file:")) {
      const item = resourceById.get(nodeId.slice(5));
      if (item && isA4DocumentResource(item)) {
        setA4PopupSignal((prev) => ({
          resourceId: item.id,
          seq: (prev?.seq ?? 0) + 1,
        }));
      }
    }
  };

  const handleSelectResourceFromPreview = (resourceId: string) => {
    setSelectedNodeId(`file:${resourceId}`);
    const item = resourceById.get(resourceId);
    if (item && isA4DocumentResource(item)) {
      setA4PopupSignal((prev) => ({
        resourceId: item.id,
        seq: (prev?.seq ?? 0) + 1,
      }));
    }
  };

  const handleActivateFile = (nodeId: string) => {
    const rid = nodeId.startsWith("file:") ? nodeId.slice(5) : nodeId;
    const item = resourceById.get(rid);
    if (!item) return;
    if (isA4DocumentResource(item)) {
      setA4PopupSignal((prev) => ({
        resourceId: item.id,
        seq: (prev?.seq ?? 0) + 1,
      }));
      return;
    }
    if (isSafeExternalUrl(item.url)) {
      window.open(item.url, "_blank", "noopener,noreferrer");
    } else {
      void handleCopyPath(item.url);
    }
  };

  const allExpanded =
    allFolderIds.length > 0 && expandedIds.length >= allFolderIds.length;
  const splitHeightClass =
    viewportMode === "public"
      ? "h-[calc(100dvh-180px)] min-h-[500px]"
      : "h-[calc(100dvh-230px)] min-h-[500px]";

  return (
    <div className="space-y-2.5">
      {/* Unified Compact Toolbar: Search + Category Filter Pills + Tree / List / Grid Switcher */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-full sm:w-56 lg:w-60">
          <SearchField
            aria-label={tx(
              locale,
              "ค้นหาเอกสารในรายวิชานี้",
              "Search course files",
            )}
            placeholder={tx(
              locale,
              "ค้นหาชื่อไฟล์ หรือแท็ก…",
              "Search files or tags…",
            )}
            value={search}
            onChange={setSearch}
            size="small"
          />
        </div>

        {/* Inline Category Filter Strip (reclaims an entire separate row on desktop!) */}
        {availableCategories.length > 1 ? (
          <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-0.5">
            <button
              type="button"
              onClick={() => setCategoryFilter("all")}
              className={`feed-filter-pill inline-flex shrink-0 items-center gap-1 ${
                categoryFilter === "all" ? "active" : ""
              }`}
            >
              <span>{tx(locale, "ทั้งหมด", "All")}</span>
              <span className="tabular-nums opacity-75">{resources.length}</span>
            </button>
            {availableCategories.map(([cat, count]) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`feed-filter-pill inline-flex shrink-0 items-center gap-1 ${
                  categoryFilter === cat ? "active" : ""
                }`}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ background: CATEGORY_META[cat].dotColor }}
                />
                <span>{getCategoryShortLabel(cat, locale)}</span>
                <span className="tabular-nums opacity-75">{count}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="flex-1" />
        )}

        {/* Compact View Switcher: Tree (Default) / List / Grid */}
        <div
          className="inline-flex h-7.5 shrink-0 items-center rounded-xl p-0.5"
          style={{
            background: "var(--bg-inset)",
            border: "1px solid var(--border-outer)",
          }}
          role="group"
          aria-label={tx(locale, "รูปแบบการแสดงรายการไฟล์", "File view mode")}
        >
          {(
            [
              { id: "tree", label: tx(locale, "โฟลเดอร์", "Tree"), Icon: RiNodeTree },
              { id: "list", label: tx(locale, "รายการ", "List"), Icon: RiListCheck2 },
              { id: "grid", label: tx(locale, "การ์ด", "Grid"), Icon: RiLayoutGridLine },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = viewMode === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setViewMode(id)}
                className="inline-flex h-6.5 cursor-pointer items-center gap-1 rounded-[9px] px-2 text-[11.5px] font-semibold transition-colors duration-150"
                style={
                  active
                    ? {
                        background: "var(--bg-card)",
                        color: "var(--text-primary)",
                        boxShadow: "0 1px 3px rgba(0,0,0,0.18)",
                      }
                    : { color: "var(--text-tertiary)" }
                }
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Browser Body */}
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
      ) : viewMode === "tree" ? (
        /* === Full-Viewport Finder Split View: High-Density Folder Tree + Live Previewer === */
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(300px,36%)_1fr] xl:grid-cols-[minmax(340px,35%)_1fr]">
          {/* Left Pane: Full-Height Compact Folder & File Tree */}
          <div
            className={`flex flex-col overflow-hidden rounded-2xl ${splitHeightClass}`}
            style={{
              background: "var(--bg-inset)",
              border: "1px solid var(--border-outer)",
            }}
          >
            <div
              className="flex shrink-0 items-center justify-between gap-2 border-b px-3 py-1.5"
              style={{ borderColor: "var(--border-outer)" }}
            >
              <div className="flex items-center gap-1.5 text-[11.5px] font-semibold">
                <RiFolderOpenLine
                  className="h-3.5 w-3.5"
                  style={{ color: "var(--accent)" }}
                />
                <span>{tx(locale, "โฟลเดอร์และไฟล์", "Folders & Files")}</span>
                <span
                  className="rounded-full px-1.5 py-0.2 text-[10px] font-bold tabular-nums"
                  style={{
                    background: "var(--bg-card)",
                    color: "var(--text-secondary)",
                  }}
                >
                  {groupedResources.reduce((n, [, arr]) => n + arr.length, 0)}
                </span>
                {geminiCount > 0 ? (
                  <span
                    title={tx(
                      locale,
                      `จัดระเบียบโดย Gemini AI (${geminiCount} ไฟล์)`,
                      `Organized by Gemini AI (${geminiCount} files)`,
                    )}
                    style={{ color: "var(--accent)" }}
                  >
                    <RiSparkling2Line className="h-3 w-3 opacity-80" />
                  </span>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() =>
                  setExpandedIds(allExpanded ? [] : allFolderIds)
                }
                className="cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors hover:bg-[var(--bg-card)]"
                style={{ color: "var(--text-secondary)" }}
              >
                {allExpanded
                  ? tx(locale, "ยุบทั้งหมด", "Collapse")
                  : tx(locale, "ขยายทั้งหมด", "Expand All")}
              </button>
            </div>

            <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto p-1.5">
              <FileTree
                value={selectedNodeId}
                onValueChange={handleUserSelectNode}
                expandedIds={expandedIds}
                onExpandedChange={setExpandedIds}
                ariaLabel="โครงสร้างเอกสารรายวิชา"
                indent={14}
                density="compact"
              >
                {treeGroups.map((group) => (
                  <FileTreeFolder
                    key={group.id}
                    value={group.id}
                    name={group.label}
                    trailing={
                      <span
                        className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums"
                        style={{
                          background: "var(--bg-card)",
                          color: "var(--text-tertiary)",
                        }}
                      >
                        {group.items.length}
                      </span>
                    }
                  >
                    {group.subfolders.map((sf) => (
                      <FileTreeFolder
                        key={sf.id}
                        value={sf.id}
                        name={sf.label}
                        trailing={
                          <span
                            className="text-[10.5px] tabular-nums"
                            style={{ color: "var(--text-tertiary)" }}
                          >
                            {sf.items.length}
                          </span>
                        }
                      >
                        {sf.items.map((item) => (
                          <FileTreeFile
                            key={item.id}
                            value={`file:${item.id}`}
                            name={item.title}
                            icon={renderFileIcon(item)}
                            onActivate={handleActivateFile}
                          />
                        ))}
                      </FileTreeFolder>
                    ))}
                    {group.directItems.map((item) => (
                      <FileTreeFile
                        key={item.id}
                        value={`file:${item.id}`}
                        name={item.title}
                        icon={renderFileIcon(item)}
                        onActivate={handleActivateFile}
                      />
                    ))}
                  </FileTreeFolder>
                ))}
              </FileTree>
            </div>
          </div>

          {/* Right Pane: Full-Height Live Content-First File Previewer */}
          <div
            className={`flex flex-col overflow-hidden rounded-2xl ${splitHeightClass}`}
            style={{
              background: "var(--bg-inset)",
              border: "1px solid var(--border-outer)",
            }}
          >
            {selectedFile ? (
              <ResourceContentPreview
                resource={selectedFile}
                allResources={resources}
                readOnly={readOnly}
                publicShareToken={publicShareToken}
                fillParent
                openModalSeq={
                  a4PopupSignal?.resourceId === selectedFile.id
                    ? a4PopupSignal.seq
                    : 0
                }
                onSelectResource={handleSelectResourceFromPreview}
                onDeleteResource={onDeleteResource}
                onToast={onToast}
              />
            ) : selectedFolderSummary ? (
              (() => {
                // If the clicked folder has a Markdown checklist/guide inside, show it directly with quick tabs!
                const primaryDoc =
                  selectedFolderSummary.items.find(
                    (it) =>
                      it.title.toLowerCase().endsWith(".md") ||
                      (it.mime_type ?? "").toLowerCase().includes("markdown"),
                  ) ?? null;

                if (primaryDoc) {
                  return (
                    <div className="flex h-full flex-col">
                      <div
                        className="flex flex-wrap items-center gap-1.5 border-b px-3.5 py-2"
                        style={{
                          borderColor: "var(--border-outer)",
                          background: "var(--bg-inset)",
                        }}
                      >
                        <RiFolderOpenLine
                          className="h-3.5 w-3.5 shrink-0"
                          style={{ color: selectedFolderSummary.dotColor }}
                        />
                        <span className="mr-1 truncate text-[11.5px] font-semibold">
                          {selectedFolderSummary.title}
                        </span>
                        {selectedFolderSummary.items.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleSelectResourceFromPreview(item.id)}
                            className="inline-flex max-w-[200px] cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors hover:bg-[var(--bg-card-hover)]"
                            style={{
                              background:
                                item.id === primaryDoc.id
                                  ? "var(--accent-soft)"
                                  : "var(--bg-card)",
                              color:
                                item.id === primaryDoc.id
                                  ? "var(--accent)"
                                  : "var(--text-secondary)",
                            }}
                          >
                            <span className="truncate">{item.title}</span>
                          </button>
                        ))}
                      </div>
                      <div className="min-h-0 flex-1">
                        <ResourceContentPreview
                          resource={primaryDoc}
                          allResources={resources}
                          readOnly={readOnly}
                          publicShareToken={publicShareToken}
                          fillParent
                          onSelectResource={handleSelectResourceFromPreview}
                          onDeleteResource={onDeleteResource}
                          onToast={onToast}
                        />
                      </div>
                    </div>
                  );
                }

                return (
                  /* Folder Overview when a folder without an inline Markdown guide is selected */
                  <div className="flex h-full flex-col gap-3 p-4">
                    <div className="flex items-start gap-3">
                      <div
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
                        style={{
                          background: "var(--bg-card)",
                          border: "1px solid var(--border-outer)",
                        }}
                      >
                        <RiFolderOpenLine
                          className="h-5 w-5"
                          style={{ color: selectedFolderSummary.dotColor }}
                        />
                      </div>
                      <div className="min-w-0">
                        <div
                          className="text-[11px] font-medium"
                          style={{ color: "var(--text-tertiary)" }}
                        >
                          {selectedFolderSummary.breadcrumb}
                        </div>
                        <h3 className="text-base font-bold">
                          {selectedFolderSummary.title}
                        </h3>
                        <div
                          className="mt-0.5 text-xs tabular-nums"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          ทั้งหมด {selectedFolderSummary.items.length} รายการ ·
                          คลิกชื่อไฟล์เพื่อเปิดดูเนื้อหาทันที
                        </div>
                      </div>
                    </div>

                    <div
                      className="no-scrollbar min-h-0 flex-1 divide-y overflow-y-auto rounded-xl border"
                      style={{
                        background: "var(--bg-card)",
                        borderColor: "var(--border-outer)",
                      }}
                    >
                      {selectedFolderSummary.items.map((item) => {
                        const sizeStr = formatBytes(item.file_size);
                        return (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors hover:bg-[var(--bg-card-hover)]"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                handleSelectResourceFromPreview(item.id)
                              }
                              className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"
                            >
                              {renderFileIcon(item)}
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-xs font-semibold">
                                  {item.title}
                                </div>
                                {item.summary ? (
                                  <div
                                    className="truncate text-[11px]"
                                    style={{ color: "var(--text-tertiary)" }}
                                  >
                                    {item.summary}
                                  </div>
                                ) : null}
                              </div>
                            </button>
                            <div className="flex shrink-0 items-center gap-2">
                              {sizeStr ? (
                                <span
                                  className="hidden text-[11px] tabular-nums sm:inline"
                                  style={{ color: "var(--text-tertiary)" }}
                                >
                                  {sizeStr}
                                </span>
                              ) : null}
                              {isSafeExternalUrl(item.url) ? (
                                <a
                                  href={item.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-[var(--bg-inset)]"
                                  style={{ color: "var(--text-secondary)" }}
                                  aria-label={`เปิด ${item.title}`}
                                >
                                  <RiExternalLinkLine className="h-3.5 w-3.5" />
                                </a>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()
            ) : (
              <div
                className="flex h-full min-h-[260px] flex-col items-center justify-center gap-2 p-5 text-center text-xs"
                style={{ color: "var(--text-tertiary)" }}
              >
                <RiFolderOpenLine className="h-7 w-7 opacity-50" />
                <span>เลือกไฟล์หรือโฟลเดอร์จากโครงสร้างด้านซ้ายเพื่อเปิดดูเนื้อหา</span>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* === List / Grid Alternate Views === */
        <div className="space-y-2.5">
          {groupedResources.map(([cat, items]) => {
            const meta = CATEGORY_META[cat];
            const isCollapsed = Boolean(collapsedGroups[cat]);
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
                <button
                  type="button"
                  onClick={() => toggleGroup(cat)}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2 text-left transition-colors hover:bg-[var(--bg-card-hover)]"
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
                      {getCategoryLabel(cat, locale)}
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
                            className="group flex items-center gap-2.5 px-3 py-1.5 transition-colors hover:bg-[var(--bg-card-hover)]"
                          >
                            <span
                              className="flex h-6.5 w-9 shrink-0 items-center justify-center rounded-md text-[9.5px] font-extrabold tracking-wider"
                              style={{
                                background: badge.bg,
                                color: badge.color,
                              }}
                            >
                              {badge.ext}
                            </span>

                            <div className="min-w-0 flex-1">
                              {isA4DocumentResource(r) ? (
                                <button
                                  type="button"
                                  onClick={() => setListModalResource(r)}
                                  className="block max-w-full cursor-pointer truncate text-left text-[13px] font-semibold hover:underline"
                                  title={tx(
                                    locale,
                                    `เปิดอ่าน ${r.title} แบบกระดาษ A4`,
                                    `Preview ${r.title} in A4 paper modal`,
                                  )}
                                >
                                  {r.title}
                                </button>
                              ) : safeUrl ? (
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
                                  onClick={() =>
                                    onDeleteResource(r.id, r.title)
                                  }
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
                    <div className="grid grid-cols-1 gap-2 p-2.5 md:grid-cols-2 xl:grid-cols-3">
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
                                {isA4DocumentResource(r) ? (
                                  <button
                                    type="button"
                                    onClick={() => setListModalResource(r)}
                                    className="block max-w-full cursor-pointer truncate text-left text-[13px] font-semibold hover:underline"
                                    title={tx(
                                      locale,
                                      `เปิดอ่าน ${r.title} แบบกระดาษ A4`,
                                      `Preview ${r.title} in A4 paper modal`,
                                    )}
                                  >
                                    {r.title}
                                  </button>
                                ) : safeUrl ? (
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
                                    onClick={() =>
                                      onDeleteResource(r.id, r.title)
                                    }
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
      {listModalResource ? (
        <ResourceContentPreview
          resource={listModalResource}
          allResources={resources}
          readOnly={readOnly}
          publicShareToken={publicShareToken}
          modalOnly
          openModalSeq={1}
          onModalClose={() => setListModalResource(null)}
          onDeleteResource={onDeleteResource}
          onToast={onToast}
        />
      ) : null}
    </div>
  );
});
