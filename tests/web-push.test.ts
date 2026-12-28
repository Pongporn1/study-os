import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDb, ensureSchema, type DbHandle } from "../src/db/client.js";
import { pushSubscriptions } from "../src/db/schema.js";
import {
  broadcastWebPush,
  createVapidAuthorizationHeader,
  encryptWebPushPayload,
  fromBase64Url,
  toBase64Url,
  upsertPushSubscription,
} from "../src/notify/web-push.js";

describe("StudyOS Web Push — RFC 8291 (aes128gcm) & RFC 8292 (VAPID ES256)", () => {
  let handle: DbHandle;

  beforeEach(async () => {
    handle = createDb({ url: ":memory:" });
    await ensureSchema(handle.client);
  });

  afterEach(() => {
    handle.client.close();
  });

  it("matches official RFC 8291 Section 5 / Appendix A test vector byte-for-byte", async () => {
    const plaintext = new TextEncoder().encode(
      "When I grow up, I want to be a watermelon",
    );
    const uaPublic = fromBase64Url(
      "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
    );
    const authSecret = fromBase64Url("BTBZMqHH6r4Tts7J_aSIgg");
    const asPublic = fromBase64Url(
      "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
    );
    const asPrivate = fromBase64Url(
      "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
    );
    const salt = fromBase64Url("DGv6ra1nlYgDCS1FRnbzlw");

    const encrypted = await encryptWebPushPayload(
      plaintext,
      uaPublic,
      authSecret,
      {
        asPublicKey: asPublic,
        asPrivateKey: asPrivate,
        salt,
      },
    );

    expect(toBase64Url(encrypted.cek)).toBe("oIhVW04MRdy2XN9CiKLxTg");
    expect(toBase64Url(encrypted.nonce)).toBe("4h_95klXJ5E_qnoN");
    expect(toBase64Url(encrypted.ciphertext)).toBe(
      "8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ",
    );

    // Header: 16B salt + 4B rs(4096) + 1B idlen(65) + 65B asPublic = 86 bytes
    expect(encrypted.body.length).toBe(86 + encrypted.ciphertext.length);
    expect(encrypted.body[20]).toBe(65);
  });

  it("signs valid ES256 VAPID Authorization headers and cleans expired 410 subscriptions on broadcast", async () => {
    const keyPair = (await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign", "verify"],
    )) as CryptoKeyPair;
    const rawPub = new Uint8Array(
      (await crypto.subtle.exportKey("raw", keyPair.publicKey)) as ArrayBuffer,
    );
    const jwkPriv = (await crypto.subtle.exportKey(
      "jwk",
      keyPair.privateKey,
    )) as JsonWebKey;
    const vapidPublicKey = toBase64Url(rawPub);
    const vapidPrivateKey = jwkPriv.d!;

    const authHeader = await createVapidAuthorizationHeader(
      "https://web.push.apple.com/QHS12345",
      {
        publicKey: vapidPublicKey,
        privateKey: vapidPrivateKey,
        subject: "https://study-os.ballboss6183.workers.dev",
      },
      new Date("2026-12-29T02:30:00+07:00"),
    );

    expect(authHeader).toMatch(/^vapid t=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+, k=/);
    const jwt = authHeader.slice("vapid t=".length, authHeader.indexOf(", k="));
    const [h, p, s] = jwt.split(".");
    const verified = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      keyPair.publicKey,
      fromBase64Url(s!),
      new TextEncoder().encode(`${h}.${p}`),
    );
    expect(verified).toBe(true);

    // Subscribe two devices (one valid 201, one expired 410)
    const uaKeys = (await crypto.subtle.generateKey(
      { name: "ECDH", namedCurve: "P-256" },
      true,
      ["deriveBits"],
    )) as CryptoKeyPair;
    const uaPubB64 = toBase64Url(
      new Uint8Array(
        (await crypto.subtle.exportKey("raw", uaKeys.publicKey)) as ArrayBuffer,
      ),
    );
    const authB64 = toBase64Url(crypto.getRandomValues(new Uint8Array(16)));

    await upsertPushSubscription(handle.db, {
      endpoint: "https://web.push.apple.com/valid-device",
      p256dh: uaPubB64,
      auth: authB64,
      user_agent: "iPhone",
    });
    await upsertPushSubscription(handle.db, {
      endpoint: "https://web.push.apple.com/expired-device",
      p256dh: uaPubB64,
      auth: authB64,
      user_agent: "Old iPhone",
    });

    const mockFetch = vi.fn<typeof fetch>(async (url) => {
      const u = typeof url === "string" ? url : url.toString();
      if (u.includes("expired-device")) {
        return new Response("Gone", { status: 410 });
      }
      return new Response("", { status: 201 });
    });

    const res = await broadcastWebPush(
      handle.db,
      { title: "StudyOS Alert", body: "ส่งแล็บ 261449 คืนนี้", url: "/" },
      {
        env: {
          VAPID_PUBLIC_KEY: vapidPublicKey,
          VAPID_PRIVATE_KEY: vapidPrivateKey,
        },
        fetchFn: mockFetch,
      },
    );

    expect(res.configured).toBe(true);
    expect(res.total).toBe(2);
    expect(res.sent_count).toBe(1);
    expect(res.removed_count).toBe(1);
    expect(res.failed_count).toBe(0);

    const remaining = await handle.db.select().from(pushSubscriptions);
    expect(remaining).toHaveLength(1);
    expect(remaining[0]?.endpoint).toBe("https://web.push.apple.com/valid-device");
  });
});
