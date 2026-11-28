import { useState, type ReactNode } from "react";
import { useBoundConfirmation, resolveBoundTarget } from "@blanco/react";
import type { Editor } from "@blanco/editor";
import type { Id, Op, Scene, SceneNode } from "@blanco/model";
import { size } from "@blanco/theme";
import {
  POSITION,
  REPARENT,
  canEdit,
  directReports,
  managerIdOf,
  positionTitle,
  positionsOf,
  reparentInput,
  subtreeIds,
} from "./org-data";

function successorOptions(scene: Scene, position: SceneNode, reports: readonly SceneNode[]) {
  const subtree = subtreeIds(scene, position.id);
  const direct = new Set(reports.map(({ id }) => id));
  // Moving a direct report out first keeps its own subtree intact.
  return positionsOf(scene).filter(
    (candidate) => !subtree.has(candidate.id) || direct.has(candidate.id),
  );
}

export function DeletePosition({
  editor,
  scene,
  position,
  reports,
  writable,
  report,
}: {
  readonly editor: Editor;
  readonly scene: Scene;
  readonly position: SceneNode;
  readonly reports: readonly SceneNode[];
  readonly writable: boolean;
  readonly report: (message: string) => void;
}): ReactNode {
  const review = useBoundConfirmation(editor, position.id, (live) =>
    directReports(live, position.id),
  );
  const open = review.pending;
  const [choice, setChoice] = useState<{ readonly successorId: Id | null } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const successors = open && reports.length > 0 ? successorOptions(scene, position, reports) : [];
  const pick = (successorId: Id | null): void => {
    setChoice({ successorId });
    report("");
  };

  const submit = (id: Id, latest: Scene, successorId: Id | null): void => {
    const source = resolveBoundTarget(latest, id, (node) => node.type === POSITION);
    const currentReports = directReports(latest, id);
    if (
      !source ||
      (successorId !== null &&
        !successorOptions(latest, source, currentReports).some(({ id }) => id === successorId))
    ) {
      setChoice(null);
      report("The reporting structure changed. Review the direct reports again.");
      return;
    }
    if (!canEdit(editor, source.id) || currentReports.some(({ id }) => !canEdit(editor, id))) {
      report("Unlock the position and its direct reports before deleting it.");
      return;
    }

    const reparent = (id: Id, managerId: Id | null): Op => ({
      op: "domain.run",
      command: REPARENT,
      input: reparentInput(id, managerId),
    });
    const ops: Op[] = [];
    // [draft] A promoted direct report inherits the deleted position's manager.
    if (successorId !== null && currentReports.some(({ id }) => id === successorId)) {
      ops.push(reparent(successorId, managerIdOf(source)));
    }
    for (const { id } of currentReports) {
      if (id !== successorId) ops.push(reparent(id, successorId));
    }
    ops.push({ op: "node.remove", id: source.id });
    const result = editor.session.submit(ops, { description: "Delete org position" });
    if (!result.ok) {
      report(result.problem.message);
      return;
    }
    setSubmitting(true);
    report("");
    void result.value.settled.then((settled) => {
      setSubmitting(false);
      if (!settled.ok) report(settled.problem.message);
    });
  };

  return (
    <div style={{ display: "grid", gap: size.space["2"] }}>
      <button
        type="button"
        disabled={!writable || submitting}
        aria-expanded={open}
        onClick={() => {
          if (open) review.cancel();
          else review.open();
          setChoice(null);
          report("");
        }}
      >
        Delete position
      </button>
      {review.problem && <p role="alert">{review.problem}</p>}
      {open && (
        <div
          role="group"
          aria-label={reports.length > 0 ? "Resolve direct reports" : "Delete position"}
          style={{ display: "grid", gap: size.space["1"] }}
        >
          {reports.length > 0 && (
            <>
              <p>Direct reports: {reports.map(positionTitle).join(" · ")}</p>
              <button
                type="button"
                disabled={!writable || submitting}
                aria-pressed={choice?.successorId === null}
                onClick={() => {
                  pick(null);
                }}
              >
                Move reports to root
              </button>
              {successors.map((candidate) => (
                <button
                  key={candidate.id}
                  type="button"
                  disabled={!writable || submitting}
                  aria-pressed={choice?.successorId === candidate.id}
                  onClick={() => {
                    pick(candidate.id);
                  }}
                >
                  {positionTitle(candidate)}
                </button>
              ))}
            </>
          )}
          <button
            type="button"
            disabled={!writable || submitting || (reports.length > 0 && !choice)}
            onClick={() => {
              review.confirm((id, live) => {
                submit(id, live, choice?.successorId ?? null);
              });
            }}
          >
            Confirm deletion
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              review.cancel();
              setChoice(null);
              report("");
            }}
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}
