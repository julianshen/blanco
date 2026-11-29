import type { Plugin, Registry } from "@blanco/editor";
import type { Cleanup, JsonValue, Result } from "@blanco/model";
import type { PresentationPlugin, PresentationRegistry } from "@blanco/react";
import { RackInspector } from "./inspector";
import { paintEquipment, paintRack, paintRoom } from "./painters";
import { EQUIPMENT, INSPECTABLE_TYPES, MOUNT, MOVE, RACK, ROOM } from "./rack-data";
import { RACK_MANIFEST, createRackRules, rackShapes } from "./rules";

import { createRackPlanTool } from "./rack-plan-tool";
import { recordCommands } from "./record-commands";

export { rackPlanTool } from "./rack-plan-tool";
export { RackInspector } from "./inspector";

function register(operations: readonly (() => Result<Cleanup>)[]): Result<Cleanup> {
  const cleanups: Cleanup[] = [];
  const dispose: Cleanup = () => {
    for (let i = cleanups.length - 1; i >= 0; i--) cleanups[i]?.();
  };
  for (const operation of operations) {
    const res = operation();
    if (!res.ok) {
      dispose();
      return res;
    }
    cleanups.push(res.value);
  }
  return { ok: true, value: dispose };
}

/** U-07 rack layout plugin registering rules, PaintPort painters, and shared inspector panels. */
export function createRackPlugin(): PresentationPlugin {
  return {
    manifest: {
      ...RACK_MANIFEST,
      commands: [...RACK_MANIFEST.commands, ...recordCommands.map((command) => command.id)],
    },
    activate(registry: Registry): Result<Cleanup> {
      return register([
        ...recordCommands.map((command) => () => registry.registerCommand(command)),
        ...rackShapes.map((shape) => () => registry.registerShape(shape)),
        () => registry.registerRules(createRackRules()),
        ...[MOUNT, MOVE].map((id) => () => {
          const description = id === MOUNT ? "Mount rack equipment" : "Move rack on plan";
          return registry.registerCommand({
            id,
            describe: () => description,
            availability({ session }) {
              if (session.role === "viewer" || session.role === "commenter") {
                return { available: false, reason: "Read-only role cannot edit rack layout" };
              }
              return { available: true };
            },
            run({ session }, input: JsonValue) {
              const result = session.submit([{ op: "domain.run", command: id, input }], {
                description,
              });
              return result.ok
                ? { ok: true, value: { affected: result.value.affected, receipt: result.value } }
                : result;
            },
          });
        }),
        () => registry.registerTool(createRackPlanTool()),
        () => registry.registerPainter(ROOM, paintRoom),
        () => registry.registerPainter(RACK, paintRack),
        () => registry.registerPainter(EQUIPMENT, paintEquipment),
      ]);
    },
    present(registry: PresentationRegistry): Result<Cleanup> {
      return register([
        () =>
          registry.registerPanel("blanco.rack.details", {
            title: "Rack details",
            appliesTo: (selection) =>
              selection.length === 1 &&
              selection[0] !== undefined &&
              INSPECTABLE_TYPES.includes(selection[0].type),
            sidebar: RackInspector,
            sheet: RackInspector,
          }),
      ]);
    },
  };
}

export const rackPlugin: PresentationPlugin & Plugin = createRackPlugin();
