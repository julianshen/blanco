export { rackShapes, roomShape, rackShape, equipmentShape } from "./shapes";
export { createRackRules, rackUtilization } from "./rules";
/** Reference rack domain identity. [R-10; draft] */
export const RACK_MANIFEST = {
  id: "blanco.rack",
  version: "1.0.0",
  sdkMajor: 1,
  shapeTypes: ["blanco.rack.room", "blanco.rack.rack", "blanco.rack.equipment"],
  commands: ["blanco.rack.mount", "blanco.rack.move"],
  requires: [],
  optional: ["assets"],
} as const;
