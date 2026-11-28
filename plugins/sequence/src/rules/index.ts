export {
  sequenceShapes,
  participantShape,
  activationShape,
  fragmentShape,
  eventShape,
} from "./shapes";
export { createSequenceRules } from "./rules";

/** Reference UML sequence diagram plugin identity. [R-10; draft] */
export const SEQUENCE_MANIFEST = {
  id: "blanco.sequence",
  version: "1.0.0",
  sdkMajor: 1,
  shapeTypes: [
    "blanco.sequence.participant",
    "blanco.sequence.activation",
    "blanco.sequence.fragment",
    "blanco.sequence.event",
  ],
  commands: ["blanco.sequence.reorder"],
  requires: [],
  optional: ["presence", "comments"],
} as const;
