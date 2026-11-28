import type { CommandDefinition } from "@blanco/editor";
import type { Cleanup, Result } from "@blanco/model";
import type { PresentationPlugin } from "@blanco/react";
import { SEQUENCE_MANIFEST, createSequenceRules, sequenceShapes } from "./rules";
import { ACTIVATION, EVENT, FRAGMENT, INSPECTABLE_TYPES, PARTICIPANT, REORDER } from "./seq-data";
import { SequenceInspector } from "./inspector";
import { paintActivation, paintEvent, paintFragment, paintParticipant } from "./painters";

import { createTimelineTool } from "./timeline-tool";

export { createSequenceCanvasSession } from "./timeline";
export { sequenceTimelineTool } from "./timeline-tool";
export { SequenceInspector } from "./inspector";

function register(operations: readonly (() => Result<Cleanup>)[]): Result<Cleanup> {
  const cleanups: Cleanup[] = [];
  const dispose = (): void => {
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  };
  for (const operation of operations) {
    const result = operation();
    if (!result.ok) {
      dispose();
      return result;
    }
    cleanups.push(result.value);
  }
  return { ok: true, value: dispose };
}

const reorder: CommandDefinition = {
  id: REORDER,
  describe: () => "Reorder sequence event",
  availability({ session }, input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return { available: false, reason: "Choose an event to reorder" };
    }
    const eventId = input["eventId"];
    if (!session.snapshot().scene.nodes.some((n) => n.id === eventId && n.type === EVENT)) {
      return { available: false, reason: "Event is unavailable" };
    }
    return { available: true };
  },
  run({ session }, input) {
    const result = session.submit([{ op: "domain.run", command: REORDER, input }], {
      description: "Reorder sequence event",
    });
    return result.ok
      ? { ok: true, value: { affected: result.value.affected, receipt: result.value } }
      : result;
  },
};

/** U-06 UML sequence diagram with PaintPort painters and inspector/sheet panels. */
export function createSequencePlugin(): PresentationPlugin {
  const rules = createSequenceRules();
  return {
    manifest: SEQUENCE_MANIFEST,
    activate(registry) {
      return register([
        ...sequenceShapes.map((shape) => () => registry.registerShape(shape)),
        () => registry.registerRules(rules),
        () => registry.registerCommand(reorder),
        () => registry.registerTool(createTimelineTool()),
        () => registry.registerPainter(PARTICIPANT, paintParticipant),
        () => registry.registerPainter(ACTIVATION, paintActivation),
        () => registry.registerPainter(FRAGMENT, paintFragment),
        () => registry.registerPainter(EVENT, paintEvent),
      ]);
    },
    present(registry) {
      return register([
        () =>
          registry.registerPanel("blanco.sequence.details", {
            title: "Message details",
            appliesTo: (selection) =>
              selection.length === 1 &&
              selection[0] !== undefined &&
              INSPECTABLE_TYPES.includes(selection[0].type),
            sidebar: SequenceInspector,
            sheet: SequenceInspector,
          }),
      ]);
    },
  };
}

export const sequencePlugin: PresentationPlugin = createSequencePlugin();
