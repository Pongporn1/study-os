import { randomBytes } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { StudyOsDb } from "../db/client.js";
import {
  AGENT_FEED_SOURCES,
  agentFeedItems,
  type AgentFeedItemRow,
  type AgentFeedSource,
} from "../db/schema.js";
import { resolveOwnerId, scopeEntityId } from "./tenant.js";
import { formatBangkokIso } from "./time.js";
import { dateStringSchema, NotFoundError } from "./validators.js";

export const AGENT_FEED_TARGET_TABS = [
  "overview",
  "tasks",
  "courses",
  "proposals",
  "settings",
] as const;
export type AgentFeedTargetTab = (typeof AGENT_FEED_TARGET_TABS)[number];

export const agentFeedSourceSchema = z.enum(AGENT_FEED_SOURCES);
export const agentFeedTargetTabSchema = z.enum(AGENT_FEED_TARGET_TABS);

export const updateAgentFeedItemSchema = z
  .object({
    read: z.boolean().optional(),
    starred: z.boolean().optional(),
    archived: z.boolean().optional(),
  })
  .strict()
  .refine(
    (v) =>
      v.read !== undefined ||
      v.starred !== undefined ||
      v.archived !== undefined,
    { message: "At least one of read, starred, or archived must be provided" },
  );

export interface AgentFeedItemDto {
  id: string;
  source: AgentFeedSource;
  title: string;
  body: string;
  full_body: string;
  meta: Record<string, unknown> | null;
  course_code: string | null;
  dedupe_key: string | null;
  read: boolean;
  read_at: string | null;
  starred: boolean;
  archived: boolean;
  jump_date: string | null;
  target_tab: AgentFeedTargetTab | null;
  created_at: string;
}

export interface ListAgentFeedResult {
  items: AgentFeedItemDto[];
  unreadCount: number;
  total: number;
}

export interface CreateAgentFeedItemInput {
  id?: string;
  source: AgentFeedSource;
  title: string;
  body: string;
  full_body?: string;
  meta?: Record<string, unknown> | null;
  course_code?: string | null;
  dedupe_key?: string | null;
  jump_date?: string | null;
  target_tab?: AgentFeedTargetTab | null;
  created_at?: string;
}

function parseMetaJson(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return { raw };
  } catch {
    return { raw };
  }
}

function toDto(row: AgentFeedItemRow): AgentFeedItemDto {
  const validTab =
    row.target_tab &&
    (AGENT_FEED_TARGET_TABS as readonly string[]).includes(row.target_tab)
      ? (row.target_tab as AgentFeedTargetTab)
      : null;

  return {
    id: row.id,
    source: row.source,
    title: row.title,
    body: row.body,
    full_body: row.full_body,
    meta: parseMetaJson(row.meta),
    course_code: row.course_code,
    dedupe_key: row.dedupe_key,
    read: row.read_at !== null,
    read_at: row.read_at,
    starred: row.starred === 1,
    archived: row.archived === 1,
    jump_date: row.jump_date,
    target_tab: validTab,
    created_at: row.created_at,
  };
}

function inferCourseCode(text: string): string | null {
  const match = /\b(261449|261306|206162|261441|\d{6})\b/.exec(text);
  return match?.[1] ?? null;
}

function inferJumpDate(text: string): string | null {
  const match = /\b(20\d{2}-\d{2}-\d{2})\b/.exec(text);
  if (!match?.[1]) return null;
  const parsed = dateStringSchema.safeParse(match[1]);
  return parsed.success ? parsed.data : null;
}

async function countUnreadActive(
  db: StudyOsDb,
  ownerId: string,
): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)` })
    .from(agentFeedItems)
    .where(
      and(
        eq(agentFeedItems.owner_id, ownerId),
        eq(agentFeedItems.archived, 0),
        isNull(agentFeedItems.read_at),
      ),
    );
  return Number(row?.count ?? 0);
}

/**
 * Inserts a new item into `agent_feed_items` scoped to `ownerId`.
 * Deduplicates silently when `dedupe_key` already exists for this owner.
 */
export async function createAgentFeedItem(
  db: StudyOsDb,
  input: CreateAgentFeedItemInput,
  options: { now?: Date; ownerId?: string } = {},
): Promise<AgentFeedItemDto | null> {
  const now = options.now ?? new Date();
  const ownerId = resolveOwnerId(options.ownerId);
  const createdAt = input.created_at ?? formatBangkokIso(now);

  if (input.dedupe_key) {
    const [existing] = await db
      .select()
      .from(agentFeedItems)
      .where(
        and(
          eq(agentFeedItems.owner_id, ownerId),
          eq(agentFeedItems.dedupe_key, input.dedupe_key),
        ),
      )
      .limit(1);
    if (existing) {
      return toDto(existing);
    }
  }

  const rawId =
    input.id?.trim() ||
    `af_${now.getTime()}_${randomBytes(3).toString("hex")}`;
  const id = scopeEntityId(rawId, ownerId);
  const fullBody = (input.full_body ?? input.body).trim();
  const shortBody = input.body.replace(/\s+/g, " ").trim().slice(0, 220);
  const combined = `${input.title}\n${fullBody}`;
  const courseCode =
    input.course_code !== undefined
      ? input.course_code
      : inferCourseCode(combined);
  const jumpDate =
    input.jump_date !== undefined ? input.jump_date : inferJumpDate(combined);

  const rowValues = {
    id,
    owner_id: ownerId,
    source: input.source,
    title: input.title.trim().slice(0, 200),
    body: shortBody || input.title.trim().slice(0, 200),
    full_body: fullBody || shortBody,
    meta: input.meta ? JSON.stringify(input.meta) : null,
    course_code: courseCode,
    dedupe_key: input.dedupe_key ?? null,
    read_at: null,
    starred: 0,
    archived: 0,
    jump_date: jumpDate,
    target_tab: input.target_tab ?? null,
    created_at: createdAt,
  };

  await db.insert(agentFeedItems).values(rowValues).onConflictDoNothing();

  const [saved] = await db
    .select()
    .from(agentFeedItems)
    .where(and(eq(agentFeedItems.owner_id, ownerId), eq(agentFeedItems.id, id)))
    .limit(1);
  return saved ? toDto(saved) : null;
}

export async function listAgentFeed(
  db: StudyOsDb,
  options: {
    limit?: number;
    source?: AgentFeedSource;
    include_archived?: boolean;
    ownerId?: string;
  } = {},
): Promise<ListAgentFeedResult> {
  const limit = Math.min(Math.max(Math.floor(options.limit ?? 20), 1), 100);
  const ownerId = resolveOwnerId(options.ownerId);
  const conditions = [eq(agentFeedItems.owner_id, ownerId)];

  if (!options.include_archived) {
    conditions.push(eq(agentFeedItems.archived, 0));
  }
  if (options.source) {
    conditions.push(eq(agentFeedItems.source, options.source));
  }

  const rows = await db
    .select()
    .from(agentFeedItems)
    .where(and(...conditions))
    .orderBy(desc(agentFeedItems.created_at), desc(agentFeedItems.id))
    .limit(limit);

  const unreadCount = await countUnreadActive(db, ownerId);
  return {
    items: rows.map(toDto),
    unreadCount,
    total: rows.length,
  };
}

export async function updateAgentFeedItem(
  db: StudyOsDb,
  id: string,
  rawPatch: unknown,
  options: { now?: Date; ownerId?: string } = {},
): Promise<{ item: AgentFeedItemDto; unreadCount: number }> {
  const patch = updateAgentFeedItemSchema.parse(rawPatch);
  const now = options.now ?? new Date();
  const ownerId = resolveOwnerId(options.ownerId);

  const [existing] = await db
    .select()
    .from(agentFeedItems)
    .where(and(eq(agentFeedItems.owner_id, ownerId), eq(agentFeedItems.id, id)))
    .limit(1);

  if (!existing) {
    throw new NotFoundError(`Agent feed item "${id}" not found`);
  }

  const nextReadAt =
    patch.read === undefined
      ? existing.read_at
      : patch.read
        ? existing.read_at ?? formatBangkokIso(now)
        : null;
  const nextStarred =
    patch.starred === undefined ? existing.starred : patch.starred ? 1 : 0;
  const nextArchived =
    patch.archived === undefined ? existing.archived : patch.archived ? 1 : 0;

  await db
    .update(agentFeedItems)
    .set({
      read_at: nextReadAt,
      starred: nextStarred,
      archived: nextArchived,
    })
    .where(and(eq(agentFeedItems.owner_id, ownerId), eq(agentFeedItems.id, id)));

  const [updated] = await db
    .select()
    .from(agentFeedItems)
    .where(and(eq(agentFeedItems.owner_id, ownerId), eq(agentFeedItems.id, id)))
    .limit(1);

  const unreadCount = await countUnreadActive(db, ownerId);
  return {
    item: toDto(updated ?? existing),
    unreadCount,
  };
}

export async function markAllAgentFeedRead(
  db: StudyOsDb,
  options: { now?: Date; ownerId?: string } = {},
): Promise<{ marked_count: number; unreadCount: number }> {
  const now = options.now ?? new Date();
  const ownerId = resolveOwnerId(options.ownerId);
  const readAt = formatBangkokIso(now);

  const beforeUnread = await countUnreadActive(db, ownerId);
  if (beforeUnread > 0) {
    await db
      .update(agentFeedItems)
      .set({ read_at: readAt })
      .where(
        and(
          eq(agentFeedItems.owner_id, ownerId),
          eq(agentFeedItems.archived, 0),
          isNull(agentFeedItems.read_at),
        ),
      );
  }

  return {
    marked_count: beforeUnread,
    unreadCount: 0,
  };
}

export async function archiveAgentFeedByDedupeKey(
  db: StudyOsDb,
  dedupeKey: string,
  options: { ownerId?: string } = {},
): Promise<void> {
  const ownerId = resolveOwnerId(options.ownerId);
  await db
    .update(agentFeedItems)
    .set({ archived: 1 })
    .where(
      and(
        eq(agentFeedItems.owner_id, ownerId),
        eq(agentFeedItems.dedupe_key, dedupeKey),
      ),
    );
}
