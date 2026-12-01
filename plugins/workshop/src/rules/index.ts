export { workshopShapes } from "./shapes";
export {
  acceptedWorkshopVote,
  createWorkshopRules,
  workshopCompensation,
  workshopVoteCommand,
  workshopVoteIdentityChanged,
  type WorkshopVoteEffect,
} from "./rules";

export const WORKSHOP_MANIFEST = {
  id: "blanco.workshop",
  version: "1.0.0",
  sdkMajor: 1,
  shapeTypes: [
    "blanco.workshop.theme",
    "blanco.workshop.sticky",
    "blanco.workshop.round",
    "blanco.workshop.candidate",
  ],
  commands: ["blanco.workshop.vote"],
  requires: [],
  optional: ["presence", "richTextMerge", "comments", "sharedVoting"],
} as const;
