import type { ReactNode } from "react";
import { useEditor, type ShapeViewProps } from "@blanco/react";
import { color, size, type as typography } from "@blanco/theme";
import {
  candidateFor,
  isLocalPractice,
  isRoundClosed,
  roundBudget,
  roundsOf,
  totalVotes,
} from "./workshop-data";
import { countLabel } from "./labels";
import { useScene } from "./scene-hooks";

export function WorkshopThemeView({ node }: ShapeViewProps): ReactNode {
  return (
    <div style={{ display: "grid", gap: size.space["1"] }}>
      <span style={{ fontSize: typography.caption.size, color: color["text.secondary"] }}>
        Theme
      </span>
      <strong>{node.texts["title"] ?? "Theme"}</strong>
    </div>
  );
}

export function WorkshopStickyView({ node }: ShapeViewProps): ReactNode {
  const scene = useScene(useEditor());
  const round = roundsOf(scene)[0];
  const candidate = round ? candidateFor(scene, round.id, node.id) : undefined;
  const votes = totalVotes(candidate);
  return (
    <div style={{ display: "grid", gap: size.space["1"], overflowWrap: "anywhere" }}>
      <strong>{node.texts["body"] ?? "Idea"}</strong>
      {candidate && (
        <span
          style={{
            fontSize: typography.caption.size,
            background: color["surface.panel"],
            color: color["text.primary"],
            paddingInline: size.space["2"],
            borderRadius: size.radius.pill,
            justifySelf: "start",
          }}
        >
          {countLabel(votes, "vote")}
        </span>
      )}
    </div>
  );
}

export function WorkshopRoundView({ node }: ShapeViewProps): ReactNode {
  const closed = isRoundClosed(node);
  const practice = isLocalPractice(node);
  return (
    <div style={{ display: "grid", gap: size.space["1"] }}>
      <strong>{node.texts["title"] ?? "Voting round"}</strong>
      <span style={{ fontSize: typography.caption.size, color: color["text.secondary"] }}>
        {countLabel(roundBudget(node), "point")} per member
      </span>
      <span style={{ fontSize: typography.caption.size, color: color["text.secondary"] }}>
        {closed ? "Closed" : practice ? "Open · Local practice round" : "Open"}
      </span>
    </div>
  );
}

export function WorkshopCandidateView({ node }: ShapeViewProps): ReactNode {
  const votes = totalVotes(node);
  return (
    <div style={{ display: "grid", gap: size.space["1"] }}>
      <span style={{ fontSize: typography.caption.size, color: color["text.secondary"] }}>
        Candidate
      </span>
      <strong>{countLabel(votes, "vote")}</strong>
    </div>
  );
}
