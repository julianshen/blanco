import type { Editor } from "@blanco/editor";
import { compareOrder, type Id, type JsonValue, type Scene, type SceneNode } from "@blanco/model";

export const THEME = "blanco.workshop.theme";
export const STICKY = "blanco.workshop.sticky";
export const ROUND = "blanco.workshop.round";
export const CANDIDATE = "blanco.workshop.candidate";
export const VOTE = "blanco.workshop.vote";

export function themesOf(scene: Scene): readonly SceneNode[] {
  return scene.nodes.filter((n) => n.type === THEME).sort(compareOrder);
}

export function stickiesOf(scene: Scene, themeId?: Id | null): readonly SceneNode[] {
  return scene.nodes
    .filter((n) => {
      if (n.type !== STICKY) return false;
      if (themeId === undefined) return true;
      return (n.props["themeId"] ?? null) === themeId;
    })
    .sort(compareOrder);
}

export function roundsOf(scene: Scene): readonly SceneNode[] {
  return scene.nodes.filter((n) => n.type === ROUND).sort(compareOrder);
}

/** [draft] Use the first open round in scene order, or the first archived round for review. */
export function activeRound(scene: Scene): SceneNode | undefined {
  const rounds = roundsOf(scene);
  return rounds.find((round) => !isRoundClosed(round)) ?? rounds[0];
}

export function candidatesOf(scene: Scene, roundId: Id): readonly SceneNode[] {
  return scene.nodes
    .filter((n) => n.type === CANDIDATE && n.props["roundId"] === roundId)
    .sort(compareOrder);
}

export function candidateFor(scene: Scene, roundId: Id, ideaId: Id): SceneNode | undefined {
  return scene.nodes.find(
    (n) => n.type === CANDIDATE && n.props["roundId"] === roundId && n.props["ideaId"] === ideaId,
  );
}

export function votesMap(candidate: SceneNode | undefined): Readonly<Record<string, number>> {
  const raw = candidate?.props["votes"];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, number> = {};
  for (const [actor, count] of Object.entries(raw)) {
    if (typeof count === "number" && Number.isInteger(count) && count >= 0) {
      out[actor] = count;
    }
  }
  return out;
}

export function totalVotes(candidate: SceneNode | undefined): number {
  let sum = 0;
  for (const count of Object.values(votesMap(candidate))) sum += count;
  return sum;
}

export function actorVotes(candidate: SceneNode | undefined, actorId: Id): number {
  return votesMap(candidate)[actorId] ?? 0;
}

export function roundBudget(round: SceneNode): number {
  const value = round.props["budgetPerMember"];
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : 0;
}

export function totalSpent(scene: Scene, roundId: Id, actorId: Id): number {
  let spent = 0;
  for (const candidate of candidatesOf(scene, roundId)) {
    spent += actorVotes(candidate, actorId);
  }
  return spent;
}

export function remainingPoints(scene: Scene, round: SceneNode, actorId: Id): number {
  return Math.max(0, roundBudget(round) - totalSpent(scene, round.id, actorId));
}

export function isRoundClosed(round: SceneNode): boolean {
  return round.props["closed"] === true;
}

export function isLocalPractice(round: SceneNode): boolean {
  return round.props["localPractice"] === true;
}

export function hasSharedVoting(editor: Editor): boolean {
  return editor.session.capabilities.includes("sharedVoting");
}

export function voteBlockReason(
  session: Editor["session"],
  round: SceneNode,
  status: ReturnType<Editor["session"]["status"]>["kind"],
): string | undefined {
  if (isRoundClosed(round)) return "The voting round is closed";
  if (session.capabilities.includes("sharedVoting")) {
    return status === "online" ? undefined : "Connect to submit votes in this shared round.";
  }
  return status === "local" && isLocalPractice(round)
    ? undefined
    : "Start a local practice round to vote offline";
}

export function formatRemainingTime(deadline: unknown, nowMs: number): string {
  if (typeof deadline !== "number") return "No deadline";
  const remainingSec = Math.max(0, Math.ceil((deadline - nowMs) / 1000));
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function fieldInput(id: Id, path: readonly string[], value: JsonValue): JsonValue {
  return { target: "node", id, path: [...path], value };
}

export function voteInput(roundId: Id, ideaId: Id, delta: 1 | -1): JsonValue {
  return { roundId, ideaId, delta };
}

export function canEdit(editor: Editor, id: Id): boolean {
  const kind = editor.session.status().kind;
  return (
    kind !== "opening" &&
    kind !== "closed" &&
    editor.availability("core.field.set", fieldInput(id, ["themeId"], null)).available
  );
}
