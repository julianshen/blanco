import type { CommandDefinition } from "@blanco/editor";
import type { Cleanup, Id, Result } from "@blanco/model";
import type { PanelProps, PresentationPlugin } from "@blanco/react";
import { WORKSHOP_MANIFEST, createWorkshopRules, workshopShapes } from "./rules";
import { CANDIDATE, ROUND, STICKY, THEME, VOTE, voteBlockReason } from "./workshop-data";
import {
  WorkshopCandidateInspector,
  WorkshopRoundInspector,
  WorkshopStickyInspector,
  WorkshopThemeInspector,
} from "./inspector";
import {
  WorkshopCandidateView,
  WorkshopRoundView,
  WorkshopStickyView,
  WorkshopThemeView,
} from "./views";

export { WorkshopBoardSurface } from "./workshop-surface";
export { WorkshopRoundInspector, WorkshopStickyInspector } from "./inspector";

function register(operations: readonly (() => Result<Cleanup>)[]): Result<Cleanup> {
  const cleanups: Cleanup[] = [];
  const dispose = (): void => {
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  };
  for (const operation of operations) {
    const result = operation();
    if (!result.ok) {
      dispose();
      return result;
    }
    cleanups.push(result.value);
  }
  return { ok: true, value: dispose };
}

const vote: CommandDefinition = {
  id: VOTE,
  describe: () => "Vote",
  availability({ session }, input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return { available: false, reason: "Choose a round and idea" };
    }
    const roundId = input["roundId"];
    const ideaId = input["ideaId"];
    const delta = input["delta"];
    if (
      typeof roundId !== "string" ||
      typeof ideaId !== "string" ||
      (delta !== 1 && delta !== -1)
    ) {
      return { available: false, reason: "Invalid vote input" };
    }
    const round = session
      .snapshot()
      .scene.nodes.find((node) => node.id === roundId && node.type === ROUND);
    if (!round) return { available: false, reason: "The voting round is unavailable" };
    const reason = voteBlockReason(session, round, session.status().kind);
    return reason ? { available: false, reason } : { available: true };
  },
  run({ session }, input) {
    const result = session.submit([{ op: "domain.run", command: VOTE, input }], {
      description: "Vote",
    });
    return result.ok
      ? { ok: true, value: { affected: result.value.affected, receipt: result.value } }
      : result;
  },
};

/** U-02 Brainstorming and dot voting with domain rules and presentation panels. */
export function createWorkshopPlugin(options: { readonly actorId?: Id } = {}): PresentationPlugin {
  const rules = createWorkshopRules();
  const actorId = options.actorId ?? "demo";
  const StickyPanel = (props: PanelProps) => WorkshopStickyInspector({ ...props, actorId });
  const RoundPanel = (props: PanelProps) => WorkshopRoundInspector({ ...props, actorId });
  const CandidatePanel = (props: PanelProps) => WorkshopCandidateInspector({ ...props, actorId });
  return {
    manifest: WORKSHOP_MANIFEST,
    activate(registry) {
      return register([
        ...workshopShapes.map((shape) => () => registry.registerShape(shape)),
        () => registry.registerRules(rules),
        () => registry.registerCommand(vote),
      ]);
    },
    present(registry) {
      return register([
        () => registry.registerView(THEME, WorkshopThemeView),
        () => registry.registerView(STICKY, WorkshopStickyView),
        () => registry.registerView(ROUND, WorkshopRoundView),
        () => registry.registerView(CANDIDATE, WorkshopCandidateView),
        () =>
          registry.registerPanel("blanco.workshop.theme-panel", {
            title: "Theme details",
            appliesTo: (selection) => selection.length === 1 && selection[0]?.type === THEME,
            sidebar: WorkshopThemeInspector,
            sheet: WorkshopThemeInspector,
          }),
        () =>
          registry.registerPanel("blanco.workshop.candidate-panel", {
            title: "Candidate details",
            appliesTo: (selection) => selection.length === 1 && selection[0]?.type === CANDIDATE,
            sidebar: CandidatePanel,
            sheet: CandidatePanel,
          }),
        () =>
          registry.registerPanel("blanco.workshop.sticky-panel", {
            title: "Idea & voting",
            appliesTo: (selection) => selection.length === 1 && selection[0]?.type === STICKY,
            sidebar: StickyPanel,
            sheet: StickyPanel,
          }),
        () =>
          registry.registerPanel("blanco.workshop.round-panel", {
            title: "Voting round",
            appliesTo: (selection) => selection.length === 1 && selection[0]?.type === ROUND,
            sidebar: RoundPanel,
            sheet: RoundPanel,
          }),
      ]);
    },
  };
}

export const workshopPlugin: PresentationPlugin = createWorkshopPlugin();
