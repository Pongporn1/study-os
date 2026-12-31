import { and, eq } from "drizzle-orm";
import type { StudyOsDb } from "../db/client.js";
import { pushSubscriptions } from "../db/schema.js";
import { resolveOwnerId } from "../core/tenant.js";
import { formatBangkokIso } from "../core/time.js";

const TEXT_ENCODER = new TextEncoder();
const DEFAULT_VAPID_SUBJECT = "https://study-os.ballboss6183.workers.dev";
const AES128GCM_RECORD_SIZE = 4096;

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export interface WebPushSubscriptionInput {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface WebPushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export interface WebPushBroadcastResult {
  configured: boolean;
  total: number;
  sent_count: number;
  failed_count: number;
  removed_count: number;
  errors: string[];
}

export function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64Url(input: string): Uint8Array {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + "=".repeat(padLen);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}

async function hmacSha256(
  keyBytes: Uint8Array,
  data: Uint8Array,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    toArrayBuffer(keyBytes),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, toArrayBuffer(data));
  return new Uint8Array(sig);
}

/**
 * HKDF-Expand for single-block outputs (length <= 32 bytes for SHA-256).
 */
async function hkdfExpandSingleBlock(
  prk: Uint8Array,
  info: Uint8Array,
  length: number,
): Promise<Uint8Array> {
  const input = concatBytes(info, new Uint8Array([0x01]));
  const full = await hmacSha256(prk, input);
  return full.slice(0, length);
}

function uncompressedPublicKeyToJwk(
  pubBytes: Uint8Array,
  privateDBytes?: Uint8Array,
): JsonWebKey {
  if (pubBytes.length !== 65 || pubBytes[0] !== 0x04) {
    throw new Error(
      "Expected 65-byte uncompressed NIST P-256 public key starting with 0x04",
    );
  }
  const x = toBase64Url(pubBytes.slice(1, 33));
  const y = toBase64Url(pubBytes.slice(33, 65));
  return {
    kty: "EC",
    crv: "P-256",
    x,
    y,
    ...(privateDBytes ? { d: toBase64Url(privateDBytes) } : {}),
    ext: true,
  };
}

export interface EncryptWebPushDebugOverrides {
  asPublicKey?: Uint8Array;
  asPrivateKey?: Uint8Array;
  salt?: Uint8Array;
}

export interface EncryptedWebPushBody {
  body: Uint8Array;
  salt: Uint8Array;
  asPublicKey: Uint8Array;
  cek: Uint8Array;
  nonce: Uint8Array;
  ciphertext: Uint8Array;
}

/**
 * Encrypts a Web Push payload strictly according to RFC 8291 (`aes128gcm`)
 * and RFC 8188 single-record content coding using standard Web Crypto API.
 */
export async function encryptWebPushPayload(
  plaintext: Uint8Array,
  uaPublicKeyBytes: Uint8Array,
  authSecretBytes: Uint8Array,
  overrides: EncryptWebPushDebugOverrides = {},
): Promise<EncryptedWebPushBody> {
  let asPrivateCryptoKey: CryptoKey;
  let asPublicKeyBytes: Uint8Array;

  if (overrides.asPublicKey && overrides.asPrivateKey) {
    asPublicKeyBytes = overrides.asPublicKey;
    asPrivateCryptoKey = await crypto.subtle.importKey(
      "jwk",
      uncompressedPublicKeyToJwk(overrides.asPublicKey, overrides.asPrivateKey),
      { name: "ECDH", namedCurve: "P-256" },
      false,
      ["deriveBits"],
    );
  } else {
    const ephemeral = (await crypto.subtle.generateKey(
      { name: "ECDH", namedCurve: "P-256" },
      true,
      ["deriveBits"],
    )) as CryptoKeyPair;
    asPrivateCryptoKey = ephemeral.privateKey;
    const rawPub = (await crypto.subtle.exportKey(
      "raw",
      ephemeral.publicKey,
    )) as ArrayBuffer;
    asPublicKeyBytes = new Uint8Array(rawPub);
  }

  const uaPublicCryptoKey = await crypto.subtle.importKey(
    "raw",
    toArrayBuffer(uaPublicKeyBytes),
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );

  // 1. ECDH shared secret (32 bytes)
  const sharedBits = await crypto.subtle.deriveBits(
    { name: "ECDH", public: uaPublicCryptoKey } as Parameters<
      typeof crypto.subtle.deriveBits
    >[0],
    asPrivateCryptoKey,
    256,
  );
  const ecdhSecret = new Uint8Array(sharedBits);

  // 2. RFC 8291 Section 3.3: IKM = HKDF(salt=auth_secret, IKM=ecdh_secret, info="WebPush: info\0" || ua_public || as_public, L=32)
  const prkKey = await hmacSha256(authSecretBytes, ecdhSecret);
  const keyInfo = concatBytes(
    TEXT_ENCODER.encode("WebPush: info"),
    new Uint8Array([0x00]),
    uaPublicKeyBytes,
    asPublicKeyBytes,
  );
  const ikm = await hkdfExpandSingleBlock(prkKey, keyInfo, 32);

  // 3. RFC 8291 Section 3.4 / RFC 8188: PRK = HKDF-Extract(salt, IKM)
  const salt = overrides.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmacSha256(salt, ikm);

  // 4. Derive CEK (16 bytes) & NONCE (12 bytes)
  const cekInfo = concatBytes(
    TEXT_ENCODER.encode("Content-Encoding: aes128gcm"),
    new Uint8Array([0x00]),
  );
  const nonceInfo = concatBytes(
    TEXT_ENCODER.encode("Content-Encoding: nonce"),
    new Uint8Array([0x00]),
  );
  const cek = await hkdfExpandSingleBlock(prk, cekInfo, 16);
  const nonce = await hkdfExpandSingleBlock(prk, nonceInfo, 12);

  // 5. Pad plaintext with final-record delimiter 0x02 & encrypt with AES-128-GCM
  const recordPlaintext = concatBytes(plaintext, new Uint8Array([0x02]));
  const aesKey = await crypto.subtle.importKey(
    "raw",
    toArrayBuffer(cek),
    { name: "AES-GCM" },
    false,
    ["encrypt"],
  );
  const encryptedBuf = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: toArrayBuffer(nonce), tagLength: 128 },
    aesKey,
    toArrayBuffer(recordPlaintext),
  );
  const ciphertext = new Uint8Array(encryptedBuf);

  // 6. RFC 8188 aes128gcm header: salt(16) || rs(4 BE) || idlen(1=65) || keyid(65) || ciphertext
  const rsBytes = new Uint8Array(4);
  new DataView(rsBytes.buffer).setUint32(0, AES128GCM_RECORD_SIZE, false);
  const body = concatBytes(
    salt,
    rsBytes,
    new Uint8Array([asPublicKeyBytes.length]),
    asPublicKeyBytes,
    ciphertext,
  );

  return {
    body,
    salt,
    asPublicKey: asPublicKeyBytes,
    cek,
    nonce,
    ciphertext,
  };
}

/**
 * Signs an RFC 8292 VAPID ES256 JWT for the push endpoint's origin.
 */
export async function createVapidAuthorizationHeader(
  endpoint: string,
  vapid: VapidConfig,
  now: Date = new Date(),
): Promise<string> {
  const origin = new URL(endpoint).origin;
  const exp = Math.floor(now.getTime() / 1000) + 12 * 3600;

  const headerB64 = toBase64Url(
    TEXT_ENCODER.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })),
  );
  const payloadB64 = toBase64Url(
    TEXT_ENCODER.encode(
      JSON.stringify({ aud: origin, exp, sub: vapid.subject }),
    ),
  );
  const signingInput = `${headerB64}.${payloadB64}`;

  const pubBytes = fromBase64Url(vapid.publicKey);
  const privBytes = fromBase64Url(vapid.privateKey);
  const signingKey = await crypto.subtle.importKey(
    "jwk",
    uncompressedPublicKeyToJwk(pubBytes, privBytes),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );

  const signatureBuf = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    signingKey,
    toArrayBuffer(TEXT_ENCODER.encode(signingInput)),
  );
  const signatureB64 = toBase64Url(new Uint8Array(signatureBuf));
  const jwt = `${signingInput}.${signatureB64}`;
  return `vapid t=${jwt}, k=${vapid.publicKey}`;
}

export function resolveVapidFromEnv(
  env: Record<string, string | undefined> = process.env,
): VapidConfig | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) {
    return null;
  }
  const subject = env.VAPID_SUBJECT?.trim() || DEFAULT_VAPID_SUBJECT;
  return { publicKey, privateKey, subject };
}

export async function sendWebPushMessage(
  subscription: WebPushSubscriptionInput,
  payload: WebPushPayload,
  vapid: VapidConfig,
  options: { now?: Date; fetchFn?: typeof fetch } = {},
): Promise<{ status: number; ok: boolean; expired: boolean; detail?: string }> {
  const fetchFn = options.fetchFn ?? fetch;
  const now = options.now ?? new Date();

  const jsonBytes = TEXT_ENCODER.encode(
    JSON.stringify({
      title: payload.title,
      body: payload.body,
      url: payload.url ?? "/",
      tag: payload.tag ?? "study-os",
    }),
  );

  const uaPublic = fromBase64Url(subscription.p256dh);
  const authSecret = fromBase64Url(subscription.auth);
  const encrypted = await encryptWebPushPayload(jsonBytes, uaPublic, authSecret);
  const authorization = await createVapidAuthorizationHeader(
    subscription.endpoint,
    vapid,
    now,
  );

  const response = await fetchFn(subscription.endpoint, {
    method: "POST",
    headers: {
      Authorization: authorization,
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: "86400",
      Urgency: "high",
    },
    body: toArrayBuffer(encrypted.body),
  });

  if (response.ok) {
    return { status: response.status, ok: true, expired: false };
  }

  const detail = await response.text().catch(() => "");
  const expired = response.status === 404 || response.status === 410;
  return {
    status: response.status,
    ok: false,
    expired,
    detail: detail.slice(0, 200),
  };
}

/**
 * Broadcasts a Web Push notification to all subscribed devices in `push_subscriptions`.
 * Automatically removes expired (HTTP 404/410) subscriptions.
 */
export async function broadcastWebPush(
  db: StudyOsDb,
  payload: WebPushPayload,
  options: {
    env?: Record<string, string | undefined>;
    now?: Date;
    ownerId?: string;
    fetchFn?: typeof fetch;
  } = {},
): Promise<WebPushBroadcastResult> {
  const ownerId = resolveOwnerId(options.ownerId);
  const vapid = resolveVapidFromEnv(options.env ?? process.env);
  if (!vapid) {
    return {
      configured: false,
      total: 0,
      sent_count: 0,
      failed_count: 0,
      removed_count: 0,
      errors: [],
    };
  }

  const subs = await db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.owner_id, ownerId));
  if (subs.length === 0) {
    return {
      configured: true,
      total: 0,
      sent_count: 0,
      failed_count: 0,
      removed_count: 0,
      errors: [],
    };
  }

  let sentCount = 0;
  let failedCount = 0;
  let removedCount = 0;
  const errors: string[] = [];

  await Promise.all(
    subs.map(async (sub) => {
      try {
        const res = await sendWebPushMessage(
          { endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth },
          payload,
          vapid,
          { now: options.now, fetchFn: options.fetchFn },
        );
        if (res.ok) {
          sentCount += 1;
        } else if (res.expired) {
          await db
            .delete(pushSubscriptions)
            .where(
              and(
                eq(pushSubscriptions.owner_id, ownerId),
                eq(pushSubscriptions.endpoint, sub.endpoint),
              ),
            );
          removedCount += 1;
        } else {
          failedCount += 1;
          errors.push(`HTTP ${res.status}${res.detail ? `: ${res.detail}` : ""}`);
        }
      } catch (err) {
        failedCount += 1;
        errors.push(err instanceof Error ? err.message : String(err));
      }
    }),
  );

  return {
    configured: true,
    total: subs.length,
    sent_count: sentCount,
    failed_count: failedCount,
    removed_count: removedCount,
    errors,
  };
}

export async function upsertPushSubscription(
  db: StudyOsDb,
  input: {
    endpoint: string;
    p256dh: string;
    auth: string;
    user_agent?: string | null;
  },
  now: Date = new Date(),
  ownerIdInput?: string,
): Promise<{ endpoint: string; total_subscriptions: number }> {
  const ownerId = resolveOwnerId(ownerIdInput);
  const iso = formatBangkokIso(now);
  await db
    .insert(pushSubscriptions)
    .values({
      endpoint: input.endpoint,
      owner_id: ownerId,
      p256dh: input.p256dh,
      auth: input.auth,
      user_agent: input.user_agent ?? null,
      created_at: iso,
      updated_at: iso,
    })
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: {
        owner_id: ownerId,
        p256dh: input.p256dh,
        auth: input.auth,
        user_agent: input.user_agent ?? null,
        updated_at: iso,
      },
    });

  const all = await db
    .select({ endpoint: pushSubscriptions.endpoint })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.owner_id, ownerId));
  return { endpoint: input.endpoint, total_subscriptions: all.length };
}

export async function removePushSubscription(
  db: StudyOsDb,
  endpoint: string,
  ownerIdInput?: string,
): Promise<{ removed: boolean; total_subscriptions: number }> {
  const ownerId = resolveOwnerId(ownerIdInput);
  await db
    .delete(pushSubscriptions)
    .where(
      and(
        eq(pushSubscriptions.owner_id, ownerId),
        eq(pushSubscriptions.endpoint, endpoint),
      ),
    );
  const all = await db
    .select({ endpoint: pushSubscriptions.endpoint })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.owner_id, ownerId));
  return { removed: true, total_subscriptions: all.length };
}
