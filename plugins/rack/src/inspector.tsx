import { useRef, useState, type ReactNode } from "react";
import type { Editor } from "@blanco/editor";
import type { Id, JsonValue, SceneNode } from "@blanco/model";
import {
  Input,
  Select,
  resolveBoundTarget,
  useBoundConfirmation,
  useBoundField,
  useBoundText,
  useGesture,
  type PanelProps,
} from "@blanco/react";
import { color, size, type as typography } from "@blanco/theme";
import {
  EQUIPMENT,
  MOUNT,
  RACK,
  ROOM,
  availableContiguousSlots,
  canEditRack,
  canMountEquipment,
  equipmentMount,
  equipmentOf,
  hasDualFaceOccupancy,
  mountInput,
  mountedInRack,
  nodeTitle,
  rackCapacity,
  racksOf,
  unassignedEquipment,
  unmountInput,
  type Face,
  type SlotRange,
} from "./rack-data";
import { rackUtilization } from "./rules/rules";
import { useScene, useStatus } from "./scene-hooks";
import { RackPosition } from "./rack-position";
import { controlsCss } from "./styles";

function parsePositiveInt(raw: string): JsonValue | undefined {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return undefined;
  const n = Number(trimmed);
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

function formatSlotRange(startU: number, heightU: number): string {
  const endU = startU + heightU - 1;
  return startU === endU ? `U${String(startU)}` : `U${String(startU)}–U${String(endU)}`;
}

function BoundTitleInput({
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
    { nodeId, field: "title" },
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

function RackCapacityField({
  editor,
  rackId,
  writable,
}: {
  readonly editor: Editor;
  readonly rackId: Id;
  readonly writable: boolean;
}): ReactNode {
  const field = useBoundField(
    editor,
    { target: "node", id: rackId, path: ["capacityU"] },
    { writable, parse: parsePositiveInt },
  );
  return (
    <div style={{ display: "grid", gap: size.space["1"] }}>
      <label style={{ display: "grid", gap: size.space["1"] }}>
        <span>Capacity (U)</span>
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

function EquipmentAssetField({
  editor,
  equipmentId,
  writable,
}: {
  readonly editor: Editor;
  readonly equipmentId: Id;
  readonly writable: boolean;
}): ReactNode {
  const field = useBoundField(
    editor,
    { target: "node", id: equipmentId, path: ["equipmentAssetId"] },
    {
      writable,
      format: (v) => (typeof v === "string" ? v : ""),
      parse: (raw) => (raw.trim() ? raw.trim() : null),
    },
  );
  return (
    <div style={{ display: "grid", gap: size.space["1"] }}>
      <label style={{ display: "grid", gap: size.space["1"] }}>
        <span>Equipment asset ID</span>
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

function PhotosAndAnnotations({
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
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [upload, setUpload] = useState<"pending" | "failed">();

  const photos =
    node.props["photos"] &&
    typeof node.props["photos"] === "object" &&
    !Array.isArray(node.props["photos"])
      ? Object.entries(node.props["photos"] as Record<string, unknown>)
      : [];
  const annotations =
    node.props["annotations"] &&
    typeof node.props["annotations"] === "object" &&
    !Array.isArray(node.props["annotations"])
      ? Object.entries(node.props["annotations"] as Record<string, unknown>)
      : [];

  const attachPhoto = (file: File): void => {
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
          "blanco.rack.attachPhoto",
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
        report(err instanceof Error ? err.message : "Could not stage photo");
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const addAnnotation = (): void => {
    const trimmed = note.trim();
    if (!trimmed) return;
    const res = editor.execute(
      "blanco.rack.addAnnotation",
      { id: node.id, value: trimmed },
      "toolbar",
    );
    if (!res.ok) report(res.problem.message);
    else {
      report("");
      setNote("");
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
          <strong>Photos ({photos.length})</strong>
          {photos.map(([photoId, raw]) => {
            const assetId =
              raw && typeof raw === "object" && "assetId" in raw && typeof raw.assetId === "string"
                ? raw.assetId
                : photoId;
            const status = editor.session.assets.status(assetId);
            return (
              <div
                key={photoId}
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
            {busy ? "Attaching..." : "Take photo"}
          </button>
          <Input
            ref={fileRef}
            data-blanco-upload={upload}
            type="file"
            aria-label="Photo file"
            accept="image/png,image/jpeg,image/webp"
            style={{ display: "none" }}
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              if (file) attachPhoto(file);
            }}
          />
        </div>
      )}
      <div style={{ display: "grid", gap: size.space["1"] }}>
        <strong>Annotations ({annotations.length})</strong>
        {annotations.map(([annId, raw]) => {
          const text =
            raw && typeof raw === "object" && "text" in raw && typeof raw.text === "string"
              ? raw.text
              : "";
          return <div key={annId}>{text}</div>;
        })}
        <div style={{ display: "flex", gap: size.space["2"] }}>
          <Input
            type="text"
            aria-label="New annotation"
            placeholder="Add annotation..."
            value={note}
            data-blanco-pending-text={note !== ""}
            readOnly={!writable}
            onChange={(e) => {
              setNote(e.currentTarget.value);
            }}
            style={{ flex: 1, minWidth: 0 }}
          />
          <button type="button" disabled={!writable || !note.trim()} onClick={addAnnotation}>
            Add note
          </button>
        </div>
      </div>
    </div>
  );
}

function RackDetails({
  editor,
  rack,
  writable,
  mountable,
  report,
}: {
  readonly editor: Editor;
  readonly rack: SceneNode;
  readonly writable: boolean;
  readonly mountable: boolean;
  readonly report: (message: string) => void;
}): ReactNode {
  const scene = useScene(editor);
  const [faceFilter, setFaceFilter] = useState<Face>("front");
  const [selectedSlot, setSelectedSlot] = useState<SlotRange | null>(null);
  const [equipId, setEquipId] = useState<Id | null>(
    () => unassignedEquipment(scene)[0]?.id ?? equipmentOf(scene)[0]?.id ?? null,
  );
  const [startU, setStartU] = useState("1");
  const [heightU, setHeightU] = useState("2");
  const [mountFace, setMountFace] = useState<Face>("front");
  const [depthGroup, setDepthGroup] = useState("default");

  const util = rackUtilization(scene, rack.id);
  const mounted = mountedInRack(scene, rack.id);
  const unassigned = unassignedEquipment(scene);
  const allEquip = equipmentOf(scene);
  const freeSlots = availableContiguousSlots(scene, rack.id, faceFilter, depthGroup);
  const dualFace = hasDualFaceOccupancy(scene, rack.id);

  const chosenEquipId =
    equipId === null
      ? ""
      : (resolveBoundTarget(scene, equipId, (n) => n.type === EQUIPMENT)?.id ?? "");

  const parameters = JSON.stringify([equipId, startU, heightU, mountFace, depthGroup]);
  const [submitted, setSubmitted] = useState(parameters);
  const executeMount = (
    targetEquipId: Id,
    targetStartU: number,
    targetHeightU: number,
    targetFace: Face,
    targetDepth: string,
  ): void => {
    const liveRack = resolveBoundTarget(
      editor.session.snapshot().scene,
      rack.id,
      (n) => n.type === RACK,
    );
    if (!liveRack) {
      report("Selected rack no longer exists.");
      return;
    }
    const res = editor.execute(
      MOUNT,
      mountInput(targetEquipId, liveRack.id, targetStartU, targetHeightU, targetFace, targetDepth),
      "toolbar",
    );
    if (!res.ok) {
      report(res.problem.message);
      return;
    }
    setSubmitted(parameters);
    report("");
    void res.value.receipt?.settled.then((settled) => {
      if (!settled.ok) report(settled.problem.message);
    });
  };

  const gesture = useGesture<Id, number>(editor, {
    preview: (_id, event) => {
      const el = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLElement>("[data-rack-slot-u]");
      const u = el?.dataset["rackSlotU"];
      return u ? Number(u) : null;
    },
    commit: (draggedEquipId, event, liveScene) => {
      const el = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLElement>("[data-rack-slot-u]");
      const slotRaw = el?.dataset["rackSlotU"];
      if (!slotRaw) return;
      const slotU = Number(slotRaw);
      const eq = liveScene.nodes.find((n) => n.id === draggedEquipId && n.type === EQUIPMENT);
      if (!eq || equipmentMount(eq) || !Number.isSafeInteger(slotU) || slotU < 1) return;
      const eqHeight = typeof eq.props["heightU"] === "number" ? eq.props["heightU"] : 1;
      const eqFace =
        eq.props["face"] === "rear" || eq.props["face"] === "both" ? eq.props["face"] : faceFilter;
      const eqDepth =
        typeof eq.props["depthGroup"] === "string" ? eq.props["depthGroup"] : "default";
      executeMount(eq.id, slotU, eqHeight, eqFace, eqDepth);
    },
  });

  const handleMountClick = (): void => {
    const sU = Number(startU);
    const hU = Number(heightU);
    if (!chosenEquipId) {
      report(
        equipId
          ? "Selected equipment no longer exists. Choose equipment again."
          : "Select equipment to mount.",
      );
      return;
    }
    if (!Number.isSafeInteger(sU) || sU < 1 || !Number.isSafeInteger(hU) || hU < 1) {
      report("Starting U and height U must be positive integers.");
      return;
    }
    executeMount(chosenEquipId, sU, hU, mountFace, depthGroup.trim() || "default");
  };

  const handleAddEquipment = (): void => {
    const res = editor.execute(
      "core.node.create",
      {
        type: EQUIPMENT,
        pose: { x: rack.pose.x + rack.pose.w + 40, y: rack.pose.y, w: 180, h: 44, r: 0 },
        texts: { title: `Server ${String(allEquip.length + 1)}` },
      },
      "toolbar",
    );
    if (!res.ok) report(res.problem.message);
    else report("");
  };

  return (
    <div style={{ display: "grid", gap: size.space["3"] }} {...gesture.handlers}>
      <BoundTitleInput editor={editor} nodeId={rack.id} label="Rack" writable={writable} />
      <RackCapacityField editor={editor} rackId={rack.id} writable={writable} />
      <RackPosition editor={editor} rack={rack} writable={writable} report={report} />

      <div
        aria-label="Utilization"
        style={{
          padding: size.space["2"],
          borderRadius: size.radius.sm,
          background: color["surface.primarySubtle"],
          display: "grid",
          gap: size.space["1"],
        }}
      >
        <strong>Utilization</strong>
        <span>
          {util
            ? `${String(util.usedU)} of ${String(util.capacityU)}U · ${String(util.percent)}%`
            : `0 of ${String(rackCapacity(rack))}U · 0%`}
        </span>
        {dualFace && (
          <span style={{ color: color["text.link"], fontWeight: typography.bodyStrong.weight }}>
            Dual-face occupancy present
          </span>
        )}
      </div>

      <label style={{ display: "grid", gap: size.space["1"] }}>
        <span>View face</span>
        <Select
          value={faceFilter}
          onChange={(e) => {
            const next = e.currentTarget.value as Face;
            setFaceFilter(next);
            setMountFace(next);
          }}
        >
          <option value="front">Front elevation</option>
          <option value="rear">Rear elevation</option>
          <option value="both">Dual-face (both)</option>
        </Select>
      </label>

      <div
        aria-label="Available slots"
        role="group"
        style={{ display: "grid", gap: size.space["1"] }}
      >
        <strong>Available slots ({faceFilter})</strong>
        {freeSlots.length === 0 ? (
          <span>No free slots</span>
        ) : (
          freeSlots.map((slot) => {
            const isSelected = selectedSlot?.startU === slot.startU;
            const previewDrop = gesture.preview === slot.startU;
            return (
              <button
                key={slot.startU}
                type="button"
                data-rack-slot-u={String(slot.startU)}
                aria-pressed={isSelected}
                onClick={() => {
                  setSelectedSlot(slot);
                  setStartU(String(slot.startU));
                  setHeightU(String(Math.min(2, slot.heightU)));
                }}
                style={{
                  textAlign: "left",
                  borderColor: previewDrop
                    ? color["action.primary"]
                    : isSelected
                      ? color["text.link"]
                      : color["border.default"],
                  background: previewDrop ? color["surface.primarySubtle"] : color["surface.panel"],
                }}
              >
                {previewDrop ? "Drop to mount · " : "Available · "}
                {formatSlotRange(slot.startU, slot.heightU)} ({String(slot.heightU)}U contiguous)
              </button>
            );
          })
        )}
      </div>

      <div
        aria-label="Mounted equipment"
        role="group"
        style={{ display: "grid", gap: size.space["1"] }}
      >
        <strong>Mounted equipment ({mounted.length})</strong>
        {mounted.map((item) => {
          const m = equipmentMount(item);
          if (!m) return null;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                editor.execute("core.select.set", { ids: [item.id] }, "toolbar");
              }}
              style={{ textAlign: "left" }}
            >
              {formatSlotRange(m.startU, m.heightU)} · {nodeTitle(item)} ({m.face}
              {m.face === "both" ? " · dual-face" : ""})
            </button>
          );
        })}
      </div>

      {unassigned.length > 0 && (
        <div
          aria-label="Unassigned equipment"
          role="group"
          style={{ display: "grid", gap: size.space["1"] }}
        >
          <strong>Unassigned ({unassigned.length})</strong>
          {unassigned.map((item) => (
            <button
              key={item.id}
              type="button"
              onPointerDown={(e) => {
                if (mountable) gesture.start(e, item.id);
              }}
              onClick={() => {
                setEquipId(item.id);
              }}
              style={{ textAlign: "left" }}
            >
              {nodeTitle(item)} (
              {String(typeof item.props["heightU"] === "number" ? item.props["heightU"] : 1)}U)
            </button>
          ))}
        </div>
      )}

      <div
        aria-label="Mount equipment"
        data-blanco-pending-text={submitted !== parameters}
        role="group"
        style={{
          display: "grid",
          gap: size.space["2"],
          paddingTop: size.space["2"],
          borderTop: `1px solid ${color["border.default"]}`,
        }}
      >
        <strong>Mount equipment</strong>
        <label style={{ display: "grid", gap: size.space["1"] }}>
          <span>Equipment</span>
          <Select
            value={chosenEquipId}
            disabled={!mountable}
            onChange={(e) => {
              const id = e.currentTarget.value;
              setEquipId(id || null);
              const eq = allEquip.find((n) => n.id === id);
              if (eq && typeof eq.props["heightU"] === "number") {
                setHeightU(String(eq.props["heightU"]));
              }
            }}
          >
            {!chosenEquipId && <option value="">Choose equipment</option>}
            {allEquip.map((eq) => (
              <option key={eq.id} value={eq.id}>
                {nodeTitle(eq)} ({equipmentMount(eq) ? "mounted" : "Unassigned"})
              </option>
            ))}
          </Select>
        </label>
        {equipId !== null && !chosenEquipId && (
          <span role="alert">Selected equipment no longer exists. Choose equipment again.</span>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: size.space["2"] }}>
          <label style={{ display: "grid", gap: size.space["1"] }}>
            <span>Start U</span>
            <Input
              type="text"
              value={startU}
              readOnly={!mountable}
              onChange={(e) => {
                setStartU(e.currentTarget.value);
              }}
            />
          </label>
          <label style={{ display: "grid", gap: size.space["1"] }}>
            <span>Height (U)</span>
            <Input
              type="text"
              value={heightU}
              readOnly={!mountable}
              onChange={(e) => {
                setHeightU(e.currentTarget.value);
              }}
            />
          </label>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: size.space["2"] }}>
          <label style={{ display: "grid", gap: size.space["1"] }}>
            <span>Mounting face</span>
            <Select
              value={mountFace}
              disabled={!mountable}
              onChange={(e) => {
                setMountFace(e.currentTarget.value as Face);
              }}
            >
              <option value="front">Front</option>
              <option value="rear">Rear</option>
              <option value="both">Both (dual-face)</option>
            </Select>
          </label>
          <label style={{ display: "grid", gap: size.space["1"] }}>
            <span>Depth group</span>
            <Input
              type="text"
              value={depthGroup}
              readOnly={!mountable}
              onChange={(e) => {
                setDepthGroup(e.currentTarget.value);
              }}
            />
          </label>
        </div>
        <div style={{ display: "flex", gap: size.space["2"] }}>
          <button
            type="button"
            disabled={!mountable || !chosenEquipId}
            onClick={handleMountClick}
            style={{ flex: 1 }}
          >
            Mount equipment
          </button>
          <button type="button" disabled={!writable} onClick={handleAddEquipment}>
            Add equipment
          </button>
        </div>
      </div>

      <PhotosAndAnnotations editor={editor} node={rack} writable={writable} report={report} />
    </div>
  );
}

function EquipmentDetails({
  editor,
  equipment,
  writable,
  mountable,
  report,
}: {
  readonly editor: Editor;
  readonly equipment: SceneNode;
  readonly writable: boolean;
  readonly mountable: boolean;
  readonly report: (message: string) => void;
}): ReactNode {
  const scene = useScene(editor);
  const racks = racksOf(scene);
  const mount = equipmentMount(equipment);
  const [targetRackId, setTargetRackId] = useState<Id>(mount?.rackId ?? racks[0]?.id ?? "");
  const [startU, setStartU] = useState(String(mount?.startU ?? 1));
  const [heightU, setHeightU] = useState(
    String(
      mount?.heightU ??
        (typeof equipment.props["heightU"] === "number" ? equipment.props["heightU"] : 1),
    ),
  );
  const [face, setFace] = useState<Face>(mount?.face ?? "front");
  const [depthGroup, setDepthGroup] = useState(
    typeof equipment.props["depthGroup"] === "string" ? equipment.props["depthGroup"] : "default",
  );
  const unmountReview = useBoundConfirmation(editor, equipment.id);

  const chosenRack = resolveBoundTarget(scene, targetRackId, (n) => n.type === RACK)?.id ?? "";

  const parameters = JSON.stringify([targetRackId, startU, heightU, face, depthGroup]);
  const [submitted, setSubmitted] = useState(parameters);
  const handleMount = (): void => {
    const liveRack = resolveBoundTarget(
      editor.session.snapshot().scene,
      targetRackId,
      (n) => n.type === RACK,
    );
    if (!liveRack) {
      report("Selected rack no longer exists.");
      return;
    }
    const sU = Number(startU);
    const hU = Number(heightU);
    if (!Number.isSafeInteger(sU) || sU < 1 || !Number.isSafeInteger(hU) || hU < 1) {
      report("Starting U and height U must be positive integers.");
      return;
    }
    const res = editor.execute(
      MOUNT,
      mountInput(equipment.id, liveRack.id, sU, hU, face, depthGroup.trim() || "default"),
      "toolbar",
    );
    if (!res.ok) report(res.problem.message);
    else {
      setSubmitted(parameters);
      report("");
    }
  };

  return (
    <div style={{ display: "grid", gap: size.space["3"] }}>
      <BoundTitleInput
        editor={editor}
        nodeId={equipment.id}
        label="Equipment"
        writable={writable}
      />
      <EquipmentAssetField editor={editor} equipmentId={equipment.id} writable={writable} />

      <div>
        <strong>Placement: </strong>
        {mount
          ? `${nodeTitle(racks.find((r) => r.id === mount.rackId) ?? equipment)} · ${formatSlotRange(mount.startU, mount.heightU)} · ${mount.face}`
          : "Unassigned"}
      </div>

      <label style={{ display: "grid", gap: size.space["1"] }}>
        <span>Rack</span>
        <Select
          value={chosenRack}
          data-blanco-pending-text={submitted !== parameters}
          disabled={!mountable}
          onChange={(e) => {
            setTargetRackId(e.currentTarget.value);
          }}
        >
          {!chosenRack && <option value="">Select rack...</option>}
          {racks.map((r) => (
            <option key={r.id} value={r.id}>
              {nodeTitle(r)} ({String(rackCapacity(r))}U)
            </option>
          ))}
        </Select>
      </label>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: size.space["2"] }}>
        <label style={{ display: "grid", gap: size.space["1"] }}>
          <span>Start U</span>
          <Input
            type="text"
            value={startU}
            data-blanco-pending-text={submitted !== parameters}
            readOnly={!mountable}
            onChange={(e) => {
              setStartU(e.currentTarget.value);
            }}
          />
        </label>
        <label style={{ display: "grid", gap: size.space["1"] }}>
          <span>Height (U)</span>
          <Input
            type="text"
            value={heightU}
            data-blanco-pending-text={submitted !== parameters}
            readOnly={!mountable}
            onChange={(e) => {
              setHeightU(e.currentTarget.value);
            }}
          />
        </label>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: size.space["2"] }}>
        <label style={{ display: "grid", gap: size.space["1"] }}>
          <span>Face</span>
          <Select
            value={face}
            data-blanco-pending-text={submitted !== parameters}
            disabled={!mountable}
            onChange={(e) => {
              setFace(e.currentTarget.value as Face);
            }}
          >
            <option value="front">Front</option>
            <option value="rear">Rear</option>
            <option value="both">Both (dual-face)</option>
          </Select>
        </label>
        <label style={{ display: "grid", gap: size.space["1"] }}>
          <span>Depth group</span>
          <Input
            type="text"
            value={depthGroup}
            data-blanco-pending-text={submitted !== parameters}
            readOnly={!mountable}
            onChange={(e) => {
              setDepthGroup(e.currentTarget.value);
            }}
          />
        </label>
      </div>

      <div style={{ display: "flex", gap: size.space["2"] }}>
        <button type="button" disabled={!mountable || !chosenRack} onClick={handleMount}>
          Mount equipment
        </button>
        {mount && (
          <button
            type="button"
            disabled={!mountable}
            onClick={() => {
              unmountReview.open();
            }}
          >
            Unmount
          </button>
        )}
      </div>

      {unmountReview.pending && (
        <div
          role="group"
          aria-label="Confirm unmount"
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
            Unmount {nodeTitle(equipment)} from{" "}
            {formatSlotRange(mount?.startU ?? 1, mount?.heightU ?? 1)}?
          </span>
          <div style={{ display: "flex", gap: size.space["2"] }}>
            <button
              type="button"
              onClick={() => {
                unmountReview.confirm((id) => {
                  const res = editor.execute(MOUNT, unmountInput(id), "toolbar");
                  if (!res.ok) report(res.problem.message);
                  else report("");
                });
              }}
            >
              Confirm unmount
            </button>
            <button
              type="button"
              onClick={() => {
                unmountReview.cancel();
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      {unmountReview.problem && (
        <div role="alert" style={{ color: color["text.danger"] }}>
          {unmountReview.problem}
        </div>
      )}

      <PhotosAndAnnotations editor={editor} node={equipment} writable={writable} report={report} />
    </div>
  );
}

function RoomDetails({
  editor,
  room,
  writable,
  report,
}: {
  readonly editor: Editor;
  readonly room: SceneNode;
  readonly writable: boolean;
  readonly report: (message: string) => void;
}): ReactNode {
  const scene = useScene(editor);
  const [query, setQuery] = useState("");
  const racks = racksOf(scene).filter((r) =>
    nodeTitle(r).toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <div style={{ display: "grid", gap: size.space["3"] }}>
      <BoundTitleInput editor={editor} nodeId={room.id} label="Room" writable={writable} />
      <label style={{ display: "grid", gap: size.space["1"] }}>
        <span>Find rack</span>
        <Input
          type="search"
          placeholder="Search racks..."
          value={query}
          onChange={(e) => {
            setQuery(e.currentTarget.value);
          }}
        />
      </label>
      <div
        aria-label="Racks in room"
        role="group"
        style={{ display: "grid", gap: size.space["1"] }}
      >
        <strong>Racks ({racks.length})</strong>
        {racks.map((r) => {
          const util = rackUtilization(scene, r.id);
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                editor.execute("core.select.set", { ids: [r.id] }, "toolbar");
              }}
              style={{ textAlign: "left" }}
            >
              {nodeTitle(r)} ·{" "}
              {util
                ? `${String(util.usedU)}/${String(util.capacityU)}U · ${String(util.percent)}%`
                : `${String(rackCapacity(r))}U`}
            </button>
          );
        })}
      </div>
      <PhotosAndAnnotations editor={editor} node={room} writable={writable} report={report} />
    </div>
  );
}

/** Shared sidebar and phone sheet inspector for U-07 rack layout nodes. */
export function RackInspector({ editor, selection }: PanelProps): ReactNode {
  const scene = useScene(editor);
  const status = useStatus(editor);
  const [problem, setProblem] = useState("");

  const node = selection.length === 1 ? scene.nodes.find((n) => n.id === selection[0]) : undefined;
  if (!node) return null;

  const writable = canEditRack(editor, node.id) && status !== "read-only";
  const mountable = canMountEquipment(editor) && status !== "read-only";

  return (
    <div
      data-rack-ui=""
      style={{ display: "grid", gap: size.space["3"], fontSize: typography.body.size }}
    >
      <style>{controlsCss}</style>
      {node.type === RACK && (
        <RackDetails
          key={node.id}
          editor={editor}
          rack={node}
          writable={writable}
          mountable={mountable}
          report={setProblem}
        />
      )}
      {node.type === EQUIPMENT && (
        <EquipmentDetails
          key={node.id}
          editor={editor}
          equipment={node}
          writable={writable}
          mountable={mountable}
          report={setProblem}
        />
      )}
      {node.type === ROOM && (
        <RoomDetails
          key={node.id}
          editor={editor}
          room={node}
          writable={writable}
          report={setProblem}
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
