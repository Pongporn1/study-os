import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { StudyOsDb } from "../db/client.js";
import {
  driveWatchedFolders,
  notificationLogs,
  resources,
  type NotificationChannel,
  type ResourceKind,
} from "../db/schema.js";
import { OWNER_USER_ID } from "../core/tenant.js";
import {
  BANGKOK_OFFSET,
  BANGKOK_TIMEZONE,
  formatBangkokIso,
} from "../core/time.js";
import { checkDriveUpdatesInputSchema } from "../ingest/schema.js";
import {
  dispatchToChannel,
  resolveChannelsFromEnv,
  type ConfiguredChannel,
} from "../notify/channels.js";
import { createAgentFeedItem } from "../core/agent-feed.js";
import { inferResourceCategory } from "../core/resources.js";
import { formatDriveNewFileAlert } from "../notify/formatter.js";
import { broadcastWebPush } from "../notify/web-push.js";

const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_DRIVE_FILES_ENDPOINT = "https://www.googleapis.com/drive/v3/files";

const googleDriveOAuthEnvSchema = z.object({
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
  expires_in: z.number().optional(),
});

// Isolate-level OAuth access token cache so video Range scrubbing reuses the token without round-trips
const driveTokenCache = new Map<
  string,
  { accessToken: string; expiresAtMs: number }
>();

const driveFileSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  mimeType: z.string().optional().default("application/octet-stream"),
  modifiedTime: z.string().optional().default(""),
  webViewLink: z.string().optional(),
  size: z.string().optional(),
});

const driveListResponseSchema = z.object({
  files: z.array(driveFileSchema).default([]),
  nextPageToken: z.string().optional(),
});

const knownFileIdsSchema = z.array(z.string());

export interface DriveFileEntry {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  webViewLink: string;
  size?: number | null;
  subfolder?: string | null;
}

export interface DriveFileTextResult {
  text: string;
  truncated: boolean;
  byteLength: number;
}

export interface DriveApiClient {
  listFolderFiles(folderId: string): Promise<DriveFileEntry[]>;
  readFileText?(
    fileId: string,
    mimeType?: string | null,
    maxBytes?: number,
  ): Promise<DriveFileTextResult>;
  streamFileMedia?(
    fileId: string,
    rangeHeader?: string | null,
  ): Promise<Response>;
}

/**
 * Extracts a Google Drive / Docs file or folder ID from a stored drive_file_id or URL.
 */
export function extractDriveFileId(
  driveFileId: string | null | undefined,
  url: string | null | undefined,
): string | null {
  const direct = driveFileId?.trim();
  if (direct && /^[a-zA-Z0-9_-]{10,}$/.test(direct)) {
    return direct;
  }
  if (!url) return null;
  const patterns = [
    /\/file\/d\/([a-zA-Z0-9_-]{10,})/,
    /\/folders\/([a-zA-Z0-9_-]{10,})/,
    /\/(?:document|spreadsheets|presentation)\/d\/([a-zA-Z0-9_-]{10,})/,
    /[?&]id=([a-zA-Z0-9_-]{10,})/,
  ];
  for (const re of patterns) {
    const m = re.exec(url);
    if (m?.[1]) return m[1];
  }
  return null;
}

export interface GoogleDriveClientConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  fetchFn?: typeof fetch;
}

export class GoogleDriveFetchClient implements DriveApiClient {
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly refreshToken: string;
  private readonly fetchFn: typeof fetch;
  private cachedAccessToken: string | null = null;

  constructor(config: GoogleDriveClientConfig) {
    this.clientId = config.clientId;
    this.clientSecret = config.clientSecret;
    this.refreshToken = config.refreshToken;
    const rawFetch = config.fetchFn ?? globalThis.fetch;
    this.fetchFn = (input, init) => rawFetch(input, init);
  }

  private tokenCacheKey(): string {
    return `${this.clientId}:${this.refreshToken.slice(-12)}`;
  }

  private async getAccessToken(forceRefresh = false): Promise<string> {
    const cacheKey = this.tokenCacheKey();
    const nowMs = Date.now();
    if (!forceRefresh) {
      if (this.cachedAccessToken) {
        return this.cachedAccessToken;
      }
      const shared = driveTokenCache.get(cacheKey);
      if (shared && shared.expiresAtMs > nowMs + 30_000) {
        this.cachedAccessToken = shared.accessToken;
        return shared.accessToken;
      }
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

    const raw: unknown = await response.json();
    const parsed = oauthTokenResponseSchema.parse(raw);
    const ttlMs = Math.max((parsed.expires_in ?? 3000) - 60, 60) * 1000;
    this.cachedAccessToken = parsed.access_token;
    driveTokenCache.set(cacheKey, {
      accessToken: parsed.access_token,
      expiresAtMs: nowMs + ttlMs,
    });
    return parsed.access_token;
  }

  async listFolderFiles(folderId: string): Promise<DriveFileEntry[]> {
    const token = await this.getAccessToken();
    const safeFolderId = folderId.replace(/'/g, "\\'");
    const allFiles: DriveFileEntry[] = [];
    let pageToken: string | undefined;

    do {
      const params = new URLSearchParams({
        q: `'${safeFolderId}' in parents and trashed = false`,
        fields:
          "nextPageToken,files(id,name,mimeType,modifiedTime,webViewLink,size)",
        orderBy: "modifiedTime desc",
        pageSize: "100",
        supportsAllDrives: "true",
        includeItemsFromAllDrives: "true",
      });
      if (pageToken) {
        params.set("pageToken", pageToken);
      }

      const response = await this.fetchFn(
        `${GOOGLE_DRIVE_FILES_ENDPOINT}?${params.toString()}`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${token}` },
        },
      );

      if (!response.ok) {
        throw new Error(
          `Google Drive files.list failed with HTTP ${response.status}`,
        );
      }

      const raw: unknown = await response.json();
      const parsed = driveListResponseSchema.parse(raw);

      for (const f of parsed.files) {
        const parsedSize = f.size ? Number.parseInt(f.size, 10) : null;
        allFiles.push({
          id: f.id,
          name: f.name,
          mimeType: f.mimeType,
          modifiedTime: f.modifiedTime,
          webViewLink:
            f.webViewLink ?? `https://drive.google.com/file/d/${f.id}/view`,
          size: Number.isFinite(parsedSize) ? parsedSize : null,
        });
      }

      pageToken = parsed.nextPageToken;
    } while (pageToken);

    return allFiles;
  }

  async readFileText(
    fileId: string,
    mimeType?: string | null,
    maxBytes = 256 * 1024,
  ): Promise<DriveFileTextResult> {
    const token = await this.getAccessToken();
    const isGoogleDoc = mimeType === "application/vnd.google-apps.document";
    const endpoint = isGoogleDoc
      ? `${GOOGLE_DRIVE_FILES_ENDPOINT}/${encodeURIComponent(fileId)}/export?mimeType=text/markdown`
      : `${GOOGLE_DRIVE_FILES_ENDPOINT}/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;

    const response = await this.fetchFn(endpoint, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!response.ok) {
      throw new Error(
        `Google Drive file read failed with HTTP ${response.status}`,
      );
    }

    const buf = new Uint8Array(await response.arrayBuffer());
    const truncated = buf.byteLength > maxBytes;
    const slice = truncated ? buf.subarray(0, maxBytes) : buf;
    const text = new TextDecoder("utf-8", { fatal: false }).decode(slice);
    return { text, truncated, byteLength: buf.byteLength };
  }

  async streamFileMedia(
    fileId: string,
    rangeHeader?: string | null,
  ): Promise<Response> {
    const endpoint = `${GOOGLE_DRIVE_FILES_ENDPOINT}/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
    const run = async (token: string) => {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
      };
      if (rangeHeader && /^bytes=\d*-\d*(,\s*\d*-\d*)*$/i.test(rangeHeader.trim())) {
        headers["Range"] = rangeHeader.trim();
      }
      return this.fetchFn(endpoint, { method: "GET", headers });
    };

    const token = await this.getAccessToken(false);
    let response = await run(token);
    if (response.status === 401) {
      this.cachedAccessToken = null;
      driveTokenCache.delete(this.tokenCacheKey());
      const freshToken = await this.getAccessToken(true);
      response = await run(freshToken);
    }
    return response;
  }
}

export function createGoogleDriveClientFromEnv(
  env: Record<string, string | undefined> = process.env,
  fetchFn?: typeof fetch,
): GoogleDriveFetchClient {
  const parsed = googleDriveOAuthEnvSchema.parse({
    GOOGLE_CLIENT_ID: env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: env.GOOGLE_CLIENT_SECRET,
    GOOGLE_REFRESH_TOKEN: env.GOOGLE_REFRESH_TOKEN,
  });

  return new GoogleDriveFetchClient({
    clientId: parsed.GOOGLE_CLIENT_ID,
    clientSecret: parsed.GOOGLE_CLIENT_SECRET,
    refreshToken: parsed.GOOGLE_REFRESH_TOKEN,
    fetchFn,
  });
}

function inferResourceKind(fileName: string): ResourceKind {
  const lower = fileName.toLowerCase();
  if (lower.includes("syllabus") || lower.includes("outline")) {
    return "syllabus";
  }
  return "handout";
}

export interface DriveNewFileReport {
  id: string;
  name: string;
  modifiedTime: string;
  webViewLink: string;
}

export interface DriveFolderCheckReport {
  watch_id: string;
  course_code: string;
  folder_id: string;
  label: string;
  known_count_before: number;
  known_count_after: number;
  new_files: DriveNewFileReport[];
}

export interface DriveNotificationDelivery {
  dedupe_key: string;
  channel: NotificationChannel;
  status: "sent" | "would_send" | "skipped_duplicate";
}

export interface CheckDriveUpdatesResult {
  dry_run: boolean;
  timezone: string;
  as_of: string;
  course_code: string | null;
  checked_folders: number;
  total_new_files: number;
  resources_upserted: number;
  notifications_sent: number;
  deliveries: DriveNotificationDelivery[];
  folders: DriveFolderCheckReport[];
  warnings: string[];
}

export interface CheckDriveUpdatesDeps {
  driveClient?: DriveApiClient;
  channels?: ConfiguredChannel[];
  env?: Record<string, string | undefined>;
  now?: Date;
  fetchFn?: typeof fetch;
}

/**
 * Watches configured Google Drive folders for newly uploaded files.
 * - dry_run=true (default): lists new files without modifying resources, known_file_ids, or sending alerts.
 * - dry_run=false: upserts new files into `resources`, updates `known_file_ids_json` + `last_checked_at`,
 *   and sends Telegram/Discord notifications deduplicated by `drive:<file_id>`.
 */
export async function checkDriveUpdates(
  db: StudyOsDb,
  rawInput: unknown = {},
  deps: CheckDriveUpdatesDeps = {},
): Promise<CheckDriveUpdatesResult> {
  const input = checkDriveUpdatesInputSchema.parse(rawInput ?? {});
  const now = deps.now ?? new Date();
  const checkedAt = formatBangkokIso(now);
  const env = deps.env ?? process.env;
  const fetchFn: typeof fetch =
    deps.fetchFn ?? ((input, init) => globalThis.fetch(input, init));

  const watchedFolders = input.course_code
    ? await db
        .select()
        .from(driveWatchedFolders)
        .where(
          and(
            eq(driveWatchedFolders.owner_id, OWNER_USER_ID),
            eq(driveWatchedFolders.course_code, input.course_code),
          ),
        )
        .orderBy(asc(driveWatchedFolders.id))
    : await db
        .select()
        .from(driveWatchedFolders)
        .where(eq(driveWatchedFolders.owner_id, OWNER_USER_ID))
        .orderBy(asc(driveWatchedFolders.id));

  const warnings: string[] = [];
  const channels = deps.channels ?? resolveChannelsFromEnv(env);
  const effectiveChannels: Array<ConfiguredChannel | { channel: "agent" }> =
    channels.length === 0 ? [{ channel: "agent" }] : channels;

  if (watchedFolders.length === 0) {
    return {
      dry_run: input.dry_run,
      timezone: `${BANGKOK_TIMEZONE} (${BANGKOK_OFFSET})`,
      as_of: checkedAt,
      course_code: input.course_code ?? null,
      checked_folders: 0,
      total_new_files: 0,
      resources_upserted: 0,
      notifications_sent: 0,
      deliveries: [],
      folders: [],
      warnings,
    };
  }

  const driveClient =
    deps.driveClient ?? createGoogleDriveClientFromEnv(env, fetchFn);

  const folderReports: DriveFolderCheckReport[] = [];
  const deliveries: DriveNotificationDelivery[] = [];
  let totalNewFiles = 0;
  let resourcesUpserted = 0;
  let notificationsSent = 0;

  for (const folder of watchedFolders) {
    const knownIds = knownFileIdsSchema.parse(
      JSON.parse(folder.known_file_ids_json) as unknown,
    );
    const knownSet = new Set<string>(knownIds);

    const remoteFiles = await driveClient.listFolderFiles(folder.folder_id);
    const newFiles: DriveNewFileReport[] = [];

    for (const file of remoteFiles) {
      if (knownSet.has(file.id)) {
        continue;
      }
      newFiles.push({
        id: file.id,
        name: file.name,
        modifiedTime: file.modifiedTime,
        webViewLink: file.webViewLink,
      });
    }

    totalNewFiles += newFiles.length;

    const updatedKnownIds = Array.from(
      new Set([...knownIds, ...newFiles.map((f) => f.id)]),
    );

    if (input.dry_run) {
      for (const file of newFiles) {
        const dedupeKey = `drive:${file.id}`;
        for (const ch of effectiveChannels) {
          const [existingLog] = await db
            .select({ dedupe_key: notificationLogs.dedupe_key })
            .from(notificationLogs)
            .where(
              and(
                eq(notificationLogs.owner_id, OWNER_USER_ID),
                eq(notificationLogs.dedupe_key, dedupeKey),
                eq(notificationLogs.channel, ch.channel),
              ),
            )
            .limit(1);

          deliveries.push({
            dedupe_key: dedupeKey,
            channel: ch.channel,
            status: existingLog ? "skipped_duplicate" : "would_send",
          });
        }
      }

      folderReports.push({
        watch_id: folder.id,
        course_code: folder.course_code,
        folder_id: folder.folder_id,
        label: folder.label,
        known_count_before: knownIds.length,
        known_count_after: knownIds.length,
        new_files: newFiles,
      });
      continue;
    }

    // Apply mode: upsert resources, notify with dedupe `drive:<file_id>`, update folder state
    for (const file of newFiles) {
      const resourceId = `drive-${file.id}`;
      const kind = inferResourceKind(file.name);
      const rawFile = remoteFiles.find((r) => r.id === file.id);
      const category = inferResourceCategory(file.name, kind, rawFile?.mimeType);

      await db
        .insert(resources)
        .values({
          id: resourceId,
          owner_id: OWNER_USER_ID,
          course_code: folder.course_code,
          project_id: null,
          title: file.name,
          kind,
          url: file.webViewLink,
          last_checked_at: checkedAt,
          category,
          subfolder: rawFile?.subfolder ?? folder.label,
          mime_type: rawFile?.mimeType ?? null,
          file_size: rawFile?.size ?? null,
          drive_file_id: file.id,
          modified_at: file.modifiedTime || checkedAt,
          organized_by: "drive_sync",
        })
        .onConflictDoUpdate({
          target: resources.id,
          set: {
            owner_id: OWNER_USER_ID,
            course_code: folder.course_code,
            title: file.name,
            kind,
            url: file.webViewLink,
            last_checked_at: checkedAt,
            category,
            subfolder: rawFile?.subfolder ?? folder.label,
            mime_type: rawFile?.mimeType ?? null,
            file_size: rawFile?.size ?? null,
            drive_file_id: file.id,
            modified_at: file.modifiedTime || checkedAt,
            organized_by: "drive_sync",
          },
        });
      resourcesUpserted++;

      const dedupeKey = `drive:${file.id}`;
      const alertText = formatDriveNewFileAlert({
        course_code: folder.course_code,
        folder_label: folder.label,
        file_name: file.name,
        modified_time: file.modifiedTime || checkedAt,
        web_view_link: file.webViewLink,
      });

      let pushedDriveAlert = false;
      for (const ch of effectiveChannels) {
        const [existingLog] = await db
          .select({ dedupe_key: notificationLogs.dedupe_key })
          .from(notificationLogs)
          .where(
            and(
              eq(notificationLogs.owner_id, OWNER_USER_ID),
              eq(notificationLogs.dedupe_key, dedupeKey),
              eq(notificationLogs.channel, ch.channel),
            ),
          )
          .limit(1);

        if (existingLog) {
          deliveries.push({
            dedupe_key: dedupeKey,
            channel: ch.channel,
            status: "skipped_duplicate",
          });
          continue;
        }

        if (ch.channel !== "agent") {
          await dispatchToChannel(ch, alertText, fetchFn);
        }
        await db
          .insert(notificationLogs)
          .values({
            dedupe_key: dedupeKey,
            channel: ch.channel,
            owner_id: OWNER_USER_ID,
            sent_at: checkedAt,
            summary: `Drive new file [${folder.course_code}]: ${file.name}`,
          })
          .onConflictDoNothing();

        notificationsSent++;
        pushedDriveAlert = true;
        deliveries.push({
          dedupe_key: dedupeKey,
          channel: ch.channel,
          status: "sent",
        });
      }

      if (pushedDriveAlert) {
        await createAgentFeedItem(
          db,
          {
            source: "drive",
            title: `พบไฟล์ใหม่ใน Drive (${folder.course_code})`,
            body: `${file.name} · โฟลเดอร์ ${folder.label}`,
            full_body: alertText,
            course_code: folder.course_code,
            dedupe_key: dedupeKey,
            target_tab: "courses",
            meta: {
              tool: "check_drive_updates",
              folder_id: folder.folder_id,
              folder_label: folder.label,
              file_id: file.id,
              file_name: file.name,
              web_view_link: file.webViewLink,
              course_code: folder.course_code,
            },
          },
          { now, ownerId: OWNER_USER_ID },
        );

        await broadcastWebPush(
          db,
          {
            title: `📁 ไฟล์ใหม่ใน Drive (${folder.course_code})`,
            body: file.name,
            url: "/courses",
            tag: dedupeKey,
          },
          { env, now, ownerId: OWNER_USER_ID, fetchFn },
        );
      }
    }

    await db
      .update(driveWatchedFolders)
      .set({
        known_file_ids_json: JSON.stringify(updatedKnownIds),
        last_checked_at: checkedAt,
      })
      .where(
        and(
          eq(driveWatchedFolders.owner_id, OWNER_USER_ID),
          eq(driveWatchedFolders.id, folder.id),
        ),
      );

    folderReports.push({
      watch_id: folder.id,
      course_code: folder.course_code,
      folder_id: folder.folder_id,
      label: folder.label,
      known_count_before: knownIds.length,
      known_count_after: updatedKnownIds.length,
      new_files: newFiles,
    });
  }

  return {
    dry_run: input.dry_run,
    timezone: `${BANGKOK_TIMEZONE} (${BANGKOK_OFFSET})`,
    as_of: checkedAt,
    course_code: input.course_code ?? null,
    checked_folders: watchedFolders.length,
    total_new_files: totalNewFiles,
    resources_upserted: resourcesUpserted,
    notifications_sent: notificationsSent,
    deliveries,
    folders: folderReports,
    warnings,
  };
}
