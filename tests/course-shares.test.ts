import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDb, ensureSchema, type DbHandle } from "../src/db/client.js";
import { resources, tasks } from "../src/db/schema.js";
import { seedFromFile } from "../src/db/seed.js";
import { createHttpMcpServer } from "../src/mcp/http.js";
import { createWorkerHandler, type WorkerEnv } from "../src/mcp/worker.js";
import { upsertCourseShare } from "../src/core/course-shares.js";

describe("StudyOS Public Course Sharing (/api/courses/:code/share & /api/public/courses/:token)", () => {
  let handle: DbHandle;
  let server: Server;
  let baseUrl: string;

  const authToken = "course-share-test-secret";
  const fixedNow = new Date("2026-12-29T18:00:00+07:00");

  beforeEach(async () => {
    handle = createDb({ url: ":memory:" });
    await ensureSchema(handle.client);
    await seedFromFile(handle.db, "seeds/2569-2.json", fixedNow);

    // Ensure 261306 has a private reminder + private mine_note to verify privacy filtering
    await handle.db
      .insert(tasks)
      .values({
        id: "rem-261306-private-test",
        course_code: "261306",
        project_id: null,
        title: "เตือนส่วนตัว ห้ามหลุดไปหน้าสาธารณะ",
        type: "reminder",
        due_at: "2027-01-10T18:00:00+07:00",
        weight_pct: null,
        status: "todo",
        priority: "medium",
        notes: "private reminder",
        updated_at: "2026-12-29T18:00:00+07:00",
      })
      .onConflictDoNothing();

    await handle.db
      .insert(resources)
      .values({
        id: "res-261306-local-mine-note",
        course_code: "261306",
        project_id: null,
        title: "MINE Book Private Local Path",
        kind: "mine_note",
        url: "C:\\Users\\secret\\private-notes.md",
        last_checked_at: "2026-12-29T18:00:00+07:00",
      })
      .onConflictDoNothing();

    server = createHttpMcpServer({
      db: handle.db,
      authToken,
      nowProvider: () => fixedNow,
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    handle.client.close();
  });

  async function loginAndGetCookie(): Promise<string> {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: baseUrl },
      body: JSON.stringify({ token: authToken }),
    });
    expect(res.status).toBe(200);
    const setCookie = res.headers.get("set-cookie") ?? "";
    return setCookie.split(";")[0] ?? "";
  }

  it("blocks unauthenticated share mutation (401) and returns 404 for unknown share tokens", async () => {
    const unauthMutate = await fetch(`${baseUrl}/api/courses/261306/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: true }),
    });
    expect(unauthMutate.status).toBe(401);

    const unknownPublic = await fetch(
      `${baseUrl}/api/public/courses/cs_does_not_exist`,
    );
    expect(unknownPublic.status).toBe(404);
  });

  it("enables public read-only sharing for 261306 without login and filters out private mine_note, instructor_email, mine_book_path, and reminders", async () => {
    const cookie = await loginAndGetCookie();

    // Enable sharing with custom note
    const shareRes = await fetch(`${baseUrl}/api/courses/261306/share`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: baseUrl,
        Cookie: cookie,
      },
      body: JSON.stringify({
        enabled: true,
        show_resources: true,
        show_sessions: true,
        show_tasks: true,
        custom_note: "รวมเอกสารและตารางเรียน 261306 สำหรับเพื่อนร่วมคลาส",
      }),
    });
    expect(shareRes.status).toBe(200);
    const shareJson = (await shareRes.json()) as {
      share: {
        course_code: string;
        share_token: string;
        enabled: boolean;
        custom_note: string | null;
      };
    };
    expect(shareJson.share.course_code).toBe("261306");
    expect(shareJson.share.enabled).toBe(true);
    expect(shareJson.share.share_token).toMatch(/^cs_[A-Za-z0-9_-]{16,}$/);
    expect(shareJson.share.custom_note).toContain("261306");

    // Verify GET /api/courses includes course_shares
    const coursesRes = await fetch(`${baseUrl}/api/courses`, {
      headers: { Cookie: cookie },
    });
    expect(coursesRes.status).toBe(200);
    const coursesJson = (await coursesRes.json()) as {
      course_shares: Array<{ course_code: string; share_token: string; enabled: boolean }>;
    };
    expect(
      coursesJson.course_shares.some(
        (s) =>
          s.course_code === "261306" &&
          s.share_token === shareJson.share.share_token &&
          s.enabled,
      ),
    ).toBe(true);

    // Fetch public endpoint WITHOUT any cookies or Authorization header
    const publicRes = await fetch(
      `${baseUrl}/api/public/courses/${encodeURIComponent(shareJson.share.share_token)}`,
    );
    expect(publicRes.status).toBe(200);
    const publicJson = (await publicRes.json()) as {
      workspace_name: string;
      course: Record<string, unknown>;
      share: { custom_note: string | null };
      resources: Array<{ id: string; kind: string }>;
      sessions: Array<{ id: string; course_code: string }>;
      tasks: Array<{ id: string; type: string }>;
    };

    expect(publicJson.workspace_name).toBe("261306 Shared Workspace");
    expect(publicJson.course.code).toBe("261306");
    expect(publicJson.share.custom_note).toContain("เพื่อนร่วมคลาส");
    expect(publicJson.resources.length).toBeGreaterThan(0);
    expect(publicJson.sessions.length).toBeGreaterThan(0);

    // Strict privacy checks
    expect(publicJson.course).not.toHaveProperty("mine_book_path");
    expect(publicJson.course).not.toHaveProperty("instructor_email");
    expect(publicJson.resources.some((r) => r.kind === "mine_note")).toBe(false);
    expect(
      publicJson.resources.some((r) => r.id === "res-261306-local-mine-note"),
    ).toBe(false);
    expect(publicJson.tasks.some((t) => t.type === "reminder")).toBe(false);
    expect(
      publicJson.tasks.some((t) => t.id === "rem-261306-private-test"),
    ).toBe(false);
  });

  it("respects section visibility toggles, disabling, and token regeneration", async () => {
    const cookie = await loginAndGetCookie();

    // 1. Enable with sessions & tasks hidden
    const firstRes = await fetch(`${baseUrl}/api/courses/261306/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: baseUrl, Cookie: cookie },
      body: JSON.stringify({
        enabled: true,
        show_resources: true,
        show_sessions: false,
        show_tasks: false,
      }),
    });
    const firstToken = (
      (await firstRes.json()) as { share: { share_token: string } }
    ).share.share_token;

    const pub1 = await fetch(`${baseUrl}/api/public/courses/${firstToken}`);
    expect(pub1.status).toBe(200);
    const body1 = (await pub1.json()) as {
      resources: unknown[];
      sessions: unknown[];
      tasks: unknown[];
    };
    expect(body1.resources.length).toBeGreaterThan(0);
    expect(body1.sessions).toHaveLength(0);
    expect(body1.tasks).toHaveLength(0);

    // 2. Disable sharing -> public route immediately 404s
    const disableRes = await fetch(`${baseUrl}/api/courses/261306/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: baseUrl, Cookie: cookie },
      body: JSON.stringify({ enabled: false }),
    });
    expect(disableRes.status).toBe(200);

    const pubDisabled = await fetch(
      `${baseUrl}/api/public/courses/${firstToken}`,
    );
    expect(pubDisabled.status).toBe(404);

    // 3. Re-enable with regenerated token -> old token 404s, new token 200s
    const regenRes = await fetch(`${baseUrl}/api/courses/261306/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: baseUrl, Cookie: cookie },
      body: JSON.stringify({ enabled: true, regenerate_token: true }),
    });
    expect(regenRes.status).toBe(200);
    const secondToken = (
      (await regenRes.json()) as { share: { share_token: string } }
    ).share.share_token;
    expect(secondToken).not.toBe(firstToken);

    expect(
      (await fetch(`${baseUrl}/api/public/courses/${firstToken}`)).status,
    ).toBe(404);
    expect(
      (await fetch(`${baseUrl}/api/public/courses/${secondToken}`)).status,
    ).toBe(200);
  });

  it("streams shared course videos, A4 PDFs, and Markdown via share-scoped public endpoints while strictly blocking other courses, private mine_note, and disabled shares", async () => {
    // Seed a video, PDF, and Markdown resource inside 261306 + a separate video inside 206162
    await handle.db
      .insert(resources)
      .values([
        {
          id: "pub-261306-vid-1",
          course_code: "261306",
          project_id: null,
          title: "คลิป 01 — ปูพื้นฐาน.mp4",
          kind: "handout",
          url: "https://drive.google.com/file/d/1pubVidFileId123456789/view",
          mime_type: "video/mp4",
          drive_file_id: "1pubVidFileId123456789",
          last_checked_at: "2026-12-29T18:00:00+07:00",
        },
        {
          id: "pub-261306-pdf-1",
          course_code: "261306",
          project_id: null,
          title: "261306-ho00.pdf",
          kind: "handout",
          url: "https://drive.google.com/file/d/1pubPdfFileId123456789/view",
          mime_type: "application/pdf",
          drive_file_id: "1pubPdfFileId123456789",
          last_checked_at: "2026-12-29T18:00:00+07:00",
        },
        {
          id: "pub-261306-md-1",
          course_code: "261306",
          project_id: null,
          title: "01_checklist.md",
          kind: "handout",
          url: "https://drive.google.com/file/d/1pubMdFileId123456789/view",
          mime_type: "text/markdown",
          drive_file_id: "1pubMdFileId123456789",
          last_checked_at: "2026-12-29T18:00:00+07:00",
        },
        {
          id: "other-206162-vid-secret",
          course_code: "206162",
          project_id: null,
          title: "206162-private-video.mp4",
          kind: "handout",
          url: "https://drive.google.com/file/d/1otherCourseVidId12345/view",
          mime_type: "video/mp4",
          drive_file_id: "1otherCourseVidId12345",
          last_checked_at: "2026-12-29T18:00:00+07:00",
        },
      ])
      .onConflictDoNothing();

    const share = await upsertCourseShare(
      handle.db,
      "261306",
      { enabled: true, show_resources: true },
      { now: fixedNow },
    );

    const env: WorkerEnv = { MCP_AUTH_TOKEN: authToken, TZ: "Asia/Bangkok" };
    const worker = createWorkerHandler({
      dbFactory: () => ({ db: handle.db }),
      nowProvider: () => fixedNow,
      driveCheckDeps: {
        driveClient: {
          async listFolderFiles() {
            return [];
          },
          async readFileText() {
            return {
              text: "# 261306 Checklist\n- [ ] อ่าน HO 00",
              truncated: false,
              byteLength: 38,
            };
          },
          async streamFileMedia(_fileId, rangeHeader) {
            return new Response("SHAREDVID", {
              status: rangeHeader ? 206 : 200,
              headers: {
                "Content-Type": "video/mp4",
                "Content-Length": "9",
                ...(rangeHeader ? { "Content-Range": "bytes 0-8/9" } : {}),
              },
            });
          },
        },
      },
    });

    const tok = encodeURIComponent(share.share_token);

    // 1. Public video preview returns share-scoped media_url without auth
    const vidPrev = await worker.fetch(
      new Request(
        `https://study-os.workers.dev/api/public/courses/${tok}/resources/pub-261306-vid-1/preview`,
      ),
      env,
    );
    expect(vidPrev.status).toBe(200);
    expect(await vidPrev.json()).toMatchObject({
      mode: "video",
      media_url: `/api/public/courses/${tok}/resources/pub-261306-vid-1/media`,
    });

    // 2. Public video Range stream returns 206 Partial Content without auth
    const vidRange = await worker.fetch(
      new Request(
        `https://study-os.workers.dev/api/public/courses/${tok}/resources/pub-261306-vid-1/media`,
        { headers: { Range: "bytes=0-8" } },
      ),
      env,
    );
    expect(vidRange.status).toBe(206);
    expect(vidRange.headers.get("content-type")).toBe("video/mp4");
    expect(vidRange.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(await vidRange.text()).toBe("SHAREDVID");

    // 3. Public PDF & Markdown previews work without auth
    const pdfPrev = await worker.fetch(
      new Request(
        `https://study-os.workers.dev/api/public/courses/${tok}/resources/pub-261306-pdf-1/preview`,
      ),
      env,
    );
    expect(pdfPrev.status).toBe(200);
    expect(await pdfPrev.json()).toMatchObject({
      mode: "pdf",
      media_url: `/api/public/courses/${tok}/resources/pub-261306-pdf-1/media`,
    });

    const mdPrev = await worker.fetch(
      new Request(
        `https://study-os.workers.dev/api/public/courses/${tok}/resources/pub-261306-md-1/preview`,
      ),
      env,
    );
    expect(mdPrev.status).toBe(200);
    expect(await mdPrev.json()).toMatchObject({
      mode: "markdown",
      content: "# 261306 Checklist\n- [ ] อ่าน HO 00",
    });

    // 4. Cross-course resource is strictly blocked (404)
    const crossCourse = await worker.fetch(
      new Request(
        `https://study-os.workers.dev/api/public/courses/${tok}/resources/other-206162-vid-secret/media`,
      ),
      env,
    );
    expect(crossCourse.status).toBe(404);

    // 5. Private mine_note inside the same course is strictly blocked (404)
    const privateNote = await worker.fetch(
      new Request(
        `https://study-os.workers.dev/api/public/courses/${tok}/resources/res-261306-local-mine-note/preview`,
      ),
      env,
    );
    expect(privateNote.status).toBe(404);

    // 6. Turning off show_resources immediately revokes media streaming (404)
    await upsertCourseShare(
      handle.db,
      "261306",
      { enabled: true, show_resources: false },
      { now: fixedNow },
    );
    const hiddenRes = await worker.fetch(
      new Request(
        `https://study-os.workers.dev/api/public/courses/${tok}/resources/pub-261306-vid-1/media`,
      ),
      env,
    );
    expect(hiddenRes.status).toBe(404);
  });
});
