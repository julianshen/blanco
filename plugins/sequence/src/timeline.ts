import { applyTransform, worldTransformOf } from "@blanco/geometry";
import type { Editor } from "@blanco/editor";
import type { Id, Pose, Scene, SceneNode } from "@blanco/model";
import { size } from "@blanco/theme";
import { FRAGMENT, PARTICIPANT, timelineChildren } from "./seq-data";

type Session = Editor["session"];

export const ARROW = "sequenceDisplayArrow";
export const BANDS = "sequenceDisplayBands";
export const LIFELINE = "sequenceDisplayLifeline";
const rowGap = size.space["5"];
const bandHeight = size.space["5"];
const fragmentHeader = size.space["6"];
const loopWidth = size.space["6"];

function branchLabel(fragment: SceneNode, id: string): string | undefined {
  const branches = fragment.props["branches"];
  if (!branches || typeof branches !== "object" || Array.isArray(branches)) return;
  const branch = (branches as Readonly<Record<string, unknown>>)[id];
  if (
    branch &&
    typeof branch === "object" &&
    "label" in branch &&
    typeof branch.label === "string"
  ) {
    return branch.label;
  }
}

/** [draft] Resolve order keys and endpoint ids to drawable poses without storing the layout. */
export function layoutSequence(scene: Scene): Scene {
  const children = timelineChildren(scene);
  if (children.size === 0) return scene;
  const byId = new Map(scene.nodes.map((node) => [node.id, node]));
  const laidOut = new Map<Id, SceneNode>();
  function worldPoses(node: SceneNode): readonly Pose[] {
    const parent = node.parentId === null ? undefined : byId.get(node.parentId);
    return parent ? [...worldPoses(parent), node.pose] : [node.pose];
  }
  const participants = scene.nodes.filter((node) => node.type === PARTICIPANT);
  const anchors = new Map(
    participants.map((node) => [
      node.id,
      applyTransform(worldTransformOf(worldPoses(node)), { x: node.pose.w / 2, y: node.pose.h }),
    ]),
  );
  const firstRow = Math.max(0, ...[...anchors.values()].map(({ y }) => y)) + size.space["6"];

  function arrange(parent: SceneNode | null, parentX: number, startY: number) {
    let y = startY;
    let previousBranch: string | null = null;
    const bands: { label: string; y: number }[] = [];
    for (const child of children.get(parent?.id ?? null) ?? []) {
      const branch = child.props["branchId"];
      const branchId = typeof branch === "string" ? branch : null;
      if (parent && branchId !== null && branchId !== previousBranch) {
        const label = branchLabel(parent, branchId);
        if (label) {
          bands.push({ label, y });
          y += bandHeight;
        }
      }
      previousBranch = branchId;

      if (child.type === FRAGMENT) {
        const inner = arrange(child, parentX + child.pose.x, fragmentHeader);
        const h = Math.max(child.pose.h, inner.end);
        laidOut.set(child.id, {
          ...child,
          pose: { ...child.pose, y, h, r: 0 },
          props: { ...child.props, [BANDS]: inner.bands },
        });
        y += h + rowGap;
        continue;
      }

      const fromId = child.props["fromParticipantId"];
      const toId = child.props["toParticipantId"];
      const from = typeof fromId === "string" ? anchors.get(fromId)?.x : undefined;
      const to = typeof toId === "string" ? anchors.get(toId)?.x : undefined;
      const pose = { ...child.pose, y, r: 0 };
      if (from !== undefined && to !== undefined) {
        const x = Math.min(from, to);
        pose.x = x - parentX;
        pose.w = Math.max(Math.abs(to - from), loopWidth);
        const arrowY = pose.h - 6;
        const arrow =
          fromId === toId
            ? [0, arrowY - 10, loopWidth, arrowY - 10, loopWidth, arrowY, 0, arrowY]
            : [from - x, arrowY, to - x, arrowY];
        laidOut.set(child.id, { ...child, pose, props: { ...child.props, [ARROW]: arrow } });
      } else {
        laidOut.set(child.id, { ...child, pose });
      }
      y += pose.h + rowGap;
    }
    return { end: y, bands };
  }

  const { end } = arrange(null, 0, firstRow);
  for (const node of participants) {
    const anchor = anchors.get(node.id);
    if (!anchor) continue;
    laidOut.set(node.id, {
      ...node,
      props: { ...node.props, [LIFELINE]: Math.max(0, end - anchor.y) },
    });
  }
  return { ...scene, nodes: scene.nodes.map((node) => laidOut.get(node.id) ?? node) };
}

/**
 * [draft] Use for the Sequence canvas board. PaintPort sees one node at a time, so present
 * derived geometry in snapshots. Submissions, text, and history still use the backing session.
 * Persist and export from that backing session.
 */
export function createSequenceCanvasSession(session: Session): Session {
  const layouts = new WeakMap<Scene, Scene>();
  const project = (snapshot: ReturnType<Session["snapshot"]>) => {
    let scene = layouts.get(snapshot.scene);
    if (!scene) {
      scene = layoutSequence(snapshot.scene);
      layouts.set(snapshot.scene, scene);
    }
    return { ...snapshot, scene };
  };
  return {
    ...session,
    snapshot: () => project(session.snapshot()),
    subscribe: (listener) =>
      session.subscribe((change) => {
        listener({ ...change, snapshot: project(change.snapshot) });
      }),
  };
}
