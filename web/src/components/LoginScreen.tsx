import { Field, FieldLabel } from "@ui-sdk/react/field";
import { HugeiconsIcon } from "@hugeicons/react";
import { LockIcon, Moon02Icon, Sun03Icon } from "@hugeicons/core-free-icons";
import { useState } from "react";

import { GlassActionButton, GlassButton, GlassCard } from "@/components/liquid-glass";
import { GlassInput, GlassInputError } from "@/components/liquid-glass/glass-input";
import { toast } from "@/components/liquid-glass/glass-toast";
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
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);

  const handleUnlock = async () => {
    const trimmed = token.trim();
    if (!trimmed) {
      setErrorMessage("กรุณากรอก MCP_AUTH_TOKEN");
      throw new Error("กรุณากรอก MCP_AUTH_TOKEN");
    }
    setErrorMessage(null);
    await studyApi.login(trimmed);
    toast.success("ปลดล็อก StudyOS เรียบร้อย");
  };

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center px-4 py-12">
      <div className="fixed top-4 right-4 z-20">
        <GlassButton
          size="md"
          aria-label={isDark ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด"}
          className="w-10 !px-0"
          onClick={onToggleTheme}
        >
          <HugeiconsIcon icon={isDark ? Sun03Icon : Moon02Icon} />
        </GlassButton>
      </div>

      <div className="mb-6 flex flex-col items-center text-center">
        <div className="mb-4 overflow-hidden rounded-[24px] shadow-xl ring-1 ring-white/40">
          <img
            src="/apple-touch-icon.png"
            alt="StudyOS"
            width={76}
            height={76}
            className="block size-[76px]"
          />
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-neutral-950 dark:text-white">
          StudyOS
        </h1>
        <p className="mt-1 text-sm font-medium text-neutral-700/85 dark:text-white/70">
          Personal Academic &amp; Project OS · {todayLabel}
        </p>
      </div>

      <GlassCard className="w-full max-w-md rounded-[32px] p-6 sm:p-7">
        <div className="mb-5">
          <h2 className="text-lg font-semibold tracking-tight text-neutral-950 dark:text-white">
            ปลดล็อกพื้นที่ทำงาน
          </h2>
          <p className="mt-1 text-sm text-neutral-700/80 dark:text-white/65">
            ใช้ <code className="font-mono text-xs">MCP_AUTH_TOKEN</code> เพื่อสร้าง Session Cookie แบบปลอดภัย
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
          }}
          className="flex flex-col gap-5"
        >
          <Field name="token" invalid={Boolean(errorMessage)} className="relative flex flex-col gap-2">
            <FieldLabel className="px-1 text-xs font-semibold tracking-wide text-neutral-800 uppercase dark:text-white/80">
              MCP_AUTH_TOKEN
            </FieldLabel>
            <GlassInput
              size="lg"
              type="password"
              required
              autoComplete="current-password"
              placeholder="กรอกโทเค็นของคุณ..."
              clearLabel="ล้างโทเค็น"
              start={<HugeiconsIcon icon={LockIcon} />}
              value={token}
              onValueChange={(next) => {
                setToken(next);
                if (errorMessage) setErrorMessage(null);
              }}
              className="w-full"
            />
            {errorMessage ? (
              <GlassInputError match={true} hideAfter={0}>
                {errorMessage}
              </GlassInputError>
            ) : null}
          </Field>

          <div className="flex justify-center pt-1">
            <GlassActionButton
              type="submit"
              size="lg"
              resetKey={resetKey}
              material="tinted"
              className="w-full bg-[#007AFF] text-white dark:bg-[#0A84FF]"
              pendingLabel="กำลังตรวจสอบ"
              successLabel="ปลดล็อกแล้ว"
              errorLabel="ลองใหม่อีกครั้ง"
              onAction={handleUnlock}
              onActionError={(err) => {
                const msg =
                  err instanceof Error ? err.message : "โทเค็นไม่ถูกต้อง";
                setErrorMessage("โทเค็นไม่ถูกต้อง กรุณาลองใหม่");
                toast.error("ปลดล็อกไม่สำเร็จ", { description: msg });
                setResetKey((k) => k + 1);
              }}
              sweep={{
                from: "center",
                colors: ["#0b3fb8", "#0a6cff", "#5aa9ff", "#d6e9ff"],
                change: onAuthenticated,
              }}
            >
              เข้าสู่ระบบ StudyOS
            </GlassActionButton>
          </div>
        </form>
      </GlassCard>
    </div>
  );
}
