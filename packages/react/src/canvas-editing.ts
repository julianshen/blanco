import type { CommandContext, Plugin } from "@blanco/editor";
import { parseTextKey } from "@blanco/model";
import type { Id, NodeTextAddress, SceneNode } from "@blanco/model";

export const TEXT_TOOL_ID = "blanco.react.text";
export const EDIT_TEXT_ID = "blanco.react.editText";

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
        const tool = registry.registerTool({
          id: TEXT_TOOL_ID,
          onPointerDown: () => undefined,
          onPointerMove: () => undefined,
          onPointerUp(_context, pointer) {
            const id = pointer.targets[0];
            if (id !== undefined && writable()) openText(id);
          },
          cancel: () => undefined,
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
