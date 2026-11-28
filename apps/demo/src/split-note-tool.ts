import type { Plugin } from "@blanco/editor";
import type { Point } from "@blanco/model";

export const splitNoteTool = "demo.split.note";

/** [draft] One click places a sticky at its release point in the host view. */
export function splitNotePlugin(place: (point: Point) => void): Plugin {
  return {
    manifest: {
      id: "demo.split",
      version: "0.0.0",
      sdkMajor: 1,
      shapeTypes: [],
      commands: [],
      requires: [],
      optional: [],
    },
    activate(registry) {
      let pointing = false;
      return registry.registerTool({
        id: splitNoteTool,
        onPointerDown() {
          pointing = true;
        },
        onPointerMove: () => undefined, // Placement uses the release point only.
        onPointerUp(_context, pointer) {
          if (!pointing) return;
          pointing = false;
          place(pointer.world);
        },
        cancel() {
          pointing = false;
        },
      });
    },
  };
}
