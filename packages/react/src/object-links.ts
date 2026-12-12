import type { Editor } from "@blanco/editor";
import { isLinkableType, parseObjectLink, type ObjectLink, type SceneNode } from "@blanco/model";
import { objectTypeLabel } from "./object-type-label";
import { revealWorkspace } from "./workspace-camera";

export const missingLinkTarget = "Linked object was removed";
export const invalidLinkURL = "Enter an http, https or mailto URL of up to 2,048 characters.";

export interface ObjectLinks {
  readonly edit: (id: string | null) => void;
  readonly read: () => string | null;
  readonly subscribe: (listener: () => void) => () => void;
}

export function createObjectLinks(): ObjectLinks {
  let editing: string | null = null;
  const listeners = new Set<() => void>();
  function edit(id: string | null) {
    editing = id;
    for (const listener of listeners) listener();
  }
  return {
    edit,
    read: () => editing,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export function nodeLink(node: SceneNode): ObjectLink | undefined {
  return node.v === 1 && isLinkableType(node.type)
    ? parseObjectLink(node.props["link"])
    : undefined;
}

export function linkTargetName(editor: Editor, node: SceneNode): string {
  return (
    ["title", "label", "body", "alt"]
      .map((key) => node.texts[key]?.trim())
      .find((value) => !!value) ??
    editor.shape(node.type)?.accessibleName(node) ??
    objectTypeLabel(node.type)
  );
}

export function linkDestination(editor: Editor, link: ObjectLink, target?: SceneNode): string {
  if (link.kind === "node") return target ? linkTargetName(editor, target) : missingLinkTarget;
  const url = new URL(link.href);
  return url.host + url.pathname + url.search + url.hash;
}

export function openObjectLink(
  editor: Editor,
  id: string,
  element: Element | null,
  notify: (message: string) => void,
): void {
  const { nodes } = editor.session.snapshot().scene;
  const source = nodes.find((node) => node.id === id);
  const link = source && nodeLink(source);
  if (!link) return;
  if (link.kind === "url") {
    window.open(link.href, "_blank", "noopener,noreferrer");
    return;
  }
  if (!nodes.some((node) => node.id === link.id)) {
    notify(missingLinkTarget);
    return;
  }
  const result = editor.execute("core.select.set", { ids: [link.id] }, "menu");
  if (!result.ok) {
    notify(result.problem.message);
    return;
  }
  revealWorkspace(editor, element, link.id);
}
