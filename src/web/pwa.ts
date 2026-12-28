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
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#141926"/>
      <stop offset="100%" stop-color="#0C0E15"/>
    </linearGradient>
    <linearGradient id="top" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#306AEE"/>
      <stop offset="100%" stop-color="#1D4ED8"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="14" fill="url(#bg)"/>
  <rect x="13" y="13" width="38" height="38" rx="7" fill="#F6F5F1"/>
  <path d="M13 20a7 7 0 0 1 7-7h24a7 7 0 0 1 7 7v4H13v-4z" fill="url(#top)"/>
  <circle cx="22" cy="18.5" r="2" fill="#F6F5F1"/>
  <circle cx="42" cy="18.5" r="2" fill="#F6F5F1"/>
  <rect x="18.5" y="29" width="25.5" height="3.2" rx="1.6" fill="#1C1C19"/>
  <rect x="18.5" y="35" width="15" height="3" rx="1.5" fill="#76736C" opacity="0.65"/>
  <rect x="18.5" y="40.8" width="11" height="3" rx="1.5" fill="#9C9890" opacity="0.55"/>
  <circle cx="40.5" cy="40" r="6" fill="#1D4ED8"/>
  <path d="M37.8 40.1l2 2 3.6-4" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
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
    background_color: "#111110",
    theme_color: "#111110",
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
