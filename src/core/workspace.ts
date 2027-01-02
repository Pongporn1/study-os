import { randomBytes } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { StudyOsDb } from "../db/client.js";
import {
  AGENT_FEED_SOURCES,
  AGENT_SCHEDULE_MODES,
  studyAgents,
  WORKSPACE_AVATAR_COLORS,
  WORKSPACE_MEMBER_ROLES,
  WORKSPACE_MODES,
  workspaceMembers,
  workspaceProfiles,
  type AgentFeedSource,
  type AgentScheduleMode,
  type StudyAgentRow,
  type WorkspaceAvatarColor,
  type WorkspaceMemberRole,
  type WorkspaceMemberRow,
  type WorkspaceMode,
  type WorkspaceProfileRow,
} from "../db/schema.js";
import { createAgentFeedItem } from "./agent-feed.js";
import {
  isPrimaryOwner,
  resolveOwnerId,
  scopeEntityId,
  workspaceProfileIdForOwner,
} from "./tenant.js";
import { formatBangkokIso } from "./time.js";
import { NotFoundError } from "./validators.js";
import { broadcastWebPush } from "../notify/web-push.js";

export const workspaceProfilePatchSchema = z
  .object({
    display_name: z.string().trim().min(1).max(80).optional(),
    email: z.string().trim().max(160).nullable().optional(),
    role_title: z.string().trim().max(120).nullable().optional(),
    workspace_name: z.string().trim().min(1).max(120).optional(),
    workspace_mode: z.enum(WORKSPACE_MODES).optional(),
    avatar_color: z.enum(WORKSPACE_AVATAR_COLORS).optional(),
    avatar_url: z.string().trim().max(1000).nullable().optional(),
    regenerate_share_code: z.boolean().optional(),
  })
  .strict();

export const upsertWorkspaceMemberSchema = z
  .object({
    id: z.string().trim().min(1).max(80).optional(),
    name: z.string().trim().min(1).max(80),
    email: z.string().trim().max(160).nullable().optional(),
    role: z.enum(WORKSPACE_MEMBER_ROLES).default("editor"),
    department: z.string().trim().max(100).nullable().optional(),
    avatar_color: z.enum(WORKSPACE_AVATAR_COLORS).default("blue"),
    status: z.enum(["active", "invited"]).default("active"),
  })
  .strict();

export const agentAvatarConfigSchema = z
  .object({
    // BoardUI Folded-Paper Avatar fields (v3) + legacy v2 compatibility
    shape: z
      .enum([
        "star",
        "heart",
        "cloud",
        "diamond",
        "shield",
        "slender",
        "pocket",
        "petal",
        "flower",
        // Legacy v2 shapes kept accepted for existing records
        "clover",
        "squircle",
        "blob",
        "cat",
        "ticket",
        "drop",
      ])
      .default("star"),
    expression: z
      .enum([
        "neutral",
        "happy",
        "angry",
        "thinking",
        "shook",
        "curious",
        "wink",
        "sleepy",
        "sad",
        "worried",
        "skeptical",
        "focused",
        "excited",
        "calm",
        "shy",
        "confused",
        // Legacy v2 expressions kept accepted for existing records
        "smile",
        "sparkle",
      ])
      .default("neutral"),
    color: z.string().trim().min(1).max(32).default("#437EF7"),
    language: z.string().trim().min(1).max(24).default("auto"),
    notifyEnabled: z.boolean().default(true),
    voiceName: z.string().trim().min(1).max(160).default("system"),
    playbackRate: z.number().min(0.5).max(2).default(1),
    // Legacy compatibility fields
    type: z.string().trim().min(1).max(32).optional(),
    face: z.enum(["eyes", "mouth"]).optional(),
    shading: z.enum(["crisp", "smooth", "plastic", "fabric", "flat"]).optional(),
    hat: z.enum(["none", "beret", "beanie", "party", "crown"]).optional(),
    glasses: z.enum(["none", "round", "square", "shades"]).optional(),
    headphones: z.boolean().optional(),
    bowTie: z.boolean().optional(),
    accessoryColor: z.string().trim().min(1).max(32).optional(),
  })
  .partial();

export const upsertStudyAgentSchema = z
  .object({
    id: z.string().trim().min(1).max(80).optional(),
    name: z.string().trim().min(1).max(80),
    short_name: z.string().trim().min(1).max(40).optional(),
    source_key: z.enum(AGENT_FEED_SOURCES).default("mcp"),
    scope: z.enum(WORKSPACE_MODES).default("personal"),
    role_description: z.string().trim().max(240).default(""),
    system_prompt: z.string().trim().max(4000).default(""),
    model: z.string().trim().min(1).max(80).default("gemini-2.5-pro"),
    tools: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
    schedule_mode: z.enum(AGENT_SCHEDULE_MODES).default("manual"),
    avatar_config: agentAvatarConfigSchema.optional(),
    enabled: z.boolean().default(true),
  })
  .strict();

export const runStudyAgentSchema = z
  .object({
    message: z.string().trim().min(1).max(2000).optional(),
    title: z.string().trim().min(1).max(200).optional(),
  })
  .strict();

export interface StudyAgentDto {
  id: string;
  name: string;
  short_name: string;
  source_key: AgentFeedSource;
  scope: WorkspaceMode;
  role_description: string;
  system_prompt: string;
  model: string;
  tools: string[];
  schedule_mode: AgentScheduleMode;
  avatar_config: Record<string, unknown>;
  enabled: boolean;
  is_builtin: boolean;
  created_at: string;
  updated_at: string;
}

export interface WorkspaceSnapshot {
  profile: WorkspaceProfileRow;
  members: WorkspaceMemberRow[];
  agents: StudyAgentDto[];
}

const DEFAULT_AGENTS: Array<{
  id: string;
  name: string;
  short_name: string;
  source_key: AgentFeedSource;
  scope: WorkspaceMode;
  role_description: string;
  system_prompt: string;
  model: string;
  tools: string[];
  schedule_mode: AgentScheduleMode;
  avatar_config: Record<string, unknown>;
}> = [
  {
    id: "agent-mcp",
    name: "โบ (Gemini MCP)",
    short_name: "โบ · Gemini",
    source_key: "mcp",
    scope: "personal",
    role_description: "ผู้ช่วยหลักสรุปเดดไลน์ วางแผนอ่านสอบ และส่งแจ้งเตือนผ่าน MCP",
    system_prompt:
      "You are Bo, the personal StudyOS MCP assistant. Track deadlines, exams, and course files accurately in Asia/Bangkok (+07:00) and cite exact source files when alerting.",
    model: "gemini-2.5-pro",
    tools: ["calendar", "tasks", "courses", "notifications", "proposals"],
    schedule_mode: "manual",
    avatar_config: {
      shape: "star",
      expression: "thinking",
      color: "#f47327",
      language: "auto",
      notifyEnabled: true,
      voiceName: "system",
      playbackRate: 1,
    },
  },
  {
    id: "agent-drive",
    name: "Google Drive Sync",
    short_name: "Drive Sync",
    source_key: "drive",
    scope: "team",
    role_description: "เฝ้าโฟลเดอร์ชีทและสไลด์รายวิชา อัปเดตเอกสารใหม่ให้ทั้งทีมอัตโนมัติ",
    system_prompt:
      "Monitor shared Google Drive course folders for new PDF handouts, annotated notes, and slide decks. Catalog each file into resources and alert the workspace.",
    model: "gemini-2.5-flash",
    tools: ["drive", "courses", "notifications"],
    schedule_mode: "drive_watch",
    avatar_config: {
      shape: "cloud",
      expression: "curious",
      color: "#27b5a2",
      language: "auto",
      notifyEnabled: true,
      voiceName: "system",
      playbackRate: 1,
    },
  },
  {
    id: "agent-cron",
    name: "StudyOS Cron",
    short_name: "StudyOS Cron",
    source_key: "cron",
    scope: "organization",
    role_description: "สรุปตารางเช้า 07:30 และเตือนงานด่วนล่วงหน้า 24 ชม. / 3 ชม.",
    system_prompt:
      "Run deterministic morning digests at 07:30 +07:00 and deadline alerts every 3 hours with strict deduplication.",
    model: "deterministic-cron",
    tools: ["calendar", "tasks", "notifications"],
    schedule_mode: "morning_digest",
    avatar_config: {
      shape: "shield",
      expression: "neutral",
      color: "#1bb4ce",
      language: "th",
      notifyEnabled: true,
      voiceName: "system",
      playbackRate: 1,
    },
  },
  {
    id: "agent-proposal",
    name: "Proposal Gate",
    short_name: "Proposal Bot",
    source_key: "proposal",
    scope: "organization",
    role_description: "คัดกรองไฟล์ Syllabus / ตารางใหม่ก่อนอนุมัติลงฐานข้อมูลจริง (HITL)",
    system_prompt:
      "Stage incoming syllabus PDFs, JSON schedules, and team updates as diff proposals for human review before mutating canonical tables.",
    model: "gemini-2.5-flash",
    tools: ["proposals", "courses", "calendar", "tasks"],
    schedule_mode: "manual",
    avatar_config: {
      shape: "flower",
      expression: "happy",
      color: "#8554F6",
      language: "th",
      notifyEnabled: true,
      voiceName: "system",
      playbackRate: 1,
    },
  },
];

function safeParseArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

function safeParseObj(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function toAgentDto(row: StudyAgentRow): StudyAgentDto {
  return {
    id: row.id,
    name: row.name,
    short_name: row.short_name,
    source_key: row.source_key,
    scope: row.scope,
    role_description: row.role_description,
    system_prompt: row.system_prompt,
    model: row.model,
    tools: safeParseArray(row.tools_json),
    schedule_mode: row.schedule_mode,
    avatar_config: safeParseObj(row.avatar_config_json),
    enabled: row.enabled === 1,
    is_builtin: row.is_builtin === 1,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export interface WorkspaceUserDefaults {
  displayName?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
}

export async function ensureDefaultWorkspace(
  db: StudyOsDb,
  now: Date = new Date(),
  ownerIdInput?: string,
  defaults?: WorkspaceUserDefaults,
): Promise<WorkspaceProfileRow> {
  const ownerId = resolveOwnerId(ownerIdInput);
  const profileId = workspaceProfileIdForOwner(ownerId);

  const [existing] = await db
    .select()
    .from(workspaceProfiles)
    .where(eq(workspaceProfiles.id, profileId))
    .limit(1);
  if (existing) return existing;

  const timestamp = formatBangkokIso(now);
  const primary = isPrimaryOwner(ownerId);
  const fallbackName = primary
    ? "Pongporn"
    : defaults?.displayName?.trim() ||
      defaults?.email?.split("@")[0] ||
      "StudyOS User";

  const created: WorkspaceProfileRow = {
    id: profileId,
    owner_id: ownerId,
    display_name: fallbackName,
    email: defaults?.email ?? null,
    role_title: primary ? "CPE Student · Workspace Owner" : "Personal Account",
    workspace_name: primary
      ? "StudyOS Workspace"
      : `${fallbackName}'s StudyOS`,
    workspace_mode: "personal",
    avatar_color: "blue",
    avatar_url: defaults?.avatarUrl ?? null,
    share_code: `sos_${randomBytes(4).toString("hex")}`,
    updated_at: timestamp,
  };
  await db.insert(workspaceProfiles).values(created).onConflictDoNothing();
  const [row] = await db
    .select()
    .from(workspaceProfiles)
    .where(eq(workspaceProfiles.id, profileId))
    .limit(1);
  return row ?? created;
}

export async function ensureDefaultAgents(
  db: StudyOsDb,
  now: Date = new Date(),
  ownerIdInput?: string,
): Promise<StudyAgentDto[]> {
  const ownerId = resolveOwnerId(ownerIdInput);
  const existing = await db
    .select()
    .from(studyAgents)
    .where(eq(studyAgents.owner_id, ownerId))
    .orderBy(asc(studyAgents.created_at));
  if (existing.length > 0) {
    return existing.map(toAgentDto);
  }

  const timestamp = formatBangkokIso(now);
  for (let i = 0; i < DEFAULT_AGENTS.length; i += 1) {
    const def = DEFAULT_AGENTS[i]!;
    await db
      .insert(studyAgents)
      .values({
        id: scopeEntityId(def.id, ownerId),
        owner_id: ownerId,
        name: def.name,
        short_name: def.short_name,
        source_key: def.source_key,
        scope: def.scope,
        role_description: def.role_description,
        system_prompt: def.system_prompt,
        model: def.model,
        tools_json: JSON.stringify(def.tools),
        schedule_mode: def.schedule_mode,
        avatar_config_json: JSON.stringify(def.avatar_config),
        enabled: 1,
        is_builtin: 1,
        created_at: timestamp,
        updated_at: timestamp,
      })
      .onConflictDoNothing();
  }

  const rows = await db
    .select()
    .from(studyAgents)
    .where(eq(studyAgents.owner_id, ownerId))
    .orderBy(asc(studyAgents.created_at));
  return rows.map(toAgentDto);
}

export async function getWorkspaceSnapshot(
  db: StudyOsDb,
  options: { now?: Date; ownerId?: string; userDefaults?: WorkspaceUserDefaults } = {},
): Promise<WorkspaceSnapshot> {
  const now = options.now ?? new Date();
  const ownerId = resolveOwnerId(options.ownerId);
  const [profile, members, agents] = await Promise.all([
    ensureDefaultWorkspace(db, now, ownerId, options.userDefaults),
    db
      .select()
      .from(workspaceMembers)
      .where(eq(workspaceMembers.owner_id, ownerId))
      .orderBy(asc(workspaceMembers.created_at)),
    ensureDefaultAgents(db, now, ownerId),
  ]);
  return { profile, members, agents };
}

export async function updateWorkspaceProfile(
  db: StudyOsDb,
  rawInput: unknown,
  options: { now?: Date; ownerId?: string; userDefaults?: WorkspaceUserDefaults } = {},
): Promise<WorkspaceProfileRow> {
  const patch = workspaceProfilePatchSchema.parse(rawInput);
  const now = options.now ?? new Date();
  const ownerId = resolveOwnerId(options.ownerId);
  const profileId = workspaceProfileIdForOwner(ownerId);
  const existing = await ensureDefaultWorkspace(
    db,
    now,
    ownerId,
    options.userDefaults,
  );
  const timestamp = formatBangkokIso(now);

  const next: WorkspaceProfileRow = {
    ...existing,
    display_name: patch.display_name ?? existing.display_name,
    email: patch.email !== undefined ? patch.email : existing.email,
    role_title:
      patch.role_title !== undefined ? patch.role_title : existing.role_title,
    workspace_name: patch.workspace_name ?? existing.workspace_name,
    workspace_mode: patch.workspace_mode ?? existing.workspace_mode,
    avatar_color: patch.avatar_color ?? existing.avatar_color,
    avatar_url:
      patch.avatar_url !== undefined ? patch.avatar_url : existing.avatar_url,
    share_code: patch.regenerate_share_code
      ? `sos_${randomBytes(4).toString("hex")}`
      : existing.share_code,
    updated_at: timestamp,
  };

  await db
    .update(workspaceProfiles)
    .set({
      display_name: next.display_name,
      email: next.email,
      role_title: next.role_title,
      workspace_name: next.workspace_name,
      workspace_mode: next.workspace_mode,
      avatar_color: next.avatar_color,
      avatar_url: next.avatar_url,
      share_code: next.share_code,
      updated_at: next.updated_at,
    })
    .where(
      and(
        eq(workspaceProfiles.owner_id, ownerId),
        eq(workspaceProfiles.id, profileId),
      ),
    );

  return next;
}

export async function upsertWorkspaceMember(
  db: StudyOsDb,
  rawInput: unknown,
  options: { now?: Date; ownerId?: string } = {},
): Promise<{ action: "created" | "updated"; member: WorkspaceMemberRow }> {
  const input = upsertWorkspaceMemberSchema.parse(rawInput);
  const now = options.now ?? new Date();
  const ownerId = resolveOwnerId(options.ownerId);
  const timestamp = formatBangkokIso(now);
  const rawId =
    input.id ?? `mem_${now.getTime()}_${randomBytes(3).toString("hex")}`;
  const id = scopeEntityId(rawId, ownerId);

  const [existing] = await db
    .select()
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.owner_id, ownerId), eq(workspaceMembers.id, id)))
    .limit(1);

  if (!existing) {
    const row: WorkspaceMemberRow = {
      id,
      owner_id: ownerId,
      name: input.name,
      email: input.email ?? null,
      role: input.role as WorkspaceMemberRole,
      department: input.department ?? null,
      avatar_color: input.avatar_color as WorkspaceAvatarColor,
      status: input.status,
      created_at: timestamp,
    };
    await db.insert(workspaceMembers).values(row);
    return { action: "created", member: row };
  }

  const updated: WorkspaceMemberRow = {
    ...existing,
    name: input.name,
    email: input.email !== undefined ? input.email : existing.email,
    role: input.role as WorkspaceMemberRole,
    department:
      input.department !== undefined ? input.department : existing.department,
    avatar_color: input.avatar_color as WorkspaceAvatarColor,
    status: input.status,
  };
  await db
    .update(workspaceMembers)
    .set({
      name: updated.name,
      email: updated.email,
      role: updated.role,
      department: updated.department,
      avatar_color: updated.avatar_color,
      status: updated.status,
    })
    .where(
      and(eq(workspaceMembers.owner_id, ownerId), eq(workspaceMembers.id, id)),
    );
  return { action: "updated", member: updated };
}

export async function deleteWorkspaceMember(
  db: StudyOsDb,
  id: string,
  options: { ownerId?: string } = {},
): Promise<{ deleted: true; id: string }> {
  const ownerId = resolveOwnerId(options.ownerId);
  const [existing] = await db
    .select()
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.owner_id, ownerId), eq(workspaceMembers.id, id)))
    .limit(1);
  if (!existing) {
    throw new NotFoundError(`Member "${id}" not found`);
  }
  await db
    .delete(workspaceMembers)
    .where(and(eq(workspaceMembers.owner_id, ownerId), eq(workspaceMembers.id, id)));
  return { deleted: true, id };
}

export async function upsertStudyAgent(
  db: StudyOsDb,
  rawInput: unknown,
  options: { now?: Date; ownerId?: string } = {},
): Promise<{ action: "created" | "updated"; agent: StudyAgentDto }> {
  const input = upsertStudyAgentSchema.parse(rawInput);
  const now = options.now ?? new Date();
  const ownerId = resolveOwnerId(options.ownerId);
  await ensureDefaultAgents(db, now, ownerId);
  const timestamp = formatBangkokIso(now);

  const rawId =
    input.id ?? `agent_${now.getTime()}_${randomBytes(3).toString("hex")}`;
  const id = scopeEntityId(rawId, ownerId);
  const [existing] = await db
    .select()
    .from(studyAgents)
    .where(and(eq(studyAgents.owner_id, ownerId), eq(studyAgents.id, id)))
    .limit(1);

  const shortName = input.short_name?.trim() || input.name.slice(0, 22);

  if (!existing) {
    const row: StudyAgentRow = {
      id,
      owner_id: ownerId,
      name: input.name,
      short_name: shortName,
      source_key: input.source_key,
      scope: input.scope,
      role_description: input.role_description,
      system_prompt: input.system_prompt,
      model: input.model,
      tools_json: JSON.stringify(input.tools),
      schedule_mode: input.schedule_mode,
      avatar_config_json: JSON.stringify(input.avatar_config ?? {}),
      enabled: input.enabled ? 1 : 0,
      is_builtin: 0,
      created_at: timestamp,
      updated_at: timestamp,
    };
    await db.insert(studyAgents).values(row);
    return { action: "created", agent: toAgentDto(row) };
  }

  const mergedAvatar = {
    ...safeParseObj(existing.avatar_config_json),
    ...(input.avatar_config ?? {}),
  };

  await db
    .update(studyAgents)
    .set({
      name: input.name,
      short_name: shortName,
      source_key: input.source_key,
      scope: input.scope,
      role_description: input.role_description,
      system_prompt: input.system_prompt,
      model: input.model,
      tools_json: JSON.stringify(input.tools),
      schedule_mode: input.schedule_mode,
      avatar_config_json: JSON.stringify(mergedAvatar),
      enabled: input.enabled ? 1 : 0,
      updated_at: timestamp,
    })
    .where(and(eq(studyAgents.owner_id, ownerId), eq(studyAgents.id, id)));

  const [updated] = await db
    .select()
    .from(studyAgents)
    .where(and(eq(studyAgents.owner_id, ownerId), eq(studyAgents.id, id)))
    .limit(1);

  return { action: "updated", agent: toAgentDto(updated ?? existing) };
}

export async function deleteStudyAgent(
  db: StudyOsDb,
  id: string,
  options: { ownerId?: string } = {},
): Promise<{ deleted: true; id: string }> {
  const ownerId = resolveOwnerId(options.ownerId);
  const [existing] = await db
    .select()
    .from(studyAgents)
    .where(and(eq(studyAgents.owner_id, ownerId), eq(studyAgents.id, id)))
    .limit(1);
  if (!existing) {
    throw new NotFoundError(`Agent "${id}" not found`);
  }
  if (existing.is_builtin === 1) {
    throw new Error("Cannot delete a built-in system agent; disable it instead.");
  }
  await db
    .delete(studyAgents)
    .where(and(eq(studyAgents.owner_id, ownerId), eq(studyAgents.id, id)));
  return { deleted: true, id };
}

export async function runStudyAgentNow(
  db: StudyOsDb,
  id: string,
  rawInput: unknown,
  deps: {
    now?: Date;
    ownerId?: string;
    env?: Record<string, string | undefined>;
    fetchFn?: typeof fetch;
  } = {},
): Promise<{ ok: true; feed_item_id: string | null; agent: StudyAgentDto }> {
  const input = runStudyAgentSchema.parse(rawInput ?? {});
  const now = deps.now ?? new Date();
  const ownerId = resolveOwnerId(deps.ownerId);
  await ensureDefaultAgents(db, now, ownerId);

  const [row] = await db
    .select()
    .from(studyAgents)
    .where(and(eq(studyAgents.owner_id, ownerId), eq(studyAgents.id, id)))
    .limit(1);
  if (!row) {
    throw new NotFoundError(`Agent "${id}" not found`);
  }
  const agent = toAgentDto(row);

  const title = input.title ?? `${agent.name} · รายงานสถานะ`;
  const scopeLabel =
    agent.scope === "organization"
      ? "องค์กร"
      : agent.scope === "team"
        ? "ทีม"
        : "ส่วนบุคคล";
  const body =
    input.message ??
    `${agent.role_description || "Agent พร้อมทำงาน"}\n\nโมเดล: ${agent.model} · โหมด: ${scopeLabel} · เครื่องมือ: ${agent.tools.join(", ") || "พื้นฐาน"}`;

  const feedItem = await createAgentFeedItem(
    db,
    {
      source: agent.source_key,
      title,
      body,
      full_body: body,
      target_tab: "overview",
      meta: {
        tool: "agent_studio_run",
        agent_id: agent.id,
        agent_name: agent.name,
        model: agent.model,
        scope: agent.scope,
      },
    },
    { now, ownerId },
  );

  await broadcastWebPush(
    db,
    {
      title: `🤖 ${title}`,
      body: body.slice(0, 220),
      url: "/",
      tag: `agent-run-${agent.id}-${now.getTime()}`,
    },
    { env: deps.env, now, ownerId, fetchFn: deps.fetchFn },
  );

  return {
    ok: true,
    feed_item_id: feedItem?.id ?? null,
    agent,
  };
}
