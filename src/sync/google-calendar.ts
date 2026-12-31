import { createHash } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { StudyOsDb } from "../db/client.js";
import {
  calendarSyncMap,
  courses,
  sessions,
  tasks,
  type CalendarSyncMapRow,
  type SessionRow,
  type SyncEntityType,
  type TaskRow,
} from "../db/schema.js";
import { OWNER_USER_ID } from "../core/tenant.js";
import {
  BANGKOK_OFFSET,
  BANGKOK_TIMEZONE,
  formatBangkokIso,
} from "../core/time.js";

const TASK_REMINDER_DURATION_MS = 30 * 60 * 1000;
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_CALENDAR_API_BASE =
  "https://www.googleapis.com/calendar/v3/calendars";

const syncBooleanEnvSchema = z
  .enum(["true", "false"])
  .optional()
  .transform((val) => (val === undefined ? true : val === "true"));

const googleOAuthEnvSchema = z.object({
  GOOGLE_CLIENT_ID: z.string().trim().min(1, "GOOGLE_CLIENT_ID is required"),
  GOOGLE_CLIENT_SECRET: z
    .string()
    .trim()
    .min(1, "GOOGLE_CLIENT_SECRET is required"),
  GOOGLE_REFRESH_TOKEN: z
    .string()
    .trim()
    .min(1, "GOOGLE_REFRESH_TOKEN is required"),
});

const oauthTokenResponseSchema = z.object({
  access_token: z.string().min(1),
});

const googleEventResponseSchema = z.object({
  id: z.string().min(1),
});

const syncOptionsSchema = z.object({
  dryRun: z.boolean().default(true),
  calendarId: z.string().trim().min(1).optional(),
  syncSelfStudyAsEvent: z.boolean().optional(),
});

export interface CalendarEventDateTime {
  dateTime: string;
  timeZone: string;
}

export interface CalendarEventPayload {
  summary: string;
  description: string;
  location?: string;
  start: CalendarEventDateTime;
  end: CalendarEventDateTime;
}

export interface CalendarApiClient {
  createEvent(
    calendarId: string,
    payload: CalendarEventPayload,
  ): Promise<{ id: string }>;
  updateEvent(
    calendarId: string,
    eventId: string,
    payload: CalendarEventPayload,
  ): Promise<{ id: string }>;
  deleteEvent(calendarId: string, eventId: string): Promise<void>;
}

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  fetchFn?: typeof fetch;
}

export class GoogleCalendarFetchClient implements CalendarApiClient {
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly refreshToken: string;
  private readonly fetchFn: typeof fetch;
  private cachedAccessToken: string | null = null;

  constructor(config: GoogleOAuthConfig) {
    this.clientId = config.clientId;
    this.clientSecret = config.clientSecret;
    this.refreshToken = config.refreshToken;
    const rawFetch = config.fetchFn ?? globalThis.fetch;
    this.fetchFn = (input, init) => rawFetch(input, init);
  }

  private async getAccessToken(): Promise<string> {
    if (this.cachedAccessToken) {
      return this.cachedAccessToken;
    }

    const body = new URLSearchParams({
      client_id: this.clientId,
      client_secret: this.clientSecret,
      refresh_token: this.refreshToken,
      grant_type: "refresh_token",
    });

    const response = await this.fetchFn(GOOGLE_TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });

    if (!response.ok) {
      throw new Error(
        `Google OAuth2 token refresh failed with HTTP ${response.status}`,
      );
    }

    const rawJson: unknown = await response.json();
    const parsed = oauthTokenResponseSchema.parse(rawJson);
    this.cachedAccessToken = parsed.access_token;
    return parsed.access_token;
  }

  async createEvent(
    calendarId: string,
    payload: CalendarEventPayload,
  ): Promise<{ id: string }> {
    const token = await this.getAccessToken();
    const url = `${GOOGLE_CALENDAR_API_BASE}/${encodeURIComponent(calendarId)}/events`;
    const response = await this.fetchFn(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw new Error(
        `Google Calendar createEvent failed with HTTP ${response.status}`,
      );
    }

    const rawJson: unknown = await response.json();
    return googleEventResponseSchema.parse(rawJson);
  }

  async updateEvent(
    calendarId: string,
    eventId: string,
    payload: CalendarEventPayload,
  ): Promise<{ id: string }> {
    const token = await this.getAccessToken();
    const url = `${GOOGLE_CALENDAR_API_BASE}/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`;
    const response = await this.fetchFn(url, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw new Error(
        `Google Calendar updateEvent failed with HTTP ${response.status}`,
      );
    }

    const rawJson: unknown = await response.json();
    return googleEventResponseSchema.parse(rawJson);
  }

  async deleteEvent(calendarId: string, eventId: string): Promise<void> {
    const token = await this.getAccessToken();
    const url = `${GOOGLE_CALENDAR_API_BASE}/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`;
    const response = await this.fetchFn(url, {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    // Treat 404/410 as already deleted so local sync_map cleanup remains idempotent
    if (!response.ok && response.status !== 404 && response.status !== 410) {
      throw new Error(
        `Google Calendar deleteEvent failed with HTTP ${response.status}`,
      );
    }
  }
}

export type SyncActionType = "create" | "update" | "delete" | "skip";

export interface SyncActionRecord {
  action: SyncActionType;
  entity_type: SyncEntityType;
  entity_id: string;
  summary: string;
  reason: string;
  calendar_event_id: string | null;
  payload_hash: string | null;
}

export interface SyncCalendarResult {
  dry_run: boolean;
  calendar_id: string;
  sync_self_study_as_event: boolean;
  timezone: string;
  as_of: string;
  created: number;
  updated: number;
  deleted: number;
  skipped: number;
  actions: SyncActionRecord[];
}

export interface SyncCalendarOptions {
  dryRun?: boolean;
  calendarId?: string;
  syncSelfStudyAsEvent?: boolean;
  calendarClient?: CalendarApiClient;
  env?: Record<string, string | undefined>;
  now?: Date;
  fetchFn?: typeof fetch;
}

export function computePayloadHash(payload: CalendarEventPayload): string {
  const canonical = JSON.stringify({
    summary: payload.summary,
    description: payload.description,
    location: payload.location ?? null,
    start: {
      dateTime: payload.start.dateTime,
      timeZone: payload.start.timeZone,
    },
    end: {
      dateTime: payload.end.dateTime,
      timeZone: payload.end.timeZone,
    },
  });
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

function buildSessionPayload(
  session: SessionRow,
  courseName: string | null,
  courseRoom: string | null,
): CalendarEventPayload {
  let summary: string;
  if (session.status === "self_study") {
    summary = `[Self-Study][${session.course_code}] ${session.title}`;
  } else if (session.status === "exam") {
    summary = `[EXAM][${session.course_code}] ${session.title}`;
  } else if (session.status === "makeup") {
    summary = `[Makeup][${session.course_code}] ${session.title}`;
  } else {
    summary = `[${session.course_code}] ${session.title}`;
  }

  const startTime = session.start_time ?? "09:00";
  const endTime = session.end_time ?? "10:00";

  const descLines: string[] = [
    `Course: ${session.course_code}${courseName ? ` — ${courseName}` : ""}`,
    `Status: ${session.status}`,
  ];
  if (session.session_no !== null) {
    descLines.push(`Session #: ${session.session_no}`);
  }
  if (session.readings) {
    descLines.push(`Readings: ${session.readings}`);
  }
  if (session.override_note) {
    descLines.push(`Note: ${session.override_note}`);
  }
  descLines.push(`[study-os:session:${session.id}]`);

  const payload: CalendarEventPayload = {
    summary,
    description: descLines.join("\n"),
    start: {
      dateTime: `${session.date}T${startTime}:00${BANGKOK_OFFSET}`,
      timeZone: BANGKOK_TIMEZONE,
    },
    end: {
      dateTime: `${session.date}T${endTime}:00${BANGKOK_OFFSET}`,
      timeZone: BANGKOK_TIMEZONE,
    },
  };

  if (courseRoom) {
    payload.location = courseRoom;
  }

  return payload;
}

function buildTaskPayload(task: TaskRow): CalendarEventPayload | null {
  if (!task.due_at || task.status === "done") {
    return null;
  }

  const endMs = Date.parse(task.due_at);
  if (!Number.isFinite(endMs)) {
    throw new Error(`Task "${task.id}" has invalid due_at: "${task.due_at}"`);
  }
  const startMs = endMs - TASK_REMINDER_DURATION_MS;

  const summary = task.course_code
    ? `[DUE][${task.course_code}] ${task.title}`
    : `[DUE] ${task.title}`;

  const descLines: string[] = [
    `Type: ${task.type}`,
    `Status: ${task.status} | Priority: ${task.priority}`,
  ];
  if (task.weight_pct !== null) {
    descLines.push(`Weight: ${task.weight_pct}%`);
  }
  if (task.project_id) {
    descLines.push(`Project: ${task.project_id}`);
  }
  if (task.notes) {
    descLines.push(`Notes: ${task.notes}`);
  }
  descLines.push(`Due: ${task.due_at}`);
  descLines.push(`[study-os:task:${task.id}]`);

  return {
    summary,
    description: descLines.join("\n"),
    start: {
      dateTime: formatBangkokIso(new Date(startMs)),
      timeZone: BANGKOK_TIMEZONE,
    },
    end: {
      dateTime: formatBangkokIso(new Date(endMs)),
      timeZone: BANGKOK_TIMEZONE,
    },
  };
}

function shouldSyncSession(
  session: SessionRow,
  syncSelfStudyAsEvent: boolean,
): boolean {
  if (
    session.status === "class" ||
    session.status === "exam" ||
    session.status === "makeup"
  ) {
    return true;
  }
  if (session.status === "self_study") {
    return syncSelfStudyAsEvent;
  }
  return false;
}

function mapKey(entityType: SyncEntityType, entityId: string): string {
  return `${entityType}:${entityId}`;
}

export function createGoogleCalendarClientFromEnv(
  env: Record<string, string | undefined> = process.env,
  fetchFn?: typeof fetch,
): GoogleCalendarFetchClient {
  const parsed = googleOAuthEnvSchema.parse({
    GOOGLE_CLIENT_ID: env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: env.GOOGLE_CLIENT_SECRET,
    GOOGLE_REFRESH_TOKEN: env.GOOGLE_REFRESH_TOKEN,
  });

  return new GoogleCalendarFetchClient({
    clientId: parsed.GOOGLE_CLIENT_ID,
    clientSecret: parsed.GOOGLE_CLIENT_SECRET,
    refreshToken: parsed.GOOGLE_REFRESH_TOKEN,
    fetchFn,
  });
}

/**
 * One-way sync from StudyOS DB (Single Source of Truth) -> Google Calendar.
 * NEVER touches external events outside `calendar_sync_map`.
 * Safe by default: `dryRun` defaults to `true`.
 */
export async function syncGoogleCalendar(
  db: StudyOsDb,
  options: SyncCalendarOptions = {},
): Promise<SyncCalendarResult> {
  const env = options.env ?? process.env;
  const parsedOpts = syncOptionsSchema.parse({
    dryRun: options.dryRun ?? true,
    calendarId: options.calendarId ?? env.GOOGLE_CALENDAR_ID ?? "primary",
    syncSelfStudyAsEvent:
      options.syncSelfStudyAsEvent ??
      syncBooleanEnvSchema.parse(env.SYNC_SELF_STUDY_AS_EVENT?.trim().toLowerCase()),
  });

  const dryRun = parsedOpts.dryRun;
  const calendarId = parsedOpts.calendarId ?? "primary";
  const syncSelfStudyAsEvent = parsedOpts.syncSelfStudyAsEvent ?? true;
  const now = options.now ?? new Date();
  const syncedAt = formatBangkokIso(now);

  let client: CalendarApiClient | null = options.calendarClient ?? null;
  if (!dryRun && !client) {
    client = createGoogleCalendarClientFromEnv(env, options.fetchFn);
  }

  const existingMaps = await db
    .select()
    .from(calendarSyncMap)
    .where(eq(calendarSyncMap.calendar_id, calendarId));

  const mapByKey = new Map<string, CalendarSyncMapRow>();
  for (const row of existingMaps) {
    mapByKey.set(mapKey(row.entity_type, row.entity_id), row);
  }

  const seenKeys = new Set<string>();
  const actions: SyncActionRecord[] = [];
  let created = 0;
  let updated = 0;
  let deleted = 0;
  let skipped = 0;

  // 1. Sessions (strictly primary owner's workspace)
  const sessionRows = await db
    .select({
      session: sessions,
      course_name: courses.name,
      room: courses.room,
    })
    .from(sessions)
    .leftJoin(
      courses,
      and(
        eq(sessions.course_code, courses.code),
        eq(courses.owner_id, OWNER_USER_ID),
      ),
    )
    .where(eq(sessions.owner_id, OWNER_USER_ID))
    .orderBy(asc(sessions.date), asc(sessions.start_time), asc(sessions.id));

  for (const row of sessionRows) {
    const s = row.session;
    const key = mapKey("session", s.id);
    seenKeys.add(key);
    const existing = mapByKey.get(key);

    if (shouldSyncSession(s, syncSelfStudyAsEvent)) {
      const payload = buildSessionPayload(s, row.course_name, row.room);
      const hash = computePayloadHash(payload);

      if (!existing) {
        let eventId: string | null = null;
        if (!dryRun && client) {
          const res = await client.createEvent(calendarId, payload);
          eventId = res.id;
          await db.insert(calendarSyncMap).values({
            entity_type: "session",
            entity_id: s.id,
            calendar_id: calendarId,
            calendar_event_id: eventId,
            payload_hash: hash,
            synced_at: syncedAt,
          });
        }
        created++;
        actions.push({
          action: "create",
          entity_type: "session",
          entity_id: s.id,
          summary: payload.summary,
          reason: `New ${s.status} session`,
          calendar_event_id: eventId,
          payload_hash: hash,
        });
      } else if (existing.payload_hash !== hash) {
        if (!dryRun && client) {
          await client.updateEvent(
            calendarId,
            existing.calendar_event_id,
            payload,
          );
          await db
            .update(calendarSyncMap)
            .set({
              payload_hash: hash,
              synced_at: syncedAt,
            })
            .where(
              and(
                eq(calendarSyncMap.entity_type, "session"),
                eq(calendarSyncMap.entity_id, s.id),
                eq(calendarSyncMap.calendar_id, calendarId),
              ),
            );
        }
        updated++;
        actions.push({
          action: "update",
          entity_type: "session",
          entity_id: s.id,
          summary: payload.summary,
          reason: "Session payload changed",
          calendar_event_id: existing.calendar_event_id,
          payload_hash: hash,
        });
      } else {
        skipped++;
        actions.push({
          action: "skip",
          entity_type: "session",
          entity_id: s.id,
          summary: payload.summary,
          reason: "Unchanged payload_hash",
          calendar_event_id: existing.calendar_event_id,
          payload_hash: hash,
        });
      }
    } else if (existing) {
      if (!dryRun && client) {
        await client.deleteEvent(calendarId, existing.calendar_event_id);
        await db
          .delete(calendarSyncMap)
          .where(
            and(
              eq(calendarSyncMap.entity_type, "session"),
              eq(calendarSyncMap.entity_id, s.id),
              eq(calendarSyncMap.calendar_id, calendarId),
            ),
          );
      }
      deleted++;
      actions.push({
        action: "delete",
        entity_type: "session",
        entity_id: s.id,
        summary: `[${s.course_code}] ${s.title}`,
        reason:
          s.status === "no_class"
            ? "Session status is no_class"
            : "self_study sync disabled",
        calendar_event_id: existing.calendar_event_id,
        payload_hash: null,
      });
    } else {
      skipped++;
      actions.push({
        action: "skip",
        entity_type: "session",
        entity_id: s.id,
        summary: `[${s.course_code}] ${s.title}`,
        reason:
          s.status === "no_class"
            ? "no_class (not synced)"
            : "self_study sync disabled (not synced)",
        calendar_event_id: null,
        payload_hash: null,
      });
    }
  }

  // 2. Tasks (strictly primary owner's workspace)
  const taskRows = await db
    .select()
    .from(tasks)
    .where(eq(tasks.owner_id, OWNER_USER_ID))
    .orderBy(asc(tasks.due_at), asc(tasks.id));

  for (const t of taskRows) {
    const key = mapKey("task", t.id);
    seenKeys.add(key);
    const existing = mapByKey.get(key);
    const payload = buildTaskPayload(t);

    if (payload) {
      const hash = computePayloadHash(payload);

      if (!existing) {
        let eventId: string | null = null;
        if (!dryRun && client) {
          const res = await client.createEvent(calendarId, payload);
          eventId = res.id;
          await db.insert(calendarSyncMap).values({
            entity_type: "task",
            entity_id: t.id,
            calendar_id: calendarId,
            calendar_event_id: eventId,
            payload_hash: hash,
            synced_at: syncedAt,
          });
        }
        created++;
        actions.push({
          action: "create",
          entity_type: "task",
          entity_id: t.id,
          summary: payload.summary,
          reason: "New open task with due_at",
          calendar_event_id: eventId,
          payload_hash: hash,
        });
      } else if (existing.payload_hash !== hash) {
        if (!dryRun && client) {
          await client.updateEvent(
            calendarId,
            existing.calendar_event_id,
            payload,
          );
          await db
            .update(calendarSyncMap)
            .set({
              payload_hash: hash,
              synced_at: syncedAt,
            })
            .where(
              and(
                eq(calendarSyncMap.entity_type, "task"),
                eq(calendarSyncMap.entity_id, t.id),
                eq(calendarSyncMap.calendar_id, calendarId),
              ),
            );
        }
        updated++;
        actions.push({
          action: "update",
          entity_type: "task",
          entity_id: t.id,
          summary: payload.summary,
          reason: "Task payload changed",
          calendar_event_id: existing.calendar_event_id,
          payload_hash: hash,
        });
      } else {
        skipped++;
        actions.push({
          action: "skip",
          entity_type: "task",
          entity_id: t.id,
          summary: payload.summary,
          reason: "Unchanged payload_hash",
          calendar_event_id: existing.calendar_event_id,
          payload_hash: hash,
        });
      }
    } else if (existing) {
      if (!dryRun && client) {
        await client.deleteEvent(calendarId, existing.calendar_event_id);
        await db
          .delete(calendarSyncMap)
          .where(
            and(
              eq(calendarSyncMap.entity_type, "task"),
              eq(calendarSyncMap.entity_id, t.id),
              eq(calendarSyncMap.calendar_id, calendarId),
            ),
          );
      }
      deleted++;
      actions.push({
        action: "delete",
        entity_type: "task",
        entity_id: t.id,
        summary: t.course_code ? `[DUE][${t.course_code}] ${t.title}` : `[DUE] ${t.title}`,
        reason: t.status === "done" ? "Task marked done" : "Task due_at removed",
        calendar_event_id: existing.calendar_event_id,
        payload_hash: null,
      });
    } else {
      skipped++;
      actions.push({
        action: "skip",
        entity_type: "task",
        entity_id: t.id,
        summary: t.title,
        reason: t.status === "done" ? "Task already done" : "No due_at",
        calendar_event_id: null,
        payload_hash: null,
      });
    }
  }

  // 3. Clean up orphaned rows that exist ONLY in calendar_sync_map (deleted from DB)
  for (const row of existingMaps) {
    const key = mapKey(row.entity_type, row.entity_id);
    if (seenKeys.has(key)) {
      continue;
    }
    if (!dryRun && client) {
      await client.deleteEvent(calendarId, row.calendar_event_id);
      await db
        .delete(calendarSyncMap)
        .where(
          and(
            eq(calendarSyncMap.entity_type, row.entity_type),
            eq(calendarSyncMap.entity_id, row.entity_id),
            eq(calendarSyncMap.calendar_id, calendarId),
          ),
        );
    }
    deleted++;
    actions.push({
      action: "delete",
      entity_type: row.entity_type,
      entity_id: row.entity_id,
      summary: `${row.entity_type}:${row.entity_id}`,
      reason: "Orphaned record removed from DB",
      calendar_event_id: row.calendar_event_id,
      payload_hash: null,
    });
  }

  return {
    dry_run: dryRun,
    calendar_id: calendarId,
    sync_self_study_as_event: syncSelfStudyAsEvent,
    timezone: `${BANGKOK_TIMEZONE} (${BANGKOK_OFFSET})`,
    as_of: syncedAt,
    created,
    updated,
    deleted,
    skipped,
    actions,
  };
}
