import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDb, ensureSchema, type DbHandle } from "../src/db/client.js";
import { seedFromFile } from "../src/db/seed.js";
import { manageResources } from "../src/core/resources.js";
import { listAgentFeed } from "../src/core/agent-feed.js";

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
});
