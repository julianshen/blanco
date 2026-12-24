import { Input } from "@blanco/react";
import type { Editor } from "@blanco/editor";
import type { SceneNode } from "@blanco/model";
import { MOVE } from "./rack-data";
import { size } from "@blanco/theme";
import { useState, type ReactNode } from "react";

export function RackPosition({
  editor,
  rack,
  writable,
  report,
}: {
  readonly editor: Editor;
  readonly rack: SceneNode;
  readonly writable: boolean;
  readonly report: (message: string) => void;
}): ReactNode {
  const [draft, setDraft] = useState<{
    readonly epoch: number;
    readonly base: SceneNode;
    readonly x?: string;
    readonly y?: string;
  } | null>(null);

  const apply = (): void => {
    if (!draft) return;
    const snapshot = editor.session.snapshot();
    const live = snapshot.scene.nodes.find((n) => n.id === rack.id);
    if (
      live?.pose.x !== draft.base.pose.x ||
      live.pose.y !== draft.base.pose.y ||
      live.parentId !== draft.base.parentId ||
      snapshot.epoch !== draft.epoch
    ) {
      setDraft(null);
      report("Rack position changed. Review the current position and try again.");
      return;
    }
    const x = draft.x === undefined ? live.pose.x : Number(draft.x);
    const y = draft.y === undefined ? live.pose.y : Number(draft.y);
    if (
      draft.x?.trim() === "" ||
      draft.y?.trim() === "" ||
      !Number.isFinite(x) ||
      !Number.isFinite(y)
    ) {
      report("Enter valid coordinates.");
      return;
    }
    if (x === live.pose.x && y === live.pose.y) {
      setDraft(null);
      return;
    }
    const result = editor.execute(MOVE, { rackId: live.id, x, y }, "toolbar");
    if (!result.ok) report(result.problem.message);
    else {
      setDraft(null);
      report("");
      void result.value.receipt?.settled.then((settled) => {
        if (!settled.ok) report(settled.problem.message);
      });
    }
  };

  return (
    <div
      role="group"
      aria-label="Rack position"
      data-blanco-pending-text={draft !== null}
      style={{ display: "grid", gap: size.space["2"] }}
    >
      {(["x", "y"] as const).map((axis) => (
        <label key={axis} style={{ display: "grid", gap: size.space["1"] }}>
          {axis.toUpperCase()}
          <Input
            type="text"
            inputMode="decimal"
            readOnly={!writable}
            value={draft?.[axis] ?? String(rack.pose[axis])}
            onChange={(event) => {
              const value = event.currentTarget.value;
              setDraft((current) => ({
                ...(current ?? { epoch: editor.session.snapshot().epoch, base: rack }),
                [axis]: value,
              }));
            }}
          />
        </label>
      ))}
      <button type="button" disabled={!writable || !draft} onClick={apply}>
        Apply position
      </button>
    </div>
  );
}
