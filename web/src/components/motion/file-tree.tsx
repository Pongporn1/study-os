import {
  RiArrowRightSLine,
  RiFileTextLine,
  RiFolder3Line,
  RiFolderOpenLine,
} from "@remixicon/react";
import {
  AnimatePresence,
  motion,
  MotionConfig,
  useReducedMotion,
} from "motion/react";
import {
  Children,
  createContext,
  isValidElement,
  memo,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from "react";

import { cx } from "@/utils/cx";

export interface FileTreeClassNames {
  root?: string;
  row?: string;
  icon?: string;
  label?: string;
}

export interface FileTreeProps {
  /** Controlled selected item value. */
  value?: string | null;
  /** Uncontrolled initial selected item value. */
  defaultValue?: string | null;
  /** Called when a file or folder row is selected. */
  onValueChange?: (value: string) => void;
  /** Controlled open folder values. */
  expandedIds?: string[];
  /** Uncontrolled initial open folder values. */
  defaultExpandedIds?: string[];
  /** Called whenever the set of open folders changes. */
  onExpandedChange?: (expandedIds: string[]) => void;
  /** Accessible label for the tree widget. */
  ariaLabel?: string;
  /** Optional custom labels. */
  labels?: Partial<{ label: string }>;
  /** Extra left padding per nesting level in pixels (default 18). */
  indent?: number;
  /** Visual row density: compact fits ~30% more folders & files per viewport (Finder/Explorer style). */
  density?: "default" | "compact";
  className?: string;
  classNames?: FileTreeClassNames;
  children?: ReactNode;
}

export interface FileTreeFolderProps {
  value: string;
  name: string;
  icon?: ReactNode;
  /** Optional trailing metadata (e.g. count badge). */
  trailing?: ReactNode;
  disabled?: boolean;
  className?: string;
  children?: ReactNode;
}

export interface FileTreeFileProps {
  value: string;
  name: string;
  icon?: ReactNode;
  /** Optional trailing metadata (e.g. size or extension pill). */
  trailing?: ReactNode;
  disabled?: boolean;
  className?: string;
  /** Called on double-click or Enter/Space activation while selected. */
  onActivate?: (value: string) => void;
}

interface FlatTreeNode {
  value: string;
  kind: "folder" | "file";
  parentValue: string | null;
  disabled: boolean;
  hasChildren: boolean;
}

interface FileTreeContextValue {
  treeId: string;
  selectedValue: string | null;
  expandedSet: Set<string>;
  indent: number;
  density: "default" | "compact";
  classNames?: FileTreeClassNames;
  reducedMotion: boolean;
  focusableValue: string | null;
  selectItem: (value: string) => void;
  toggleFolder: (value: string) => void;
  setFolderExpanded: (value: string, expanded: boolean) => void;
  registerRowEl: (value: string, el: HTMLButtonElement | null) => void;
  onRowKeyDown: (
    e: KeyboardEvent<HTMLButtonElement>,
    value: string,
    kind: "folder" | "file",
    onActivate?: (value: string) => void,
  ) => void;
}

interface TreeLevelContextValue {
  depth: number;
  parentValue: string | null;
  posInSet: number;
  setSize: number;
}

const FileTreeContext = createContext<FileTreeContextValue | null>(null);
const TreeLevelContext = createContext<TreeLevelContextValue>({
  depth: 0,
  parentValue: null,
  posInSet: 1,
  setSize: 1,
});

function useFileTreeContext(): FileTreeContextValue {
  const ctx = useContext(FileTreeContext);
  if (!ctx) {
    throw new Error(
      "FileTreeFolder and FileTreeFile must be rendered inside <FileTree>",
    );
  }
  return ctx;
}

const ROW_SPRING = { type: "spring", duration: 0.34, bounce: 0 } as const;
const CHEVRON_SPRING = { type: "spring", duration: 0.28, bounce: 0 } as const;
const FOLDER_CONTENT_SPRING = {
  type: "spring",
  duration: 0.32,
  bounce: 0,
} as const;

function collectVisibleNodes(
  children: ReactNode,
  expandedSet: Set<string>,
  parentValue: string | null = null,
  acc: FlatTreeNode[] = [],
): FlatTreeNode[] {
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    const el = child as ReactElement<Record<string, unknown>>;
    const type = el.type as { displayName?: string };
    const value = typeof el.props.value === "string" ? el.props.value : null;
    if (!value) {
      if (el.props.children) {
        collectVisibleNodes(
          el.props.children as ReactNode,
          expandedSet,
          parentValue,
          acc,
        );
      }
      return;
    }

    const disabled = Boolean(el.props.disabled);
    if (type.displayName === "FileTreeFolder") {
      const childNodes = el.props.children as ReactNode;
      const hasChildren = Children.count(childNodes) > 0;
      acc.push({
        value,
        kind: "folder",
        parentValue,
        disabled,
        hasChildren,
      });
      if (!disabled && expandedSet.has(value) && childNodes) {
        collectVisibleNodes(childNodes, expandedSet, value, acc);
      }
    } else if (type.displayName === "FileTreeFile") {
      acc.push({
        value,
        kind: "file",
        parentValue,
        disabled,
        hasChildren: false,
      });
    }
  });
  return acc;
}

function renderLeveledChildren(
  children: ReactNode,
  depth: number,
  parentValue: string | null,
): ReactNode {
  const elements = Children.toArray(children).filter(isValidElement);
  const setSize = elements.length;
  return elements.map((el, index) => (
    <TreeLevelContext.Provider
      key={el.key ?? `${parentValue ?? "root"}-${index}`}
      value={{ depth, parentValue, posInSet: index + 1, setSize }}
    >
      {el}
    </TreeLevelContext.Provider>
  ));
}

/**
 * Animated File Tree (beUI-inspired):
 * Folders that spring open, a gliding `layoutId` selection pill, vertical indent
 * guide lines, rotating chevrons, and full WAI-ARIA keyboard navigation.
 */
export function FileTree({
  value,
  defaultValue = null,
  onValueChange,
  expandedIds,
  defaultExpandedIds = [],
  onExpandedChange,
  ariaLabel,
  labels,
  indent = 18,
  density = "default",
  className,
  classNames,
  children,
}: FileTreeProps) {
  const treeId = useId();
  const prefersReducedMotion = Boolean(useReducedMotion());

  const [internalSelected, setInternalSelected] = useState<string | null>(
    defaultValue,
  );
  const [internalExpanded, setInternalExpanded] =
    useState<string[]>(defaultExpandedIds);

  const isControlledValue = value !== undefined;
  const selectedValue = isControlledValue ? value : internalSelected;

  const isControlledExpanded = expandedIds !== undefined;
  const activeExpanded = isControlledExpanded ? expandedIds : internalExpanded;

  const expandedSet = useMemo(() => new Set(activeExpanded), [activeExpanded]);

  const visibleNodes = useMemo(
    () => collectVisibleNodes(children, expandedSet),
    [children, expandedSet],
  );

  const rowRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const registerRowEl = useCallback(
    (id: string, el: HTMLButtonElement | null) => {
      if (el) {
        rowRefs.current.set(id, el);
      } else {
        rowRefs.current.delete(id);
      }
    },
    [],
  );

  const selectItem = useCallback(
    (next: string) => {
      if (!isControlledValue) {
        setInternalSelected(next);
      }
      onValueChange?.(next);
    },
    [isControlledValue, onValueChange],
  );

  const setFolderExpanded = useCallback(
    (folderId: string, open: boolean) => {
      const nextSet = new Set(activeExpanded);
      if (open) {
        nextSet.add(folderId);
      } else {
        nextSet.delete(folderId);
      }
      const nextList = Array.from(nextSet);
      if (!isControlledExpanded) {
        setInternalExpanded(nextList);
      }
      onExpandedChange?.(nextList);
    },
    [activeExpanded, isControlledExpanded, onExpandedChange],
  );

  const toggleFolder = useCallback(
    (folderId: string) => {
      setFolderExpanded(folderId, !expandedSet.has(folderId));
    },
    [expandedSet, setFolderExpanded],
  );

  const focusNode = useCallback(
    (targetValue: string) => {
      selectItem(targetValue);
      requestAnimationFrame(() => {
        rowRefs.current.get(targetValue)?.focus();
      });
    },
    [selectItem],
  );

  const onRowKeyDown = useCallback(
    (
      e: KeyboardEvent<HTMLButtonElement>,
      nodeValue: string,
      kind: "folder" | "file",
      onActivate?: (val: string) => void,
    ) => {
      const enabledNodes = visibleNodes.filter((n) => !n.disabled);
      const idx = enabledNodes.findIndex((n) => n.value === nodeValue);
      if (idx === -1) return;
      const current = enabledNodes[idx];

      switch (e.key) {
        case "ArrowDown": {
          e.preventDefault();
          const next = enabledNodes[idx + 1];
          if (next) focusNode(next.value);
          break;
        }
        case "ArrowUp": {
          e.preventDefault();
          const prev = enabledNodes[idx - 1];
          if (prev) focusNode(prev.value);
          break;
        }
        case "Home": {
          e.preventDefault();
          const first = enabledNodes[0];
          if (first) focusNode(first.value);
          break;
        }
        case "End": {
          e.preventDefault();
          const last = enabledNodes[enabledNodes.length - 1];
          if (last) focusNode(last.value);
          break;
        }
        case "ArrowRight": {
          e.preventDefault();
          if (kind === "folder") {
            if (!expandedSet.has(nodeValue)) {
              setFolderExpanded(nodeValue, true);
            } else {
              const firstChild = enabledNodes[idx + 1];
              if (firstChild && firstChild.parentValue === nodeValue) {
                focusNode(firstChild.value);
              }
            }
          }
          break;
        }
        case "ArrowLeft": {
          e.preventDefault();
          if (kind === "folder" && expandedSet.has(nodeValue)) {
            setFolderExpanded(nodeValue, false);
          } else if (current.parentValue) {
            focusNode(current.parentValue);
          }
          break;
        }
        case "Enter":
        case " ": {
          e.preventDefault();
          if (kind === "folder") {
            selectItem(nodeValue);
            toggleFolder(nodeValue);
          } else {
            selectItem(nodeValue);
            onActivate?.(nodeValue);
          }
          break;
        }
      }
    },
    [
      visibleNodes,
      expandedSet,
      focusNode,
      setFolderExpanded,
      selectItem,
      toggleFolder,
    ],
  );

  const focusableValue = useMemo(() => {
    if (
      selectedValue &&
      visibleNodes.some((n) => n.value === selectedValue && !n.disabled)
    ) {
      return selectedValue;
    }
    return visibleNodes.find((n) => !n.disabled)?.value ?? null;
  }, [selectedValue, visibleNodes]);

  // Keep clean refs map if nodes unmount
  useEffect(() => {
    const activeIds = new Set(visibleNodes.map((n) => n.value));
    for (const key of rowRefs.current.keys()) {
      if (!activeIds.has(key)) {
        rowRefs.current.delete(key);
      }
    }
  }, [visibleNodes]);

  const ctxValue = useMemo<FileTreeContextValue>(
    () => ({
      treeId,
      selectedValue,
      expandedSet,
      indent,
      density,
      classNames,
      reducedMotion: prefersReducedMotion,
      focusableValue,
      selectItem,
      toggleFolder,
      setFolderExpanded,
      registerRowEl,
      onRowKeyDown,
    }),
    [
      treeId,
      selectedValue,
      expandedSet,
      indent,
      density,
      classNames,
      prefersReducedMotion,
      focusableValue,
      selectItem,
      toggleFolder,
      setFolderExpanded,
      registerRowEl,
      onRowKeyDown,
    ],
  );

  return (
    <MotionConfig reducedMotion="user">
      <FileTreeContext.Provider value={ctxValue}>
        <div
          role="tree"
          aria-label={labels?.label ?? ariaLabel ?? "Files"}
          aria-multiselectable={false}
          className={cx(
            density === "compact"
              ? "flex w-full min-w-0 flex-col gap-px select-none"
              : "flex w-full min-w-0 flex-col gap-0.5 select-none",
            classNames?.root,
            className,
          )}
        >
          {renderLeveledChildren(children, 0, null)}
        </div>
      </FileTreeContext.Provider>
    </MotionConfig>
  );
}

const IndentGuides = memo(function IndentGuides({
  depth,
  indent,
}: {
  depth: number;
  indent: number;
}) {
  if (depth <= 0) return null;
  return (
    <>
      {Array.from({ length: depth }).map((_, levelIdx) => (
        <span
          key={levelIdx}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 bottom-0 w-px"
          style={{
            left: `${12 + levelIdx * indent + 7}px`,
            background: "var(--border-outer)",
          }}
        />
      ))}
    </>
  );
});

export function FileTreeFolder({
  value,
  name,
  icon,
  trailing,
  disabled = false,
  className,
  children,
}: FileTreeFolderProps) {
  const ctx = useFileTreeContext();
  const level = useContext(TreeLevelContext);
  const isExpanded = ctx.expandedSet.has(value);
  const isSelected = ctx.selectedValue === value;
  const isCompact = ctx.density === "compact";
  const paddingLeft = (isCompact ? 8 : 12) + level.depth * ctx.indent;

  const handleClick = () => {
    if (disabled) return;
    ctx.selectItem(value);
    ctx.toggleFolder(value);
  };

  return (
    <div className="relative min-w-0">
      <div className="relative z-10">
        <button
          ref={(el) => ctx.registerRowEl(value, el)}
          type="button"
          role="treeitem"
          aria-level={level.depth + 1}
          aria-posinset={level.posInSet}
          aria-setsize={level.setSize}
          aria-selected={isSelected}
          aria-expanded={isExpanded}
          aria-disabled={disabled || undefined}
          disabled={disabled}
          tabIndex={ctx.focusableValue === value ? 0 : -1}
          onClick={handleClick}
          onKeyDown={(e) => ctx.onRowKeyDown(e, value, "folder")}
          className={cx(
            isCompact
              ? "group/file-tree relative flex h-7 w-full cursor-pointer items-center gap-1.5 overflow-hidden rounded-lg pr-2 text-left text-[12.5px] outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-inset disabled:cursor-not-allowed disabled:opacity-45"
              : "group/file-tree relative flex h-9 w-full cursor-pointer items-center gap-2 overflow-hidden rounded-full pr-3 text-left text-[13px] outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-inset disabled:cursor-not-allowed disabled:opacity-45",
            isSelected ? "font-semibold" : "font-medium",
            ctx.classNames?.row,
            className,
          )}
          style={{
            paddingLeft: `${paddingLeft}px`,
            color: isSelected
              ? "var(--text-primary)"
              : isExpanded
                ? "var(--text-primary)"
                : "var(--text-secondary)",
          }}
        >
          <IndentGuides depth={level.depth} indent={ctx.indent} />

          {/* Gliding shared selection pill (layout="position" avoids text/radius stretch) */}
          {isSelected ? (
            <motion.span
              layout="position"
              layoutId={`file-tree-active-${ctx.treeId}`}
              transition={ROW_SPRING}
              aria-hidden="true"
              className={cx(
                "pointer-events-none absolute inset-0",
                isCompact ? "rounded-lg" : "rounded-full",
              )}
              style={{
                background: "var(--bg-elevated)",
                boxShadow:
                  "0 1px 2px rgba(0,0,0,0.16), inset 0 1px 0 rgba(255,255,255,0.08)",
              }}
            />
          ) : (
            <span
              aria-hidden="true"
              className={cx(
                "pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-150 group-hover/file-tree:opacity-100",
                isCompact ? "rounded-lg" : "rounded-full",
              )}
              style={{ background: "var(--bg-card-hover)" }}
            />
          )}

          {/* Rotating Chevron */}
          <motion.span
            aria-hidden="true"
            animate={{ rotate: isExpanded ? 90 : 0 }}
            transition={ctx.reducedMotion ? { duration: 0 } : CHEVRON_SPRING}
            className="relative z-10 grid size-4 shrink-0 place-items-center"
            style={{ color: "var(--text-tertiary)" }}
          >
            <RiArrowRightSLine className="size-3.5" />
          </motion.span>

          {/* Animated Closed <-> Open Folder Icon */}
          <span
            aria-hidden="true"
            className={cx(
              "relative z-10 grid size-4 shrink-0 place-items-center",
              ctx.classNames?.icon,
            )}
          >
            {icon ? (
              icon
            ) : (
              <AnimatePresence initial={false} mode="popLayout">
                {isExpanded ? (
                  <motion.span
                    key="open"
                    initial={
                      ctx.reducedMotion
                        ? { opacity: 0 }
                        : { opacity: 0, scale: 0.72 }
                    }
                    animate={{ opacity: 1, scale: 1 }}
                    exit={
                      ctx.reducedMotion
                        ? { opacity: 0 }
                        : { opacity: 0, scale: 0.72 }
                    }
                    transition={CHEVRON_SPRING}
                    className="absolute inset-0 grid place-items-center"
                  >
                    <RiFolderOpenLine className="size-4" />
                  </motion.span>
                ) : (
                  <motion.span
                    key="closed"
                    initial={
                      ctx.reducedMotion
                        ? { opacity: 0 }
                        : { opacity: 0, scale: 0.72 }
                    }
                    animate={{ opacity: 1, scale: 1 }}
                    exit={
                      ctx.reducedMotion
                        ? { opacity: 0 }
                        : { opacity: 0, scale: 0.72 }
                    }
                    transition={CHEVRON_SPRING}
                    className="absolute inset-0 grid place-items-center"
                  >
                    <RiFolder3Line className="size-4" />
                  </motion.span>
                )}
              </AnimatePresence>
            )}
          </span>

          {/* Folder Name */}
          <span
            className={cx(
              "relative z-10 min-w-0 flex-1 truncate",
              ctx.classNames?.label,
            )}
            title={name}
          >
            {name}
          </span>

          {/* Optional Trailing Badge */}
          {trailing ? (
            <span className="relative z-10 shrink-0">{trailing}</span>
          ) : null}
        </button>
      </div>

      {/* Spring-open Folder Contents */}
      <AnimatePresence initial={false}>
        {isExpanded && children ? (
          <motion.div
            key={`${value}-children`}
            role="group"
            initial={
              ctx.reducedMotion
                ? { opacity: 0 }
                : { height: 0, opacity: 0, y: -4 }
            }
            animate={
              ctx.reducedMotion
                ? { opacity: 1 }
                : { height: "auto", opacity: 1, y: 0 }
            }
            exit={
              ctx.reducedMotion
                ? { opacity: 0 }
                : { height: 0, opacity: 0, y: -4 }
            }
            transition={
              ctx.reducedMotion
                ? { duration: 0.12, ease: "easeOut" }
                : FOLDER_CONTENT_SPRING
            }
            className="overflow-hidden"
          >
            <div
              className={
                isCompact
                  ? "flex flex-col gap-px pt-px"
                  : "flex flex-col gap-0.5 pt-0.5"
              }
            >
              {renderLeveledChildren(children, level.depth + 1, value)}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
FileTreeFolder.displayName = "FileTreeFolder";

export function FileTreeFile({
  value,
  name,
  icon,
  trailing,
  disabled = false,
  className,
  onActivate,
}: FileTreeFileProps) {
  const ctx = useFileTreeContext();
  const level = useContext(TreeLevelContext);
  const isSelected = ctx.selectedValue === value;
  const isCompact = ctx.density === "compact";
  const paddingLeft = (isCompact ? 8 : 12) + level.depth * ctx.indent;

  const handleClick = () => {
    if (disabled) return;
    ctx.selectItem(value);
  };

  const handleDoubleClick = () => {
    if (disabled) return;
    ctx.selectItem(value);
    onActivate?.(value);
  };

  return (
    <div className="relative min-w-0">
      <div className="relative z-10">
        <button
          ref={(el) => ctx.registerRowEl(value, el)}
          type="button"
          role="treeitem"
          aria-level={level.depth + 1}
          aria-posinset={level.posInSet}
          aria-setsize={level.setSize}
          aria-selected={isSelected}
          aria-disabled={disabled || undefined}
          disabled={disabled}
          tabIndex={ctx.focusableValue === value ? 0 : -1}
          onClick={handleClick}
          onDoubleClick={handleDoubleClick}
          onKeyDown={(e) => ctx.onRowKeyDown(e, value, "file", onActivate)}
          className={cx(
            isCompact
              ? "group/file-tree relative flex h-7 w-full cursor-pointer items-center gap-1.5 overflow-hidden rounded-lg pr-2 text-left text-[12.5px] outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-inset disabled:cursor-not-allowed disabled:opacity-45"
              : "group/file-tree relative flex h-9 w-full cursor-pointer items-center gap-2 overflow-hidden rounded-full pr-3 text-left text-[13px] outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-inset disabled:cursor-not-allowed disabled:opacity-45",
            isSelected ? "font-semibold" : "font-normal",
            ctx.classNames?.row,
            className,
          )}
          style={{
            paddingLeft: `${paddingLeft}px`,
            color: isSelected
              ? "var(--text-primary)"
              : "var(--text-secondary)",
          }}
        >
          <IndentGuides depth={level.depth} indent={ctx.indent} />

          {/* Gliding shared selection pill */}
          {isSelected ? (
            <motion.span
              layout="position"
              layoutId={`file-tree-active-${ctx.treeId}`}
              transition={ROW_SPRING}
              aria-hidden="true"
              className={cx(
                "pointer-events-none absolute inset-0",
                isCompact ? "rounded-lg" : "rounded-full",
              )}
              style={{
                background: "var(--bg-elevated)",
                boxShadow:
                  "0 1px 2px rgba(0,0,0,0.16), inset 0 1px 0 rgba(255,255,255,0.08)",
              }}
            />
          ) : (
            <span
              aria-hidden="true"
              className={cx(
                "pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-150 group-hover/file-tree:opacity-100",
                isCompact ? "rounded-lg" : "rounded-full",
              )}
              style={{ background: "var(--bg-card-hover)" }}
            />
          )}

          {/* Spacer matching chevron slot so icons align cleanly with sibling folders */}
          <span
            aria-hidden="true"
            className="relative z-10 grid size-4 shrink-0 place-items-center opacity-0"
          >
            <RiArrowRightSLine className="size-3.5" />
          </span>

          {/* File Icon */}
          <span
            aria-hidden="true"
            className={cx(
              "relative z-10 grid size-4 shrink-0 place-items-center",
              ctx.classNames?.icon,
            )}
          >
            {icon ?? <RiFileTextLine className="size-4 opacity-70" />}
          </span>

          {/* File Name */}
          <span
            className={cx(
              "relative z-10 min-w-0 flex-1 truncate",
              ctx.classNames?.label,
            )}
            title={name}
          >
            {name}
          </span>

          {/* Optional Trailing Metadata */}
          {trailing ? (
            <span className="relative z-10 shrink-0">{trailing}</span>
          ) : null}
        </button>
      </div>
    </div>
  );
}
FileTreeFile.displayName = "FileTreeFile";
