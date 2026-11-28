import type { Id } from "@blanco/model";

/** [draft] Board IDs are URI-encoded so current routes can safely include imported IDs. */
export function boardLink(id: Id): string {
  return `#board/${encodeURIComponent(id)}`;
}

export function boardIdFromHash(hash: string): Id | null {
  if (!hash.startsWith("#board/")) return null;
  try {
    return decodeURIComponent(hash.slice("#board/".length)) || null;
  } catch {
    return null;
  }
}
