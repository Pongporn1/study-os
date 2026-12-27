import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import * as schema from "./schema.js";
import type { StudyOsDb } from "./types.js";

export type StudyOsD1Db = DrizzleD1Database<typeof schema>;
export type { StudyOsDb };

/**
 * Creates a Drizzle ORM instance backed by a Cloudflare D1 binding (`env.DB`).
 */
export function createD1Db(d1: D1Database): StudyOsD1Db {
  return drizzle(d1, { schema });
}
