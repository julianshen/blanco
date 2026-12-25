import { useEffect, useState } from "react";
import type { Editor } from "@blanco/editor";
import type { Pose, SceneNode } from "@blanco/model";
import { resolveBoundTarget, useBoundConfirmation } from "@blanco/react";
import { fabCanvasView } from "./canvas-view";
import {
  EQUIPMENT,
  PLACE_EQUIPMENT,
  inspectPlacement,
  placementOps,
  radToDegrees,
  snapValue,
} from "./fab-data";
import type { FabRulesOptions } from "./rules";

export type InputAxis = "x" | "y" | "rotation";

function samePose(a: Pose, b: Pose): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h && a.r === b.r;
}

function readCoordinate(text: string): number {
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text.trim()) ? Number(text) : NaN;
}

interface Draft {
  readonly epoch: number;
  readonly pose: Pose;
  readonly fields: Partial<Record<InputAxis, string>>;
}

interface BoundPlacement {
  readonly values: Readonly<Record<InputAxis, string>>;
  readonly snap: boolean;
  readonly pending: Pose | null;
  readonly problem: string;
  setSnap(enabled: boolean): void;
  edit(axis: InputAxis, value: string): void;
  apply(): void;
  rotate(): void;
  request(pose: Pose): void;
  cancel(): void;
  confirm(): void;
}

export function usePlacement(
  editor: Editor,
  equipment: SceneNode,
  placeable: boolean,
  options: FabRulesOptions,
  report: (message: string) => void,
): BoundPlacement {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [candidate, setCandidate] = useState<{ pose: Pose; appliesForm: boolean } | null>(null);
  const [snap, setSnap] = useState(() => fabCanvasView(editor.session)?.grid() ?? true);
  const review = useBoundConfirmation(editor, equipment.id);
  const { session } = editor;
  const view = fabCanvasView(session);
  const snapshot = session.snapshot();
  const planId = equipment.props["planId"];
  const values = {
    x: draft?.fields.x ?? String(equipment.pose.x),
    y: draft?.fields.y ?? String(equipment.pose.y),
    rotation: draft?.fields.rotation ?? String(radToDegrees(equipment.pose.r)),
  };

  function live() {
    const current = session.snapshot();
    const node = resolveBoundTarget(current.scene, equipment.id, (n) => n.type === EQUIPMENT);
    if (!node || node.props["planId"] !== planId) return;
    return { current, node };
  }

  function submit(node: SceneNode, pose: Pose, appliesForm: boolean): void {
    const [op] = placementOps(node, pose, options);
    const result = editor.execute(PLACE_EQUIPMENT, op.input, "toolbar");
    if (!result.ok) {
      report(result.problem.message);
      return;
    }
    if (appliesForm) setDraft(null);
    else {
      const committed = live()?.node.pose;
      setDraft((previous) =>
        committed && previous?.epoch === snapshot.epoch && samePose(previous.pose, node.pose)
          ? { ...previous, pose: committed }
          : previous,
      );
    }
    report("");
    void result.value.receipt?.settled.then((settled) => {
      if (!settled.ok) report(settled.problem.message);
    });
  }

  function request(pose: Pose, appliesForm = false): void {
    if (!placeable) return;
    const active = live();
    if (!active) {
      report("Equipment no longer exists in the selected plan.");
      return;
    }
    const { current, node } = active;
    review.cancel();
    setCandidate(null);
    if (samePose(node.pose, pose)) return;
    const assessment = inspectPlacement(current.scene, node, pose, options);
    if (assessment.problem) {
      report(assessment.problem);
      return;
    }
    report("");
    if (assessment.findings.length) {
      if (
        review.open((scene) =>
          scene.nodes.filter((item) => item.id === planId || item.props["planId"] === planId),
        )
      ) {
        setCandidate({ pose, appliesForm });
      }
      return;
    }
    submit(node, pose, appliesForm);
  }

  useEffect(() => {
    if (!view) return;
    const receive = (): void => {
      const pending = view.takeRequest(equipment.id);
      if (!pending) return;
      const current = session.snapshot();
      if (current.scene !== pending.snapshot.scene || current.epoch !== pending.snapshot.epoch) {
        report("The plan changed. Review the placement again.");
      } else if (pending.problem) {
        report(pending.problem);
      } else {
        request(pending.pose);
      }
    };
    const detach = view.subscribeRequest(receive);
    receive();
    return detach;
  });

  return {
    values,
    snap,
    setSnap(enabled: boolean) {
      setSnap(enabled);
      view?.setGrid(enabled);
      review.cancel();
    },
    edit(axis: InputAxis, value: string) {
      review.cancel();
      setDraft((previous) => ({
        epoch: previous?.epoch ?? snapshot.epoch,
        pose: previous?.pose ?? equipment.pose,
        fields: { ...previous?.fields, [axis]: value },
      }));
    },
    apply() {
      const active = live();
      if (!draft || !active || !placeable) return;
      const { current, node } = active;
      if (current.epoch !== draft.epoch || !samePose(node.pose, draft.pose)) {
        review.cancel();
        setDraft(null);
        report("Equipment placement changed while you were editing. Review the current pose.");
        return;
      }
      const { x, y, rotation } = draft.fields;
      const pose = {
        ...node.pose,
        x: x === undefined ? node.pose.x : snapValue(readCoordinate(x), snap),
        y: y === undefined ? node.pose.y : snapValue(readCoordinate(y), snap),
        r: rotation === undefined ? node.pose.r : readCoordinate(rotation) * (Math.PI / 180),
      };
      if (![pose.x, pose.y, pose.r].every(Number.isFinite)) {
        report("Coordinates and rotation must be finite numbers.");
        return;
      }
      request(pose, true);
    },
    rotate() {
      const active = live();
      if (active)
        request({ ...active.node.pose, r: (active.node.pose.r + Math.PI / 2) % (2 * Math.PI) });
    },
    request,
    pending: review.pending ? (candidate?.pose ?? null) : null,
    problem: review.problem,
    cancel() {
      review.cancel();
    },
    confirm() {
      if (!placeable || !candidate) return;
      review.confirm((id, scene) => {
        const node = resolveBoundTarget(scene, id, (item) => item.type === EQUIPMENT);
        if (node) submit(node, candidate.pose, candidate.appliesForm);
      });
    },
  };
}
