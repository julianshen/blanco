import type { SceneNode } from "@blanco/model";
import type { FieldAccess, FieldIssue, Port, ShapeDefinition } from "@blanco/rules";

function isString(v: unknown): v is string {
  return typeof v === "string";
}

function isStringOrNull(v: unknown): v is string | null {
  return v === null || typeof v === "string";
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function issue(path: readonly string[], message: string): FieldIssue {
  return { path, message };
}

const writable: FieldAccess = "writable";

function rectGeometry(portsFn: (node: SceneNode) => readonly Port[]) {
  return {
    bounds: (node: SceneNode): SceneNode["pose"] => ({ ...node.pose, x: 0, y: 0, r: 0 }),
    hitTest: (node: SceneNode, local: { x: number; y: number }, tolerance: number): boolean =>
      local.x >= -tolerance &&
      local.x <= node.pose.w + tolerance &&
      local.y >= -tolerance &&
      local.y <= node.pose.h + tolerance,
    ports: portsFn,
  };
}

/** [draft] Participant + lifeline node. */
export const participantShape: ShapeDefinition = {
  type: "blanco.sequence.participant",
  v: 1,
  defaults: () => ({
    pose: { x: 0, y: 0, w: 140, h: 48, r: 0 },
    props: {},
    texts: { name: "Participant" },
  }),
  validate(node) {
    const issues: FieldIssue[] = [];
    if (!isString(node.texts["name"]))
      issues.push(issue(["texts", "name"], "name must be a string"));
    return issues;
  },
  migrateOne: (node, from) => ({ ok: true, value: { ...node, v: from + 1 } }),
  geometry: rectGeometry((node) => [
    { id: "lifeline", at: { x: node.pose.w / 2, y: node.pose.h }, accepts: "both" },
  ]),
  accessibleName: (node) => `Participant: ${node.texts["name"] ?? ""}`,
  fieldAccess: () => writable,
};

/** [draft] Activation bar on a participant lifeline. */
export const activationShape: ShapeDefinition = {
  type: "blanco.sequence.activation",
  v: 1,
  defaults: () => ({
    pose: { x: 0, y: 0, w: 16, h: 64, r: 0 },
    props: { participantId: "", startEventId: null, endEventId: null },
    texts: {},
  }),
  validate(node) {
    const issues: FieldIssue[] = [];
    const p = node.props;
    if (!isString(p["participantId"]))
      issues.push(issue(["props", "participantId"], "participantId must be a string"));
    if (!isStringOrNull(p["startEventId"]))
      issues.push(issue(["props", "startEventId"], "startEventId must be string or null"));
    if (!isStringOrNull(p["endEventId"]))
      issues.push(issue(["props", "endEventId"], "endEventId must be string or null"));
    return issues;
  },
  migrateOne: (node, from) => ({ ok: true, value: { ...node, v: from + 1 } }),
  geometry: rectGeometry((node) => [
    { id: "bar", at: { x: node.pose.w / 2, y: node.pose.h / 2 }, accepts: "both" },
  ]),
  accessibleName: (node) => `Activation: ${node.id}`,
  fieldAccess: () => writable,
};

/** [draft] Combined fragment (`alt`, `opt`, `loop`) with stable-id branches map. */
export const fragmentShape: ShapeDefinition = {
  type: "blanco.sequence.fragment",
  v: 1,
  defaults: () => ({
    pose: { x: 0, y: 0, w: 360, h: 160, r: 0 },
    props: { kind: "alt", branches: {} },
    texts: { title: "alt" },
  }),
  validate(node) {
    const issues: FieldIssue[] = [];
    if (!isString(node.texts["title"]))
      issues.push(issue(["texts", "title"], "title must be a string"));
    const kind = node.props["kind"];
    if (kind !== "alt" && kind !== "opt" && kind !== "loop")
      issues.push(issue(["props", "kind"], "kind must be alt, opt, or loop"));
    const branches = node.props["branches"];
    if (
      !isRecord(branches) ||
      Object.entries(branches).some(
        ([k, v]) => k.length === 0 || !isRecord(v) || !isString(v["label"]),
      )
    ) {
      issues.push(
        issue(["props", "branches"], "branches must be keyed by stable id with string label"),
      );
    }
    return issues;
  },
  migrateOne: (node, from) => ({ ok: true, value: { ...node, v: from + 1 } }),
  geometry: rectGeometry(() => []),
  accessibleName: (node) => `Fragment: ${node.texts["title"] ?? ""}`,
  fieldAccess: () => writable,
};

/** [draft] Ordered sequence event (sync call, async message, or return). */
export const eventShape: ShapeDefinition = {
  type: "blanco.sequence.event",
  v: 1,
  defaults: () => ({
    pose: { x: 0, y: 0, w: 200, h: 24, r: 0 },
    props: {
      kind: "sync",
      fromParticipantId: "",
      toParticipantId: "",
      callEventId: null,
      branchId: null,
    },
    texts: { label: "message" },
  }),
  validate(node) {
    const issues: FieldIssue[] = [];
    if (!isString(node.texts["label"]))
      issues.push(issue(["texts", "label"], "label must be a string"));
    const p = node.props;
    if (p["kind"] !== "sync" && p["kind"] !== "async" && p["kind"] !== "return")
      issues.push(issue(["props", "kind"], "kind must be sync, async, or return"));
    if (!isString(p["fromParticipantId"]))
      issues.push(issue(["props", "fromParticipantId"], "fromParticipantId must be a string"));
    if (!isString(p["toParticipantId"]))
      issues.push(issue(["props", "toParticipantId"], "toParticipantId must be a string"));
    if (!isStringOrNull(p["callEventId"]))
      issues.push(issue(["props", "callEventId"], "callEventId must be string or null"));
    if (!isStringOrNull(p["branchId"]))
      issues.push(issue(["props", "branchId"], "branchId must be string or null"));
    return issues;
  },
  migrateOne: (node, from) => ({ ok: true, value: { ...node, v: from + 1 } }),
  geometry: rectGeometry(() => []),
  accessibleName: (node) => `Event: ${node.texts["label"] ?? ""}`,
  fieldAccess: () => writable,
};

/** U-06 object registrations. [draft] */
export const sequenceShapes: readonly ShapeDefinition[] = [
  participantShape,
  activationShape,
  fragmentShape,
  eventShape,
];
