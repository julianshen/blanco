import { textBoxSize } from "@blanco/konva";
import type { CommandContext, Editor, Plugin } from "@blanco/editor";
import { parseTextKey } from "@blanco/model";
import type { Id, NodeTextAddress, Pose, Problem, SceneNode } from "@blanco/model";
import {
  createPlaceTool,
  PLACEABLE_TYPES,
  TEXT_TOOL_ID,
  type PlaceableType,
  type PlacePose,
} from "./place-tool";

export { TEXT_TOOL_ID };
export const EDIT_TEXT_ID = "blanco.react.editText";

/** Host bridge that creates a `core.text` block or places any placeable type. [draft, G-17] */
export interface TextToolHooks {
  readonly createText?: (pose: Pick<Pose, "x" | "y" | "w" | "h">, autoWidth: boolean) => Id | null;
  readonly placementProps?: Parameters<typeof createPlaceTool>[4];
  readonly placeNode?: (type: PlaceableType, pose: PlacePose, dragged: boolean) => void;
}

/** Fit the first committed body, leaving explicitly dragged boxes at the user's dimensions. */
export function fitCreatedText(editor: Editor, id: Id): void {
  const node = editor.session.snapshot().scene.nodes.find((n) => n.id === id);
  if (!node?.texts["body"]) return;
  const fitted = textBoxSize(node.texts["body"], node.pose.w);
  editor.execute("core.node.setPose", { id, pose: { ...node.pose, ...fitted } }, "host");
}

/** [draft] Prefer the node's painted primary text; other node fields use their stable text key. */
function fieldFor(node: SceneNode): NodeTextAddress | null {
  const preferred =
    node.type === "core.text"
      ? ["body"]
      : node.type === "core.section"
        ? ["title"]
        : ["label", "body", "title"];
  const key = [...preferred, ...Object.keys(node.texts)].find((key) =>
    Object.hasOwn(node.texts, key),
  );
  if (key === undefined) return null;
  try {
    const address = parseTextKey(node.id, key, "node");
    return "nodeId" in address ? address : null;
  } catch {
    return null;
  }
}

export function editableNode(nodes: readonly SceneNode[], id: Id): SceneNode | undefined {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const node = byId.get(id);
  const seen = new Set<Id>();
  let current = node;
  while (current) {
    if (current.locked || seen.has(current.id)) return undefined;
    seen.add(current.id);
    if (current.parentId === null) return node;
    current = byId.get(current.parentId);
  }
  return undefined;
}

/** [draft] A provider-local bridge to the editor's registered tool and command context. */
export function createCanvasEditing(
  writable: () => boolean,
  openText: (id: Id) => void,
  hooks?: TextToolHooks,
): {
  readonly plugin: Plugin;
  clear(): void;
} {
  let clear = (): void => undefined;
  const start = (context: CommandContext, id: Id): boolean => {
    if (!writable()) return false;
    const node = editableNode(context.session.snapshot().scene.nodes, id);
    const focus = node ? fieldFor(node) : null;
    if (!focus) return false;
    clear = () => {
      context.setView({ focus: null });
    };
    context.setView({ focus });
    return true;
  };
  return {
    clear() {
      const reset = clear;
      clear = () => undefined;
      reset();
    },
    plugin: {
      manifest: {
        id: "blanco.react",
        version: "1.0.0",
        sdkMajor: 1,
        shapeTypes: [],
        commands: [EDIT_TEXT_ID],
        requires: [],
        optional: [],
      },
      activate(registry) {
        const command = registry.registerCommand({
          id: EDIT_TEXT_ID,
          describe: () => "Edit text",
          availability: () => ({ available: true }),
          run(context, id) {
            return typeof id === "string" && start(context, id)
              ? { ok: true, value: { affected: [] } }
              : {
                  ok: false,
                  problem: {
                    code: "RULE_VIOLATION",
                    requestId: "canvas",
                    retryable: false,
                    message: "This object has no editable text field",
                  },
                };
          },
        });
        if (!command.ok) return command;
        const place = (type: PlaceableType, pose: PlacePose, dragged: boolean): void => {
          if (hooks?.placeNode) {
            hooks.placeNode(type, pose, dragged);
            return;
          }
          if (type === "core.text" && hooks?.createText) {
            const id = hooks.createText(pose, !dragged);
            if (id !== null) openText(id);
          }
        };
        const unregisters = PLACEABLE_TYPES.map((type) =>
          registry.registerTool(
            createPlaceTool(type, writable, openText, place, hooks?.placementProps),
          ),
        );
        const failed = unregisters.find((r) => !r.ok);
        if (failed) {
          for (const r of unregisters) if (r.ok) r.value();
          command.value();
          return failed;
        }
        return {
          ok: true,
          value: () => {
            for (const r of unregisters) if (r.ok) r.value();
            command.value();
          },
        };
      },
    },
  };
}

/** Flush the old binding before opening this new, separately undoable sticky. */
export function nextSticky(
  editor: Editor,
  id: string,
  open: (id: string) => void,
  report?: (problem: Problem) => void,
): void {
  const added = editor.execute(
    "core.node.quickAdd",
    { id, direction: "right", preferBelow: true },
    "keyboard",
  );
  if (!added.ok) {
    report?.(added.problem);
    return;
  }
  const next = editor.view().selection[0];
  if (next) open(next);
}
