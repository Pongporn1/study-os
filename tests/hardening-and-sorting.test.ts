import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { upsertCourseShare } from "../src/core/course-shares.js";
import { createDb, ensureSchema, type DbHandle } from "../src/db/client.js";
import { resources } from "../src/db/schema.js";
import { seedFromFile } from "../src/db/seed.js";
import { createWorkerHandler, type WorkerEnv } from "../src/mcp/worker.js";
import {
  createSignedSessionCookieValue,
  getLoginFailureTrackerSize,
  isCsrfOriginAllowed,
  isLoginRateLimited,
  recordLoginFailure,
  resetLoginFailureTracker,
  SESSION_COOKIE_NAME,
} from "../src/web/auth.js";
import {
  compareResourcesSmart,
  extractSequenceNum,
} from "../web/src/components/course-hub/resource-sort.js";

describe("StudyOS Hardening & Smart Sorting", () => {
  let handle: DbHandle;
  const authToken = "hardening-test-secret-token";
  const fixedNow = new Date("2027-01-02T12:00:00+07:00");
  const env: WorkerEnv = { MCP_AUTH_TOKEN: authToken, TZ: "Asia/Bangkok" };

  beforeEach(async () => {
    resetLoginFailureTracker();
    handle = createDb({ url: ":memory:" });
    await ensureSchema(handle.client);
    await seedFromFile(handle.db, "seeds/2569-2.json", fixedNow);
  });

  afterEach(() => {
    resetLoginFailureTracker();
    handle.client.close();
  });

  it("forces attachment, octet-stream, and sandbox CSP on active HTML/SVG/XML media while keeping PDF & MP4 inline", async () => {
    await handle.db
      .insert(resources)
      .values([
        {
          id: "xss-html-doc",
          course_code: "261306",
          project_id: null,
          title: "malicious.html",
          kind: "handout",
          url: "https://drive.google.com/file/d/1htmlXssFileId123456789/view",
          mime_type: "text/html",
          drive_file_id: "1htmlXssFileId123456789",
          last_checked_at: "2027-01-02T12:00:00+07:00",
        },
        {
          id: "xss-svg-doc",
          course_code: "261306",
          project_id: null,
          title: "diagram.svg",
          kind: "handout",
          url: "https://drive.google.com/file/d/1svgXssFileId1234567890/view",
          mime_type: "image/svg+xml",
          drive_file_id: "1svgXssFileId1234567890",
          last_checked_at: "2027-01-02T12:00:00+07:00",
        },
        {
          id: "xss-xml-doc",
          course_code: "261306",
          project_id: null,
          title: "feed.xml",
          kind: "handout",
          url: "https://drive.google.com/file/d/1xmlXssFileId1234567890/view",
          mime_type: "application/xml",
          drive_file_id: "1xmlXssFileId1234567890",
          last_checked_at: "2027-01-02T12:00:00+07:00",
        },
        {
          id: "safe-pdf-doc",
          course_code: "261306",
          project_id: null,
          title: "Lecture01.pdf",
          kind: "handout",
          url: "https://drive.google.com/file/d/1safePdfFileId123456789/view",
          mime_type: "application/pdf",
          drive_file_id: "1safePdfFileId123456789",
          last_checked_at: "2027-01-02T12:00:00+07:00",
        },
        {
          id: "safe-mp4-doc",
          course_code: "261306",
          project_id: null,
          title: "EP 01.mp4",
          kind: "handout",
          url: "https://drive.google.com/file/d/1safeMp4FileId123456789/view",
          mime_type: "video/mp4",
          drive_file_id: "1safeMp4FileId123456789",
          last_checked_at: "2027-01-02T12:00:00+07:00",
        },
      ])
      .onConflictDoNothing();

    const share = await upsertCourseShare(
      handle.db,
      "261306",
      { enabled: true, show_resources: true },
      { now: fixedNow },
    );

    const mimeByFileId: Record<string, { type: string; body: string }> = {
      "1htmlXssFileId123456789": {
        type: "text/html; charset=utf-8",
        body: "<html><script>alert(document.cookie)</script></html>",
      },
      "1svgXssFileId1234567890": {
        type: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>',
      },
      "1xmlXssFileId1234567890": {
        type: "application/xml",
        body: "<root/>",
      },
      "1safePdfFileId123456789": {
        type: "application/pdf",
        body: "%PDF-1.4 mock",
      },
      "1safeMp4FileId123456789": {
        type: "video/mp4",
        body: "MOCKMP4DATA",
      },
    };

    const worker = createWorkerHandler({
      dbFactory: () => ({ db: handle.db }),
      nowProvider: () => fixedNow,
      driveCheckDeps: {
        driveClient: {
          async listFolderFiles() {
            return [];
          },
          async streamFileMedia(fileId, rangeHeader) {
            const entry = mimeByFileId[fileId];
            if (!entry) return new Response("Not found", { status: 404 });
            return new Response(entry.body, {
              status: rangeHeader ? 206 : 200,
              headers: {
                "Content-Type": entry.type,
                "Content-Length": String(entry.body.length),
                ...(rangeHeader
                  ? { "Content-Range": `bytes 0-${entry.body.length - 1}/${entry.body.length}` }
                  : {}),
              },
            });
          },
        },
      },
    });

    const ownerHeaders = { Authorization: `Bearer ${authToken}` };
    const tok = encodeURIComponent(share.share_token);

    // 1. Authenticated HTML & SVG & XML must be forced attachment + octet-stream + sandbox CSP
    for (const id of ["xss-html-doc", "xss-svg-doc", "xss-xml-doc"]) {
      const res = await worker.fetch(
        new Request(`https://study-os.workers.dev/api/resources/${id}/media`, {
          headers: ownerHeaders,
        }),
        env,
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("content-disposition")).toContain("attachment");
      expect(res.headers.get("content-type")).toBe("application/octet-stream");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      const csp = res.headers.get("content-security-policy") ?? "";
      expect(csp).toContain("default-src 'none'");
      expect(csp).toContain("script-src 'none'");
      expect(csp).toContain("sandbox");
      expect(csp).toContain("frame-ancestors 'self'");
    }

    // 2. Public share endpoint also enforces attachment + sandbox CSP for HTML & SVG
    const pubSvg = await worker.fetch(
      new Request(
        `https://study-os.workers.dev/api/public/courses/${tok}/resources/xss-svg-doc/media`,
      ),
      env,
    );
    expect(pubSvg.status).toBe(200);
    expect(pubSvg.headers.get("content-disposition")).toContain("attachment");
    expect(pubSvg.headers.get("content-type")).toBe("application/octet-stream");
    expect(pubSvg.headers.get("content-security-policy")).toContain("sandbox");

    // 3. Safe PDF and MP4 remain inline with original Content-Type & script-blocking CSP (without sandbox)
    const pdfRes = await worker.fetch(
      new Request("https://study-os.workers.dev/api/resources/safe-pdf-doc/media", {
        headers: ownerHeaders,
      }),
      env,
    );
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers.get("content-disposition")).toBe("inline");
    expect(pdfRes.headers.get("content-type")).toBe("application/pdf");
    const pdfCsp = pdfRes.headers.get("content-security-policy") ?? "";
    expect(pdfCsp).toContain("default-src 'none'");
    expect(pdfCsp).toContain("script-src 'none'");
    expect(pdfCsp).toContain("frame-ancestors 'self'");
    expect(pdfCsp).not.toContain("sandbox");

    const mp4Res = await worker.fetch(
      new Request("https://study-os.workers.dev/api/resources/safe-mp4-doc/media", {
        headers: { ...ownerHeaders, Range: "bytes=0-10" },
      }),
      env,
    );
    expect(mp4Res.status).toBe(206);
    expect(mp4Res.headers.get("content-disposition")).toBe("inline");
    expect(mp4Res.headers.get("content-type")).toBe("video/mp4");
    expect(mp4Res.headers.get("content-security-policy")).toContain("script-src 'none'");
  });

  it("strictly caps loginFailuresByIp to 500 entries under distributed brute-force within the same 15m window", () => {
    const nowMs = fixedNow.getTime();
    for (let i = 0; i < 650; i++) {
      const req = new Request("https://study-os.workers.dev/api/auth/login", {
        method: "POST",
        headers: { "cf-connecting-ip": `198.51.${Math.floor(i / 256)}.${i % 256}` },
      });
      recordLoginFailure(req, nowMs + i);
      expect(getLoginFailureTrackerSize()).toBeLessThanOrEqual(500);
    }

    expect(getLoginFailureTrackerSize()).toBe(500);

    // Most recent IP is still tracked and hits rate limit after 10 total attempts
    const latestReq = new Request("https://study-os.workers.dev/api/auth/login", {
      method: "POST",
      headers: { "cf-connecting-ip": `198.51.${Math.floor(649 / 256)}.${649 % 256}` },
    });
    for (let attempt = 0; attempt < 9; attempt++) {
      recordLoginFailure(latestReq, nowMs + 700 + attempt);
    }
    expect(isLoginRateLimited(latestReq, nowMs + 750)).toBe(true);
  });

  it("rejects headerless cookie-authenticated writes in isCsrfOriginAllowed while allowing same-origin, X-Requested-With, and Bearer API clients", async () => {
    const url = "https://study-os.workers.dev/api/tasks/261449-a1/toggle";

    // No Origin, Referer, Sec-Fetch-Site, X-Requested-With, or Bearer -> rejected
    expect(isCsrfOriginAllowed(new Request(url, { method: "POST" }))).toBe(false);
    // Sec-Fetch-Site: none or cross-site without Origin/Referer -> rejected
    expect(
      isCsrfOriginAllowed(
        new Request(url, { method: "POST", headers: { "Sec-Fetch-Site": "none" } }),
      ),
    ).toBe(false);
    expect(
      isCsrfOriginAllowed(
        new Request(url, { method: "POST", headers: { "Sec-Fetch-Site": "cross-site" } }),
      ),
    ).toBe(false);

    // Same-origin Origin, Referer, or Sec-Fetch-Site: same-origin -> allowed
    expect(
      isCsrfOriginAllowed(
        new Request(url, { method: "POST", headers: { Origin: "https://study-os.workers.dev" } }),
      ),
    ).toBe(true);
    expect(
      isCsrfOriginAllowed(
        new Request(url, {
          method: "POST",
          headers: { Referer: "https://study-os.workers.dev/tasks" },
        }),
      ),
    ).toBe(true);
    expect(
      isCsrfOriginAllowed(
        new Request(url, { method: "POST", headers: { "Sec-Fetch-Site": "same-origin" } }),
      ),
    ).toBe(true);

    // Custom header or Bearer token -> allowed
    expect(
      isCsrfOriginAllowed(
        new Request(url, { method: "POST", headers: { "X-Requested-With": "XMLHttpRequest" } }),
      ),
    ).toBe(true);
    expect(
      isCsrfOriginAllowed(
        new Request(url, { method: "POST", headers: { Authorization: `Bearer ${authToken}` } }),
      ),
    ).toBe(true);

    // End-to-end Worker verification: cookie POST without Origin/Referer/Sec-Fetch-Site/X-Requested-With -> 403
    const worker = createWorkerHandler({
      dbFactory: () => ({ db: handle.db }),
      nowProvider: () => fixedNow,
    });
    const cookie = `${SESSION_COOKIE_NAME}=${createSignedSessionCookieValue(
      authToken,
      { ownerId: "owner", role: "owner", loginProvider: "token" },
      fixedNow,
    )}`;

    const blockedRes = await worker.fetch(
      new Request(url, {
        method: "POST",
        headers: { Cookie: cookie, "Content-Type": "application/json" },
        body: "{}",
      }),
      env,
    );
    expect(blockedRes.status).toBe(403);

    // Non-browser Bearer API client without Origin still succeeds (200)
    const bearerRes = await worker.fetch(
      new Request(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${authToken}`,
          "Content-Type": "application/json",
        },
        body: "{}",
      }),
      env,
    );
    expect(bearerRes.status).toBe(200);
  });

  it("extracts EP, leading numbers, and Thai/English academic prefixes cleanly and sorts edge cases accurately", () => {
    expect(extractSequenceNum("สรุปเนื้อหาEP3.mp4")).toBe(3);
    expect(extractSequenceNum("EP 2")).toBe(2);
    expect(extractSequenceNum("EP 10")).toBe(10);
    expect(extractSequenceNum("บทที่ 1")).toBe(1);
    expect(extractSequenceNum("บทที่ 10")).toBe(10);
    expect(extractSequenceNum("Lecture 2")).toBe(2);
    expect(extractSequenceNum("Lecture 10")).toBe(10);
    expect(extractSequenceNum("Lab 4")).toBe(4);
    expect(extractSequenceNum("Week 12")).toBe(12);
    expect(extractSequenceNum("261306-ho10.pdf")).toBe(10);

    // Priority: EP > Leading Number > Named
    expect(extractSequenceNum("EP 05 — บทที่ 2.mp4")).toBe(5);
    expect(extractSequenceNum("03_Lecture 9.pdf")).toBe(3);

    // Reject false positives inside English words
    expect(extractSequenceNum("step2.pdf")).toBeNull();
    expect(extractSequenceNum("prep1.md")).toBeNull();
    expect(extractSequenceNum("matlab3.pdf")).toBeNull();
    expect(extractSequenceNum("photo2.png")).toBeNull();

    // End-to-end sort order verification
    const epItems = [
      { title: "EP 10" },
      { title: "สรุปเนื้อหาEP3.mp4" },
      { title: "EP 2" },
    ];
    expect(epItems.sort(compareResourcesSmart).map((x) => x.title)).toEqual([
      "EP 2",
      "สรุปเนื้อหาEP3.mp4",
      "EP 10",
    ]);

    const chapterItems = [
      { title: "บทที่ 10" },
      { title: "บทที่ 2" },
      { title: "บทที่ 1" },
    ];
    expect(chapterItems.sort(compareResourcesSmart).map((x) => x.title)).toEqual([
      "บทที่ 1",
      "บทที่ 2",
      "บทที่ 10",
    ]);

    const lectureItems = [
      { title: "Lecture 10" },
      { title: "Lecture 2" },
      { title: "Lecture 1" },
    ];
    expect(lectureItems.sort(compareResourcesSmart).map((x) => x.title)).toEqual([
      "Lecture 1",
      "Lecture 2",
      "Lecture 10",
    ]);
  });
});
