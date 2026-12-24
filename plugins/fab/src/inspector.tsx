import { useRef, useState, type ReactNode } from "react";
import type { Editor } from "@blanco/editor";
import type { Id, JsonValue, SceneNode } from "@blanco/model";
import {
  Input,
  Select,
  resolveBoundTarget,
  useBoundField,
  useBoundText,
  useGesture,
  type PanelProps,
} from "@blanco/react";
import { color, size, type as typography } from "@blanco/theme";
import {
  AREA,
  EQUIPMENT,
  OBSTACLE,
  PATH,
  PLAN,
  inspectPlacement,
  canEditFab,
  canPlaceFab,
  degreesOf,
  equipmentInPlan,
  findSourceCounterpart,
  nodeName,
  nodeUnit,
  snapValue,
  plansOf,
} from "./fab-data";
import { fabCanvasView } from "./canvas-view";
import type { FabRulesOptions } from "./rules";
import { usePlacement } from "./use-placement";
import { useScene, useStatus } from "./scene-hooks";
import { controlsCss } from "./styles";

function parseNonNegative(raw: string): JsonValue | undefined {
  const n = Number(raw.trim());
  return raw.trim().length > 0 && Number.isFinite(n) && n >= 0 ? n : undefined;
}

function BoundNameInput({
  editor,
  nodeId,
  label,
  writable,
}: {
  readonly editor: Editor;
  readonly nodeId: Id;
  readonly label: string;
  readonly writable: boolean;
}): ReactNode {
  const text = useBoundText<HTMLInputElement>(
    editor,
    { nodeId, field: "name" },
    { writable, idleMs: 0 },
  );
  return (
    <div style={{ display: "grid", gap: size.space["1"] }}>
      <label style={{ display: "grid", gap: size.space["1"] }}>
        <span>{label}</span>
        <Input
          key={text.key}
          ref={text.ref}
          type="text"
          defaultValue={text.value}
          readOnly={!writable}
        />
      </label>
      {text.problem && (
        <div
          role="alert"
          style={{ color: color["text.danger"], fontSize: typography.caption.size }}
        >
          {text.problem}
        </div>
      )}
    </div>
  );
}

function ClearanceField({
  editor,
  equipmentId,
  unit,
  writable,
}: {
  readonly editor: Editor;
  readonly equipmentId: Id;
  readonly unit: string;
  readonly writable: boolean;
}): ReactNode {
  const field = useBoundField(
    editor,
    { target: "node", id: equipmentId, path: ["clearance"] },
    { writable, parse: parseNonNegative },
  );
  return (
    <div style={{ display: "grid", gap: size.space["1"] }}>
      <label style={{ display: "grid", gap: size.space["1"] }}>
        <span>Maintenance clearance ({unit})</span>
        <Input key={field.key} type="text" {...field.input} />
      </label>
      {field.problem && (
        <div
          role="alert"
          style={{ color: color["text.danger"], fontSize: typography.caption.size }}
        >
          {field.problem}
        </div>
      )}
    </div>
  );
}

function PlanVersionField({
  editor,
  planId,
  writable,
}: {
  readonly editor: Editor;
  readonly planId: Id;
  readonly writable: boolean;
}): ReactNode {
  const field = useBoundField(
    editor,
    { target: "node", id: planId, path: ["planVersion"] },
    { writable, parse: (raw) => (raw.trim() ? raw.trim() : undefined) },
  );
  return (
    <div style={{ display: "grid", gap: size.space["1"] }}>
      <label style={{ display: "grid", gap: size.space["1"] }}>
        <span>Plan version</span>
        <Input key={field.key} type="text" {...field.input} />
      </label>
      {field.problem && (
        <div
          role="alert"
          style={{ color: color["text.danger"], fontSize: typography.caption.size }}
        >
          {field.problem}
        </div>
      )}
    </div>
  );
}

function SitePhotoAndComment({
  editor,
  node,
  writable,
  report,
}: {
  readonly editor: Editor;
  readonly node: SceneNode;
  readonly writable: boolean;
  readonly report: (message: string) => void;
}): ReactNode {
  const fileRef = useRef<HTMLInputElement>(null);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [upload, setUpload] = useState<"pending" | "failed">();

  const photos =
    node.props["photos"] &&
    typeof node.props["photos"] === "object" &&
    !Array.isArray(node.props["photos"])
      ? Object.entries(node.props["photos"] as Record<string, unknown>)
      : [];
  const comments =
    node.props["comments"] &&
    typeof node.props["comments"] === "object" &&
    !Array.isArray(node.props["comments"])
      ? Object.entries(node.props["comments"] as Record<string, unknown>)
      : [];

  const stagePhoto = (file: File): void => {
    setBusy(true);
    setUpload("pending");
    report("");
    editor.session.assets
      .stage(file, file.name)
      .then((staged) => {
        if (!staged.ok) {
          setUpload(staged.problem.retryable ? "failed" : undefined);
          report(staged.problem.message);
          return;
        }
        const res = editor.execute(
          "blanco.fab.attachPhoto",
          { id: node.id, value: staged.value.assetId },
          "toolbar",
        );
        setUpload(!res.ok && res.problem.retryable ? "failed" : undefined);
        if (!res.ok) report(res.problem.message);
        else
          return res.value.receipt?.settled.then((settled) => {
            if (!settled.ok) report(settled.problem.message);
          });
      })
      .catch((err: unknown) => {
        setUpload(undefined);
        report(err instanceof Error ? err.message : "Could not stage site photo");
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const addComment = (): void => {
    const trimmed = comment.trim();
    if (!trimmed) return;
    const res = editor.execute("blanco.fab.addComment", { id: node.id, value: trimmed }, "toolbar");
    if (!res.ok) report(res.problem.message);
    else {
      report("");
      setComment("");
    }
  };

  return (
    <div
      style={{
        display: "grid",
        gap: size.space["2"],
        paddingTop: size.space["2"],
        borderTop: `1px solid ${color["border.default"]}`,
      }}
    >
      {editor.session.capabilities.includes("assets") && (
        <div style={{ display: "grid", gap: size.space["1"] }}>
          <strong>Site photos ({photos.length})</strong>
          {photos.map(([id, raw]) => {
            const assetId =
              raw && typeof raw === "object" && "assetId" in raw && typeof raw.assetId === "string"
                ? raw.assetId
                : id;
            const status = editor.session.assets.status(assetId);
            return (
              <div
                key={id}
                style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}
              >
                <span>
                  {assetId} ({busy && status === "ready" ? "attaching" : status})
                </span>
                {status === "failed" && (
                  <button
                    type="button"
                    onClick={() => {
                      void editor.session.assets.retry(assetId);
                    }}
                  >
                    Retry
                  </button>
                )}
              </div>
            );
          })}
          <button
            type="button"
            disabled={!writable || busy}
            onClick={() => fileRef.current?.click()}
          >
            {busy ? "Attaching..." : "Attach site photo"}
          </button>
          <Input
            ref={fileRef}
            data-blanco-upload={upload}
            type="file"
            aria-label="Site photo file"
            accept="image/png,image/jpeg,image/webp"
            style={{ display: "none" }}
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              if (file) stagePhoto(file);
            }}
          />
        </div>
      )}
      <div style={{ display: "grid", gap: size.space["1"] }}>
        <strong>Location comments ({comments.length})</strong>
        {comments.map(([id, raw]) => {
          const text =
            raw && typeof raw === "object" && "text" in raw && typeof raw.text === "string"
              ? raw.text
              : "";
          return <div key={id}>{text}</div>;
        })}
        <div style={{ display: "flex", gap: size.space["2"] }}>
          <Input
            type="text"
            aria-label="Location comment"
            placeholder="Comment at coordinates..."
            value={comment}
            data-blanco-pending-text={comment !== ""}
            readOnly={!writable}
            onChange={(e) => {
              setComment(e.currentTarget.value);
            }}
            style={{ flex: 1, minWidth: 0 }}
          />
          <button type="button" disabled={!writable || !comment.trim()} onClick={addComment}>
            Leave comment
          </button>
        </div>
      </div>
    </div>
  );
}

function EquipmentDetails({
  editor,
  equipment,
  writable,
  placeable,
  report,
  options,
}: {
  readonly editor: Editor;
  readonly equipment: SceneNode;
  readonly writable: boolean;
  readonly placeable: boolean;
  readonly options: FabRulesOptions;
  readonly report: (message: string) => void;
}): ReactNode {
  const scene = useScene(editor);
  const unit = nodeUnit(equipment, options.defaultUnit);
  const planId = typeof equipment.props["planId"] === "string" ? equipment.props["planId"] : "";
  const plans = plansOf(scene);
  const otherPlans = plans.filter((p) => p.id !== planId);
  const [compareId, setCompareId] = useState<Id>(otherPlans[0]?.id ?? "");
  const placement = usePlacement(editor, equipment, placeable, options, report);
  const chosenCompare = resolveBoundTarget(scene, compareId, (n) => n.type === PLAN);
  const counterpart = chosenCompare
    ? findSourceCounterpart(scene, equipment, chosenCompare.id)
    : undefined;
  const { findings } = inspectPlacement(
    scene,
    equipment,
    placement.pending ?? equipment.pose,
    options,
  );

  const gesture = useGesture<{ readonly x: number; readonly epoch: number }, number>(editor, {
    preview: (origin, event) => event.clientX - origin.x,
    commit: (origin, event, liveScene) => {
      if (editor.session.snapshot().epoch !== origin.epoch) return;
      const liveEq = resolveBoundTarget(liveScene, equipment.id, (n) => n.type === EQUIPMENT);
      if (!liveEq) return;
      const dx = snapValue(event.clientX - origin.x, placement.snap);
      placement.request({ ...liveEq.pose, x: liveEq.pose.x + dx });
    },
  });

  return (
    <div style={{ display: "grid", gap: size.space["3"] }} {...gesture.handlers}>
      <BoundNameInput editor={editor} nodeId={equipment.id} label="Asset" writable={writable} />

      <div>
        <strong>Dimensions: </strong>
        {`${String(Math.round(equipment.pose.w))} × ${String(Math.round(equipment.pose.h))} ${unit}`}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: size.space["2"] }}>
        <label style={{ display: "grid", gap: size.space["1"] }}>
          <span>X ({unit})</span>
          <Input
            type="text"
            value={placement.values.x}
            readOnly={!placeable}
            onChange={(e) => {
              placement.edit("x", e.currentTarget.value);
            }}
          />
        </label>
        <label style={{ display: "grid", gap: size.space["1"] }}>
          <span>Y ({unit})</span>
          <Input
            type="text"
            value={placement.values.y}
            readOnly={!placeable}
            onChange={(e) => {
              placement.edit("y", e.currentTarget.value);
            }}
          />
        </label>
      </div>

      <label style={{ display: "grid", gap: size.space["1"] }}>
        <span>Rotation (degrees)</span>
        <Input
          type="text"
          value={placement.values.rotation}
          readOnly={!placeable}
          onChange={(e) => {
            placement.edit("rotation", e.currentTarget.value);
          }}
        />
      </label>

      <label style={{ display: "flex", alignItems: "center", gap: size.space["2"] }}>
        <Input
          type="checkbox"
          checked={placement.snap}
          onChange={(e) => {
            placement.setSnap(e.currentTarget.checked);
          }}
          style={{ minHeight: 20, width: 20 }}
        />
        <span>Snap to 10 {unit} grid</span>
      </label>

      <div style={{ display: "flex", gap: size.space["2"] }}>
        <button
          type="button"
          disabled={!placeable}
          onClick={() => {
            placement.rotate();
          }}
          style={{ flex: 1 }}
        >
          Rotate 90°
        </button>
        <button
          type="button"
          disabled={!placeable}
          onClick={() => {
            placement.apply();
          }}
          style={{ flex: 1 }}
        >
          Apply placement
        </button>
      </div>

      <button
        type="button"
        disabled={!placeable}
        onPointerDown={(e) => {
          gesture.start(e, { x: e.clientX, epoch: editor.session.snapshot().epoch });
        }}
      >
        {gesture.preview !== null ? "Release to place..." : "Drag to shift X"}
      </button>

      <ClearanceField editor={editor} equipmentId={equipment.id} unit={unit} writable={writable} />

      <div
        aria-label="Clearance and routes"
        role="group"
        style={{
          padding: size.space["2"],
          borderRadius: size.radius.sm,
          background: findings.length > 0 ? color["surface.primarySubtle"] : color["surface.panel"],
          border: `1px solid ${findings.length > 0 ? color["text.link"] : color["border.default"]}`,
          display: "grid",
          gap: size.space["1"],
        }}
      >
        <strong>
          {findings.length > 0
            ? `Review maintenance envelope (${String(findings.length)} affected)`
            : "Clearance clear"}
        </strong>
        {findings.map((f) => (
          <span key={f.id}>
            Affected{" "}
            {f.type === PATH ? "material route" : f.type === OBSTACLE ? "obstacle" : "envelope"}:{" "}
            {nodeName(f)}
          </span>
        ))}
      </div>

      {placement.pending && (
        <div
          role="group"
          aria-label="Confirm clearance review"
          style={{
            display: "grid",
            gap: size.space["2"],
            padding: size.space["2"],
            borderRadius: size.radius.sm,
            border: `1px solid ${color["border.strong"]}`,
            background: color["surface.primarySubtle"],
          }}
        >
          <span>
            Confirm placing {nodeName(equipment)} at ({String(placement.pending.x)},{" "}
            {String(placement.pending.y)}) {unit}, {String(degreesOf(placement.pending.r))}° with{" "}
            {String(findings.length)} affected envelope/route(s)?
          </span>
          <div style={{ display: "flex", gap: size.space["2"] }}>
            <button
              type="button"
              disabled={!placeable}
              onClick={() => {
                placement.confirm();
              }}
            >
              Confirm placement
            </button>
            <button
              type="button"
              onClick={() => {
                placement.cancel();
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      {placement.problem && (
        <div role="alert" style={{ color: color["text.danger"] }}>
          {placement.problem}
        </div>
      )}

      {otherPlans.length > 0 && (
        <div
          aria-label="Compare with plan"
          role="group"
          style={{
            display: "grid",
            gap: size.space["1"],
            paddingTop: size.space["2"],
            borderTop: `1px solid ${color["border.default"]}`,
          }}
        >
          <label style={{ display: "grid", gap: size.space["1"] }}>
            <span>Compare with</span>
            <Select
              value={chosenCompare?.id ?? ""}
              onChange={(e) => {
                setCompareId(e.currentTarget.value);
              }}
            >
              {otherPlans.map((p) => (
                <option key={p.id} value={p.id}>
                  {nodeName(p)}
                </option>
              ))}
            </Select>
          </label>
          {counterpart ? (
            <span>
              {nodeName(chosenCompare ?? counterpart)}: ({String(Math.round(counterpart.pose.x))},{" "}
              {String(Math.round(counterpart.pose.y))}) {unit} ·{" "}
              {String(degreesOf(counterpart.pose.r))}°
            </span>
          ) : (
            <span>No matching source object in selected plan</span>
          )}
        </div>
      )}

      <SitePhotoAndComment editor={editor} node={equipment} writable={writable} report={report} />
    </div>
  );
}

function PlanDetails({
  editor,
  plan,
  writable,
  report,
}: {
  readonly editor: Editor;
  readonly plan: SceneNode;
  readonly writable: boolean;
  readonly report: (message: string) => void;
}): ReactNode {
  const scene = useScene(editor);
  const [query, setQuery] = useState("");
  const view = fabCanvasView(editor.session);
  const layers = view?.layers();
  const unit = nodeUnit(plan);
  const items = equipmentInPlan(scene, plan.id).filter((eq) =>
    nodeName(eq).toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <div style={{ display: "grid", gap: size.space["3"] }}>
      <BoundNameInput editor={editor} nodeId={plan.id} label="Plan" writable={writable} />
      <PlanVersionField editor={editor} planId={plan.id} writable={writable} />

      <div>
        <strong>Legend: </strong>
        {nodeName(plan)} · Units: {unit} · Maintenance clearance (dashed) · Material route (arrow)
      </div>

      {view && layers && (
        <div aria-label="Layers" role="group" style={{ display: "grid", gap: size.space["1"] }}>
          <strong>Layers</strong>
          <label style={{ display: "flex", alignItems: "center", gap: size.space["2"] }}>
            <Input
              type="checkbox"
              checked={layers.clearance}
              onChange={(e) => {
                view.setLayer("clearance", e.currentTarget.checked);
              }}
              style={{ minHeight: 20, width: 20 }}
            />
            <span>Maintenance clearance</span>
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: size.space["2"] }}>
            <Input
              type="checkbox"
              checked={layers.route}
              onChange={(e) => {
                view.setLayer("route", e.currentTarget.checked);
              }}
              style={{ minHeight: 20, width: 20 }}
            />
            <span>Material routes</span>
          </label>
        </div>
      )}

      <label style={{ display: "grid", gap: size.space["1"] }}>
        <span>Find equipment</span>
        <Input
          type="search"
          placeholder="Search equipment..."
          value={query}
          onChange={(e) => {
            setQuery(e.currentTarget.value);
          }}
        />
      </label>

      <div
        aria-label="Equipment in plan"
        role="group"
        style={{ display: "grid", gap: size.space["1"] }}
      >
        <strong>Equipment ({items.length})</strong>
        {items.map((eq) => (
          <button
            key={eq.id}
            type="button"
            onClick={() => {
              editor.execute("core.select.set", { ids: [eq.id] }, "toolbar");
            }}
            style={{ textAlign: "left" }}
          >
            {nodeName(eq)} · ({String(Math.round(eq.pose.x))}, {String(Math.round(eq.pose.y))}){" "}
            {unit} · {String(degreesOf(eq.pose.r))}°
          </button>
        ))}
      </div>

      <SitePhotoAndComment editor={editor} node={plan} writable={writable} report={report} />
    </div>
  );
}

/** Shared sidebar and phone sheet inspector for U-08 semiconductor fab layout nodes. */
export function FabInspector({
  editor,
  selection,
  options = {},
}: PanelProps & { readonly options?: FabRulesOptions }): ReactNode {
  const scene = useScene(editor);
  const status = useStatus(editor);
  const [problem, setProblem] = useState("");

  const node = selection.length === 1 ? scene.nodes.find((n) => n.id === selection[0]) : undefined;
  if (!node) return null;

  const writable = canEditFab(editor, node.id) && status !== "read-only";
  const placeable = canPlaceFab(editor) && status !== "read-only" && !node.locked;

  return (
    <div
      data-fab-ui=""
      style={{ display: "grid", gap: size.space["3"], fontSize: typography.body.size }}
    >
      <style>{controlsCss}</style>
      {node.type === EQUIPMENT && (
        <EquipmentDetails
          key={node.id}
          editor={editor}
          equipment={node}
          writable={writable}
          placeable={placeable}
          options={options}
          report={setProblem}
        />
      )}
      {node.type === PLAN && (
        <PlanDetails
          key={node.id}
          editor={editor}
          plan={node}
          writable={writable}
          report={setProblem}
        />
      )}
      {(node.type === AREA || node.type === OBSTACLE || node.type === PATH) && (
        <div style={{ display: "grid", gap: size.space["3"] }}>
          <BoundNameInput editor={editor} nodeId={node.id} label="Name" writable={writable} />
          <SitePhotoAndComment
            key={node.id}
            editor={editor}
            node={node}
            writable={writable}
            report={setProblem}
          />
        </div>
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
