import type { SessionStatus } from "@blanco/session";
export function statusLabel(status: SessionStatus): string {
  switch (status.kind) {
    case "local":
      return status.tabOnly ? "This tab only" : status.durable ? "Saved" : "Saving…";
    case "opening":
      return "Opening…";
    case "read-only":
      return "Read only";
    case "closed":
      return "Closed";
    case "offline":
      return "Offline";
    case "online":
      return status.pending ? "Saving…" : "Connected";
  }
}
