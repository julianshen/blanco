import type { Plugin, ToolDefinition, ToolPointer } from "@blanco/editor";
import { createSelectTransformTool } from "@blanco/editor";
import { size } from "@blanco/theme";

/** [draft] The desktop select gesture: click selects, drag moves, handles resize and rotate. */
type ObservePointer = (phase: string, pointer: ToolPointer) => void;

export const transformMetrics = {
  handle: size["selection.handle"],
  mouseHit: size["selection.handleHit"],
  touchHit: size["selection.handleHitTouch"],
  rotateGap: size["handle.rotateGap"],
} as const;

export function demoDragTool(observe?: ObservePointer): ToolDefinition {
  return createSelectTransformTool({ id: "demo.drag", metrics: transformMetrics, observe });
}

export function demoPlugin(observe?: ObservePointer): Plugin {
  return {
    manifest: {
      id: "demo",
      version: "0.0.0",
      sdkMajor: 1,
      shapeTypes: [],
      commands: [],
      requires: [],
      optional: [],
    },
    activate(registry) {
      return registry.registerTool(demoDragTool(observe));
    },
  };
}
