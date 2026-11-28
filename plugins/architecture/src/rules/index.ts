export {
  architectureShapes,
  serviceShape,
  databaseShape,
  queueShape,
  workerShape,
  boundaryShape,
} from "./shapes";
export { createArchitectureRules, ARCHITECTURE_EDGE_TYPE } from "./rules";

/** Reference software architecture diagram plugin identity. [R-10; draft] */
export const ARCHITECTURE_MANIFEST = {
  id: "blanco.architecture",
  version: "1.0.0",
  sdkMajor: 1,
  shapeTypes: [
    "blanco.architecture.service",
    "blanco.architecture.database",
    "blanco.architecture.queue",
    "blanco.architecture.worker",
    "blanco.architecture.boundary",
  ],
  commands: ["blanco.architecture.connect"],
  requires: [],
  optional: ["presence", "comments"],
} as const;
