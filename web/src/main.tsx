import { lazy, StrictMode, Suspense, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import { toast, Toaster } from "@/components/base/toast/toast";
import { restoreLocale } from "@/lib/i18n";
import { restoreUserPreferences } from "@/lib/preferences";
import { applyThemeCleanly, extractPublicShareToken } from "@/lib/theme";
import "./index.css";

restoreUserPreferences();
restoreLocale();

// Isolate the unauthenticated Public Course Share view from the main Dashboard bundle
// so guests never download App, Calendar, Tasks, Proposals, or Agent Studio JS.
const AuthenticatedApp = lazy(() => import("./App"));
const PublicCourseSharePage = lazy(() =>
  import("@/components/course-hub/PublicCourseSharePage").then((m) => ({
    default: m.PublicCourseSharePage,
  })),
);

function RootEntry() {
  const [publicToken, setPublicToken] = useState<string | null>(() =>
    extractPublicShareToken(window.location.pathname),
  );
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== "undefined"
      ? document.documentElement.classList.contains("dark")
      : true,
  );

  useEffect(() => {
    const onPopState = () => {
      setPublicToken(extractPublicShareToken(window.location.pathname));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const toggleTheme = useCallback(() => {
    setIsDark((prev) => {
      const next = !prev;
      applyThemeCleanly(next);
      return next;
    });
  }, []);

  const showToast = useCallback(
    (msg: string, status: "success" | "error" | "info" = "success") => {
      if (status === "error") toast.error(msg);
      else if (status === "info") toast.info(msg);
      else toast.success(msg);
    },
    [],
  );

  if (publicToken) {
    return (
      <>
        <div className="mac-wallpaper" aria-hidden="true" />
        <Toaster
          position="top-right"
          duration={3600}
          aria-label="แจ้งเตือน StudyOS"
        />
        <Suspense
          fallback={
            <div className="relative z-10 flex min-h-screen items-center justify-center">
              <div className="mac-card px-5 py-3 text-sm font-semibold">
                กำลังเปิดคลังรายวิชา…
              </div>
            </div>
          }
        >
          <PublicCourseSharePage
            token={publicToken}
            isDark={isDark}
            onToggleTheme={toggleTheme}
            onToast={showToast}
          />
        </Suspense>
      </>
    );
  }

  return (
    <Suspense
      fallback={
        <>
          <div className="mac-wallpaper" aria-hidden="true" />
          <div className="relative z-10 flex min-h-screen items-center justify-center">
            <div className="mac-card px-5 py-3 text-sm font-semibold">
              กำลังเชื่อมต่อ StudyOS…
            </div>
          </div>
        </>
      }
    >
      <AuthenticatedApp />
    </Suspense>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RootEntry />
  </StrictMode>,
);
