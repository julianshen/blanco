import type { Id, JsonValue, Op, Scene } from "@blanco/model";
import type { RuleSet } from "@blanco/rules";
import {
  acceptedWorkshopVote,
  workshopCompensation,
  workshopVoteCommand,
  workshopVoteIdentityChanged,
  type WorkshopVoteEffect,
} from "@blanco/plugin-workshop/rules";
import type { ActorHistory } from "./history-heads.ts";

type PrivateState = ReadonlyMap<string, JsonValue>;
interface PrivateWrite {
  readonly key: string;
  readonly value: JsonValue | null;
}
type VoteIntent = Readonly<{ rulesVersion: string; effects: readonly WorkshopVoteEffect[] }>;

const intentKey = (txnId: Id): string => `blanco.workshop.history.intent:${txnId}`;
const writerPrefix = "blanco.workshop.history.writer:";
const writerKey = ({ roundId, candidateId, actorId }: WorkshopVoteEffect): string =>
  writerPrefix + JSON.stringify([roundId, candidateId, actorId]);

export function closesWorkshopRound(before: Scene, ops: readonly Op[]): boolean {
  const addedRounds = new Set<Id>();
  for (const op of ops) {
    if (op.op === "node.add" && op.node.type === "blanco.workshop.round") {
      addedRounds.add(op.node.id);
    }
    if (
      op.op === "field.set" &&
      op.target === "node" &&
      op.path.length === 1 &&
      op.path[0] === "closed" &&
      op.value === true &&
      (addedRounds.has(op.id) ||
        before.nodes.some(({ id, type }) => id === op.id && type === "blanco.workshop.round"))
    )
      return true;
  }
  return false;
}

function record(value: JsonValue | undefined): value is Readonly<Record<string, JsonValue>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isVoteEffect(value: JsonValue): value is WorkshopVoteEffect {
  return (
    record(value) &&
    typeof value["roundId"] === "string" &&
    typeof value["candidateId"] === "string" &&
    typeof value["actorId"] === "string" &&
    typeof value["ideaId"] === "string" &&
    (value["delta"] === 1 || value["delta"] === -1)
  );
}

export function workshopIntent(state: PrivateState, txnId: Id): VoteIntent | undefined {
  const saved = state.get(intentKey(txnId));
  if (!record(saved)) return undefined;
  const version = saved["rulesVersion"];
  const effects = saved["effects"];
  if (typeof version !== "string" || !Array.isArray(effects) || !effects.length) return undefined;
  if (!effects.every(isVoteEffect)) return undefined;
  return { rulesVersion: version, effects };
}

export function workshopRulesVersion(rules: RuleSet): string | undefined {
  return rules.rulesFor(workshopVoteCommand)?.version;
}

/** Observe the real staged context and accepted rule plans, including in mixed transactions. */
export function observeWorkshopVotes(rules: RuleSet, effects: WorkshopVoteEffect[]): RuleSet {
  const workshop = rules.rulesFor(workshopVoteCommand);
  if (!workshop) return rules;
  const observed: typeof workshop = {
    ...workshop,
    authorizeAndExpand(context, command, input) {
      const result = workshop.authorizeAndExpand(context, command, input);
      if (result.ok) {
        const effect = acceptedWorkshopVote(context, result.value);
        if (effect) effects.push(effect);
      }
      return result;
    },
  };
  return {
    shape: (type) => rules.shape(type),
    rulesFor: (name) => (name === workshopVoteCommand ? observed : rules.rulesFor(name)),
  };
}

export type WorkshopSkip = Readonly<{ id: Id; field: string; reason: string }>;

export function workshopSkip(intent: VoteIntent, message: string, id: Id): WorkshopSkip {
  const publicReasons = [
    "Voting round is closed",
    "Voting deadline has passed",
    "Voting budget exceeded",
    "No vote to retract",
  ];
  return {
    id: intent.effects[0]?.candidateId ?? id,
    field: "Vote",
    reason: publicReasons.includes(message) ? message : "The vote could not be reapplied",
  };
}

export function planWorkshopHistory(
  intent: VoteIntent,
  target: Id,
  state: PrivateState,
  scene: Scene,
  rulesVersion: string | undefined,
  actorId: Id,
): { readonly ops: readonly Op[]; readonly skipped: readonly WorkshopSkip[] } {
  const ops: Op[] = [];
  for (const effect of [...intent.effects].reverse()) {
    const op = workshopCompensation(scene, effect);
    const writer = state.get(writerKey(effect));
    let reason: string | undefined;
    if (!op) reason = "The voting candidate or round is no longer available";
    else if (rulesVersion !== intent.rulesVersion || effect.actorId !== actorId)
      reason = "The vote could not be reapplied";
    else if (!record(writer) || writer["txnId"] !== target)
      reason = "A newer transaction changed this vote";
    else ops.push(op);
    if (reason) return { ops: [], skipped: [{ id: effect.candidateId, field: "Vote", reason }] };
  }
  return { ops, skipped: [] };
}

export function matchesWorkshopCompensation(
  intent: VoteIntent,
  actual: readonly WorkshopVoteEffect[],
): boolean {
  return (
    actual.length === intent.effects.length &&
    actual.every((effect, index) => {
      const prior = intent.effects[actual.length - index - 1];
      return (
        effect.roundId === prior?.roundId &&
        effect.ideaId === prior.ideaId &&
        effect.candidateId === prior.candidateId &&
        effect.actorId === prior.actorId &&
        effect.delta === -prior.delta
      );
    })
  );
}

export function workshopHistoryWrites(input: {
  readonly before: Scene;
  readonly after: Scene;
  readonly affected: readonly Id[];
  readonly state: PrivateState;
  readonly effects: readonly WorkshopVoteEffect[];
  readonly rulesVersion: string | undefined;
  readonly txnId: Id;
  readonly ops: readonly Op[];
}): { readonly undoable: boolean; readonly writes: readonly PrivateWrite[] } {
  const { before, after, affected, state, effects, rulesVersion, txnId, ops } = input;
  const writes: PrivateWrite[] = [];
  if (state.size > 0 && affected.length > 0) {
    const changed = new Set(affected);
    const next = new Map(after.nodes.map((node) => [node.id, node]));
    const replaced = new Set(
      before.nodes
        .filter(
          (node) => changed.has(node.id) && workshopVoteIdentityChanged(node, next.get(node.id)),
        )
        .map(({ id }) => id),
    );
    if (replaced.size > 0) {
      for (const [key, writer] of state) {
        if (!key.startsWith(writerPrefix) || !record(writer)) continue;
        const round = writer["roundId"];
        const candidate = writer["candidateId"];
        if (
          (typeof round === "string" && replaced.has(round)) ||
          (typeof candidate === "string" && replaced.has(candidate))
        )
          writes.push({ key, value: null });
      }
    }
  }
  const live = effects.filter((effect) => workshopCompensation(after, effect) !== undefined);
  for (const effect of live) {
    const { roundId, candidateId } = effect;
    writes.push({ key: writerKey(effect), value: { roundId, candidateId, txnId } });
  }

  // Mixed commands retain their existing history policy. Update their writers to protect older votes.
  const undoable =
    rulesVersion !== undefined &&
    live.length > 0 &&
    live.length === ops.length &&
    ops.every((op) => op.op === "domain.run" && op.command === workshopVoteCommand);
  if (undoable) writes.push({ key: intentKey(txnId), value: { rulesVersion, effects: [...live] } });
  return { undoable, writes };
}

/** Intent rows follow the same retention as the actor's undo and redo stacks. */
export function retireWorkshopIntents(
  state: PrivateState,
  prior: ActorHistory,
  next: ActorHistory,
): readonly PrivateWrite[] {
  if (state.size === 0) return [];
  const kept = new Set([...next.undo.entries, ...next.redo.entries]);
  const writes: PrivateWrite[] = [];
  for (const txnId of [...prior.undo.entries, ...prior.redo.entries]) {
    const key = intentKey(txnId);
    if (!kept.has(txnId) && state.has(key)) writes.push({ key, value: null });
  }
  return writes;
}
