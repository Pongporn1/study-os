import {
  RiCalendarLine,
  RiCheckboxCircleLine,
  RiFolder3Line,
} from "@remixicon/react";
import { memo, type ComponentType } from "react";

export type CourseHubTabId = "files" | "sessions" | "tasks";

export interface CourseHubTabItem {
  id: CourseHubTabId;
  label: string;
  count: number;
}

const TAB_ICONS: Record<
  CourseHubTabId,
  ComponentType<{ className?: string }>
> = {
  files: RiFolder3Line,
  sessions: RiCalendarLine,
  tasks: RiCheckboxCircleLine,
};

interface CourseHubTabsProps {
  activeTab: CourseHubTabId;
  tabs: CourseHubTabItem[];
  onChange: (next: CourseHubTabId) => void;
}

export const CourseHubTabs = memo(function CourseHubTabs({
  activeTab,
  tabs,
  onChange,
}: CourseHubTabsProps) {
  if (tabs.length === 0) return null;

  return (
    <div
      role="tablist"
      aria-label="หมวดหมู่ข้อมูลรายวิชา"
      className="no-scrollbar inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-xl p-0.5"
      style={{
        background: "var(--bg-inset)",
        border: "1px solid var(--border-outer)",
      }}
    >
      {tabs.map((tab) => {
        const Icon = TAB_ICONS[tab.id];
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-[9px] px-2.5 text-[11.5px] font-semibold whitespace-nowrap transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.96]"
            style={
              isActive
                ? {
                    background: "var(--bg-elevated)",
                    color: "var(--text-primary)",
                    boxShadow:
                      "0 1px 2px rgba(0,0,0,0.22), inset 0 1px 0 rgba(255,255,255,0.08)",
                  }
                : {
                    background: "transparent",
                    color: "var(--text-secondary)",
                  }
            }
          >
            <Icon className="h-3.5 w-3.5 shrink-0 opacity-85" />
            <span>{tab.label}</span>
            <span
              className="inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold tabular-nums"
              style={
                isActive
                  ? {
                      background: "var(--accent-soft)",
                      color: "var(--accent)",
                    }
                  : {
                      background: "rgba(148, 163, 184, 0.14)",
                      color: "var(--text-tertiary)",
                    }
              }
            >
              {tab.count}
            </span>
          </button>
        );
      })}
    </div>
  );
});
