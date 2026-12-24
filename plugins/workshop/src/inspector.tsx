import { useState, type CSSProperties, type ReactNode } from "react";
import type { Editor } from "@blanco/editor";
import type { Id, Scene, SceneNode } from "@blanco/model";
import {
  Input,
  Select,
  useBoundConfirmation,
  useBoundField,
  useBoundText,
  type PanelProps,
} from "@blanco/react";
import { color, size, type as typography } from "@blanco/theme";
import {
  CANDIDATE,
  ROUND,
  STICKY,
  THEME,
  VOTE,
  actorVotes,
  canEdit,
  candidateFor,
  candidatesOf,
  fieldInput,
  hasSharedVoting,
  isLocalPractice,
  isRoundClosed,
  remainingPoints,
  activeRound,
  stickiesOf,
  themesOf,
  totalVotes,
  voteBlockReason,
  voteInput,
} from "./workshop-data";
import { countLabel } from "./labels";
import { useScene, useStatus } from "./scene-hooks";
import { controlsCss } from "./styles";

function StickyBodyInput({
  editor,
  stickyId,
  writable,
}: {
  readonly editor: Editor;
  readonly stickyId: Id;
  readonly writable: boolean;
}): ReactNode {
  const text = useBoundText(editor, { nodeId: stickyId, field: "body" }, { writable, idleMs: 0 });
  return (
    <label style={labelCss}>
      <span>Idea</span>
      <textarea
        rows={2}
        key={text.key}
        ref={text.ref}
        defaultValue={text.value}
        disabled={!writable}
      />
      {text.problem && <span role="alert">{text.problem}</span>}
    </label>
  );
}

/** Inspector/sheet for a workshop sticky: edits writable fields and votes in the active round. */
export function WorkshopStickyInspector({
  editor,
  selection,
  actorId = "demo",
  surface,
}: PanelProps & { readonly actorId?: Id }): ReactNode {
  const scene = useScene(editor);
  const sticky =
    selection.length === 1
      ? scene.nodes.find((n) => n.id === selection[0] && n.type === STICKY)
      : undefined;
  return sticky ? (
    <StickyDetails
      key={sticky.id}
      editor={editor}
      sticky={sticky}
      scene={scene}
      actorId={actorId}
      surface={surface}
    />
  ) : null;
}

function StickyDetails({
  editor,
  sticky,
  scene,
  actorId,
  surface,
}: {
  readonly editor: Editor;
  readonly sticky: SceneNode;
  readonly scene: Scene;
  readonly actorId: Id;
  readonly surface: PanelProps["surface"];
}): ReactNode {
  const status = useStatus(editor);
  const [problem, setProblem] = useState("");
  const writable = canEdit(editor, sticky.id) && status !== "read-only";
  const themes = themesOf(scene);
  const round = activeRound(scene);

  const setField = (path: readonly string[], value: string | null): void => {
    const result = editor.execute("core.field.set", fieldInput(sticky.id, path, value), "toolbar");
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
    <div
      data-workshop-ui=""
      style={{ display: "grid", gap: size.space["3"], fontSize: typography.body.size }}
    >
      <style>{controlsCss}</style>
      <StickyBodyInput editor={editor} stickyId={sticky.id} writable={writable} />
      <label style={labelCss}>
        <span>Theme</span>
        <Select
          value={typeof sticky.props["themeId"] === "string" ? sticky.props["themeId"] : ""}
          disabled={!writable}
          onChange={(event) => {
            setField(["themeId"], event.currentTarget.value || null);
          }}
        >
          <option value="">No theme</option>
          {themes.map((theme) => (
            <option key={theme.id} value={theme.id}>
              {theme.texts["title"] ?? theme.id}
            </option>
          ))}
        </Select>
      </label>
      {round && (
        <WorkshopVoting
          editor={editor}
          scene={scene}
          round={round}
          ideaId={sticky.id}
          scopeId={sticky.id}
          actorId={actorId}
          surface={surface}
          writable={writable}
          followActiveRound
        />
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
    </div>
  );
}

function WorkshopVoting({
  editor,
  scene,
  round,
  ideaId,
  scopeId,
  actorId,
  surface,
  writable,
  followActiveRound = false,
}: {
  readonly editor: Editor;
  readonly scene: Scene;
  readonly round: SceneNode;
  readonly ideaId: Id;
  readonly scopeId: Id;
  readonly actorId: Id;
  readonly surface: PanelProps["surface"];
  readonly writable: boolean;
  readonly followActiveRound?: boolean;
}): ReactNode {
  const status = useStatus(editor);
  const [problem, setProblem] = useState("");
  const review = useBoundConfirmation(editor, scopeId);
  const [draft, setDraft] = useState<{ readonly roundId: Id; readonly delta: 1 | -1 } | null>(null);
  const candidate = candidateFor(scene, round.id, ideaId);
  const shared = hasSharedVoting(editor);
  const practice = isLocalPractice(round);
  const closed = isRoundClosed(round);
  const voteBlock = voteBlockReason(editor.session, round, status);
  const canVoteHere = Boolean(candidate && writable && !voteBlock);
  const pending =
    review.pending && candidate && !closed && draft?.roundId === round.id ? draft.delta : null;
  if (draft !== null && pending === null) setDraft(null);
  const remaining = remainingPoints(scene, round, actorId);
  const mine = actorVotes(candidate, actorId);
  const total = totalVotes(candidate);

  const castVote = (delta: 1 | -1): void => {
    const live = editor.session.snapshot().scene;
    const liveCandidate = candidateFor(live, round.id, ideaId);
    if (!candidate || liveCandidate?.id !== candidate.id) {
      setProblem("The voting candidate is unavailable");
      return;
    }
    const result = editor.execute(
      VOTE,
      voteInput(round.id, ideaId, delta),
      surface === "sheet" ? "touch" : "toolbar",
    );
    if (!result.ok) {
      setProblem(result.problem.message);
      return;
    }
    setDraft(null);
    setProblem("");
    void result.value.receipt?.settled.then((settled) => {
      if (!settled.ok) setProblem(settled.problem.message);
    });
  };

  const chooseVote = (delta: 1 | -1): void => {
    if (surface !== "sheet") {
      castVote(delta);
      return;
    }
    const roundId = round.id;
    if (
      review.open((live) => {
        const current = followActiveRound
          ? activeRound(live)
          : live.nodes.find((node) => node.id === roundId && node.type === ROUND);
        if (current?.id !== roundId) return null;
        return [current, candidatesOf(live, roundId)];
      })
    )
      setDraft({ roundId, delta });
  };
  const allowedDelta = (delta: 1 | -1): boolean =>
    canVoteHere && (delta === 1 ? remaining > 0 : mine > 0);

  const startLocalPractice = (): void => {
    const result = editor.execute(
      "core.field.set",
      fieldInput(round.id, ["localPractice"], true),
      "toolbar",
    );
    if (!result.ok) setProblem(result.problem.message);
    else setProblem("");
  };

  return (
    <div
      data-blanco-pending-text={pending !== null || undefined}
      style={{
        display: "grid",
        gap: size.space["2"],
        padding: size.space["2"],
        border: `1px solid ${color["border.default"]}`,
        borderRadius: size.radius.sm,
      }}
    >
      {followActiveRound && <strong>{round.texts["title"] ?? "Voting round"}</strong>}
      {review.problem && <p role="alert">{review.problem}</p>}
      {!shared && practice && (
        <span
          style={{
            fontSize: typography.caption.size,
            color: color["text.warning"],
            background: color["surface.warningSubtle"],
            padding: size.space["1"],
            borderRadius: size.radius.sm,
          }}
        >
          Local practice round (offline / solo)
        </span>
      )}
      <span aria-label="Points remaining">
        Points remaining: {remaining - (pending !== null && allowedDelta(pending) ? pending : 0)}
      </span>
      {voteBlock && (shared || closed) && <span role="status">{voteBlock}</span>}
      {candidate ? (
        <>
          <span>
            Your votes: {mine} · Total: {countLabel(total, "vote")}
          </span>
          {!shared && !practice ? (
            <div style={{ display: "grid", gap: size.space["1"] }}>
              <span style={{ fontSize: typography.caption.size, color: color["text.secondary"] }}>
                Shared voting is unavailable offline. Start a local practice round to vote.
              </span>
              <button
                type="button"
                disabled={!writable || closed || status !== "local"}
                onClick={startLocalPractice}
              >
                Start local practice round
              </button>
            </div>
          ) : (
            <div style={{ display: "flex", flexWrap: "wrap", gap: size.space["2"] }}>
              <button
                type="button"
                disabled={!allowedDelta(1)}
                aria-pressed={surface === "sheet" ? pending === 1 : undefined}
                onClick={() => {
                  chooseVote(1);
                }}
              >
                +1 vote
              </button>
              <button
                type="button"
                disabled={!allowedDelta(-1)}
                aria-pressed={surface === "sheet" ? pending === -1 : undefined}
                onClick={() => {
                  chooseVote(-1);
                }}
              >
                Retract vote
              </button>
              {surface === "sheet" && (
                <>
                  <button
                    type="button"
                    disabled={pending === null || !allowedDelta(pending)}
                    onClick={() => {
                      if (pending !== null)
                        review.confirm(() => {
                          castVote(pending);
                        });
                    }}
                  >
                    Submit
                  </button>
                  {pending !== null && (
                    <button
                      type="button"
                      onClick={() => {
                        review.cancel();
                        setDraft(null);
                      }}
                    >
                      Cancel vote change
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </>
      ) : (
        <span style={{ fontSize: typography.caption.size, color: color["text.secondary"] }}>
          Not a candidate in this round
        </span>
      )}
      {problem && <p role="alert">{problem}</p>}
    </div>
  );
}

function RoundBudgetInput({
  editor,
  id,
  writable,
}: {
  readonly editor: Editor;
  readonly id: Id;
  readonly writable: boolean;
}): ReactNode {
  const field = useBoundField(
    editor,
    { target: "node", id, path: ["budgetPerMember"] },
    {
      writable,
      parse(value) {
        const next = Number(value);
        return value.trim() && Number.isSafeInteger(next) && next >= 0 ? next : undefined;
      },
    },
  );
  return (
    <label style={labelCss}>
      <span>Points per member</span>
      <Input type="number" min={0} key={field.key} {...field.input} disabled={!writable} />
      {field.problem && <span role="alert">{field.problem}</span>}
    </label>
  );
}

/** Facilitator voting round inspector/sheet. */
export function WorkshopRoundInspector({
  editor,
  selection,
  actorId = "demo",
}: PanelProps & { readonly actorId?: Id }): ReactNode {
  const scene = useScene(editor);
  const status = useStatus(editor);
  const [problem, setProblem] = useState("");
  const round =
    selection.length === 1
      ? scene.nodes.find((n) => n.id === selection[0] && n.type === ROUND)
      : undefined;
  if (!round) return null;

  const writable = canEdit(editor, round.id) && status !== "read-only";
  const closed = isRoundClosed(round);
  const practice = isLocalPractice(round);
  const shared = hasSharedVoting(editor);
  const remaining = remainingPoints(scene, round, actorId);
  const stickies = stickiesOf(scene);
  const candidates = candidatesOf(scene, round.id);

  const toggleCandidate = (ideaId: Id, checked: boolean): void => {
    const existing = candidateFor(scene, round.id, ideaId);
    if (checked && !existing) {
      const res = editor.execute(
        "core.node.create",
        { type: CANDIDATE, props: { roundId: round.id, ideaId } },
        "toolbar",
      );
      if (!res.ok) setProblem(res.problem.message);
      else setProblem("");
    } else if (!checked && existing) {
      const res = editor.execute("core.node.delete", { ids: [existing.id] }, "toolbar");
      if (!res.ok) setProblem(res.problem.message);
      else setProblem("");
    }
  };

  return (
    <div
      data-workshop-ui=""
      style={{ display: "grid", gap: size.space["3"], fontSize: typography.body.size }}
    >
      <style>{controlsCss}</style>
      <div style={labelCss}>
        <span>Question</span>
        <strong>{round.texts["title"] ?? "Voting round"}</strong>
      </div>
      <RoundBudgetInput editor={editor} id={round.id} writable={writable && !closed} />
      <span aria-label="Points remaining">Points remaining: {remaining}</span>
      {!shared && (
        <label style={{ display: "flex", alignItems: "center", gap: size.space["2"] }}>
          <Input
            type="checkbox"
            checked={practice}
            disabled={!writable || closed}
            onChange={(event) => {
              const res = editor.execute(
                "core.field.set",
                fieldInput(round.id, ["localPractice"], event.currentTarget.checked),
                "toolbar",
              );
              if (!res.ok) setProblem(res.problem.message);
              else setProblem("");
            }}
          />
          <span>Local practice round</span>
        </label>
      )}
      <div style={labelCss}>
        <span>Candidates ({countLabel(candidates.length, "idea")})</span>
        {stickies.map((sticky) => {
          const isCand = Boolean(candidateFor(scene, round.id, sticky.id));
          return (
            <label
              key={sticky.id}
              style={{ display: "flex", alignItems: "center", gap: size.space["2"] }}
            >
              <Input
                type="checkbox"
                checked={isCand}
                disabled={!writable || closed}
                onChange={(event) => {
                  toggleCandidate(sticky.id, event.currentTarget.checked);
                }}
              />
              <span>{sticky.texts["body"] ?? sticky.id}</span>
            </label>
          );
        })}
      </div>
      <button
        type="button"
        disabled={!writable || closed}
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
    </div>
  );
}

const labelCss: CSSProperties = {
  display: "grid",
  gap: size.space["1"],
};

/** Edit a theme title and show the ideas whose theme ID points to this theme. */
export function WorkshopThemeInspector({ editor, selection }: PanelProps): ReactNode {
  const scene = useScene(editor);
  const status = useStatus(editor);
  const theme =
    selection.length === 1
      ? scene.nodes.find((node) => node.id === selection[0] && node.type === THEME)
      : undefined;
  if (!theme) return null;

  const ideas = stickiesOf(scene, theme.id);
  return (
    <div
      data-workshop-ui=""
      style={{ display: "grid", gap: size.space["3"], fontSize: typography.body.size }}
    >
      <style>{controlsCss}</style>
      <ThemeTitleInput
        key={theme.id}
        editor={editor}
        id={theme.id}
        writable={status !== "read-only" && canEdit(editor, theme.id)}
      />
      <div style={labelCss}>
        <strong>Ideas</strong>
        {ideas.length > 0 ? (
          <ul style={{ marginBlock: 0, paddingInlineStart: size.space["4"] }}>
            {ideas.map((idea) => (
              <li key={idea.id}>{idea.texts["body"] ?? idea.id}</li>
            ))}
          </ul>
        ) : (
          <span>No ideas in this theme</span>
        )}
      </div>
    </div>
  );
}

function ThemeTitleInput({
  editor,
  id,
  writable,
}: {
  readonly editor: Editor;
  readonly id: Id;
  readonly writable: boolean;
}): ReactNode {
  const text = useBoundText<HTMLInputElement>(editor, { nodeId: id, field: "title" }, { writable });
  return (
    <label style={labelCss}>
      <span>Title</span>
      <Input key={text.key} ref={text.ref} defaultValue={text.value} readOnly={!writable} />
      {text.problem && <span role="alert">{text.problem}</span>}
    </label>
  );
}

/** Show the candidate's fixed round and idea; vote only through the existing domain command. */
export function WorkshopCandidateInspector({
  editor,
  selection,
  actorId = "demo",
  surface,
}: PanelProps & { readonly actorId?: Id }): ReactNode {
  const scene = useScene(editor);
  const status = useStatus(editor);
  const candidate =
    selection.length === 1
      ? scene.nodes.find((node) => node.id === selection[0] && node.type === CANDIDATE)
      : undefined;
  if (!candidate) return null;

  const round = scene.nodes.find(
    (node) => node.id === candidate.props["roundId"] && node.type === ROUND,
  );
  const idea = scene.nodes.find(
    (node) => node.id === candidate.props["ideaId"] && node.type === STICKY,
  );
  return (
    <div
      data-workshop-ui=""
      style={{ display: "grid", gap: size.space["3"], fontSize: typography.body.size }}
    >
      <style>{controlsCss}</style>
      <div style={labelCss}>
        <strong>Idea</strong>
        <span>{idea?.texts["body"] ?? "Idea unavailable"}</span>
      </div>
      <div style={labelCss}>
        <strong>Voting round</strong>
        <span>{round?.texts["title"] ?? "Round unavailable"}</span>
      </div>
      {idea && round && candidateFor(scene, round.id, idea.id)?.id === candidate.id ? (
        <WorkshopVoting
          key={candidate.id}
          editor={editor}
          scene={scene}
          round={round}
          ideaId={idea.id}
          scopeId={candidate.id}
          actorId={actorId}
          surface={surface}
          writable={status !== "read-only" && canEdit(editor, candidate.id)}
        />
      ) : (
        <span>Total: {countLabel(totalVotes(candidate), "vote")}</span>
      )}
    </div>
  );
}
