import {
  ICON_180_PNG_B64,
  ICON_192_PNG_B64,
  ICON_32_PNG_B64,
  ICON_512_PNG_B64,
} from "./pwa-icons.js";

const SERVICE_WORKER_JS = `/* StudyOS Web Push Service Worker (iOS 16.4+ PWA / Android / Desktop) */
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let data = {
    title: "StudyOS",
    body: "มีการแจ้งเตือนใหม่จาก StudyOS",
    url: "/",
    tag: "study-os",
  };
  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === "object") {
        data = { ...data, ...parsed };
      }
    } catch {
      const text = event.data.text();
      if (text) data.body = text;
    }
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "StudyOS", {
      body: data.body || "",
      icon: "/apple-touch-icon.png",
      badge: "/icon-192.png",
      tag: data.tag || "study-os",
      renotify: true,
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if ("focus" in client) {
            client.focus();
            if ("navigate" in client && targetUrl) {
              return client.navigate(targetUrl).catch(() => client);
            }
            return client;
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      }),
  );
});
`;

const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#1B2B56"/>
      <stop offset="52%" stop-color="#0F1833"/>
      <stop offset="100%" stop-color="#090F22"/>
    </linearGradient>
    <radialGradient id="glowA" cx="22%" cy="18%" r="68%">
      <stop offset="0%" stop-color="#38BDF8" stop-opacity="0.62"/>
      <stop offset="48%" stop-color="#2563EB" stop-opacity="0.24"/>
      <stop offset="100%" stop-color="#0F1833" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glowB" cx="84%" cy="84%" r="58%">
      <stop offset="0%" stop-color="#818CF8" stop-opacity="0.44"/>
      <stop offset="100%" stop-color="#090F22" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="rim" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.44"/>
      <stop offset="45%" stop-color="#93C5FD" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0.08"/>
    </linearGradient>
    <linearGradient id="topS" x1="15%" y1="10%" x2="85%" y2="90%">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="70%" stop-color="#E0F2FE"/>
      <stop offset="100%" stop-color="#BAE6FD"/>
    </linearGradient>
    <linearGradient id="botS" x1="20%" y1="0%" x2="80%" y2="100%">
      <stop offset="0%" stop-color="#7DD3FC"/>
      <stop offset="50%" stop-color="#BAE6FD"/>
      <stop offset="100%" stop-color="#FFFFFF"/>
    </linearGradient>
    <linearGradient id="spark" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="100%" stop-color="#38BDF8"/>
    </linearGradient>
  </defs>
  <rect x="2" y="2" width="60" height="60" rx="16" fill="url(#bg)"/>
  <rect x="2" y="2" width="60" height="60" rx="16" fill="url(#glowA)"/>
  <rect x="2" y="2" width="60" height="60" rx="16" fill="url(#glowB)"/>
  <rect x="2.75" y="2.75" width="58.5" height="58.5" rx="15.25" fill="none" stroke="url(#rim)" stroke-width="1.5"/>
  <path d="M 41.5 22.5 C 38.5 18.2, 25.5 17.8, 21.5 23.2 C 18.2 27.6, 21.2 32.2, 32 34 C 42.8 35.8, 45.8 40.4, 42.5 44.8 C 38.5 50.2, 25.5 49.8, 22.5 45.5" fill="none" stroke="#030712" stroke-opacity="0.45" stroke-width="7.8" stroke-linecap="round"/>
  <path d="M 32 32 C 42.8 33.8, 45.8 38.4, 42.5 42.8 C 38.5 48.2, 25.5 47.8, 22.5 43.5" fill="none" stroke="url(#botS)" stroke-width="7.2" stroke-linecap="round"/>
  <path d="M 41.5 20.5 C 38.5 16.2, 25.5 15.8, 21.5 21.2 C 18.2 25.6, 21.2 30.2, 32 32" fill="none" stroke="url(#topS)" stroke-width="7.2" stroke-linecap="round"/>
  <path d="M 39.2 19.1 C 35.6 16.4, 26.2 16.6, 22.6 20.8" fill="none" stroke="#FFFFFF" stroke-opacity="0.85" stroke-width="1.5" stroke-linecap="round"/>
  <path d="M 48.2 11.2 Q 48.2 16 53 16 Q 48.2 16 48.2 20.8 Q 48.2 16 43.4 16 Q 48.2 16 48.2 11.2 Z" fill="url(#spark)"/>
</svg>`;

const WEB_MANIFEST_JSON = JSON.stringify(
  {
    id: "/",
    name: "StudyOS",
    short_name: "StudyOS",
    description:
      "Personal Academic & Project OS — ตารางเรียน เดดไลน์ โปรเจกต์ และการอนุมัติ",
    lang: "th",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#0B1226",
    theme_color: "#0B1226",
    icons: [
      {
        src: "/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any maskable",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any maskable",
      },
    ],
    shortcuts: [
      {
        name: "สัปดาห์นี้",
        short_name: "สัปดาห์นี้",
        url: "/",
        icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "งานและเตือนความจำ",
        short_name: "งาน",
        url: "/tasks",
        icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "วิชาและโปรเจกต์",
        short_name: "วิชา",
        url: "/courses",
        icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "คิวอนุมัติ",
        short_name: "อนุมัติ",
        url: "/proposals",
        icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
  },
  null,
  2,
);

function pngResponse(base64: string): Response {
  const bytes = Uint8Array.from(Buffer.from(base64, "base64"));
  return new Response(bytes, {
    status: 200,
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/**
 * Serves public PWA manifest, Apple Touch icons, and favicons without authentication
 * so iOS Safari "Add to Home Screen" and browser tabs always load crisp app branding.
 */
export function handlePwaAssetRequest(request: Request): Response | null {
  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    return null;
  }

  const pathname = new URL(request.url).pathname;

  if (pathname === "/sw.js") {
    return new Response(method === "HEAD" ? null : SERVICE_WORKER_JS, {
      status: 200,
      headers: {
        "Content-Type": "application/javascript; charset=utf-8",
        "Cache-Control": "no-cache, no-store, must-revalidate",
        "Service-Worker-Allowed": "/",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  if (pathname === "/manifest.webmanifest" || pathname === "/manifest.json") {
    return new Response(method === "HEAD" ? null : WEB_MANIFEST_JSON, {
      status: 200,
      headers: {
        "Content-Type": "application/manifest+json; charset=utf-8",
        "Cache-Control": "public, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  if (
    pathname === "/apple-touch-icon.png" ||
    pathname === "/apple-touch-icon-precomposed.png"
  ) {
    return pngResponse(ICON_180_PNG_B64);
  }

  if (pathname === "/icon-192.png") {
    return pngResponse(ICON_192_PNG_B64);
  }

  if (pathname === "/icon-512.png") {
    return pngResponse(ICON_512_PNG_B64);
  }

  if (pathname === "/favicon.ico") {
    return pngResponse(ICON_32_PNG_B64);
  }

  if (pathname === "/favicon.svg") {
    return new Response(method === "HEAD" ? null : FAVICON_SVG, {
      status: 200,
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "public, max-age=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  return null;
}
