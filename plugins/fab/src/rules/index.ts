export {
  fabShapes,
  planShape,
  areaShape,
  equipmentShape,
  obstacleShape,
  pathShape,
} from "./shapes";
export { createFabRules, type FabRulesOptions, type FabUnit } from "./rules";

/** Reference semiconductor fab layout plugin identity. [R-10; draft] */
export const FAB_MANIFEST = {
  id: "blanco.fab",
  version: "1.0.0",
  sdkMajor: 1,
  shapeTypes: [
    "blanco.fab.plan",
    "blanco.fab.area",
    "blanco.fab.equipment",
    "blanco.fab.obstacle",
    "blanco.fab.path",
  ],
  commands: ["blanco.fab.placeEquipment"],
  requires: [],
  optional: ["presence", "comments", "assets"],
} as const;
