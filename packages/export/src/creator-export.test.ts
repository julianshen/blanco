import type { ShapeDefinition } from "@blanco/editor";
import { expect, it } from "vitest";
import { type Result, type Scene, type SceneNode } from "@blanco/model";
import { exportSvg } from "./svg";
import { readNativeFile, writeNativeFile } from "./native";

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.problem.message);
  return result.value;
}

const note: SceneNode = {
  id: "note",
  type: "core.sticky",
  v: 1,
  parentId: null,
  order: "h",
  pose: { x: 3, y: 4, w: 200, h: 200, r: 0 },
  props: { color: "green" },
  texts: { body: "Board text" },
  assetIds: [],
};
const scene: Scene = {
  format: "blanco",
  version: 1,
  id: "board",
  title: "Notes",
  nodes: [note],
  edges: [],
  assets: [],
};

it("R-28 G-15: SVG renders the escaped display name and omits an unattributed footer", () => {
  const request = {
    scene: { ...scene, nodes: [{ ...note, createdBy: "member" }] },
    shape: (): ShapeDefinition => ({
      type: "core.sticky",
      v: 1,
      defaults: () => note,
      validate: () => [],
      migrateOne: (node) => ({ ok: true, value: node }),
      geometry: {
        bounds: (node) => ({ ...node.pose, x: 0, y: 0 }),
        hitTest: () => true,
        ports: () => [],
      },
      accessibleName: (node) => node.id,
      fieldAccess: () => "writable",
      exportSvg: () => '<rect width="200" height="200" />',
    }),
    scope: { kind: "board" },
    fallback: "placeholder",
    creatorName: (id: string) => (id === "member" ? "Ian & <Yuki>" : undefined),
  } as const;
  expect(value(exportSvg(request)).svg).toContain(">Ian &amp; &lt;Yuki&gt;</text>");
  expect(value(exportSvg({ ...request, scene })).svg).not.toContain("Ian &amp;");
});

it("R-28 G-15 hard rule 11: older native files retain saved poses, unknown data, and absent attribution", () => {
  const legacy = {
    ...scene,
    nodes: [{ ...note, type: "vendor.future", props: { future: { nested: [1, "two"] } } }],
  };
  const oldBytes = value(writeNativeFile(legacy, new Map()));
  const reopened = value(readNativeFile(oldBytes));
  expect(reopened.scene).toEqual(legacy);
  expect(reopened.scene.nodes[0]).not.toHaveProperty("createdBy");
  expect(value(writeNativeFile(reopened.scene, reopened.assets))).toEqual(oldBytes);
});
