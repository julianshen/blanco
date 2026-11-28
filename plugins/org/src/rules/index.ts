export { orgShapes } from "./shapes";
export { createOrgRules } from "./rules";

export const ORG_MANIFEST = {
  id: "blanco.org",
  version: "1.0.0",
  sdkMajor: 1,
  shapeTypes: ["blanco.org.department", "blanco.org.person", "blanco.org.position"],
  commands: ["blanco.org.reparent"],
  requires: [],
  optional: ["presence", "comments"],
} as const;
