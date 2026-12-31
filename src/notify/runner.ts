import { randomBytes } from "node:crypto";
import { and, eq, isNotNull, ne } from "drizzle-orm";
import type { StudyOsDb } from "../db/client.js";
import {
  notificationLogs,
  tasks,
  type NotificationChannel,
} from "../db/schema.js";
import { getAgenda } from "../core/agenda.js";
import { createAgentFeedItem } from "../core/agent-feed.js";
import { isPrimaryOwner, OWNER_USER_ID, resolveOwnerId } from "../core/tenant.js";
import {
  BANGKOK_OFFSET,
  BANGKOK_TIMEZONE,
  computeDeadlineMetrics,
  extractBangkokDate,
  formatBangkokIso,
  todayBangkokDate,
} from "../core/time.js";
import {
  runNotificationsInputSchema,
  sendCustomNotificationInputSchema,
  type NotificationMode,
} from "../core/validators.js";
import {
  dispatchToChannel,
  resolveChannelsFromEnv,
  type ConfiguredChannel,
} from "./channels.js";
import {
  formatDeadlineAlert,
  formatMorningDigest,
  type DeadlineAlertWindow,
  type MorningTaskPreview,
  type NearestExamPreview,
} from "./formatter.js";
import { broadcastWebPush } from "./web-push.js";

const HOUR_MS = 60 * 60 * 1000;
const MORNING_TASK_WINDOW_MS = 72 * HOUR_MS;
const DEADLINE_24H_MS = 24 * HOUR_MS;
const DEADLINE_3H_MS = 3 * HOUR_MS;

export interface NotificationMessageItem {
  dedupe_key: string;
  summary: string;
  text: string;
  course_code?: string | null;
  due_date?: string | null;
}

export interface NotificationDeliveryRecord {
  dedupe_key: string;
  channel: NotificationChannel;
  status: "sent" | "would_send" | "skipped_duplicate";
}

export interface RunNotificationsResult {
  mode: NotificationMode;
  dry_run: boolean;
  timezone: string;
  as_of: string;
  date: string;
  configured_channels: NotificationChannel[];
  messages: NotificationMessageItem[];
  deliveries: NotificationDeliveryRecord[];
  sent_count: number;
  would_send_count: number;
  skipped_duplicate_count: number;
  warnings: string[];
}

export interface RunNotificationsDeps {
  now?: Date;
  ownerId?: string;
  env?: Record<string, string | undefined>;
  channels?: ConfiguredChannel[];
  fetchFn?: typeof fetch;
}

async function buildMorningMessages(
  db: StudyOsDb,
  targetDate: string,
  refNow: Date,
  ownerId: string = OWNER_USER_ID,
): Promise<NotificationMessageItem[]> {
  const agenda = await getAgenda(
    db,
    { date: targetDate },
    { now: refNow, ownerId },
  );

  const openDueTasks = await db
    .select()
    .from(tasks)
    .where(
      and(
        eq(tasks.owner_id, ownerId),
        ne(tasks.status, "done"),
        isNotNull(tasks.due_at),
      ),
    );

  const nowMs = refNow.getTime();
  const tasksDueWithin72h: MorningTaskPreview[] = [];
  let nearestExam: NearestExamPreview | null = null;
  let nearestExamMs = Number.POSITIVE_INFINITY;

  for (const t of openDueTasks) {
    if (!t.due_at) {
      continue;
    }
    const dueMs = Date.parse(t.due_at);
    if (!Number.isFinite(dueMs)) {
      continue;
    }
    const msRemaining = dueMs - nowMs;

    if (msRemaining <= MORNING_TASK_WINDOW_MS) {
      tasksDueWithin72h.push({
        id: t.id,
        course_code: t.course_code,
        title: t.title,
        due_at: t.due_at,
        weight_pct: t.weight_pct,
        ms_remaining: msRemaining,
        is_overdue: msRemaining < 0,
      });
    }

    if (t.type === "exam" && dueMs >= nowMs && dueMs < nearestExamMs) {
      nearestExamMs = dueMs;
      const metrics = computeDeadlineMetrics(t.due_at, refNow);
      nearestExam = {
        id: t.id,
        course_code: t.course_code,
        title: t.title,
        due_at: t.due_at,
        weight_pct: t.weight_pct,
        days_remaining: metrics.days_remaining,
      };
    }
  }

  tasksDueWithin72h.sort((a, b) => a.ms_remaining - b.ms_remaining);

  const text = formatMorningDigest({
    date: targetDate,
    classes: agenda.classes,
    nonClassSessions: agenda.non_class_sessions,
    tasksDueWithin72h,
    nearestExam,
  });

  return [
    {
      dedupe_key: `morning:${targetDate}`,
      summary: `Morning digest ${targetDate} (classes=${agenda.summary.class_count}, due72h=${tasksDueWithin72h.length})`,
      text,
    },
  ];
}

async function buildDeadlineAlertMessages(
  db: StudyOsDb,
  refNow: Date,
  ownerId: string = OWNER_USER_ID,
): Promise<NotificationMessageItem[]> {
  const openDueTasks = await db
    .select()
    .from(tasks)
    .where(
      and(
        eq(tasks.owner_id, ownerId),
        ne(tasks.status, "done"),
        isNotNull(tasks.due_at),
      ),
    );

  const nowMs = refNow.getTime();
  const candidates: Array<{
    dueMs: number;
    item: NotificationMessageItem;
  }> = [];

  for (const t of openDueTasks) {
    if (!t.due_at) {
      continue;
    }
    const dueMs = Date.parse(t.due_at);
    if (!Number.isFinite(dueMs)) {
      continue;
    }
    const msRemaining = dueMs - nowMs;
    if (msRemaining <= 0 || msRemaining > DEADLINE_24H_MS) {
      continue;
    }

    const alertWindow: DeadlineAlertWindow =
      msRemaining <= DEADLINE_3H_MS ? "3h" : "24h";
    const dedupeKey =
      alertWindow === "3h" ? `deadline3h:${t.id}` : `deadline24h:${t.id}`;

    const text = formatDeadlineAlert({
      id: t.id,
      course_code: t.course_code,
      title: t.title,
      due_at: t.due_at,
      weight_pct: t.weight_pct,
      window: alertWindow,
      ms_remaining: msRemaining,
    });

    candidates.push({
      dueMs,
      item: {
        dedupe_key: dedupeKey,
        summary: `Deadline ${alertWindow} alert: ${t.id} (${t.title})`,
        text,
        course_code: t.course_code,
        due_date: extractBangkokDate(t.due_at),
      },
    });
  }

  candidates.sort((a, b) => a.dueMs - b.dueMs);
  return candidates.map((c) => c.item);
}

export async function runNotifications(
  db: StudyOsDb,
  rawInput: unknown,
  deps: RunNotificationsDeps = {},
): Promise<RunNotificationsResult> {
  const input = runNotificationsInputSchema.parse(rawInput);
  const realNow = deps.now ?? new Date();
  const ownerId = resolveOwnerId(deps.ownerId);
  const todayBangkok = todayBangkokDate(realNow);
  const targetDate = input.date ?? todayBangkok;

  // If previewing another date explicitly in morning mode, anchor refNow to 07:30 +07:00 of that date.
  const refNow =
    input.date && input.date !== todayBangkok
      ? new Date(`${input.date}T07:30:00${BANGKOK_OFFSET}`)
      : realNow;

  const asOf = formatBangkokIso(refNow);
  const channels = isPrimaryOwner(ownerId)
    ? (deps.channels ?? resolveChannelsFromEnv(deps.env ?? process.env))
    : [];
  const fetchFn = deps.fetchFn ?? fetch;

  const messages =
    input.mode === "morning"
      ? await buildMorningMessages(db, targetDate, refNow, ownerId)
      : await buildDeadlineAlertMessages(db, refNow, ownerId);

  const warnings: string[] = [];
  const useAgentFallback = channels.length === 0;
  const effectiveChannels: Array<ConfiguredChannel | { channel: "agent" }> =
    useAgentFallback ? [{ channel: "agent" }] : channels;

  const deliveries: NotificationDeliveryRecord[] = [];
  let sentCount = 0;
  let wouldSendCount = 0;
  let skippedDuplicateCount = 0;

  for (const msg of messages) {
    let sentThisMessage = false;
    for (const ch of effectiveChannels) {
      const [existingLog] = await db
        .select({ dedupe_key: notificationLogs.dedupe_key })
        .from(notificationLogs)
        .where(
          and(
            eq(notificationLogs.owner_id, ownerId),
            eq(notificationLogs.dedupe_key, msg.dedupe_key),
            eq(notificationLogs.channel, ch.channel),
          ),
        )
        .limit(1);

      if (existingLog) {
        skippedDuplicateCount++;
        deliveries.push({
          dedupe_key: msg.dedupe_key,
          channel: ch.channel,
          status: "skipped_duplicate",
        });
        continue;
      }

      if (input.dry_run) {
        wouldSendCount++;
        deliveries.push({
          dedupe_key: msg.dedupe_key,
          channel: ch.channel,
          status: "would_send",
        });
        continue;
      }

      if (ch.channel !== "agent") {
        await dispatchToChannel(ch, msg.text, fetchFn);
      }
      await db
        .insert(notificationLogs)
        .values({
          dedupe_key: msg.dedupe_key,
          channel: ch.channel,
          owner_id: ownerId,
          sent_at: formatBangkokIso(realNow),
          summary:
            ch.channel === "agent" ? msg.text.slice(0, 600) : msg.summary,
        })
        .onConflictDoNothing();

      sentCount++;
      sentThisMessage = true;
      deliveries.push({
        dedupe_key: msg.dedupe_key,
        channel: ch.channel,
        status: "sent",
      });
    }

    if (!input.dry_run && sentThisMessage) {
      await createAgentFeedItem(
        db,
        {
          source: "cron",
          title:
            input.mode === "morning"
              ? `สรุปตารางเช้านี้ (${targetDate})`
              : msg.summary.replace(/^Deadline\s+/i, "เตือนเดดไลน์ "),
          body: msg.summary,
          full_body: msg.text,
          course_code: msg.course_code ?? null,
          dedupe_key: msg.dedupe_key,
          jump_date: msg.due_date ?? targetDate,
          target_tab: input.mode === "morning" ? "overview" : "tasks",
          meta: {
            tool: "run_notifications",
            mode: input.mode,
            dedupe_key: msg.dedupe_key,
            date: targetDate,
          },
        },
        { now: realNow, ownerId },
      );

      await broadcastWebPush(
        db,
        {
          title:
            input.mode === "morning"
              ? `📅 StudyOS เช้านี้ (${targetDate})`
              : "⏰ เตือนเดดไลน์ใกล้ถึง!",
          body: msg.text.slice(0, 260),
          url: input.mode === "morning" ? "/" : "/tasks",
          tag: msg.dedupe_key,
        },
        { env: deps.env, now: realNow, ownerId, fetchFn },
      );
    }
  }

  return {
    mode: input.mode,
    dry_run: input.dry_run,
    timezone: `${BANGKOK_TIMEZONE} (${BANGKOK_OFFSET})`,
    as_of: asOf,
    date: targetDate,
    configured_channels: effectiveChannels.map((c) => c.channel),
    messages,
    deliveries,
    sent_count: sentCount,
    would_send_count: wouldSendCount,
    skipped_duplicate_count: skippedDuplicateCount,
    warnings,
  };
}

export interface SendCustomNotificationResult {
  dry_run: boolean;
  timezone: string;
  as_of: string;
  dedupe_key: string;
  text: string;
  configured_channels: NotificationChannel[];
  deliveries: NotificationDeliveryRecord[];
  sent_count: number;
  would_send_count: number;
  warnings: string[];
}

/**
 * Dispatches an immediate custom reminder/alert to configured Telegram and/or Discord channels
 * and logs it in notification_logs.
 */
export async function sendCustomNotification(
  db: StudyOsDb,
  rawInput: unknown,
  deps: RunNotificationsDeps = {},
): Promise<SendCustomNotificationResult> {
  const input = sendCustomNotificationInputSchema.parse(rawInput);
  const realNow = deps.now ?? new Date();
  const ownerId = resolveOwnerId(deps.ownerId);
  const primaryOwner = isPrimaryOwner(ownerId);
  const asOf = formatBangkokIso(realNow);
  // External Telegram/Discord webhooks belong exclusively to the primary workspace owner.
  const allChannels = primaryOwner
    ? (deps.channels ?? resolveChannelsFromEnv(deps.env ?? process.env))
    : [];
  const selectedChannels =
    input.channel === "all"
      ? allChannels
      : allChannels.filter((c) => c.channel === input.channel);
  const fetchFn = deps.fetchFn ?? fetch;

  const text = input.title
    ? `🔔 ${input.title}\n${input.message}`
    : `🔔 ${input.message}`;
  const rawDedupeKey = `custom:${realNow.getTime()}:${randomBytes(4).toString("hex")}`;
  const dedupeKey = primaryOwner ? rawDedupeKey : `${ownerId}:${rawDedupeKey}`;
  const agentSummary = input.title
    ? `${input.title}\n${input.message}`.slice(0, 600)
    : input.message.slice(0, 600);
  const summary = input.title
    ? `Custom alert: ${input.title}`.slice(0, 200)
    : `Custom alert: ${input.message}`.slice(0, 200);

  const warnings: string[] = [];
  const deliverToAgentAsPrimary =
    input.channel === "agent" ||
    (input.channel === "all" && selectedChannels.length === 0);
  if (!deliverToAgentAsPrimary && selectedChannels.length === 0) {
    warnings.push(
      `Requested channel "${input.channel}" is not configured in environment secrets`,
    );
  }

  const deliveries: NotificationDeliveryRecord[] = [];
  let sentCount = 0;
  let wouldSendCount = 0;

  // Always record in dashboard Agent Feed (`channel = 'agent'`) on real sends so Gemini
  // alerts appear immediately in the StudyOS left sidebar even without external webhooks.
  if (!input.dry_run) {
    await db
      .insert(notificationLogs)
      .values({
        dedupe_key: dedupeKey,
        channel: "agent",
        owner_id: ownerId,
        sent_at: asOf,
        summary: agentSummary,
      })
      .onConflictDoNothing();
    if (deliverToAgentAsPrimary) {
      sentCount++;
      deliveries.push({
        dedupe_key: dedupeKey,
        channel: "agent",
        status: "sent",
      });
    }
  } else if (deliverToAgentAsPrimary) {
    wouldSendCount++;
    deliveries.push({
      dedupe_key: dedupeKey,
      channel: "agent",
      status: "would_send",
    });
  }

  for (const ch of deliverToAgentAsPrimary ? [] : selectedChannels) {
    if (input.dry_run) {
      wouldSendCount++;
      deliveries.push({
        dedupe_key: dedupeKey,
        channel: ch.channel,
        status: "would_send",
      });
      continue;
    }

    await dispatchToChannel(ch, text, fetchFn);
    await db
      .insert(notificationLogs)
      .values({
        dedupe_key: dedupeKey,
        channel: ch.channel,
        owner_id: ownerId,
        sent_at: asOf,
        summary,
      })
      .onConflictDoNothing();

    sentCount++;
    deliveries.push({
      dedupe_key: dedupeKey,
      channel: ch.channel,
      status: "sent",
    });
  }

  if (!input.dry_run) {
    await createAgentFeedItem(
      db,
      {
        source: "mcp",
        title: input.title?.trim() || "Gemini แจ้งเตือน",
        body: input.message,
        full_body: input.message,
        dedupe_key: dedupeKey,
        target_tab: "overview",
        meta: {
          tool: "send_notification",
          channel: input.channel,
          dedupe_key: dedupeKey,
          ...(input.references && input.references.length > 0
            ? { references: input.references }
            : {}),
        },
      },
      { now: realNow, ownerId },
    );

    await broadcastWebPush(
      db,
      {
        title: input.title ? `🔔 ${input.title}` : "🔔 Gemini แจ้งเตือน",
        body: input.message.slice(0, 260),
        url: "/",
        tag: dedupeKey,
      },
      { env: deps.env, now: realNow, ownerId, fetchFn },
    );
  }

  return {
    dry_run: input.dry_run,
    timezone: `${BANGKOK_TIMEZONE} (${BANGKOK_OFFSET})`,
    as_of: asOf,
    dedupe_key: dedupeKey,
    text,
    configured_channels: deliverToAgentAsPrimary
      ? ["agent"]
      : selectedChannels.map((c) => c.channel),
    deliveries,
    sent_count: sentCount,
    would_send_count: wouldSendCount,
    warnings,
  };
}
