import { STICKY_GEOMETRY, type SceneNode } from "@blanco/model";

const closedShapeDefaults = (): Pick<SceneNode, "pose" | "props" | "texts"> => ({
  pose: { x: 0, y: 0, w: 160, h: 120, r: 0 },
  props: { fill: null, stroke: "border.strong" },
  texts: { label: "" },
});

/** Default pose, props, and texts for each built-in `core.*` shape. [draft] */
export const CORE_SHAPE_DEFAULTS = {
  "core.text": (): Pick<SceneNode, "pose" | "props" | "texts"> => ({
    pose: { x: 0, y: 0, w: 240, h: 48, r: 0 },
    props: { align: "left" },
    texts: { body: "" },
  }),
  "core.sticky": (): Pick<SceneNode, "pose" | "props" | "texts"> => ({
    pose: { x: 0, y: 0, w: STICKY_GEOMETRY.edge, h: STICKY_GEOMETRY.edge, r: 0 },
    props: { color: "yellow" },
    texts: { body: "" },
  }),
  "core.rect": closedShapeDefaults,
  "core.ellipse": closedShapeDefaults,
  "core.diamond": closedShapeDefaults,
  "core.triangle": closedShapeDefaults,
  "core.star": closedShapeDefaults,
  "core.callout": closedShapeDefaults,
  "core.blockArrow": closedShapeDefaults,
  "core.freehand": (): Pick<SceneNode, "pose" | "props" | "texts"> => ({
    pose: { x: 0, y: 0, w: 100, h: 100, r: 0 },
    props: { points: [0, 0, 100, 100], width: 2 },
    texts: {},
  }),
  "core.image": (): Pick<SceneNode, "pose" | "props" | "texts"> => ({
    pose: { x: 0, y: 0, w: 100, h: 100, r: 0 },
    props: { assetId: null },
    texts: { alt: "" },
  }),
  "core.section": (): Pick<SceneNode, "pose" | "props" | "texts"> => ({
    pose: { x: 0, y: 0, w: 480, h: 320, r: 0 },
    props: {},
    texts: { title: "" },
  }),
  "core.group": (): Pick<SceneNode, "pose" | "props" | "texts"> => ({
    pose: { x: 0, y: 0, w: 100, h: 100, r: 0 },
    props: {},
    texts: {},
  }),
} as const;
