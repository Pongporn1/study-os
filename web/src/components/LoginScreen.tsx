import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowRight01Icon,
  LockIcon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { useEffect, useState } from "react";

import { SocialButton } from "@/components/base/social-button/social-button";
import { StudyOsLogo } from "@/components/StudyOsLogo";
import { TopBarControls } from "@/components/TopBarControls";
import { studyApi } from "@/lib/api";
import { tx, useLocale } from "@/lib/i18n";

interface LoginScreenProps {
  todayLabel: string;
  isDark: boolean;
  googleLoginEnabled?: boolean;
  onToggleTheme: () => void;
  onAuthenticated: () => void;
}

function resolveOAuthErrorMessage(params: URLSearchParams): string | null {
  const err = params.get("error");
  if (!err) return null;
  const email = params.get("email");
  switch (err) {
    case "google_unauthorized":
      return email
        ? `บัญชี ${email} ไม่สามารถเข้าสู่ระบบได้ในขณะนี้`
        : "บัญชี Google นี้ไม่สามารถเข้าสู่ระบบได้";
    case "google_denied":
      return "ยกเลิกการเข้าสู่ระบบด้วย Google แล้ว";
    case "google_state_invalid":
      return "เซสชันการล็อกอิน Google หมดอายุ กรุณากดลองใหม่อีกครั้ง";
    case "google_unverified_email":
      return "อีเมล Google นี้ยังไม่ผ่านการยืนยัน";
    case "google_not_configured":
      return "ยังไม่ได้ตั้งค่า Google Web OAuth บนเซิร์ฟเวอร์";
    default:
      return "ไม่สามารถเข้าสู่ระบบด้วย Google ได้ กรุณาลองใหม่หรือใช้ MCP_AUTH_TOKEN";
  }
}

export function LoginScreen({
  todayLabel,
  isDark,
  googleLoginEnabled = false,
  onToggleTheme,
  onAuthenticated,
}: LoginScreenProps) {
  const locale = useLocale();
  const [token, setToken] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return resolveOAuthErrorMessage(new URLSearchParams(window.location.search));
  });
  const [status, setStatus] = useState<"idle" | "saving" | "done">("idle");
  const [googleBusy, setGoogleBusy] = useState(false);

  // Clean ?error=... query params after reading so refreshing doesn't replay the banner
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.has("error")) {
      window.history.replaceState({}, "", window.location.pathname || "/login");
    }
  }, []);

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

  const handleGoogleSignIn = () => {
    setErrorMsg(null);
    setGoogleBusy(true);
    const next =
      window.location.pathname && window.location.pathname !== "/login"
        ? window.location.pathname
        : "/";
    window.location.assign(
      `/api/auth/google/start?next=${encodeURIComponent(next)}`,
    );
  };

  return (
    <div className="relative z-10 flex min-h-[calc(100vh-3rem)] items-center justify-center p-4">
      <div className="fixed top-5 right-5 z-20">
        <TopBarControls isDark={isDark} onToggleTheme={onToggleTheme} />
      </div>

      <div className="mac-window w-full max-w-md p-6 md:p-7">
        {/* macOS Traffic Lights */}
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-full bg-[#ff5f57]" />
            <span className="h-3 w-3 rounded-full bg-[#febc2e]" />
            <span className="h-3 w-3 rounded-full bg-[#28c840]" />
          </div>
        </div>

        <div className="mb-6 flex flex-col items-center text-center">
          <StudyOsLogo
            size={58}
            className="mb-3.5 drop-shadow-[0_12px_26px_rgba(10,132,255,0.38)]"
          />
          <h1 className="text-2xl font-bold tracking-tight">StudyOS</h1>
          <p className="mt-1 text-xs" style={{ color: "var(--text-secondary)" }}>
            Bangkok (+07) · {todayLabel}
          </p>
        </div>

        {errorMsg ? (
          <p
            className="mb-4 rounded-xl px-3.5 py-2.5 text-xs leading-relaxed font-medium"
            style={{ background: "var(--danger-soft)", color: "var(--danger)" }}
          >
            {errorMsg}
          </p>
        ) : null}

        {googleLoginEnabled ? (
          <div className="mb-4 space-y-4">
            <SocialButton
              brand="google"
              appearance="white"
              size="medium"
              fullWidth
              disabled={googleBusy || status !== "idle"}
              onClick={handleGoogleSignIn}
            >
              {googleBusy
                ? tx(locale, "กำลังเชื่อมต่อไปยัง Google…", "Connecting to Google…")
                : tx(locale, "เข้าสู่ระบบด้วย Google", "Continue with Google")}
            </SocialButton>

            <p
              className="text-center text-[11px] leading-relaxed"
              style={{ color: "var(--text-tertiary)" }}
            >
              {tx(
                locale,
                "บัญชี Google ของคุณจะเปิดพื้นที่ StudyOS ส่วนตัวแยกข้อมูลเป็นอิสระ 100%",
                "Your Google account opens your own private, isolated StudyOS workspace.",
              )}
            </p>

            <div className="flex items-center gap-3">
              <span
                className="h-px flex-1"
                style={{ background: "var(--border-outer)" }}
              />
              <span
                className="text-[11px] font-medium"
                style={{ color: "var(--text-tertiary)" }}
              >
                {tx(locale, "หรือใช้ Token", "or use Token")}
              </span>
              <span
                className="h-px flex-1"
                style={{ background: "var(--border-outer)" }}
              />
            </div>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="login-token"
              className="mb-1.5 flex items-center justify-between text-xs font-semibold"
              style={{ color: "var(--text-secondary)" }}
            >
              <span>MCP_AUTH_TOKEN</span>
              <span
                className="rounded px-1.5 py-0.5 text-[10px] font-medium"
                style={{
                  background: "var(--bg-inset)",
                  color: "var(--text-tertiary)",
                }}
              >
                {tx(locale, "สำหรับเจ้าของระบบ", "Workspace Owner")}
              </span>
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
                autoFocus={!googleLoginEnabled}
                autoComplete="current-password"
                value={token}
                onChange={(e) => {
                  setToken(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder={tx(
                  locale,
                  "กรอกโทเค็นเพื่อปลดล็อก...",
                  "Enter token to unlock...",
                )}
                className="mac-input w-full py-2.5 pr-4 pl-10 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={status !== "idle" || googleBusy}
            className={`mac-btn-primary glass-action-btn w-full py-2.5 text-sm font-semibold ${
              status === "saving" ? "is-saving" : status === "done" ? "is-done" : ""
            }`}
          >
            <span>
              {status === "saving"
                ? tx(locale, "กำลังตรวจสอบ…", "Verifying…")
                : status === "done"
                  ? tx(locale, "ปลดล็อกแล้ว ✓", "Unlocked ✓")
                  : tx(locale, "เข้าสู่ระบบ StudyOS", "Sign in to StudyOS")}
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
