import { HugeiconsIcon } from "@hugeicons/react";
import { Notification01Icon, SentIcon } from "@hugeicons/core-free-icons";
import { useCallback, useEffect, useState } from "react";

import { studyApi } from "@/lib/api";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function isIosNonStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent || "";
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (window.navigator.platform === "MacIntel" &&
      window.navigator.maxTouchPoints > 1);
  if (!isIos) return false;
  const standalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone ===
      true;
  return !standalone;
}

export interface PushStatusState {
  supported: boolean;
  serverEnabled: boolean;
  subscribed: boolean;
  busy: boolean;
  needsIosHomeScreen: boolean;
  deviceCount: number;
  enable: () => Promise<void>;
  disable: () => Promise<void>;
  sendTest: () => Promise<void>;
}

export function useMobilePush(
  authenticated: boolean,
  onToast: (msg: string) => void,
): PushStatusState {
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [serverEnabled, setServerEnabled] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [deviceCount, setDeviceCount] = useState(0);
  const [busy, setBusy] = useState(false);

  const needsIosHomeScreen = isIosNonStandalone();
  const supported =
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;

  const refreshState = useCallback(async () => {
    try {
      const cfg = await studyApi.getPushConfig();
      setServerEnabled(cfg.enabled);
      setPublicKey(cfg.public_key);
      setDeviceCount(cfg.subscription_count);

      if (supported) {
        const reg = await navigator.serviceWorker.register("/sw.js", {
          scope: "/",
        });
        const existing = await reg.pushManager.getSubscription();
        setSubscribed(Boolean(existing));
      }
    } catch {
      // Ignore if unauthenticated or offline
    }
  }, [supported]);

  useEffect(() => {
    if (!authenticated) return;
    void refreshState();
  }, [authenticated, refreshState]);

  const enable = useCallback(async () => {
    if (needsIosHomeScreen) {
      onToast(
        "บน iPhone: กดปุ่มแชร์ → เพิ่มไปยังหน้าจอโฮม แล้วเปิดจากไอคอน StudyOS เพื่อเปิดแจ้งเตือน",
      );
      return;
    }
    if (!supported) {
      onToast("เบราว์เซอร์นี้ไม่รองรับ Web Push Notification");
      return;
    }
    if (!serverEnabled || !publicKey) {
      onToast("เซิร์ฟเวอร์ยังไม่ได้ตั้งค่า VAPID key สำหรับแจ้งเตือน");
      return;
    }
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        onToast("ไม่ได้รับอนุญาตแจ้งเตือน — กรุณาเปิดในตั้งค่าแอป/เบราว์เซอร์");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js", {
        scope: "/",
      });
      await navigator.serviceWorker.ready;

      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        });
      }
      const json = sub.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        throw new Error("เบราว์เซอร์ไม่ส่งข้อมูล Push Subscription ครบถ้วน");
      }

      const saved = await studyApi.subscribePush({
        endpoint: json.endpoint,
        keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
      });
      setSubscribed(true);
      setDeviceCount(saved.total_subscriptions);

      // Immediately fire a live test push so the user sees it arrive right away
      const testRes = await studyApi.testPush();
      if (testRes.sent_count > 0) {
        onToast("เปิดแจ้งเตือนมือถือแล้ว! กำลังส่งแจ้งเตือนทดสอบเข้าเครื่อง");
      } else {
        onToast("เปิดแจ้งเตือนมือถือเรียบร้อยแล้ว");
      }
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "เปิดแจ้งเตือนมือถือไม่สำเร็จ",
      );
    } finally {
      setBusy(false);
    }
  }, [needsIosHomeScreen, supported, serverEnabled, publicKey, onToast]);

  const disable = useCallback(async () => {
    if (!supported) return;
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await studyApi.unsubscribePush(sub.endpoint);
        await sub.unsubscribe();
      }
      setSubscribed(false);
      setDeviceCount((c) => Math.max(0, c - 1));
      onToast("ปิดแจ้งเตือนบนเครื่องนี้แล้ว");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "ปิดแจ้งเตือนไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }, [supported, onToast]);

  const sendTest = useCallback(async () => {
    setBusy(true);
    try {
      const res = await studyApi.testPush();
      if (res.sent_count > 0) {
        onToast(`ส่งแจ้งเตือนเข้ามือถือแล้ว (${res.sent_count} เครื่อง)`);
      } else if (res.total === 0) {
        onToast("ยังไม่มีเครื่องที่เปิดแจ้งเตือน กดเปิดแจ้งเตือนก่อนนะครับ");
      } else {
        onToast(
          `ส่งไม่สำเร็จ: ${res.errors[0] ?? "ลองปิดแล้วเปิดแจ้งเตือนใหม่"}`,
        );
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : "ส่งแจ้งเตือนทดสอบไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }, [onToast]);

  return {
    supported,
    serverEnabled,
    subscribed,
    busy,
    needsIosHomeScreen,
    deviceCount,
    enable,
    disable,
    sendTest,
  };
}

interface SidebarPushControlProps {
  push: PushStatusState;
}

export function SidebarPushControl({ push }: SidebarPushControlProps) {
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        disabled={push.busy}
        onClick={() => void (push.subscribed ? push.disable() : push.enable())}
        className="nav-item flex min-w-0 flex-1 items-center justify-between px-3 py-2 text-[13px]"
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <HugeiconsIcon
            icon={Notification01Icon}
            className="h-4 w-4 shrink-0"
            style={{
              color: push.subscribed ? "var(--success)" : "var(--accent)",
            }}
          />
          <span className="truncate">
            {push.busy
              ? "กำลังตั้งค่า…"
              : push.subscribed
                ? "แจ้งเตือนมือถือเปิดอยู่"
                : "เปิดแจ้งเตือนมือถือ"}
          </span>
        </span>
        <span
          className="h-2 w-2 shrink-0 rounded-full"
          style={{
            background: push.subscribed
              ? "var(--success)"
              : "var(--text-tertiary)",
            boxShadow: push.subscribed
              ? "0 0 8px rgba(48, 209, 88, 0.75)"
              : "none",
          }}
        />
      </button>

      {push.subscribed ? (
        <button
          type="button"
          disabled={push.busy}
          onClick={() => void push.sendTest()}
          className="mac-btn-glass flex h-8 shrink-0 items-center gap-1 px-2.5 text-[11px] font-semibold"
          title="ทดสอบยิงแจ้งเตือนเข้ามือถือทันที"
          aria-label="ทดสอบแจ้งเตือนมือถือ"
        >
          <HugeiconsIcon icon={SentIcon} className="h-3 w-3" />
          <span>ทดสอบ</span>
        </button>
      ) : null}
    </div>
  );
}
