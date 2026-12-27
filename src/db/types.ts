import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import type * as schema from "./schema.js";

/**
 * Unified async SQLite database type compatible with:
 * - Local SQLite / remote Turso via `@libsql/client` (`LibSQLDatabase`)
 * - Edge Cloudflare D1 via `drizzle-orm/d1` (`DrizzleD1Database`)
 */
export type StudyOsDb = BaseSQLiteDatabase<"async", unknown, typeof schema>;
