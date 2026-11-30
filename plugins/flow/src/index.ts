import type { CommandDefinition } from "@blanco/editor";
import type { Cleanup, Result } from "@blanco/model";
import type { PresentationPlugin } from "@blanco/react";
import { FLOW_MANIFEST, createFlowRules, flowShapes } from "./rules";
import { ACTIVITY, DECISION, END, INSERT_STEP, LANE, SET_LANE, STEP_TYPES } from "./flow-data";
import { FlowLaneInspector, FlowStepInspector } from "./inspector";
import { FlowLaneView, FlowStepView } from "./views";

export { FlowChartSurface } from "./flow-surface";
export { FlowStepInspector } from "./inspector";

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

const insertStep: CommandDefinition = {
  id: INSERT_STEP,
  describe: () => "Insert step",
  availability({ session }, input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return { available: false, reason: "Choose an edge to split" };
    }
    const edgeId = input["edgeId"];
    if (!session.snapshot().scene.edges.some((e) => e.id === edgeId)) {
      return { available: false, reason: "Edge is unavailable" };
    }
    return { available: true };
  },
  run({ session }, input) {
    const result = session.submit([{ op: "domain.run", command: INSERT_STEP, input }], {
      description: "Insert step",
    });
    return result.ok
      ? { ok: true, value: { affected: result.value.affected, receipt: result.value } }
      : result;
  },
};

const setLane: CommandDefinition = {
  id: SET_LANE,
  describe: () => "Move step to lane",
  availability({ session }, input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return { available: false, reason: "Choose a step and lane" };
    }
    const nodeId = input["nodeId"];
    const laneId = input["laneId"];
    const nodes = session.snapshot().scene.nodes;
    if (!nodes.some((n) => n.id === nodeId && STEP_TYPES.includes(n.type))) {
      return { available: false, reason: "Step is unavailable" };
    }
    if (laneId !== null && !nodes.some((n) => n.id === laneId && n.type === LANE)) {
      return { available: false, reason: "Lane is unavailable" };
    }
    return { available: true };
  },
  run({ session }, input) {
    const result = session.submit([{ op: "domain.run", command: SET_LANE, input }], {
      description: "Move step to lane",
    });
    return result.ok
      ? { ok: true, value: { affected: result.value.affected, receipt: result.value } }
      : result;
  },
};

/** U-05 Swimlane flowchart with domain rules and presentation panels. */
export function createFlowPlugin(): PresentationPlugin {
  const rules = createFlowRules();
  return {
    manifest: FLOW_MANIFEST,
    activate(registry) {
      return register([
        ...flowShapes.map((shape) => () => registry.registerShape(shape)),
        () => registry.registerRules(rules),
        () => registry.registerCommand(insertStep),
        () => registry.registerCommand(setLane),
      ]);
    },
    present(registry) {
      return register([
        () => registry.registerView(LANE, FlowLaneView),
        () => registry.registerView(ACTIVITY, FlowStepView),
        () => registry.registerView(DECISION, FlowStepView),
        () => registry.registerView(END, FlowStepView),
        () =>
          registry.registerPanel("blanco.flow.lane-details", {
            title: "Lane details",
            appliesTo: (selection) => selection.length === 1 && selection[0]?.type === LANE,
            sidebar: FlowLaneInspector,
            sheet: FlowLaneInspector,
          }),
        () =>
          registry.registerPanel("blanco.flow.step-details", {
            title: "Decision & step details",
            appliesTo: (selection) =>
              selection.length === 1 &&
              selection[0] !== undefined &&
              STEP_TYPES.includes(selection[0].type),
            sidebar: FlowStepInspector,
            sheet: FlowStepInspector,
          }),
      ]);
    },
  };
}

export const flowPlugin: PresentationPlugin = createFlowPlugin();
