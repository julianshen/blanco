import { createElement } from "react";
import type { Plugin, Registry, ShapePainter } from "@blanco/editor";
import type { Cleanup, JsonValue, Result } from "@blanco/model";
import type { PanelProps, PresentationPlugin, PresentationRegistry } from "@blanco/react";
import {
  AREA,
  EQUIPMENT,
  INSPECTABLE_TYPES,
  OBSTACLE,
  PATH,
  PLACE_EQUIPMENT,
  PLAN,
  nodeClearance,
} from "./fab-data";
import { FabInspector } from "./inspector";
import { paintArea, equipmentPainter, paintObstacle, paintPath, paintPlan } from "./painters";
import { FAB_MANIFEST, createFabRules, fabShapes, type FabRulesOptions } from "./rules";

import { recordCommands } from "./record-commands";
import { createFabTool } from "./fab-tool";
import { hidesLayer } from "./canvas-view";
import { fabSvg } from "./fab-svg";

export { fabPlacementTool } from "./fab-tool";
export { createFabCanvasSession } from "./canvas-view";

export { FabInspector } from "./inspector";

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

/** U-08 semiconductor fab layout plugin registering rules, PaintPort painters, and shared panels. */
export function createFabPlugin(options: FabRulesOptions = {}): PresentationPlugin {
  const painters: ReadonlyMap<string, ShapePainter> = new Map([
    [PLAN, paintPlan],
    [AREA, paintArea],
    [EQUIPMENT, equipmentPainter(options)],
    [OBSTACLE, paintObstacle],
    [PATH, paintPath],
  ]);
  const shapes = fabShapes.map((shape) => {
    const painter = painters.get(shape.type);
    if (!painter) return shape;
    return {
      ...shape,
      geometry: {
        ...shape.geometry,
        hitTest(
          node: Parameters<typeof shape.geometry.hitTest>[0],
          point: Parameters<typeof shape.geometry.hitTest>[1],
          tolerance: number,
        ) {
          return !hidesLayer(node, "route") && shape.geometry.hitTest(node, point, tolerance);
        },
        bounds(node: Parameters<typeof shape.geometry.bounds>[0]) {
          const bounds = shape.geometry.bounds(node);
          if (node.type !== EQUIPMENT || hidesLayer(node, "clearance")) return bounds;
          const pad = nodeClearance(node, options);
          return {
            ...bounds,
            x: bounds.x - pad,
            y: bounds.y - pad,
            w: bounds.w + 2 * pad,
            h: bounds.h + 2 * pad,
          };
        },
      },
      exportSvg: (node: Parameters<ShapePainter>[0]) => fabSvg(painter(node, "full")),
    };
  });
  function Inspector(props: PanelProps) {
    return createElement(FabInspector, { ...props, options });
  }
  return {
    manifest: {
      ...FAB_MANIFEST,
      commands: [...FAB_MANIFEST.commands, ...recordCommands.map((command) => command.id)],
    },
    activate(registry: Registry): Result<Cleanup> {
      return register([
        ...recordCommands.map((command) => () => registry.registerCommand(command)),
        ...shapes.map((shape) => () => registry.registerShape(shape)),
        () => registry.registerRules(createFabRules(options)),
        () =>
          registry.registerCommand({
            id: PLACE_EQUIPMENT,
            describe: () => "Place fab equipment",
            availability({ session }) {
              if (session.role === "viewer" || session.role === "commenter") {
                return { available: false, reason: "Read-only role cannot place fab equipment" };
              }
              return { available: true };
            },
            run({ session }, input: JsonValue) {
              const result = session.submit(
                [{ op: "domain.run", command: PLACE_EQUIPMENT, input }],
                { description: "Place fab equipment" },
              );
              return result.ok
                ? { ok: true, value: { affected: result.value.affected, receipt: result.value } }
                : result;
            },
          }),
        () => registry.registerTool(createFabTool(options)),
        ...[...painters].map(
          ([type, painter]) =>
            () =>
              registry.registerPainter(type, painter),
        ),
      ]);
    },
    present(registry: PresentationRegistry): Result<Cleanup> {
      return register([
        () =>
          registry.registerPanel("blanco.fab.details", {
            title: "Equipment properties",
            appliesTo: (selection) =>
              selection.length === 1 &&
              selection[0] !== undefined &&
              INSPECTABLE_TYPES.includes(selection[0].type),
            sidebar: Inspector,
            sheet: Inspector,
          }),
      ]);
    },
  };
}

export const fabPlugin: PresentationPlugin & Plugin = createFabPlugin();
