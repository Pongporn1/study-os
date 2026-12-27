import { eq } from "drizzle-orm";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDb, ensureSchema, type DbHandle } from "../src/db/client.js";
import {
  driveWatchedFolders,
  notificationLogs,
  resources,
} from "../src/db/schema.js";
import { seedFromFile } from "../src/db/seed.js";
import {
  checkDriveUpdates,
  GoogleDriveFetchClient,
  type DriveApiClient,
  type DriveFileEntry,
} from "../src/sync/google-drive.js";
import { createHttpMcpServer } from "../src/mcp/http.js";

describe("StudyOS Phase 3 — Google Drive Watcher & 11 MCP Tools", () => {
  let handle: DbHandle;
  const fixedNow = new Date("2026-12-27T21:30:00+07:00");
  const dualChannelEnv: Record<string, string | undefined> = {
    TELEGRAM_BOT_TOKEN: "123456:mock-telegram-token",
    TELEGRAM_CHAT_ID: "987654321",
    DISCORD_WEBHOOK_URL: "https://discord.com/api/webhooks/111/mock-token",
  };

  const mockNewFile: DriveFileEntry = {
    id: "file-ho11-abc",
    name: "261306-ho11.pdf",
    mimeType: "application/pdf",
    modifiedTime: "2026-12-27T14:00:00Z",
    webViewLink: "https://drive.google.com/file/d/file-ho11-abc/view",
  };

  beforeEach(async () => {
    handle = createDb({ url: ":memory:" });
    await ensureSchema(handle.client);
    await seedFromFile(handle.db, "seeds/2569-2.json", fixedNow);
  });

  afterEach(() => {
    handle.client.close();
  });

  it("seeds 261306-annotated watched folder and preserves known_file_ids across re-seeds", async () => {
    const [folder] = await handle.db
      .select()
      .from(driveWatchedFolders)
      .where(eq(driveWatchedFolders.id, "261306-annotated"));

    expect(folder).toBeDefined();
    expect(folder?.course_code).toBe("261306");
    expect(folder?.folder_id).toBe("1NyGlxSSx9B1yfM_8-ppum81ywP9Hek_7");
    expect(folder?.known_file_ids_json).toBe("[]");

    // Simulate having already discovered a file, then re-seed
    await handle.db
      .update(driveWatchedFolders)
      .set({ known_file_ids_json: JSON.stringify(["file-existing-1"]) })
      .where(eq(driveWatchedFolders.id, "261306-annotated"));

    await seedFromFile(handle.db, "seeds/2569-2.json", fixedNow);

    const [afterReseed] = await handle.db
      .select()
      .from(driveWatchedFolders)
      .where(eq(driveWatchedFolders.id, "261306-annotated"));
    expect(afterReseed?.known_file_ids_json).toBe('["file-existing-1"]');
  });

  it("handles dryRun=true (no writes/alerts), dryRun=false (resources + 1 notify), and idempotent repeat run", async () => {
    const driveClient: DriveApiClient = {
      listFolderFiles: vi.fn(async (folderId: string) => {
        expect(folderId).toBe("1NyGlxSSx9B1yfM_8-ppum81ywP9Hek_7");
        return [mockNewFile];
      }),
    };

    const mockNotifyFetch = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );

    // 1. dry_run=true (default): returns new file preview, zero DB mutations, zero notifications
    const dryRes = await checkDriveUpdates(
      handle.db,
      { course_code: "261306" },
      {
        driveClient,
        env: dualChannelEnv,
        now: fixedNow,
        fetchFn: mockNotifyFetch,
      },
    );

    expect(dryRes.dry_run).toBe(true);
    expect(dryRes.checked_folders).toBe(1);
    expect(dryRes.total_new_files).toBe(1);
    expect(dryRes.resources_upserted).toBe(0);
    expect(dryRes.notifications_sent).toBe(0);
    expect(dryRes.folders[0]?.new_files[0]).toEqual({
      id: "file-ho11-abc",
      name: "261306-ho11.pdf",
      modifiedTime: "2026-12-27T14:00:00Z",
      webViewLink: "https://drive.google.com/file/d/file-ho11-abc/view",
    });
    expect(mockNotifyFetch).not.toHaveBeenCalled();

    const [dryResource] = await handle.db
      .select()
      .from(resources)
      .where(eq(resources.id, "drive-file-ho11-abc"));
    expect(dryResource).toBeUndefined();

    // 2. dry_run=false: saves to resources, updates known_file_ids_json, sends notifications once
    const applyRes = await checkDriveUpdates(
      handle.db,
      { course_code: "261306", dry_run: false },
      {
        driveClient,
        env: dualChannelEnv,
        now: fixedNow,
        fetchFn: mockNotifyFetch,
      },
    );

    expect(applyRes.dry_run).toBe(false);
    expect(applyRes.total_new_files).toBe(1);
    expect(applyRes.resources_upserted).toBe(1);
    expect(applyRes.notifications_sent).toBe(2); // Telegram + Discord
    expect(mockNotifyFetch).toHaveBeenCalledTimes(2);

    const [savedResource] = await handle.db
      .select()
      .from(resources)
      .where(eq(resources.id, "drive-file-ho11-abc"));
    expect(savedResource).toBeDefined();
    expect(savedResource?.course_code).toBe("261306");
    expect(savedResource?.title).toBe("261306-ho11.pdf");
    expect(savedResource?.kind).toBe("handout");
    expect(savedResource?.url).toBe(
      "https://drive.google.com/file/d/file-ho11-abc/view",
    );

    const [updatedFolder] = await handle.db
      .select()
      .from(driveWatchedFolders)
      .where(eq(driveWatchedFolders.id, "261306-annotated"));
    expect(updatedFolder?.known_file_ids_json).toBe('["file-ho11-abc"]');
    expect(updatedFolder?.last_checked_at).toBe("2026-12-27T21:30:00+07:00");

    const logs = await handle.db
      .select()
      .from(notificationLogs)
      .where(eq(notificationLogs.dedupe_key, "drive:file-ho11-abc"));
    expect(logs).toHaveLength(2);

    // 3. Repeat run: 0 new files, 0 notifications (idempotent)
    mockNotifyFetch.mockClear();
    const repeatRes = await checkDriveUpdates(
      handle.db,
      { course_code: "261306", dry_run: false },
      {
        driveClient,
        env: dualChannelEnv,
        now: fixedNow,
        fetchFn: mockNotifyFetch,
      },
    );

    expect(repeatRes.total_new_files).toBe(0);
    expect(repeatRes.resources_upserted).toBe(0);
    expect(repeatRes.notifications_sent).toBe(0);
    expect(mockNotifyFetch).not.toHaveBeenCalled();

    // 4. Even if known_file_ids_json is cleared, notification_logs dedupe still blocks re-sending!
    await handle.db
      .update(driveWatchedFolders)
      .set({ known_file_ids_json: "[]" })
      .where(eq(driveWatchedFolders.id, "261306-annotated"));

    const dedupeRes = await checkDriveUpdates(
      handle.db,
      { course_code: "261306", dry_run: false },
      {
        driveClient,
        env: dualChannelEnv,
        now: fixedNow,
        fetchFn: mockNotifyFetch,
      },
    );

    expect(dedupeRes.notifications_sent).toBe(0);
    expect(
      dedupeRes.deliveries.every((d) => d.status === "skipped_duplicate"),
    ).toBe(true);
    expect(mockNotifyFetch).not.toHaveBeenCalled();
  });

  it("queries Google Drive API v3 with OAuth2 token refresh and trashed=false via mocked fetch", async () => {
    const requestedUrls: string[] = [];

    const mockFetch = vi.fn<typeof fetch>(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      requestedUrls.push(url);

      if (url === "https://oauth2.googleapis.com/token") {
        return new Response(JSON.stringify({ access_token: "ya29.drive-mock" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      return new Response(
        JSON.stringify({
          files: [mockNewFile],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const client = new GoogleDriveFetchClient({
      clientId: "cid",
      clientSecret: "csec",
      refreshToken: "rtok",
      fetchFn: mockFetch,
    });

    const files = await client.listFolderFiles(
      "1NyGlxSSx9B1yfM_8-ppum81ywP9Hek_7",
    );
    expect(files).toHaveLength(1);
    expect(files[0]?.name).toBe("261306-ho11.pdf");

    const driveCall = requestedUrls.find((u) =>
      u.startsWith("https://www.googleapis.com/drive/v3/files"),
    );
    expect(driveCall).toBeDefined();
    const queryParam = new URL(driveCall ?? "https://example.com").searchParams.get("q");
    expect(queryParam).toContain("trashed = false");
    expect(queryParam).toContain(
      "'1NyGlxSSx9B1yfM_8-ppum81ywP9Hek_7' in parents",
    );
  });

  it("exposes all 11 MCP tools over Streamable HTTP", async () => {
    const server = createHttpMcpServer({
      db: handle.db,
      authToken: "phase3-token",
      nowProvider: () => fixedNow,
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });

    try {
      const addr = server.address() as AddressInfo;
      const res = await fetch(`http://127.0.0.1:${addr.port}/mcp`, {
        method: "POST",
        headers: {
          Authorization: "Bearer phase3-token",
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
          params: {},
        }),
      });
      expect(res.status).toBe(200);
      const body = await res.text();
      for (const toolName of [
        "get_agenda",
        "list_deadlines",
        "upsert_task",
        "override_session",
        "get_course_overview",
        "list_projects",
        "sync_calendar",
        "run_notifications",
        "propose_ingest",
        "review_proposal",
        "check_drive_updates",
      ]) {
        expect(body).toContain(toolName);
      }
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
  });
});
