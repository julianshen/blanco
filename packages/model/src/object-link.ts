import type { Id } from "./scene";

/** Link stored on a core object's props. Node IDs address the same board. [X-09, draft] */
export type ObjectLink =
  { readonly kind: "url"; readonly href: string } | { readonly kind: "node"; readonly id: Id };

export const LINKABLE_TYPES = [
  "core.sticky",
  "core.text",
  "core.rect",
  "core.ellipse",
  "core.diamond",
  "core.triangle",
  "core.star",
  "core.callout",
  "core.blockArrow",
  "core.section",
  "core.image",
] as const;

export function isLinkableType(type: string): boolean {
  return LINKABLE_TYPES.some((t) => t === type);
}

// The WHATWG URL parser is shared by browsers and Node. Keep the pure package
// independent of the DOM and node type libraries.
declare const URL: new (input: string) => { readonly protocol: string };

export function parseObjectLink(value: unknown): ObjectLink | undefined {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).length !== 2
  )
    return;
  if (!("kind" in value)) return;
  if (
    value.kind === "node" &&
    "id" in value &&
    typeof value.id === "string" &&
    value.id.length > 0 &&
    value.id.length <= 256 &&
    Array.from(value.id).length <= 128
  )
    return { kind: "node", id: value.id };
  if (value.kind !== "url" || !("href" in value) || typeof value.href !== "string") return;
  const href = value.href;
  if (
    href.length > 4096 ||
    Array.from(href).length > 2048 ||
    !/^(?:https?|mailto):/iu.test(href) ||
    Array.from(href).some((ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127)
  )
    return;
  try {
    const { protocol } = new URL(href);
    if (protocol === "http:" || protocol === "https:" || protocol === "mailto:")
      return { kind: "url", href };
  } catch {
    // Malformed absolute URL (for example, an empty host).
  }
  return undefined;
}
