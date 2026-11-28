export { flowShapes } from "./shapes";
export { createFlowRules, createFlowAwareCoreRules } from "./rules";

export const FLOW_MANIFEST = {
  id: "blanco.flow",
  version: "1.0.0",
  sdkMajor: 1,
  shapeTypes: [
    "blanco.flow.lane",
    "blanco.flow.activity",
    "blanco.flow.decision",
    "blanco.flow.end",
  ],
  commands: ["blanco.flow.insertStep", "blanco.flow.setLane"],
  requires: [],
  optional: ["presence", "comments"],
} as const;
