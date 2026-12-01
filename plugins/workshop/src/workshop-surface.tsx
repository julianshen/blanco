import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { Editor } from "@blanco/editor";
import { useGesture } from "@blanco/react";
import type { Id } from "@blanco/model";
import { color, size, type as typography } from "@blanco/theme";
import {
  VOTE,
  actorVotes,
  canEdit,
  candidateFor,
  candidatesOf,
  fieldInput,
  formatRemainingTime,
  hasSharedVoting,
  isLocalPractice,
  isRoundClosed,
  remainingPoints,
  roundBudget,
  activeRound,
  stickiesOf,
  themesOf,
  totalVotes,
  voteBlockReason,
  voteInput,
} from "./workshop-data";
import { countLabel } from "./labels";
import { useScene, useStatus, useView } from "./scene-hooks";
import { controlsCss } from "./styles";

function targetThemeAt(
  root: HTMLElement,
  point: Pick<PointerEvent, "clientX" | "clientY">,
): Id | null {
  const el = root.ownerDocument
    .elementFromPoint(point.clientX, point.clientY)
    ?.closest<HTMLElement>("[data-workshop-theme]");
  const id = el?.dataset["workshopTheme"];
  return el && id && root.contains(el) ? id : null;
}

/** [draft] Interactive workshop board with theme grouping, drag preview, and dot voting. */
export function WorkshopBoardSurface({
  editor,
  actorId = "demo",
  nowMs,
}: {
  readonly editor: Editor;
  readonly actorId?: Id;
  /** Host time in epoch milliseconds, supplied when using a shared room clock. */
  readonly nowMs?: number;
}): ReactNode {
  const scene = useScene(editor);
  const { selection } = useView(editor);
  const status = useStatus(editor);
  const [localNow, setLocalNow] = useState(Date.now);
  const rootRef = useRef<HTMLDivElement>(null);
  const [problem, setProblem] = useState("");
  const gesture = useGesture<Id, Id>(editor, {
    threshold: 6,
    preview(_id, event) {
      const root = rootRef.current;
      return root ? targetThemeAt(root, event) : null;
    },
    commit(id, event, live) {
      const root = rootRef.current;
      const sticky = stickiesOf(live).find((node) => node.id === id);
      if (!root || !sticky || !canEdit(editor, id)) return;
      const themeId = targetThemeAt(root, event);
      if (
        !themeId ||
        themeId === sticky.props["themeId"] ||
        !themesOf(live).some(({ id }) => id === themeId)
      )
        return;
      const result = editor.execute("core.field.set", fieldInput(id, ["themeId"], themeId), "host");
      setProblem(result.ok ? "" : result.problem.message);
    },
  });
  const dropThemeId = gesture.preview;

  const themes = themesOf(scene);
  const round = activeRound(scene);
  const deadline = round?.props["deadline"];
  useEffect(() => {
    if (typeof deadline !== "number" || nowMs !== undefined) return;
    const tick = (): void => {
      setLocalNow(Date.now());
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [deadline, nowMs]);
  const shared = hasSharedVoting(editor);
  const practice = round ? isLocalPractice(round) : false;
  const closed = round ? isRoundClosed(round) : false;
  const voteBlock = round ? voteBlockReason(editor.session, round, status) : undefined;
  const canVoteHere = Boolean(round && !voteBlock);
  const remaining = round ? remainingPoints(scene, round, actorId) : 0;
  const candidateCount = round ? candidatesOf(scene, round.id).length : 0;

  const castVote = (ideaId: Id, delta: 1 | -1): void => {
    if (!round) return;
    const result = editor.execute(VOTE, voteInput(round.id, ideaId, delta), "toolbar");
    if (!result.ok) {
      setProblem(result.problem.message);
      return;
    }
    setProblem("");
    void result.value.receipt?.settled.then((settled) => {
      if (!settled.ok) setProblem(settled.problem.message);
    });
  };

  return (
    <section
      ref={rootRef}
      data-workshop-ui=""
      aria-label="Ideas and themes"
      {...gesture.handlers}
      style={{ display: "grid", gap: size.space["4"], alignItems: "start" }}
    >
      <style>{controlsCss}</style>
      {round && (
        <header
          aria-label="Voting round"
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: size.space["3"],
            padding: size.space["3"],
            borderRadius: size.radius.md,
            border: `1px solid ${color["border.default"]}`,
            background: color["surface.panel"],
          }}
        >
          <div style={{ display: "grid", gap: size.space["1"] }}>
            <button
              type="button"
              aria-pressed={selection.includes(round.id)}
              onClick={() => {
                editor.execute("core.select.set", { ids: [round.id] }, "host");
              }}
            >
              {round.texts["title"] ?? "Voting round"}
            </button>
            <span style={{ fontSize: typography.caption.size, color: color["text.secondary"] }}>
              {countLabel(roundBudget(round), "point")} per member ·{" "}
              {countLabel(candidateCount, "idea")} ·{" "}
              {formatRemainingTime(deadline, nowMs ?? localNow)}
            </span>
          </div>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: size.space["2"],
            }}
          >
            {shared && voteBlock && !closed && <span role="status">{voteBlock}</span>}
            {!shared && practice && (
              <span
                style={{
                  padding: `${String(size.space["1"])}px ${String(size.space["2"])}px`,
                  borderRadius: size.radius.pill,
                  background: color["surface.warningSubtle"],
                  color: color["text.warning"],
                  fontSize: typography.caption.size,
                }}
              >
                Local practice round
              </span>
            )}
            <span
              aria-label="Points remaining"
              style={{ fontWeight: typography.bodyStrong.weight }}
            >
              Points remaining: {remaining}
            </span>
            <button
              type="button"
              disabled={closed || !canEdit(editor, round.id)}
              onClick={() => {
                const res = editor.execute(
                  "core.field.set",
                  fieldInput(round.id, ["closed"], true),
                  "toolbar",
                );
                if (!res.ok) setProblem(res.problem.message);
                else setProblem("");
              }}
            >
              {closed ? "Round closed" : "End round"}
            </button>
          </div>
        </header>
      )}
      {problem && (
        <div
          role="alert"
          style={{
            padding: size.space["2"],
            borderRadius: size.radius.sm,
            background: color["surface.dangerSubtle"],
            color: color["text.danger"],
          }}
        >
          {problem}
        </div>
      )}
      <div
        className="workshop-theme-grid"
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${String(Math.max(1, themes.length))}, minmax(${String(size["target.min"] * 4)}px, 1fr))`,
          gap: size.space["3"],
          alignItems: "start",
        }}
      >
        {themes.map((theme) => {
          const ideas = stickiesOf(scene, theme.id);
          const isDropTarget = dropThemeId === theme.id;
          return (
            <section
              key={theme.id}
              data-workshop-theme={theme.id}
              data-workshop-drop-target={isDropTarget ? "true" : undefined}
              aria-label={theme.texts["title"] ?? "Theme"}
              style={{
                display: "grid",
                gap: size.space["2"],
                padding: size.space["3"],
                borderRadius: size.radius.md,
                border: `2px solid ${isDropTarget ? color["action.primary"] : color["border.default"]}`,
                background: isDropTarget ? color["surface.primarySubtle"] : color["surface.panel"],
              }}
            >
              <button
                type="button"
                aria-pressed={selection.includes(theme.id)}
                onClick={() => {
                  editor.execute("core.select.set", { ids: [theme.id] }, "host");
                }}
                style={{ textAlign: "start" }}
              >
                <strong>{theme.texts["title"] ?? "Theme"}</strong>
              </button>
              {ideas.map((idea) => {
                const candidate = round ? candidateFor(scene, round.id, idea.id) : undefined;
                const total = totalVotes(candidate);
                const mine = actorVotes(candidate, actorId);
                const selected = selection.includes(idea.id);
                return (
                  <div
                    key={idea.id}
                    style={{
                      display: "grid",
                      gap: size.space["2"],
                      padding: size.space["2"],
                      borderRadius: size.radius.sm,
                      border: `2px solid ${selected ? color["action.primary"] : color["border.default"]}`,
                      background: color["surface.canvas"],
                    }}
                  >
                    <button
                      type="button"
                      data-workshop-sticky={idea.id}
                      aria-pressed={selected}
                      onPointerDown={(event) => {
                        if (canEdit(editor, idea.id)) gesture.start(event, idea.id);
                      }}
                      onClick={() => {
                        editor.execute("core.select.set", { ids: [idea.id] }, "host");
                      }}
                      style={{
                        border: "none",
                        background: "transparent",
                        color: color["text.primary"],
                        textAlign: "left",
                        padding: 0,
                        cursor: "grab",
                      }}
                    >
                      <strong>{idea.texts["body"] ?? "Idea"}</strong>
                    </button>
                    {candidate && (
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: size.space["2"],
                        }}
                      >
                        <span
                          aria-label={`Votes for ${idea.texts["body"] ?? idea.id}`}
                          style={{
                            fontSize: typography.caption.size,
                            background: color["surface.primarySubtle"],
                            color: color["text.link"],
                            padding: `${String(size.space["1"])}px ${String(size.space["2"])}px`,
                            borderRadius: size.radius.pill,
                          }}
                        >
                          {countLabel(total, "vote")}
                        </span>
                        <div
                          className="workshop-inline-vote"
                          style={{ display: "flex", gap: size.space["1"] }}
                        >
                          <button
                            type="button"
                            aria-label={`+1, vote for ${idea.texts["body"] ?? idea.id}`}
                            disabled={!canVoteHere || remaining <= 0}
                            onClick={() => {
                              castVote(idea.id, 1);
                            }}
                          >
                            +1
                          </button>
                          <button
                            type="button"
                            aria-label={`-1, retract vote for ${idea.texts["body"] ?? idea.id}`}
                            disabled={!canVoteHere || mine <= 0}
                            onClick={() => {
                              castVote(idea.id, -1);
                            }}
                          >
                            -1
                          </button>
                        </div>
                      </div>
                    )}
                    {candidate && (
                      <button
                        type="button"
                        aria-label={`Candidate details for ${idea.texts["body"] ?? idea.id}`}
                        aria-pressed={selection.includes(candidate.id)}
                        onClick={() => {
                          editor.execute("core.select.set", { ids: [candidate.id] }, "host");
                        }}
                      >
                        Candidate details
                      </button>
                    )}
                  </div>
                );
              })}
            </section>
          );
        })}
      </div>
    </section>
  );
}
