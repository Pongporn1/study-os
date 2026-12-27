import { createClient, type Client } from "@libsql/client/web";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import { drizzle } from "drizzle-orm/libsql/web";
import * as schema from "./schema.js";

export type StudyOsWebDb = LibSQLDatabase<typeof schema>;

export interface WebDbHandle {
  db: StudyOsWebDb;
  client: Client;
  url: string;
}

/**
 * Edge-compatible libSQL/Turso client for Cloudflare Workers (`@libsql/client/web`).
 * Accepts credentials explicitly per request without reading process.env at module load.
 */
export function createWebDb(url: string, authToken?: string): WebDbHandle {
  const trimmedUrl = url.trim();
  if (!trimmedUrl) {
    throw new Error("DB_URL must be a non-empty remote libSQL/Turso URL");
  }
  const trimmedToken = authToken?.trim();
  const client = createClient(
    trimmedToken
      ? { url: trimmedUrl, authToken: trimmedToken }
      : { url: trimmedUrl },
  );
  const db = drizzle(client, { schema });
  return { db, client, url: trimmedUrl };
}
