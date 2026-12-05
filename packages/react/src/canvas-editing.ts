import { textBoxSize } from "@blanco/konva";
import type { CommandContext, Editor, Plugin, ToolPointer } from "@blanco/editor";
import { parseTextKey } from "@blanco/model";
import type { Id, NodeTextAddress, Pose, SceneNode } from "@blanco/model";

export const TEXT_TOOL_ID = "blanco.react.text";
export const EDIT_TEXT_ID = "blanco.react.editText";

const MIN_TEXT_SIZE = 16;
/** Pointer travel, in screen px, before a press with the Text tool counts as a width drag. */
const DRAG_THRESHOLD_PX = 4;

/** Host bridge that creates a `core.text` block and returns its id. [draft, G-17] */
export interface TextToolHooks {
  readonly createText: (pose: Pick<Pose, "x" | "y" | "w" | "h">, autoWidth: boolean) => Id | null;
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
        let drag: { start: ToolPointer["world"]; moved: boolean; target: Id | undefined } | null =
          null;
        const textDefaults = (context: CommandContext): { w: number; h: number } => {
          const pose = context.shape("core.text")?.defaults().pose;
          return { w: pose?.w ?? 240, h: pose?.h ?? 48 };
        };
        const tool = registry.registerTool({
          id: TEXT_TOOL_ID,
          onPointerDown(context, pointer) {
            drag = { start: pointer.world, moved: false, target: pointer.targets[0] };
            if (pointer.targets[0] !== undefined)
              context.setView({ selection: [pointer.targets[0]] });
          },
          onPointerMove(context, pointer) {
            if (!drag) return;
            const dx = pointer.world.x - drag.start.x;
            const dy = pointer.world.y - drag.start.y;
            if (!drag.moved && Math.hypot(dx, dy) * context.view.camera.zoom < DRAG_THRESHOLD_PX)
              return;
            drag.moved = true;
            context.setPreview({
              nodes: [],
              edges: [],
              marquee: {
                x: Math.min(drag.start.x, pointer.world.x),
                y: Math.min(drag.start.y, pointer.world.y),
                w: Math.abs(dx),
                h: Math.abs(dy),
              },
            });
          },
          onPointerUp(context, pointer) {
            const saved = drag;
            drag = null;
            context.setPreview(null);
            const target = saved?.target ?? pointer.targets[0];
            if (target !== undefined) {
              if (writable()) openText(target);
              return;
            }
            if (!saved || !writable() || !hooks) return;
            const defaults = textDefaults(context);
            const pose = saved.moved
              ? {
                  x: Math.min(saved.start.x, pointer.world.x),
                  y: Math.min(saved.start.y, pointer.world.y),
                  w: Math.max(MIN_TEXT_SIZE, Math.abs(pointer.world.x - saved.start.x)),
                  h: Math.max(MIN_TEXT_SIZE, Math.abs(pointer.world.y - saved.start.y)),
                }
              : {
                  x: saved.start.x - defaults.w / 2,
                  y: saved.start.y - defaults.h / 2,
                  w: defaults.w,
                  h: defaults.h,
                };
            const id = hooks.createText(pose, !saved.moved);
            if (id !== null) openText(id);
          },
          cancel(context) {
            drag = null;
            context.setPreview(null);
          },
        });
        if (!tool.ok) {
          command.value();
          return tool;
        }
        return {
          ok: true,
          value: () => {
            tool.value();
            command.value();
          },
        };
      },
    },
  };
}
