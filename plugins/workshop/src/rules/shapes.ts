import type { SceneNode } from "@blanco/model";
import type { FieldAccess, FieldIssue, ShapeDefinition } from "@blanco/rules";

function isString(v: unknown): v is string {
  return typeof v === "string";
}
function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}
function issue(path: readonly string[], message: string): FieldIssue {
  return { path, message };
}

const rectGeometry = {
  bounds: (node: SceneNode): SceneNode["pose"] => ({ ...node.pose, x: 0, y: 0, r: 0 }),
  hitTest: (node: SceneNode, local: { x: number; y: number }, tolerance: number): boolean =>
    local.x >= -tolerance &&
    local.x <= node.pose.w + tolerance &&
    local.y >= -tolerance &&
    local.y <= node.pose.h + tolerance,
  ports: (): [] => [],
};

const writable: FieldAccess = "writable";
const commandOnly: FieldAccess = "command-only";

export const themeShape: ShapeDefinition = {
  type: "blanco.workshop.theme",
  v: 1,
  defaults: () => ({
    pose: { x: 0, y: 0, w: 320, h: 180, r: 0 },
    props: {},
    texts: { title: "Theme" },
  }),
  validate(node) {
    const issues: FieldIssue[] = [];
    if (!isString(node.texts["title"]))
      issues.push(issue(["texts", "title"], "title must be string"));
    return issues;
  },
  migrateOne: (node, from) => ({ ok: true, value: { ...node, v: from + 1 } }),
  geometry: rectGeometry,
  accessibleName: (node) => `Theme: ${node.texts["title"] ?? ""}`,
  fieldAccess: () => writable,
};

export const stickyShape: ShapeDefinition = {
  type: "blanco.workshop.sticky",
  v: 1,
  defaults: () => ({
    pose: { x: 0, y: 0, w: 180, h: 120, r: 0 },
    props: { themeId: null },
    texts: { body: "" },
  }),
  validate(node) {
    const issues: FieldIssue[] = [];
    if (!isString(node.texts["body"])) issues.push(issue(["texts", "body"], "body must be string"));
    const themeId = node.props["themeId"];
    if (!(themeId === null || isString(themeId)))
      issues.push(issue(["props", "themeId"], "themeId must be string|null"));
    return issues;
  },
  migrateOne: (node, from) => ({ ok: true, value: { ...node, v: from + 1 } }),
  geometry: rectGeometry,
  accessibleName: (node) => `Workshop sticky: ${node.texts["body"] ?? ""}`,
  fieldAccess: () => writable,
};

export const roundShape: ShapeDefinition = {
  type: "blanco.workshop.round",
  v: 1,
  defaults: () => ({
    pose: { x: 0, y: 0, w: 260, h: 120, r: 0 },
    props: { budgetPerMember: 0, deadline: null, closed: false, localPractice: false },
    texts: { title: "Voting round" },
  }),
  validate(node) {
    const issues: FieldIssue[] = [];
    if (!isString(node.texts["title"]))
      issues.push(issue(["texts", "title"], "title must be string"));
    const p = node.props;
    if (!(
      typeof p["budgetPerMember"] === "number" &&
      Number.isInteger(p["budgetPerMember"]) &&
      p["budgetPerMember"] >= 0
    ))
      issues.push(
        issue(["props", "budgetPerMember"], "budgetPerMember must be non-negative integer"),
      );
    const deadline = p["deadline"];
    if (!(deadline === null || typeof deadline === "number"))
      issues.push(issue(["props", "deadline"], "deadline must be number|null"));
    if (typeof p["closed"] !== "boolean")
      issues.push(issue(["props", "closed"], "closed must be boolean"));
    if (typeof p["localPractice"] !== "boolean")
      issues.push(issue(["props", "localPractice"], "localPractice must be boolean"));
    return issues;
  },
  migrateOne: (node, from) => ({ ok: true, value: { ...node, v: from + 1 } }),
  geometry: rectGeometry,
  accessibleName: (node) => `Voting round: ${node.texts["title"] ?? ""}`,
  fieldAccess: () => writable,
};

function isVotesMap(v: unknown): boolean {
  if (!isRecord(v)) return false;
  for (const [k, count] of Object.entries(v)) {
    if (!k) return false;
    if (!(typeof count === "number" && Number.isInteger(count) && count >= 0)) return false;
  }
  return true;
}

export const candidateShape: ShapeDefinition = {
  type: "blanco.workshop.candidate",
  v: 1,
  defaults: () => ({
    pose: { x: 0, y: 0, w: 180, h: 72, r: 0 },
    props: { roundId: "", ideaId: "", votes: {} },
    texts: {},
  }),
  validate(node) {
    const issues: FieldIssue[] = [];
    const p = node.props;
    if (!isString(p["roundId"])) issues.push(issue(["props", "roundId"], "roundId must be string"));
    if (!isString(p["ideaId"])) issues.push(issue(["props", "ideaId"], "ideaId must be string"));
    if (!isVotesMap(p["votes"]))
      issues.push(issue(["props", "votes"], "votes must be actor->non-negative integer map"));
    return issues;
  },
  migrateOne: (node, from) => ({ ok: true, value: { ...node, v: from + 1 } }),
  geometry: rectGeometry,
  accessibleName: (node) =>
    `Voting candidate: ${typeof node.props["ideaId"] === "string" ? node.props["ideaId"] : ""}`,
  fieldAccess: (path) => (path[0] === "votes" ? commandOnly : writable),
};

export const workshopShapes: readonly ShapeDefinition[] = [
  themeShape,
  stickyShape,
  roundShape,
  candidateShape,
];
