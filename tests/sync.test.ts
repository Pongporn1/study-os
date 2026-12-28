import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDb, ensureSchema, type DbHandle } from "../src/db/client.js";
import { calendarSyncMap } from "../src/db/schema.js";
import { seedFromFile } from "../src/db/seed.js";
import { overrideSession } from "../src/core/agenda.js";
import { markTaskDone, upsertTask } from "../src/core/tasks.js";
import {
  GoogleCalendarFetchClient,
  syncGoogleCalendar,
  type CalendarApiClient,
  type CalendarEventPayload,
} from "../src/sync/google-calendar.js";

interface MockCalendarHarness {
  client: CalendarApiClient;
  createEvent: ReturnType<
    typeof vi.fn<CalendarApiClient["createEvent"]>
  >;
  updateEvent: ReturnType<
    typeof vi.fn<CalendarApiClient["updateEvent"]>
  >;
  deleteEvent: ReturnType<
    typeof vi.fn<CalendarApiClient["deleteEvent"]>
  >;
  events: Map<string, CalendarEventPayload>;
}

function createMockCalendarClient(): MockCalendarHarness {
  let seq = 1;
  const events = new Map<string, CalendarEventPayload>();

  const createEvent = vi.fn<CalendarApiClient["createEvent"]>(
    async (_calendarId, payload) => {
      const id = `gcal-evt-${seq++}`;
      events.set(id, payload);
      return { id };
    },
  );

  const updateEvent = vi.fn<CalendarApiClient["updateEvent"]>(
    async (_calendarId, eventId, payload) => {
      events.set(eventId, payload);
      return { id: eventId };
    },
  );

  const deleteEvent = vi.fn<CalendarApiClient["deleteEvent"]>(
    async (_calendarId, eventId) => {
      events.delete(eventId);
    },
  );

  return {
    client: { createEvent, updateEvent, deleteEvent },
    createEvent,
    updateEvent,
    deleteEvent,
    events,
  };
}

describe("StudyOS Phase 2 — Google Calendar One-Way Sync", () => {
  let handle: DbHandle;
  const fixedNow = new Date("2026-12-27T21:00:00+07:00");
  const calendarId = "academic-companion@group.calendar.google.com";

  beforeEach(async () => {
    handle = createDb({ url: ":memory:" });
    await ensureSchema(handle.client);
    await seedFromFile(handle.db, "seeds/2569-2.json", fixedNow);
  });

  afterEach(() => {
    handle.client.close();
  });

  it("defaults to dryRun=true and performs zero API calls or DB writes", async () => {
    const mock = createMockCalendarClient();

    const result = await syncGoogleCalendar(handle.db, {
      calendarId,
      calendarClient: mock.client,
      now: fixedNow,
    });

    // 58 synced sessions (50 class + 2 self_study + 6 exam) + 28 active tasks = 86 creates; 4 no_class skipped
    expect(result.dry_run).toBe(true);
    expect(result.created).toBe(86);
    expect(result.updated).toBe(0);
    expect(result.deleted).toBe(0);
    expect(result.skipped).toBe(4);

    expect(mock.createEvent).not.toHaveBeenCalled();
    expect(mock.updateEvent).not.toHaveBeenCalled();
    expect(mock.deleteEvent).not.toHaveBeenCalled();

    const mappedRows = await handle.db.select().from(calendarSyncMap);
    expect(mappedRows).toHaveLength(0);
  });

  it("creates events on run 1 and skips 100% on run 2 (idempotent)", async () => {
    const mock = createMockCalendarClient();

    const run1 = await syncGoogleCalendar(handle.db, {
      dryRun: false,
      calendarId,
      syncSelfStudyAsEvent: true,
      calendarClient: mock.client,
      now: fixedNow,
    });

    expect(run1.dry_run).toBe(false);
    expect(run1.created).toBe(86);
    expect(run1.updated).toBe(0);
    expect(run1.deleted).toBe(0);
    expect(run1.skipped).toBe(4);
    expect(mock.createEvent).toHaveBeenCalledTimes(86);

    // Check formatted payloads
    const allPayloads = Array.from(mock.events.values());
    const session13 = allPayloads.find((p) =>
      p.summary.includes("[261449] Session 13"),
    );
    expect(session13).toBeDefined();
    expect(session13?.location).toBe("413A");
    expect(session13?.start.dateTime).toBe("2026-12-28T09:30:00+07:00");
    expect(session13?.end.dateTime).toBe("2026-12-28T11:00:00+07:00");

    const selfStudy = allPayloads.find((p) =>
      p.summary.startsWith("[Self-Study][261449]"),
    );
    expect(selfStudy).toBeDefined();

    const taskA1 = allPayloads.find(
      (p) => p.summary === "[DUE][261449] A1 Test Plan",
    );
    expect(taskA1).toBeDefined();
    expect(taskA1?.start.dateTime).toBe("2026-12-27T23:29:00+07:00");
    expect(taskA1?.end.dateTime).toBe("2026-12-27T23:59:00+07:00");

    // Run 2: must be 100% skipped with zero additional API calls
    mock.createEvent.mockClear();
    mock.updateEvent.mockClear();
    mock.deleteEvent.mockClear();

    const run2 = await syncGoogleCalendar(handle.db, {
      dryRun: false,
      calendarId,
      syncSelfStudyAsEvent: true,
      calendarClient: mock.client,
      now: fixedNow,
    });

    expect(run2.created).toBe(0);
    expect(run2.updated).toBe(0);
    expect(run2.deleted).toBe(0);
    expect(run2.skipped).toBe(90);
    expect(mock.createEvent).not.toHaveBeenCalled();
    expect(mock.updateEvent).not.toHaveBeenCalled();
    expect(mock.deleteEvent).not.toHaveBeenCalled();
  });

  it("deletes calendar event and removes calendar_sync_map row when session becomes no_class", async () => {
    const mock = createMockCalendarClient();

    await syncGoogleCalendar(handle.db, {
      dryRun: false,
      calendarId,
      syncSelfStudyAsEvent: true,
      calendarClient: mock.client,
      now: fixedNow,
    });

    const beforeRows = await handle.db.select().from(calendarSyncMap);
    const mappedSession = beforeRows.find(
      (r) => r.entity_type === "session" && r.entity_id === "261449-2026-12-28",
    );
    expect(mappedSession).toBeDefined();

    await overrideSession(
      handle.db,
      {
        course_code: "261449",
        date: "2026-12-28",
        status: "no_class",
        override_note: "Class cancelled by instructor",
      },
      { now: fixedNow },
    );

    mock.createEvent.mockClear();
    mock.updateEvent.mockClear();
    mock.deleteEvent.mockClear();

    const res = await syncGoogleCalendar(handle.db, {
      dryRun: false,
      calendarId,
      syncSelfStudyAsEvent: true,
      calendarClient: mock.client,
      now: fixedNow,
    });

    expect(res.deleted).toBe(1);
    expect(res.created).toBe(0);
    expect(res.updated).toBe(0);
    expect(mock.deleteEvent).toHaveBeenCalledTimes(1);
    expect(mock.deleteEvent).toHaveBeenCalledWith(
      calendarId,
      mappedSession?.calendar_event_id,
    );

    const afterRows = await handle.db.select().from(calendarSyncMap);
    expect(afterRows).toHaveLength(85);
    expect(
      afterRows.some(
        (r) =>
          r.entity_type === "session" && r.entity_id === "261449-2026-12-28",
      ),
    ).toBe(false);
  });

  it("deletes deadline event when task is marked done and updates when payload changes", async () => {
    const mock = createMockCalendarClient();

    await syncGoogleCalendar(handle.db, {
      dryRun: false,
      calendarId,
      syncSelfStudyAsEvent: true,
      calendarClient: mock.client,
      now: fixedNow,
    });

    const beforeRows = await handle.db.select().from(calendarSyncMap);
    const mappedA1 = beforeRows.find(
      (r) => r.entity_type === "task" && r.entity_id === "261449-a1",
    );
    const mappedHw = beforeRows.find(
      (r) => r.entity_type === "task" && r.entity_id === "261306-hw06",
    );
    expect(mappedA1).toBeDefined();
    expect(mappedHw).toBeDefined();

    // Mark A1 done & revise HW title
    await markTaskDone(handle.db, { task_id: "261449-a1" }, { now: fixedNow });
    await upsertTask(
      handle.db,
      {
        id: "261306-hw06",
        title: "การบ้านที่ 6: PMF & CDF (Extended)",
        type: "quiz",
        status: "in_progress",
      },
      { now: fixedNow },
    );

    mock.createEvent.mockClear();
    mock.updateEvent.mockClear();
    mock.deleteEvent.mockClear();

    const res = await syncGoogleCalendar(handle.db, {
      dryRun: false,
      calendarId,
      syncSelfStudyAsEvent: true,
      calendarClient: mock.client,
      now: fixedNow,
    });

    expect(res.deleted).toBe(1);
    expect(res.updated).toBe(1);
    expect(res.created).toBe(0);
    expect(mock.deleteEvent).toHaveBeenCalledWith(
      calendarId,
      mappedA1?.calendar_event_id,
    );
    expect(mock.updateEvent).toHaveBeenCalledTimes(1);
    expect(mock.updateEvent).toHaveBeenCalledWith(
      calendarId,
      mappedHw?.calendar_event_id,
      expect.objectContaining({
        summary: "[DUE][261306] การบ้านที่ 6: PMF & CDF (Extended)",
      }),
    );

    const afterRows = await handle.db.select().from(calendarSyncMap);
    expect(afterRows.some((r) => r.entity_id === "261449-a1")).toBe(false);
    const updatedHwRow = afterRows.find((r) => r.entity_id === "261306-hw06");
    expect(updatedHwRow?.payload_hash).not.toBe(mappedHw?.payload_hash);
  });

  it("removes self_study event when SYNC_SELF_STUDY_AS_EVENT=false", async () => {
    const mock = createMockCalendarClient();

    await syncGoogleCalendar(handle.db, {
      dryRun: false,
      calendarId,
      syncSelfStudyAsEvent: true,
      calendarClient: mock.client,
      now: fixedNow,
    });

    mock.deleteEvent.mockClear();

    const res = await syncGoogleCalendar(handle.db, {
      dryRun: false,
      calendarId,
      syncSelfStudyAsEvent: false,
      calendarClient: mock.client,
      now: fixedNow,
    });

    expect(res.deleted).toBe(2);
    expect(mock.deleteEvent).toHaveBeenCalledTimes(2);
    const afterRows = await handle.db.select().from(calendarSyncMap);
    expect(afterRows.some((r) => r.entity_id === "261449-2026-12-31")).toBe(
      false,
    );
    expect(afterRows.some((r) => r.entity_id === "261449-2027-02-22")).toBe(
      false,
    );
  });

  it("executes OAuth2 refresh + Calendar REST calls via mocked fetch without real network", async () => {
    const calls: Array<{ url: string; method: string }> = [];

    const mockFetch: typeof fetch = vi.fn(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";
      calls.push({ url, method });

      if (url === "https://oauth2.googleapis.com/token") {
        return new Response(JSON.stringify({ access_token: "ya29.mock-token" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (method === "POST") {
        return new Response(JSON.stringify({ id: "google-id-1" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (method === "PATCH") {
        return new Response(JSON.stringify({ id: "google-id-1" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      // Return 404 on DELETE to verify graceful idempotency
      return new Response(null, { status: 404 });
    });

    const fetchClient = new GoogleCalendarFetchClient({
      clientId: "cid",
      clientSecret: "csec",
      refreshToken: "rtok",
      fetchFn: mockFetch,
    });

    const samplePayload: CalendarEventPayload = {
      summary: "[261449] Session 13",
      description: "Test",
      start: { dateTime: "2026-12-28T09:30:00+07:00", timeZone: "Asia/Bangkok" },
      end: { dateTime: "2026-12-28T11:00:00+07:00", timeZone: "Asia/Bangkok" },
    };

    const created = await fetchClient.createEvent(calendarId, samplePayload);
    expect(created.id).toBe("google-id-1");

    await fetchClient.updateEvent(calendarId, "google-id-1", samplePayload);
    await fetchClient.deleteEvent(calendarId, "google-id-1");

    // Token refreshed once and cached across calls
    expect(calls.filter((c) => c.url.includes("oauth2.googleapis.com"))).toHaveLength(1);
    expect(calls.map((c) => c.method)).toEqual(["POST", "POST", "PATCH", "DELETE"]);
  });
});
