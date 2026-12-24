import { useId, useState, type CSSProperties, type ReactNode } from "react";
import type { Editor } from "@blanco/editor";
import type { Id, Scene } from "@blanco/model";
import { stepLifeline, type LifelineDirection } from "./lifeline-placement";
import { Input, Select, useBoundConfirmation, useBoundText, type PanelProps } from "@blanco/react";
import { color, size, type as typography } from "@blanco/theme";
import {
  EVENT,
  FRAGMENT,
  PARTICIPANT,
  REORDER,
  canEdit,
  eventKind,
  eventLabel,
  eventsOf,
  fieldInput,
  fragmentTitle,
  fragmentsOf,
  participantName,
  participantsOf,
  reorderInput,
  type TimelinePosition,
} from "./seq-data";
import { useScene, useStatus } from "./scene-hooks";
import { controlsCss } from "./styles";

function SequenceTextInput({
  editor,
  nodeId,
  field,
  label,
  writable,
}: {
  readonly editor: Editor;
  readonly nodeId: Id;
  readonly field: "label" | "name" | "title";
  readonly label: string;
  readonly writable: boolean;
}): ReactNode {
  const text = useBoundText<HTMLInputElement>(editor, { nodeId, field }, { writable, idleMs: 0 });
  return (
    <div style={labelCss}>
      <label style={labelCss}>
        <span>{label}</span>
        <Input
          key={text.key}
          ref={text.ref}
          type="text"
          defaultValue={text.value}
          disabled={!writable}
        />
      </label>
      {text.problem && (
        <span role="alert" style={{ color: color["text.danger"] }}>
          {text.problem}
        </span>
      )}
    </div>
  );
}

function LifelineMoveButton({
  editor,
  scene,
  id,
  direction,
  writable,
  report,
}: {
  readonly editor: Editor;
  readonly scene: Scene;
  readonly id: Id;
  readonly direction: LifelineDirection;
  readonly writable: boolean;
  readonly report: (message: string | null) => void;
}): ReactNode {
  const reasonId = useId();
  const placement = stepLifeline(scene, id, direction);
  const reason = !placement.available
    ? placement.reason
    : writable
      ? undefined
      : "Session is read-only";

  return (
    <div>
      <button
        type="button"
        disabled={reason !== undefined}
        aria-describedby={reason === undefined ? undefined : reasonId}
        style={{ minWidth: size["target.min"] }}
        onClick={() => {
          if (!canEdit(editor, id)) return;
          const next = stepLifeline(editor.session.snapshot().scene, id, direction);
          if (!next.available) {
            report(next.reason);
            return;
          }
          const result = editor.session.submit(next.ops, { description: "Move participant" });
          report(result.ok ? null : result.problem.message);
          if (result.ok) {
            void result.value.settled.then((settled) => {
              if (!settled.ok) report(settled.problem.message);
            });
          }
        }}
      >
        {direction === "left" ? "Move left" : "Move right"}
      </button>
      {reason && <div id={reasonId}>{reason}</div>}
    </div>
  );
}

interface BranchMove {
  readonly fragmentId: Id | null;
  readonly position: TimelinePosition;
  readonly fromFragmentTitle: string;
}

/** Shared sidebar and phone sheet inspector for U-06 sequence diagram nodes. */
export function SequenceInspector({ editor, selection }: PanelProps): ReactNode {
  const scene = useScene(editor);
  const status = useStatus(editor);
  const [actionError, setActionError] = useState<{ id: Id; message: string } | null>(null);
  const [branchMove, setBranchMove] = useState<BranchMove | null>(null);
  const selectedId = selection.length === 1 ? (selection[0] ?? null) : null;
  const review = useBoundConfirmation(editor, selectedId);
  const node = scene.nodes.find((n) => n.id === selectedId);
  if (!node) return null;

  const writable = canEdit(editor, node.id) && status !== "read-only";
  const problem = actionError?.id === node.id ? actionError.message : "";
  const participants = participantsOf(scene);
  const fragments = fragmentsOf(scene);
  const events = eventsOf(scene);

  const setField = (path: readonly string[], value: string | null): void => {
    const res = editor.execute("core.field.set", fieldInput(node.id, path, value), "toolbar");
    setActionError(res.ok ? null : { id: node.id, message: res.problem.message });
  };

  const executeReorder = (eventId: Id, fragmentId: Id | null, position: TimelinePosition): void => {
    const res = editor.execute(REORDER, reorderInput(eventId, fragmentId, position), "toolbar");
    setActionError(res.ok ? null : { id: eventId, message: res.problem.message });
    if (res.ok) {
      void res.value.receipt?.settled.then((settled) => {
        if (!settled.ok) setActionError({ id: eventId, message: settled.problem.message });
      });
    }
  };

  const requestReorder = (fragmentId: Id | null, position: TimelinePosition): void => {
    if (node.type !== EVENT || !writable) return;
    setActionError(null);
    review.cancel();
    const sourceId = node.parentId;
    if (sourceId !== null && fragmentId !== sourceId) {
      const source = fragments.find((f) => f.id === sourceId);
      const anchorId = "id" in position ? position.id : null;
      if (
        review.open((live) =>
          live.nodes.filter((n) => n.id === sourceId || n.id === fragmentId || n.id === anchorId),
        )
      ) {
        setBranchMove({
          fragmentId,
          position,
          fromFragmentTitle: source ? fragmentTitle(source) : sourceId,
        });
      }
      return;
    }
    executeReorder(node.id, fragmentId, position);
  };

  const confirmExit = review.pending ? branchMove : null;
  const eventIndex = node.type === EVENT ? events.findIndex((e) => e.id === node.id) : -1;

  return (
    <div
      data-sequence-ui=""
      style={{ display: "grid", gap: size.space["3"], fontSize: typography.body.size }}
    >
      <style>{controlsCss}</style>
      {node.type === PARTICIPANT && (
        <>
          <SequenceTextInput
            key={`${node.id}:name`}
            editor={editor}
            nodeId={node.id}
            field="name"
            label="Participant"
            writable={writable}
          />
          <div style={{ display: "flex", gap: size.space["2"] }}>
            {(["left", "right"] as const).map((direction) => (
              <LifelineMoveButton
                key={direction}
                editor={editor}
                scene={scene}
                id={node.id}
                direction={direction}
                writable={writable}
                report={(message) => {
                  setActionError(message === null ? null : { id: node.id, message });
                }}
              />
            ))}
          </div>
        </>
      )}
      {node.type === FRAGMENT && (
        <SequenceTextInput
          key={`${node.id}:title`}
          editor={editor}
          nodeId={node.id}
          field="title"
          label="Fragment"
          writable={writable}
        />
      )}
      {node.type === EVENT && (
        <>
          <SequenceTextInput
            key={`${node.id}:label`}
            editor={editor}
            nodeId={node.id}
            field="label"
            label="Call"
            writable={writable}
          />
          <label style={labelCss}>
            <span>Kind</span>
            <Select
              value={eventKind(node)}
              disabled={!writable}
              onChange={(e) => {
                setField(["kind"], e.currentTarget.value);
              }}
            >
              <option value="sync">Synchronous call</option>
              <option value="async">Asynchronous message</option>
              <option value="return">Return</option>
            </Select>
          </label>
          <label style={labelCss}>
            <span>Source</span>
            <Select
              value={
                typeof node.props["fromParticipantId"] === "string"
                  ? node.props["fromParticipantId"]
                  : ""
              }
              disabled={!writable}
              onChange={(e) => {
                setField(["fromParticipantId"], e.currentTarget.value);
              }}
            >
              {participants.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.texts["name"] ?? p.id}
                </option>
              ))}
            </Select>
          </label>
          <label style={labelCss}>
            <span>Target</span>
            <Select
              value={
                typeof node.props["toParticipantId"] === "string"
                  ? node.props["toParticipantId"]
                  : ""
              }
              disabled={!writable}
              onChange={(e) => {
                setField(["toParticipantId"], e.currentTarget.value);
              }}
            >
              {participants.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.texts["name"] ?? p.id}
                </option>
              ))}
            </Select>
          </label>
          <label style={labelCss}>
            <span>Fragment</span>
            <Select
              value={node.parentId ?? ""}
              disabled={!writable}
              onChange={(e) => {
                requestReorder(e.currentTarget.value || null, { at: "last" });
              }}
            >
              <option value="">Main timeline</option>
              {fragments.map((f) => (
                <option key={f.id} value={f.id}>
                  {fragmentTitle(f)}
                </option>
              ))}
            </Select>
          </label>
          {confirmExit && (
            <div
              role="group"
              aria-label="Confirm branch impact"
              data-blanco-pending-text={true}
              style={{
                display: "grid",
                gap: size.space["2"],
                padding: size.space["2"],
                background: color["surface.warningSubtle"],
                borderRadius: size.radius.sm,
              }}
            >
              <strong>Moving event out of branch</strong>
              <span>
                Removing {eventLabel(node)} from {confirmExit.fromFragmentTitle} changes its branch
                scope.
              </span>
              <div style={{ display: "flex", gap: size.space["2"] }}>
                <button
                  type="button"
                  disabled={!writable}
                  onClick={() => {
                    review.confirm((id) => {
                      if (canEdit(editor, id))
                        executeReorder(id, confirmExit.fragmentId, confirmExit.position);
                    });
                  }}
                >
                  Confirm move
                </button>
                <button
                  type="button"
                  onClick={() => {
                    review.cancel();
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
          <div style={{ display: "flex", gap: size.space["2"] }}>
            <button
              type="button"
              disabled={!writable || eventIndex <= 0}
              onClick={() => {
                const prev = events[eventIndex - 1];
                if (prev) requestReorder(prev.parentId, { at: "before", id: prev.id });
              }}
            >
              Move up
            </button>
            <button
              type="button"
              disabled={!writable || eventIndex < 0 || eventIndex >= events.length - 1}
              onClick={() => {
                const next = events[eventIndex + 1];
                if (next) requestReorder(next.parentId, { at: "after", id: next.id });
              }}
            >
              Move down
            </button>
          </div>
        </>
      )}
      <div
        role="group"
        aria-label="Event list"
        style={{
          display: "grid",
          gap: size.space["1"],
          paddingTop: size.space["2"],
          borderTop: `1px solid ${color["border.default"]}`,
        }}
      >
        <strong>Events ({events.length})</strong>
        {events.map((ev) => (
          <button
            key={ev.id}
            type="button"
            aria-pressed={ev.id === node.id}
            onClick={() => {
              editor.execute("core.select.set", { ids: [ev.id] }, "toolbar");
            }}
          >
            {eventLabel(ev)} ({participantName(scene, ev.props["fromParticipantId"])} →{" "}
            {participantName(scene, ev.props["toParticipantId"])})
          </button>
        ))}
        {participants.length >= 2 && (
          <button
            type="button"
            disabled={!writable}
            onClick={() => {
              const res = editor.execute(
                "core.node.create",
                {
                  type: EVENT,
                  pose: { x: 80, y: 120 + events.length * 44, w: 200, h: 28, r: 0 },
                  props: {
                    kind: "sync",
                    fromParticipantId: participants[0]?.id ?? "",
                    toParticipantId: participants[1]?.id ?? "",
                    callEventId: null,
                    branchId: null,
                  },
                  texts: { label: "New event" },
                },
                "toolbar",
              );
              setActionError(res.ok ? null : { id: node.id, message: res.problem.message });
            }}
          >
            Add event
          </button>
        )}
      </div>
      {(review.problem || problem) && (
        <div
          role="alert"
          style={{
            padding: size.space["2"],
            borderRadius: size.radius.sm,
            background: color["surface.dangerSubtle"],
            color: color["text.danger"],
          }}
        >
          {review.problem || problem}
        </div>
      )}
    </div>
  );
}

const labelCss: CSSProperties = {
  display: "grid",
  gap: size.space["1"],
};
