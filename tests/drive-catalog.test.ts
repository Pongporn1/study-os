import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDb, ensureSchema, type DbHandle } from "../src/db/client.js";
import { seedFromFile } from "../src/db/seed.js";
import { manageResources } from "../src/core/resources.js";
import { listAgentFeed } from "../src/core/agent-feed.js";
import { createWorkerHandler, type WorkerEnv } from "../src/mcp/worker.js";
import {
  createSignedSessionCookieValue,
  SESSION_COOKIE_NAME,
} from "../src/web/auth.js";

describe("StudyOS — Gemini MCP Course Google Drive Organizer", () => {
  let handle: DbHandle;
  const fixedNow = new Date("2026-12-29T19:45:00+07:00");

  beforeEach(async () => {
    handle = createDb({ url: ":memory:" });
    await ensureSchema(handle.client);
    await seedFromFile(handle.db, "seeds/2569-2.json", fixedNow);
  });

  afterEach(() => {
    handle.client.close();
  });

  it("bulk-organizes Google Drive files by course idempotently, categorizes, summarizes, prunes stale Drive files, and posts to Gemini Feed", async () => {
    const first = await manageResources(
      handle.db,
      {
        action: "bulk_organize",
        course_code: "261306",
        organized_by: "gemini_mcp",
        files: [
          {
            drive_file_id: "drv-ho01",
            title: "261306-ho01.pdf",
            url: "https://drive.google.com/file/d/drv-ho01/view",
            category: "handout",
            subfolder: "Part 1 อ.เอ็ม",
            summary: "ความน่าจะเป็นเบื้องต้นและกฏของเบย์ส",
            tags: ["Midterm", "Week 1"],
            mime_type: "application/pdf",
            file_size: 482000,
            modified_at: "2026-11-18T08:00:00Z",
          },
          {
            drive_file_id: "drv-vid01",
            title: "Lecture 02 Recording.mp4",
            url: "https://drive.google.com/file/d/drv-vid01/view",
            mime_type: "video/mp4",
            file_size: 120_000_000,
          },
        ],
      },
      { now: fixedNow },
    );

    expect(first.action).toBe("bulk_organized");
    if (first.action !== "bulk_organized") return;
    expect(first.created).toBe(2);
    expect(first.updated).toBe(0);
    expect(first.categories.recording).toBe(1);

    // Repeat with replace_drive_catalog=true dropping drv-vid01 — manual links stay intact!
    const second = await manageResources(
      handle.db,
      {
        action: "bulk_organize",
        course_code: "261306",
        replace_drive_catalog: true,
        notify_feed: false,
        files: [
          {
            drive_file_id: "drv-ho01",
            title: "261306-ho01.pdf",
            url: "https://drive.google.com/file/d/drv-ho01/view",
            summary: "อัปเดตสรุปบทที่ 1",
            tags: ["Midterm"],
          },
        ],
      },
      { now: fixedNow },
    );

    expect(second.action).toBe("bulk_organized");
    if (second.action !== "bulk_organized") return;
    expect(second.created).toBe(0);
    expect(second.updated).toBe(1);
    expect(second.removed).toBe(1);

    const feed = await listAgentFeed(handle.db, { limit: 10 });
    expect(feed.items.some((i) => i.title.includes("261306"))).toBe(true);
  });

  it("serves GET /api/resources/:id/preview with live Drive Markdown, PDF embed, folder listing, and tenant isolation", async () => {
    await manageResources(
      handle.db,
      {
        action: "bulk_organize",
        course_code: "206162",
        notify_feed: false,
        files: [
          {
            id: "md-guide-1",
            drive_file_id: "1jsfYlVAK7VS1G0xFBwq63SWAM-oynee7",
            title: "01_checklist.md",
            url: "https://drive.google.com/file/d/1jsfYlVAK7VS1G0xFBwq63SWAM-oynee7/view",
            category: "exam_prep",
            mime_type: "text/markdown",
          },
          {
            id: "pdf-sheet-1",
            drive_file_id: "1gqHyG1IGkV2U5jwJZRkCu34S2kQtrDrN",
            title: "chapter1.pdf",
            url: "https://drive.google.com/file/d/1gqHyG1IGkV2U5jwJZRkCu34S2kQtrDrN/view",
            category: "handout",
            mime_type: "application/pdf",
          },
          {
            id: "docx-hw-1",
            drive_file_id: "1docxTestFileId1234567890",
            title: "homework1.docx",
            url: "https://drive.google.com/file/d/1docxTestFileId1234567890/view",
            category: "homework",
            mime_type:
              "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          },
          {
            id: "vid-ep-1",
            drive_file_id: null,
            title: "วิดีโอ 01.mp4",
            url: "https://drive.google.com/file/d/13GO13SP_I3wrvwFFTVwEHDgpKTtqH6zI/view",
            category: "exam_prep",
            mime_type: "video/mp4",
          },
          {
            id: "folder-prep-1",
            drive_file_id: "1rvDHUaTAE7of60BqM9ovsyECgBgF6rfc",
            title: "Exam Prep Folder",
            kind: "drive_folder",
            url: "https://drive.google.com/drive/folders/1rvDHUaTAE7of60BqM9ovsyECgBgF6rfc",
            category: "exam_prep",
            mime_type: "application/vnd.google-apps.folder",
          },
        ],
      },
      { now: fixedNow },
    );

    const authToken = "preview-test-token";
    const env: WorkerEnv = { MCP_AUTH_TOKEN: authToken, TZ: "Asia/Bangkok" };
    const worker = createWorkerHandler({
      dbFactory: () => ({ db: handle.db }),
      nowProvider: () => fixedNow,
      driveCheckDeps: {
        driveClient: {
          async listFolderFiles() {
            return [
              {
                id: "1jsfYlVAK7VS1G0xFBwq63SWAM-oynee7",
                name: "01_checklist.md",
                mimeType: "text/markdown",
                modifiedTime: "2026-12-31T16:00:00Z",
                webViewLink:
                  "https://drive.google.com/file/d/1jsfYlVAK7VS1G0xFBwq63SWAM-oynee7/view",
                size: 1200,
              },
            ];
          },
          async readFileText() {
            return {
              text: "# โฟลเดอร์ 1\n- [ ] ดูวิดีโอ 1–5",
              truncated: false,
              byteLength: 42,
            };
          },
          async streamFileMedia(_fileId, rangeHeader) {
            return new Response("MOCKVIDEO", {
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

    const ownerHeaders = { Authorization: `Bearer ${authToken}` };

    const mdRes = await worker.fetch(
      new Request("https://study-os.workers.dev/api/resources/md-guide-1/preview", {
        headers: ownerHeaders,
      }),
      env,
    );
    expect(mdRes.status).toBe(200);
    expect(await mdRes.json()).toMatchObject({
      mode: "markdown",
      content: "# โฟลเดอร์ 1\n- [ ] ดูวิดีโอ 1–5",
    });

    const pdfRes = await worker.fetch(
      new Request("https://study-os.workers.dev/api/resources/pdf-sheet-1/preview", {
        headers: ownerHeaders,
      }),
      env,
    );
    expect(pdfRes.status).toBe(200);
    expect(await pdfRes.json()).toMatchObject({
      mode: "pdf",
      media_url: "/api/resources/pdf-sheet-1/media",
      embed_url:
        "https://drive.google.com/file/d/1gqHyG1IGkV2U5jwJZRkCu34S2kQtrDrN/preview",
    });

    const docxRes = await worker.fetch(
      new Request("https://study-os.workers.dev/api/resources/docx-hw-1/preview", {
        headers: ownerHeaders,
      }),
      env,
    );
    expect(docxRes.status).toBe(200);
    expect(await docxRes.json()).toMatchObject({
      mode: "docx",
      media_url: "/api/resources/docx-hw-1/media",
      embed_url:
        "https://drive.google.com/file/d/1docxTestFileId1234567890/preview",
    });

    const downloadRes = await worker.fetch(
      new Request(
        "https://study-os.workers.dev/api/resources/pdf-sheet-1/media?download=1",
        { headers: ownerHeaders },
      ),
      env,
    );
    expect(downloadRes.status).toBe(200);
    expect(downloadRes.headers.get("content-disposition")).toContain("attachment");
    expect(downloadRes.headers.get("content-disposition")).toContain(
      "chapter1.pdf",
    );

    const vidPreviewRes = await worker.fetch(
      new Request("https://study-os.workers.dev/api/resources/vid-ep-1/preview", {
        headers: ownerHeaders,
      }),
      env,
    );
    expect(vidPreviewRes.status).toBe(200);
    expect(await vidPreviewRes.json()).toMatchObject({
      mode: "video",
      media_url: "/api/resources/vid-ep-1/media",
    });

    const vidStreamRes = await worker.fetch(
      new Request("https://study-os.workers.dev/api/resources/vid-ep-1/media", {
        headers: { ...ownerHeaders, Range: "bytes=0-8" },
      }),
      env,
    );
    expect(vidStreamRes.status).toBe(206);
    expect(vidStreamRes.headers.get("content-type")).toBe("video/mp4");
    expect(vidStreamRes.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(await vidStreamRes.text()).toBe("MOCKVIDEO");

    const folderRes = await worker.fetch(
      new Request("https://study-os.workers.dev/api/resources/folder-prep-1/preview", {
        headers: ownerHeaders,
      }),
      env,
    );
    expect(folderRes.status).toBe(200);
    expect(await folderRes.json()).toMatchObject({
      mode: "folder",
      items: [{ name: "01_checklist.md" }],
    });

    // Non-owner user gets 404 on owner's resource
    const userCookie = `${SESSION_COOKIE_NAME}=${createSignedSessionCookieValue(
      authToken,
      { ownerId: "usr_other1234567890", role: "user", email: "u@example.com" },
      fixedNow,
    )}`;
    const crossRes = await worker.fetch(
      new Request("https://study-os.workers.dev/api/resources/md-guide-1/preview", {
        headers: { Cookie: userCookie },
      }),
      env,
    );
    expect(crossRes.status).toBe(404);

    const crossMediaRes = await worker.fetch(
      new Request("https://study-os.workers.dev/api/resources/vid-ep-1/media", {
        headers: { Cookie: userCookie },
      }),
      env,
    );
    expect(crossMediaRes.status).toBe(403);
  });
});
