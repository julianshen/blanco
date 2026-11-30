import { coreShapes } from "@blanco/rules";
import type { ShapeDefinition } from "./contracts";
import { expect, it, vi } from "vitest";
import { searchScene, searchTargetCenter } from "./search";
import { createEditor } from "./create-editor";
import { createFakeSession, createTestId, makeNode, makeScene } from "./test-fake-session";

const shape = (type: string): ShapeDefinition | undefined =>
  coreShapes.find((item) => item.type === type);

it("E-06: matches text, trusted names, sections and IDs without case or accents", () => {
  const section = makeNode("s-1", { type: "core.section", texts: { title: "Café planning" } });
  const card = makeNode("RÉF-46", {
    type: "core.sticky",
    parentId: "group",
    texts: { body: "Vérifier la durée", "p/note": "Part field" },
  });
  const group = makeNode("group", { type: "core.group", parentId: section.id });
  const names = (type: string): ShapeDefinition | undefined => {
    const known = shape(type);
    return type === card.type && known ? { ...known, accessibleName: () => "Launch note" } : known;
  };
  const board = makeScene([section, group, card]);
  for (const query of ["DUREE", "part FIELD", "  launch NOTE ", "ref-46"]) {
    expect(searchScene(board, query, names)).toEqual([
      {
        id: card.id,
        name: "Launch note",
        type: card.type,
        section: "Café planning",
      },
    ]);
  }
  expect(searchScene(board, "cafe planning", names).map(({ id }) => id)).toEqual([
    section.id,
    group.id,
    card.id,
  ]);
  expect(searchScene(board, "cafe planning", names)[0]?.section).toBe("Café planning");
  expect(searchScene(board, "unmatched", names)).toEqual([]);
  expect(searchScene(board, " ", names)).toEqual([]);
});

it("hard rule 11: unknown plugin payloads and versions are neither indexed nor passed to name callbacks", () => {
  const opaque = makeNode("missing-object", {
    type: "vendor.unknown",
    props: { name: "Private hidden field" },
    texts: { title: "Private hidden text" },
  });
  const unknownVersion = makeNode("future-object", {
    type: "core.rect",
    v: 29,
    texts: { title: "Private future text" },
  });
  const before = JSON.stringify([opaque, unknownVersion]);
  const label = vi.fn(() => "Private future name");
  const lookup = (type: string): ShapeDefinition | undefined => {
    const known = shape(type);
    return known ? { ...known, accessibleName: label } : undefined;
  };
  const board = makeScene([opaque, unknownVersion]);
  expect(searchScene(board, "private", lookup)).toEqual([]);
  expect(label).not.toHaveBeenCalled();
  expect(searchScene(board, "missing-object", lookup)).toEqual([
    { id: opaque.id, name: opaque.id, type: opaque.type, section: null },
  ]);
  expect(JSON.stringify(board.nodes)).toBe(before);
});

it("E-06: centres nested nodes and uses a bound edge fallback for opaque geometry", () => {
  const parent = makeNode("parent", { pose: { x: 10, y: 20, w: 100, h: 50, r: Math.PI } });
  const child = makeNode("future", { type: "core.rect", v: 999, parentId: parent.id });
  const scene = {
    ...makeScene([parent, child]),
    edges: [
      {
        id: "link",
        order: "h",
        type: "core.connector",
        v: 1,
        props: {},
        texts: { label: "Réseau" },
        a: { kind: "bound", target: child.id, portId: "missing", fallback: { x: 20, y: 40 } },
        b: { kind: "point", x: 30, y: 10 },
      },
    ],
  } as const;
  expect(searchScene(scene, "RESEAU", shape).map(({ id }) => id)).toEqual(["link"]);
  const node = searchTargetCenter(scene, child.id, shape);
  expect(node?.x).toBeCloseTo(60);
  expect(node?.y).toBeCloseTo(45);
  expect(searchTargetCenter(scene, "link", shape)).toEqual({ x: 25, y: 25 });
});

it("E-06: the view command restores a valid camera and live selection without a document write for a reader", () => {
  const fake = createFakeSession({ role: "viewer", status: { kind: "read-only", reason: "role" } });
  const editor = createEditor(fake.session, { newId: createTestId(), plugins: [] });
  try {
    expect(
      editor.execute(
        "core.view.set",
        {
          camera: { zoom: 2, offsetX: 45, offsetY: -22 },
          selection: ["removed", "n1", "n1"],
        },
        "menu",
      ).ok,
    ).toBe(true);
    expect(editor.view()).toMatchObject({
      camera: { zoom: 2, offsetX: 45, offsetY: -22 },
      selection: ["n1"],
    });
    expect(
      editor.execute(
        "core.view.set",
        {
          camera: { zoom: -1, offsetX: 45, offsetY: -22 },
          selection: ["n2"],
        },
        "menu",
      ),
    ).toMatchObject({ ok: false, problem: { code: "VALIDATION" } });
    expect(editor.view().selection).toEqual(["n1"]);
    expect(fake.submitted).toEqual([]);
  } finally {
    editor.dispose();
  }
});
