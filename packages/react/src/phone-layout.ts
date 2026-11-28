import { useSyncExternalStore } from "react";
import { breakpoint } from "@blanco/theme";

const query = `(width < ${String(breakpoint.tablet.min)}px)`;
const matches = (): boolean =>
  typeof globalThis.matchMedia === "function" && matchMedia(query).matches;
function subscribe(listener: () => void): () => void {
  if (typeof globalThis.matchMedia !== "function") return () => undefined;
  const media = matchMedia(query);
  media.addEventListener("change", listener);
  return () => {
    media.removeEventListener("change", listener);
  };
}

export function usePhoneLayout(): boolean {
  return useSyncExternalStore(subscribe, matches, () => false);
}
