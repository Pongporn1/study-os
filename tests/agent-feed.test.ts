import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDb, ensureSchema, type DbHandle } from "../src/db/client.js";
import { seedFromFile } from "../src/db/seed.js";
import { proposeIngest } from "../src/ingest/apply.js";
import { runNotifications, sendCustomNotification } from "../src/notify/runner.js";
import { checkDriveUpdates } from "../src/sync/google-drive.js";
import { createHttpMcpServer } from "../src/mcp/http.js";
import type { AgentFeedItemDto } from "../src/core/agent-feed.js";

describe("StudyOS Gemini Agent Feed API & Real Source Integration", () => {
  let handle: DbHandle;
  let server: Server;
  let baseUrl: string;
  const authToken = "agent-feed-secret-token";
  const fixedNow = new Date("2026-12-29T07:30:00+07:00");

  beforeEach(async () => {
    handle = createDb({ url: ":memory:" });
    await ensureSchema(handle.client);
    await seedFromFile(handle.db, "seeds/2569-2.json", fixedNow);

    server = createHttpMcpServer({
      db: handle.db,
      authToken,
      nowProvider: () => fixedNow,
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
    handle.client.close();
  });

  async function loginCookie(): Promise<string> {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: baseUrl },
      body: JSON.stringify({ token: authToken }),
    });
    expect(res.status).toBe(200);
    return (res.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
  }

  it("populates agent_feed_items from MCP send_notification, Cron run_notifications, Drive watch, and propose_ingest", async () => {
    // 1. MCP send_notification with explicit file citations
    await sendCustomNotification(
      handle.db,
      {
        title: "โบเตือนทวน 261449",
        message: "อย่าลืมทวน Stub vs Mock ก่อนสอบวันที่ 2027-01-25\nเนื้อหา S01-S16",
        channel: "all",
        dry_run: false,
        references: [
          {
            title: "261449 Syllabus 2/2569 PDF",
            url: "https://drive.google.com/file/d/1FYvEIKl_VAVl5N90kzrmMRoXJwB6A8vQ/view",
            kind: "syllabus",
            note: "อ้างอิงหน้า 3 · ตารางสอบ",
          },
        ],
      },
      { now: new Date("2026-12-29T07:31:00+07:00"), env: {} },
    );

    // 2. Cron run_notifications (morning)
    await runNotifications(
      handle.db,
      { mode: "morning", dry_run: false },
      { now: new Date("2026-12-29T07:30:00+07:00"), env: {} },
    );

    // 3. Drive watch new file
    await checkDriveUpdates(
      handle.db,
      { dry_run: false },
      {
        now: new Date("2026-12-29T07:32:00+07:00"),
        env: {},
        driveClient: {
          listFolderFiles: async () => [
            {
              id: "drv_file_999",
              name: "Lecture15-Annotated.pdf",
              mimeType: "application/pdf",
              modifiedTime: "2026-12-29T07:30:00+07:00",
              webViewLink: "https://drive.google.com/file/d/drv_file_999/view",
            },
          ],
        },
      },
    );

    // 4. propose_ingest
    await proposeIngest(
      handle.db,
      {
        source_kind: "text",
        source_ref: "syllabus-update.txt",
        course_code: "261449",
        payload: {
          tasks: [
            {
              id: "261449-new-lab",
              course_code: "261449",
              title: "Lab 4 Integration",
              type: "assignment",
              status: "todo",
            },
          ],
        },
      },
      { now: new Date("2026-12-29T07:33:00+07:00") },
    );

    const cookie = await loginCookie();

    // GET /api/agent-feed?limit=20
    const listRes = await fetch(`${baseUrl}/api/agent-feed?limit=20`, {
      headers: { Cookie: cookie },
    });
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as {
      items: AgentFeedItemDto[];
      unreadCount: number;
      total: number;
    };

    expect(listJson.total).toBe(4);
    expect(listJson.unreadCount).toBe(4);
    // Newest first
    expect(listJson.items.map((i) => i.source)).toEqual([
      "proposal",
      "drive",
      "mcp",
      "cron",
    ]);

    const mcpItem = listJson.items.find((i) => i.source === "mcp")!;
    expect(mcpItem.title).toBe("โบเตือนทวน 261449");
    expect(mcpItem.full_body).toContain("เนื้อหา S01-S16");
    expect(mcpItem.jump_date).toBe("2027-01-25");
    expect(mcpItem.course_code).toBe("261449");
    expect(mcpItem.read).toBe(false);
    expect(mcpItem.starred).toBe(false);
    expect(mcpItem.archived).toBe(false);
    expect(mcpItem.meta?.references).toEqual([
      {
        title: "261449 Syllabus 2/2569 PDF",
        url: "https://drive.google.com/file/d/1FYvEIKl_VAVl5N90kzrmMRoXJwB6A8vQ/view",
        kind: "syllabus",
        note: "อ้างอิงหน้า 3 · ตารางสอบ",
      },
    ]);

    const driveItem = listJson.items.find((i) => i.source === "drive")!;
    expect(driveItem.target_tab).toBe("courses");
    expect(driveItem.meta?.web_view_link).toBe(
      "https://drive.google.com/file/d/drv_file_999/view",
    );

    // Filter by source
    const mcpOnlyRes = await fetch(`${baseUrl}/api/agent-feed?source=mcp`, {
      headers: { Cookie: cookie },
    });
    expect(mcpOnlyRes.status).toBe(200);
    const mcpOnly = (await mcpOnlyRes.json()) as { items: AgentFeedItemDto[] };
    expect(mcpOnly.items).toHaveLength(1);
    expect(mcpOnly.items[0]?.id).toBe(mcpItem.id);
  });

  it("supports PATCH /api/agent-feed/:id (read/unread, starred, archived), CSRF protection, and POST /api/agent-feed/mark-all-read", async () => {
    const cookie = await loginCookie();

    await sendCustomNotification(
      handle.db,
      { title: "Alert 1", message: "Body 1", channel: "agent", dry_run: false },
      { now: new Date("2026-12-29T08:00:00+07:00"), env: {} },
    );
    await sendCustomNotification(
      handle.db,
      { title: "Alert 2", message: "Body 2", channel: "agent", dry_run: false },
      { now: new Date("2026-12-29T08:05:00+07:00"), env: {} },
    );

    const list1 = (await (
      await fetch(`${baseUrl}/api/agent-feed`, { headers: { Cookie: cookie } })
    ).json()) as { items: AgentFeedItemDto[]; unreadCount: number };
    expect(list1.items).toHaveLength(2);
    expect(list1.unreadCount).toBe(2);

    const firstId = list1.items[0]!.id;
    const secondId = list1.items[1]!.id;

    // Cross-origin CSRF PATCH must be rejected with 403
    const csrfRes = await fetch(`${baseUrl}/api/agent-feed/${firstId}`, {
      method: "PATCH",
      headers: {
        Cookie: cookie,
        Origin: "https://evil.example",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ read: true }),
    });
    expect(csrfRes.status).toBe(403);

    // PATCH mark read + star
    const patch1Res = await fetch(`${baseUrl}/api/agent-feed/${firstId}`, {
      method: "PATCH",
      headers: {
        Cookie: cookie,
        Origin: baseUrl,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ read: true, starred: true }),
    });
    expect(patch1Res.status).toBe(200);
    const patch1 = (await patch1Res.json()) as {
      item: AgentFeedItemDto;
      unreadCount: number;
    };
    expect(patch1.item.read).toBe(true);
    expect(patch1.item.read_at).toBeTruthy();
    expect(patch1.item.starred).toBe(true);
    expect(patch1.unreadCount).toBe(1);

    // PATCH mark unread again
    const patch2Res = await fetch(`${baseUrl}/api/agent-feed/${firstId}`, {
      method: "PATCH",
      headers: {
        Cookie: cookie,
        Origin: baseUrl,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ read: false }),
    });
    expect(patch2Res.status).toBe(200);
    const patch2 = (await patch2Res.json()) as {
      item: AgentFeedItemDto;
      unreadCount: number;
    };
    expect(patch2.item.read).toBe(false);
    expect(patch2.item.read_at).toBeNull();
    expect(patch2.unreadCount).toBe(2);

    // POST /api/agent-feed/mark-all-read
    const markAllRes = await fetch(`${baseUrl}/api/agent-feed/mark-all-read`, {
      method: "POST",
      headers: {
        Cookie: cookie,
        Origin: baseUrl,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    expect(markAllRes.status).toBe(200);
    const markAll = (await markAllRes.json()) as {
      marked_count: number;
      unreadCount: number;
    };
    expect(markAll.marked_count).toBe(2);
    expect(markAll.unreadCount).toBe(0);

    // PATCH archive removes item from active feed
    const archRes = await fetch(`${baseUrl}/api/agent-feed/${secondId}`, {
      method: "PATCH",
      headers: {
        Cookie: cookie,
        Origin: baseUrl,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ archived: true }),
    });
    expect(archRes.status).toBe(200);

    const list2 = (await (
      await fetch(`${baseUrl}/api/agent-feed`, { headers: { Cookie: cookie } })
    ).json()) as { items: AgentFeedItemDto[]; unreadCount: number };
    expect(list2.items).toHaveLength(1);
    expect(list2.items[0]?.id).toBe(firstId);
    expect(list2.unreadCount).toBe(0);

    // 404 on missing id
    const missingRes = await fetch(`${baseUrl}/api/agent-feed/nonexistent-id`, {
      method: "PATCH",
      headers: {
        Cookie: cookie,
        Origin: baseUrl,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ read: true }),
    });
    expect(missingRes.status).toBe(404);
  });
});
