import { RiMoonLine, RiSunLine } from "@remixicon/react";
import { memo } from "react";

import { setLocale, tx, useLocale } from "@/lib/i18n";

interface TopBarControlsProps {
  isDark: boolean;
  onToggleTheme: () => void;
  compact?: boolean;
}

/**
 * Top-right macOS Liquid Glass utility cluster:
 * - TH / EN segmented language switcher
 * - Dark / Light theme toggle (1-frame snap)
 */
export const TopBarControls = memo(function TopBarControls({
  isDark,
  onToggleTheme,
  compact = false,
}: TopBarControlsProps) {
  const locale = useLocale();

  return (
    <div className="inline-flex shrink-0 items-center gap-1.5">
      {/* TH / EN Language Switcher Pill */}
      <div
        role="group"
        aria-label={tx(locale, "สลับภาษาไทย/อังกฤษ", "Switch language (TH/EN)")}
        className={`mac-btn-glass inline-flex items-center p-0.5 ${
          compact ? "h-8 rounded-full" : "h-9 rounded-full"
        }`}
      >
        {(["th", "en"] as const).map((lang) => {
          const active = locale === lang;
          return (
            <button
              key={lang}
              type="button"
              onClick={() => setLocale(lang)}
              aria-pressed={active}
              title={
                lang === "th"
                  ? "ภาษาไทย (Thai)"
                  : "English (ภาษาอังกฤษ)"
              }
              className={`cursor-pointer rounded-full font-bold tracking-wide uppercase transition-[background-color,color,box-shadow] duration-150 ${
                compact
                  ? "h-6.5 px-2 text-[10.5px]"
                  : "h-7.5 px-2.5 text-[11px]"
              }`}
              style={
                active
                  ? {
                      background: "var(--lens-bg)",
                      color: "var(--text-primary)",
                      boxShadow: "var(--lens-shadow)",
                    }
                  : {
                      background: "transparent",
                      color: "var(--text-tertiary)",
                    }
              }
            >
              {lang === "th" ? "TH" : "EN"}
            </button>
          );
        })}
      </div>

      {/* Dark / Light Theme Toggle Button */}
      <button
        type="button"
        onClick={onToggleTheme}
        aria-label={
          isDark
            ? tx(locale, "สลับเป็นโหมดสว่าง", "Switch to light mode")
            : tx(locale, "สลับเป็นโหมดมืด", "Switch to dark mode")
        }
        title={
          isDark
            ? tx(locale, "สลับเป็นโหมดสว่าง (⌘D)", "Light mode (⌘D)")
            : tx(locale, "สลับเป็นโหมดมืด (⌘D)", "Dark mode (⌘D)")
        }
        className={`mac-btn-glass inline-flex cursor-pointer items-center justify-center rounded-full ${
          compact ? "h-8 w-8" : "h-9 w-9"
        }`}
      >
        {isDark ? (
          <RiSunLine className="h-4 w-4 text-amber-400" />
        ) : (
          <RiMoonLine className="h-4 w-4 text-indigo-500" />
        )}
      </button>
    </div>
  );
});
