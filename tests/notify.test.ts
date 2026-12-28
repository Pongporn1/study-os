import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AddressInfo } from "node:net";
import { ZodError } from "zod";
import { createDb, ensureSchema, type DbHandle } from "../src/db/client.js";
import { notificationLogs } from "../src/db/schema.js";
import { seedFromFile } from "../src/db/seed.js";
import { markTaskDone } from "../src/core/tasks.js";
import { runNotifications } from "../src/notify/runner.js";
import { createHttpMcpServer } from "../src/mcp/http.js";

describe("StudyOS Phase 2 — Deterministic Notification Engine", () => {
  let handle: DbHandle;
  const dualChannelEnv: Record<string, string | undefined> = {
    TELEGRAM_BOT_TOKEN: "123456:mock-telegram-token",
    TELEGRAM_CHAT_ID: "987654321",
    DISCORD_WEBHOOK_URL: "https://discord.com/api/webhooks/111/mock-token",
  };

  beforeEach(async () => {
    handle = createDb({ url: ":memory:" });
    await ensureSchema(handle.client);
    await seedFromFile(
      handle.db,
      "seeds/2569-2.json",
      new Date("2026-12-27T07:30:00+07:00"),
    );
  });

  afterEach(() => {
    handle.client.close();
  });

  it("defaults to dry_run=true, formats Thai morning digest clearly, and sends zero HTTP requests", async () => {
    const mockFetch = vi.fn<typeof fetch>(async () => new Response("ok", { status: 200 }));

    // Morning of Dec 28 (regular class day for 261449)
    const dec28Res = await runNotifications(
      handle.db,
      { mode: "morning", date: "2026-12-28" },
      {
        now: new Date("2026-12-28T07:30:00+07:00"),
        env: dualChannelEnv,
        fetchFn: mockFetch,
      },
    );

    expect(dec28Res.dry_run).toBe(true);
    expect(dec28Res.sent_count).toBe(0);
    expect(dec28Res.would_send_count).toBe(2);
    expect(mockFetch).not.toHaveBeenCalled();

    const text28 = dec28Res.messages[0]?.text ?? "";
    expect(text28).toContain("StudyOS เช้านี้ (2026-12-28)");
    expect(text28).toContain("[CLASS] 09:30–11:00 | 261449 ห้อง 413A");
    expect(text28).toContain("สอบใกล้สุด");
    expect(text28).toContain("Midterm Exam");

    // Morning of Dec 29 (no_class) and Dec 31 (self_study) clearly marked as no regular class
    const dec29Res = await runNotifications(
      handle.db,
      { mode: "morning", date: "2026-12-29" },
      {
        now: new Date("2026-12-29T07:30:00+07:00"),
        env: dualChannelEnv,
        fetchFn: mockFetch,
      },
    );
    expect(dec29Res.messages[0]?.text).toContain("ไม่มีคาบเรียนปกติวันนี้");
    expect(dec29Res.messages[0]?.text).toContain("[NO CLASS] 261306");

    const dec31Res = await runNotifications(
      handle.db,
      { mode: "morning", date: "2026-12-31" },
      {
        now: new Date("2026-12-31T07:30:00+07:00"),
        env: dualChannelEnv,
        fetchFn: mockFetch,
      },
    );
    expect(dec31Res.messages[0]?.text).toContain("ไม่มีคาบเรียนปกติวันนี้");
    expect(dec31Res.messages[0]?.text).toContain("[SELF-STUDY] 261449");

    const logs = await handle.db.select().from(notificationLogs);
    expect(logs).toHaveLength(0);
  });

  it("deduplicates morning digest across repeated runs on the same day", async () => {
    const sentUrls: string[] = [];
    const mockFetch = vi.fn<typeof fetch>(async (input) => {
      sentUrls.push(typeof input === "string" ? input : input.toString());
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const morningNow = new Date("2026-12-28T07:30:00+07:00");

    // Run 1: sends to both Telegram and Discord
    const run1 = await runNotifications(
      handle.db,
      { mode: "morning", date: "2026-12-28", dry_run: false },
      { now: morningNow, env: dualChannelEnv, fetchFn: mockFetch },
    );

    expect(run1.sent_count).toBe(2);
    expect(run1.skipped_duplicate_count).toBe(0);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(sentUrls.some((u) => u.includes("api.telegram.org"))).toBe(true);
    expect(sentUrls.some((u) => u.includes("discord.com/api/webhooks"))).toBe(
      true,
    );

    const logs = await handle.db.select().from(notificationLogs);
    expect(logs).toHaveLength(2);
    expect(logs.every((l) => l.dedupe_key === "morning:2026-12-28")).toBe(true);

    // Run 2 on the same day: must send 0 messages
    mockFetch.mockClear();
    const run2 = await runNotifications(
      handle.db,
      { mode: "morning", date: "2026-12-28", dry_run: false },
      { now: new Date("2026-12-28T08:00:00+07:00"), env: dualChannelEnv, fetchFn: mockFetch },
    );

    expect(run2.sent_count).toBe(0);
    expect(run2.skipped_duplicate_count).toBe(2);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("triggers 24h and 3h deadline alerts with deduplication and ignores done tasks", async () => {
    const mockFetch = vi.fn<typeof fetch>(async () => new Response("ok", { status: 200 }));
    const discordOnlyEnv: Record<string, string | undefined> = {
      DISCORD_WEBHOOK_URL: "https://discord.com/api/webhooks/111/mock-token",
    };

    // 261449-a1 is due at 2026-12-27T23:59:00+07:00
    // T-18h -> triggers deadline24h:261449-a1
    const run24hFirst = await runNotifications(
      handle.db,
      { mode: "deadlines", dry_run: false },
      {
        now: new Date("2026-12-27T06:00:00+07:00"),
        env: discordOnlyEnv,
        fetchFn: mockFetch,
      },
    );
    expect(run24hFirst.configured_channels).toEqual(["discord"]);
    expect(run24hFirst.messages.map((m) => m.dedupe_key)).toEqual([
      "deadline24h:261449-a1",
    ]);
    expect(run24hFirst.messages[0]?.text).toContain("<24 ชม.");
    expect(run24hFirst.sent_count).toBe(1);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // Repeat at T-15h -> deduped
    mockFetch.mockClear();
    const run24hRepeat = await runNotifications(
      handle.db,
      { mode: "deadlines", dry_run: false },
      {
        now: new Date("2026-12-27T09:00:00+07:00"),
        env: discordOnlyEnv,
        fetchFn: mockFetch,
      },
    );
    expect(run24hRepeat.sent_count).toBe(0);
    expect(run24hRepeat.skipped_duplicate_count).toBe(1);
    expect(mockFetch).not.toHaveBeenCalled();

    // T-2h -> escalates to deadline3h:261449-a1
    const run3hFirst = await runNotifications(
      handle.db,
      { mode: "deadlines", dry_run: false },
      {
        now: new Date("2026-12-27T21:59:00+07:00"),
        env: discordOnlyEnv,
        fetchFn: mockFetch,
      },
    );
    expect(run3hFirst.messages.map((m) => m.dedupe_key)).toEqual([
      "deadline3h:261449-a1",
    ]);
    expect(run3hFirst.messages[0]?.text).toContain("<3 ชม.");
    expect(run3hFirst.sent_count).toBe(1);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // Repeat at T-1h -> deduped
    mockFetch.mockClear();
    const run3hRepeat = await runNotifications(
      handle.db,
      { mode: "deadlines", dry_run: false },
      {
        now: new Date("2026-12-27T22:59:00+07:00"),
        env: discordOnlyEnv,
        fetchFn: mockFetch,
      },
    );
    expect(run3hRepeat.sent_count).toBe(0);
    expect(run3hRepeat.skipped_duplicate_count).toBe(1);
    expect(mockFetch).not.toHaveBeenCalled();

    // Marking task done -> zero alerts generated
    await markTaskDone(handle.db, { task_id: "261449-a1" });
    const afterDone = await runNotifications(
      handle.db,
      { mode: "deadlines", dry_run: false },
      {
        now: new Date("2026-12-27T22:59:00+07:00"),
        env: discordOnlyEnv,
        fetchFn: mockFetch,
      },
    );
    expect(afterDone.messages).toHaveLength(0);
    expect(afterDone.sent_count).toBe(0);
  });

  it("delivers morning & deadline alerts to built-in 'agent' Gemini Feed when no Telegram/Discord webhooks are configured", async () => {
    const emptyEnv: Record<string, string | undefined> = {};

    const res = await runNotifications(
      handle.db,
      { mode: "deadlines", dry_run: false },
      {
        now: new Date("2026-12-27T06:00:00+07:00"),
        env: emptyEnv,
      },
    );

    expect(res.configured_channels).toEqual(["agent"]);
    expect(res.sent_count).toBe(1);
    expect(res.warnings).toEqual([]);

    const logs = await handle.db.select().from(notificationLogs);
    expect(logs).toHaveLength(1);
    expect(logs[0]?.channel).toBe("agent");
    expect(logs[0]?.dedupe_key).toBe("deadline24h:261449-a1");
  });

  it("validates notification inputs strictly and exposes all 8 MCP tools", async () => {
    await expect(
      runNotifications(handle.db, { mode: "evening" }),
    ).rejects.toThrow(ZodError);

    await expect(
      runNotifications(handle.db, { mode: "morning", date: "2026-02-30" }),
    ).rejects.toThrow(ZodError);

    const server = createHttpMcpServer({
      db: handle.db,
      authToken: "phase2-token",
      nowProvider: () => new Date("2026-12-27T21:00:00+07:00"),
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });

    try {
      const addr = server.address() as AddressInfo;
      const res = await fetch(`http://127.0.0.1:${addr.port}/mcp`, {
        method: "POST",
        headers: {
          Authorization: "Bearer phase2-token",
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
