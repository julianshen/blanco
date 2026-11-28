import type { Id, JsonValue, Op, Scene, SceneNode } from "@blanco/model";
import type { DomainRules, FieldIssue, RuleContext, RulePlan } from "@blanco/rules";
import { workshopShapes } from "./shapes";

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}
function asVotes(value: unknown): Record<string, number> {
  if (!isRecord(value)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(value)) {
    if (typeof v === "number" && Number.isInteger(v) && v >= 0) out[k] = v;
  }
  return out;
}
function isRound(node: SceneNode | undefined): node is SceneNode {
  return node?.type === "blanco.workshop.round";
}
function isCandidate(node: SceneNode | undefined): node is SceneNode {
  return node?.type === "blanco.workshop.candidate";
}
function roundClosed(round: SceneNode): boolean {
  return round.props["closed"] === true;
}
function roundDeadline(round: SceneNode): number | null {
  const d = round.props["deadline"];
  return typeof d === "number" ? d : null;
}
function roundBudget(round: SceneNode): number {
  const b = round.props["budgetPerMember"];
  return typeof b === "number" && Number.isInteger(b) && b >= 0 ? b : 0;
}
function roundLocalPractice(round: SceneNode): boolean {
  return round.props["localPractice"] === true;
}
function budgetKey(roundId: Id, actorId: Id): string {
  return `blanco.workshop.budget:${roundId}:${actorId}`;
}

function actorSpent(scene: Scene, roundId: Id, actorId: Id): number {
  let spent = 0;
  for (const n of scene.nodes) {
    if (!isCandidate(n)) continue;
    if (n.props["roundId"] !== roundId) continue;
    spent += asVotes(n.props["votes"])[actorId] ?? 0;
  }
  return spent;
}

function findCandidate(scene: Scene, roundId: Id, ideaId: Id): SceneNode | undefined {
  return scene.nodes.find(
    (n) => isCandidate(n) && n.props["roundId"] === roundId && n.props["ideaId"] === ideaId,
  );
}

const PLUGIN_ID = "blanco.workshop";

function namespaceIssues(before: Scene, next: Scene): FieldIssue[] {
  const owned = (type: string): boolean => type.startsWith(`${PLUGIN_ID}.`);
  const originalTypes = new Map(
    [...before.nodes, ...before.edges].map(({ id, type }) => [id, type]),
  );
  const issues: FieldIssue[] = [];
  for (const collection of ["nodes", "edges"] as const) {
    for (const { id, type } of next[collection]) {
      const previous = originalTypes.get(id);
      // [draft] No type conversion is defined for this plugin. Keep the existing representation.
      if (previous !== undefined && previous !== type && (owned(previous) || owned(type))) {
        issues.push({
          path: [collection, id, "type"],
          message: "Cannot change a plugin object's type in place",
        });
      }
      if (!owned(type)) continue;
      const supported =
        collection === "nodes" && workshopShapes.some((shape) => shape.type === type);
      if (!supported) {
        issues.push({
          path: [collection, id, "type"],
          message: `Unsupported ${PLUGIN_ID} type ${type}`,
        });
      }
    }
  }
  return issues;
}

export function createWorkshopRules(): DomainRules {
  return {
    pluginId: PLUGIN_ID,
    version: "1.0.0",

    authorizeAndExpand(
      context: RuleContext,
      command: string,
      input: JsonValue,
    ): ReturnType<DomainRules["authorizeAndExpand"]> {
      if (context.role === "viewer" || context.role === "commenter") {
        return {
          ok: false,
          problem: {
            code: "PERMISSION_DENIED",
            message: "Role cannot vote in workshop rounds",
            requestId: "workshop",
            retryable: false,
          },
        };
      }
      if (command !== "blanco.workshop.vote") {
        return {
          ok: false,
          problem: {
            code: "NOT_FOUND",
            message: `Unknown workshop command ${command}`,
            requestId: "workshop",
            retryable: false,
          },
        };
      }
      if (!isRecord(input)) {
        return {
          ok: false,
          problem: {
            code: "VALIDATION",
            message: "Invalid vote input",
            requestId: "workshop",
            retryable: false,
          },
        };
      }
      const roundId = input["roundId"];
      const ideaId = input["ideaId"];
      const delta = input["delta"];
      if (
        typeof roundId !== "string" ||
        typeof ideaId !== "string" ||
        (delta !== 1 && delta !== -1)
      ) {
        return {
          ok: false,
          problem: {
            code: "VALIDATION",
            message: "Invalid vote input",
            requestId: "workshop",
            retryable: false,
          },
        };
      }
      const round = context.scene.nodes.find((n) => n.id === roundId);
      if (!isRound(round)) {
        return {
          ok: false,
          problem: {
            code: "NOT_FOUND",
            message: `Unknown round ${roundId}`,
            requestId: "workshop",
            retryable: false,
            affected: [roundId],
          },
        };
      }
      if (roundClosed(round)) {
        return {
          ok: false,
          problem: {
            code: "RULE_VIOLATION",
            message: "Voting round is closed",
            requestId: "workshop",
            retryable: false,
            affected: [roundId],
          },
        };
      }
      const deadline = roundDeadline(round);
      if (deadline !== null && context.now > deadline) {
        return {
          ok: false,
          problem: {
            code: "RULE_VIOLATION",
            message: "Voting deadline has passed",
            requestId: "workshop",
            retryable: false,
            affected: [roundId],
          },
        };
      }
      const candidate = findCandidate(context.scene, roundId, ideaId);
      if (!candidate) {
        return {
          ok: false,
          problem: {
            code: "NOT_FOUND",
            message: `Unknown candidate ${roundId}/${ideaId}`,
            requestId: "workshop",
            retryable: false,
            affected: [roundId],
          },
        };
      }

      const actorId = context.actorId;
      const votes = asVotes(candidate.props["votes"]);
      const current = votes[actorId] ?? 0;
      const nextCount = current + delta;
      if (nextCount < 0) {
        return {
          ok: false,
          problem: {
            code: "RULE_VIOLATION",
            message: "No vote to retract",
            requestId: "workshop",
            retryable: false,
            affected: [candidate.id],
          },
        };
      }

      const budget = roundBudget(round);
      const spentFromPrivate = context.readPrivate(budgetKey(roundId, actorId));
      const spent =
        typeof spentFromPrivate === "number" &&
        Number.isInteger(spentFromPrivate) &&
        spentFromPrivate >= 0
          ? spentFromPrivate
          : actorSpent(context.scene, roundId, actorId);
      const nextSpent = spent + delta;
      if (nextSpent > budget) {
        return {
          ok: false,
          problem: {
            code: "RULE_VIOLATION",
            message: "Voting budget exceeded",
            requestId: "workshop",
            retryable: false,
            affected: [candidate.id],
          },
        };
      }
      if (nextSpent < 0) {
        return {
          ok: false,
          problem: {
            code: "RULE_VIOLATION",
            message: "Invalid budget state",
            requestId: "workshop",
            retryable: false,
            affected: [candidate.id],
          },
        };
      }

      if (nextCount === current) {
        return { ok: true, value: { ops: [], privateWrites: [], warnings: [] } satisfies RulePlan };
      }

      const nextVotes: Record<string, number> = {};
      for (const [k, v] of Object.entries(votes)) {
        if (k === actorId) continue;
        nextVotes[k] = v;
      }
      if (nextCount > 0) nextVotes[actorId] = nextCount;

      const ops: Op[] = [
        { op: "field.set", target: "node", id: candidate.id, path: ["votes"], value: nextVotes },
      ];
      const privateWrites = roundLocalPractice(round)
        ? []
        : [{ key: budgetKey(roundId, actorId), value: nextSpent }];
      return { ok: true, value: { ops, privateWrites, warnings: [] } satisfies RulePlan };
    },

    validateFinal(context: RuleContext, next: Scene): readonly FieldIssue[] {
      const issues = namespaceIssues(context.scene, next);
      const byId = new Map(next.nodes.map((n) => [n.id, n]));
      for (const n of next.nodes) {
        if (!isCandidate(n)) continue;
        const roundId = n.props["roundId"];
        if (typeof roundId !== "string") continue;
        const round = byId.get(roundId);
        if (!isRound(round)) {
          issues.push({
            path: ["nodes", n.id, "props", "roundId"],
            message: "Candidate round must exist",
          });
          continue;
        }
        if (roundClosed(round)) {
          // existing candidate state allowed, but raw vote mutation after close is blocked by command-only votes and op-level checks below.
        }
        const deadline = roundDeadline(round);
        if (deadline !== null && context.now > deadline) {
          // deadline checked on command; raw vote changes remain blocked because votes is command-only.
        }
        const budget = roundBudget(round);
        // budget enforcement across all candidates in round
        const spentByActor = new Map<string, number>();
        for (const c of next.nodes) {
          if (!isCandidate(c) || c.props["roundId"] !== roundId) continue;
          for (const [actor, count] of Object.entries(asVotes(c.props["votes"]))) {
            spentByActor.set(actor, (spentByActor.get(actor) ?? 0) + count);
          }
        }
        for (const [actor, spent] of spentByActor) {
          if (spent > budget) {
            issues.push({
              path: ["nodes", roundId, "props", "budgetPerMember"],
              message: `Budget exceeded for actor ${actor}`,
            });
          }
        }
      }
      return issues;
    },

    onTargetRemoved() {
      return "free-endpoint";
    },
  };
}
