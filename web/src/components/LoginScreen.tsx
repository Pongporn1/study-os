import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowRight01Icon,
  GraduationScrollIcon,
  LockIcon,
  Moon02Icon,
  Sun03Icon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { useState } from "react";

import { studyApi } from "@/lib/api";

interface LoginScreenProps {
  todayLabel: string;
  isDark: boolean;
  onToggleTheme: () => void;
  onAuthenticated: () => void;
}

export function LoginScreen({
  todayLabel,
  isDark,
  onToggleTheme,
  onAuthenticated,
}: LoginScreenProps) {
  const [token, setToken] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "saving" | "done">("idle");

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = token.trim();
    if (!trimmed) {
      setErrorMsg("กรุณากรอก MCP_AUTH_TOKEN");
      return;
    }
    setErrorMsg(null);
    setStatus("saving");
    try {
      await studyApi.login(trimmed);
      setStatus("done");
      window.setTimeout(() => {
        onAuthenticated();
      }, 260);
    } catch (err) {
      setStatus("idle");
      setErrorMsg(
        err instanceof Error ? err.message : "โทเค็นไม่ถูกต้อง กรุณาลองใหม่",
      );
    }
  };

  return (
    <div className="relative z-10 flex min-h-[calc(100vh-3rem)] items-center justify-center p-4">
      <button
        type="button"
        onClick={onToggleTheme}
        aria-label={isDark ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด"}
        className="mac-btn-glass fixed top-5 right-5 z-20 flex h-9 w-9 items-center justify-center"
      >
        <HugeiconsIcon icon={isDark ? Sun03Icon : Moon02Icon} className="h-4 w-4" />
      </button>

      <div className="mac-window w-full max-w-md p-6 md:p-7">
        {/* macOS Traffic Lights */}
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-full bg-[#ff5f57]" />
            <span className="h-3 w-3 rounded-full bg-[#febc2e]" />
            <span className="h-3 w-3 rounded-full bg-[#28c840]" />
          </div>
          <span
            className="rounded-full px-2.5 py-0.5 text-[10px] font-semibold"
            style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
          >
            Liquid Glass
          </span>
        </div>

        <div className="mb-6 flex flex-col items-center text-center">
          <div
            className="mb-3.5 flex h-14 w-14 items-center justify-center rounded-2xl text-white"
            style={{
              background: "linear-gradient(145deg, #38bdf8, #0a84ff 52%, #5e5ce6)",
              boxShadow:
                "0 12px 26px rgba(10, 132, 255, 0.42), inset 0 1px 0 rgba(255,255,255,0.45)",
            }}
          >
            <HugeiconsIcon icon={GraduationScrollIcon} className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">StudyOS</h1>
          <p className="mt-1 text-xs" style={{ color: "var(--text-secondary)" }}>
            Bangkok (+07) · {todayLabel}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="login-token"
              className="mb-1.5 block text-xs font-semibold"
              style={{ color: "var(--text-secondary)" }}
            >
              MCP_AUTH_TOKEN
            </label>
            <div className="relative flex items-center">
              <span
                className="pointer-events-none absolute left-3.5"
                style={{ color: "var(--text-tertiary)" }}
              >
                <HugeiconsIcon icon={LockIcon} className="h-4 w-4" />
              </span>
              <input
                id="login-token"
                type="password"
                required
                autoFocus
                autoComplete="current-password"
                value={token}
                onChange={(e) => {
                  setToken(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="กรอกโทเค็นเพื่อปลดล็อก..."
                className="mac-input w-full py-2.5 pr-4 pl-10 text-sm"
              />
            </div>
            {errorMsg ? (
              <p
                className="mt-2 rounded-xl px-3 py-2 text-xs font-medium"
                style={{ background: "var(--danger-soft)", color: "var(--danger)" }}
              >
                {errorMsg}
              </p>
            ) : null}
          </div>

          <button
            type="submit"
            disabled={status !== "idle"}
            className={`mac-btn-primary glass-action-btn w-full py-2.5 text-sm font-semibold ${
              status === "saving" ? "is-saving" : status === "done" ? "is-done" : ""
            }`}
          >
            <span>
              {status === "saving"
                ? "กำลังตรวจสอบ…"
                : status === "done"
                  ? "ปลดล็อกแล้ว ✓"
                  : "เข้าสู่ระบบ StudyOS"}
            </span>
            <span className="action-droplet">
              <HugeiconsIcon
                icon={status === "done" ? Tick02Icon : ArrowRight01Icon}
                className="h-3.5 w-3.5"
              />
            </span>
          </button>
        </form>
      </div>
    </div>
  );
}
