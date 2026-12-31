import { createHash } from "node:crypto";

export const OWNER_USER_ID = "owner" as const;

export function resolveOwnerId(ownerId?: string | null): string {
  const trimmed = ownerId?.trim();
  return trimmed ? trimmed : OWNER_USER_ID;
}

export function isPrimaryOwner(ownerId?: string | null): boolean {
  return resolveOwnerId(ownerId) === OWNER_USER_ID;
}

/**
 * Deterministic, URL-safe internal user ID for non-owner Google accounts.
 */
export function deriveGoogleUserId(email: string): string {
  const normalized = email.trim().toLowerCase();
  const hash = createHash("sha256").update(normalized, "utf8").digest("hex");
  return `usr_${hash.slice(0, 16)}`;
}

/**
 * Namespaces course codes in SQLite/D1 for non-owner users so two users can both
 * track the same university course code (e.g. "261306") without primary-key or
 * foreign-key collisions, while keeping primary owner codes untouched.
 */
export function toInternalCourseCode(
  code: string,
  ownerId?: string | null,
): string {
  const resolved = resolveOwnerId(ownerId);
  if (resolved === OWNER_USER_ID) {
    return code;
  }
  const prefix = `${resolved}::`;
  return code.startsWith(prefix) ? code : `${prefix}${code}`;
}

export function toInternalCourseCodeNullable(
  code: string | null | undefined,
  ownerId?: string | null,
): string | null {
  if (!code) return null;
  return toInternalCourseCode(code, ownerId);
}

/**
 * Strips the internal tenant prefix when returning course codes to callers/UI.
 */
export function toExternalCourseCode(
  internalCode: string,
  ownerId?: string | null,
): string;
export function toExternalCourseCode(
  internalCode: string | null | undefined,
  ownerId?: string | null,
): string | null;
export function toExternalCourseCode(
  internalCode: string | null | undefined,
  ownerId?: string | null,
): string | null {
  if (!internalCode) return null;
  const resolved = resolveOwnerId(ownerId);
  if (resolved === OWNER_USER_ID) {
    return internalCode;
  }
  const prefix = `${resolved}::`;
  return internalCode.startsWith(prefix)
    ? internalCode.slice(prefix.length)
    : internalCode;
}

/**
 * Scopes entity IDs (sessions, tasks, projects, resources, agents, proposals)
 * for non-owner accounts so user-chosen or generated IDs never collide across tenants.
 */
export function scopeEntityId(rawId: string, ownerId?: string | null): string {
  const resolved = resolveOwnerId(ownerId);
  if (resolved === OWNER_USER_ID) {
    return rawId;
  }
  const prefix = `${resolved}:`;
  return rawId.startsWith(prefix) ? rawId : `${prefix}${rawId}`;
}

export function workspaceProfileIdForOwner(ownerId?: string | null): string {
  const resolved = resolveOwnerId(ownerId);
  return resolved === OWNER_USER_ID ? "default" : resolved;
}
