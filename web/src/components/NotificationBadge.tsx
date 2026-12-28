import { useEffect, useState } from "react";

interface NotificationBadgeProps {
  /** Show badge when > 0 (or boolean true for dot-only mode). */
  count?: number;
  open?: boolean;
  /** Dot-only mode (no number inside). */
  dot?: boolean;
  /** Color tone matching StudyOS tokens. */
  tone?: "accent" | "danger" | "warning" | "success";
  /** Tighter anchor for small avatars/icons. */
  tight?: boolean;
  max?: number;
  className?: string;
}

const TONE_STYLES = {
  accent: {
    background: "linear-gradient(180deg, #409cff 0%, #0a84ff 100%)",
    color: "#ffffff",
    boxShadow:
      "0 4px 12px -2px rgba(10, 132, 255, 0.65), inset 0 1px 0 rgba(255,255,255,0.45)",
  },
  danger: {
    background: "linear-gradient(180deg, #ff6961 0%, #ff3b30 100%)",
    color: "#ffffff",
    boxShadow:
      "0 4px 12px -2px rgba(255, 59, 48, 0.65), inset 0 1px 0 rgba(255,255,255,0.4)",
  },
  warning: {
    background: "linear-gradient(180deg, #ffd60a 0%, #f59e0b 100%)",
    color: "#0f172a",
    boxShadow:
      "0 4px 12px -2px rgba(245, 158, 11, 0.55), inset 0 1px 0 rgba(255,255,255,0.5)",
  },
  success: {
    background: "linear-gradient(180deg, #4ade80 0%, #22c55e 100%)",
    color: "#052e16",
    boxShadow:
      "0 4px 12px -2px rgba(34, 197, 94, 0.55), inset 0 1px 0 rgba(255,255,255,0.45)",
  },
} as const;

/**
 * React wrapper for the transitions.dev "Notification badge" (.t-badge / .t-badge-dot).
 * Keeps the last non-zero count during the close transition so the number never flashes "0".
 */
export function NotificationBadge({
  count = 0,
  open,
  dot = false,
  tone = "accent",
  tight = false,
  max = 99,
  className = "",
}: NotificationBadgeProps) {
  const isOpen = open !== undefined ? open : count > 0;
  const [displayCount, setDisplayCount] = useState(count > 0 ? count : 1);

  useEffect(() => {
    if (count > 0) {
      setDisplayCount(count);
    }
  }, [count]);

  const label = displayCount > max ? `${max}+` : String(displayCount);

  return (
    <span
      className={`t-badge ${tight ? "t-badge--tight" : ""} ${className}`.trim()}
      data-open={isOpen ? "true" : "false"}
      aria-hidden={!isOpen}
    >
      <span
        className={
          dot
            ? "t-badge-dot h-2.5 w-2.5 rounded-full"
            : "t-badge-dot h-[17px] min-w-[17px] rounded-full px-1 text-[9.5px] leading-none font-bold tabular-nums"
        }
        style={TONE_STYLES[tone]}
      >
        {dot ? null : label}
      </span>
    </span>
  );
}
