import { expect, it } from "vitest";
import { canonicalDigest, canonicalDigestSync, canonicalJson } from "./digest";
import { asset, edge, node, scene } from "./test-fixtures";

it("arch p24: synchronous pure SHA-256 matches the pinned scene digest", () => {
  expect(canonicalDigestSync(scene())).toBe(
    "2bbd1b0f3097bdfd6cf11f4711ea0f9a8f54925df7376098a0dc4bbaa5f92b0d",
  );
});

it("arch p24: sorts collections and nested keys without mutating input", () => {
  const first = scene({
    nodes: [node("z", { props: { b: 2, a: 1 } }), node("B")],
    edges: [edge("z"), edge("B")],
    assets: [asset("z"), asset("B")],
  });
  const second = scene({
    nodes: [node("B"), node("z", { props: { a: 1, b: 2 } })],
    edges: [edge("B"), edge("z")],
    assets: [asset("B"), asset("z")],
  });
  const before = JSON.stringify(first);
  expect(canonicalJson(first)).toBe(canonicalJson(second));
  expect(JSON.stringify(first)).toBe(before);
  const parsed = JSON.parse(canonicalJson(first)) as {
    nodes: { id: string }[];
    edges: { id: string }[];
    assets: { id: string }[];
  };
  for (const list of [parsed.nodes, parsed.edges, parsed.assets])
    expect(list.map((x) => x.id)).toEqual(["B", "z"]);
});
it("arch p24: sorts UTF-16 keys including numeric keys, astral text and nested objects", () => {
  const json = canonicalJson(
    scene({
      nodes: [
        node("n", { props: { nested: { "￿": 5, "😀": 4, é: 3, a: 2, B: 1, "2": 7, "10": 6 } } }),
      ],
    }),
  );
  expect(json).toContain('"nested":{"10":6,"2":7,"B":1,"a":2,"é":3,"😀":4,"￿":5}');
});
it("arch p24: uses JSON number spelling and preserves semantic arrays", () => {
  const a = scene({
    nodes: [node("n", { props: { numbers: [-0, 1e21, 0.1], sequence: ["b", "a"] } })],
  });
  expect(canonicalJson(a)).toContain('"numbers":[0,1e+21,0.1]');
  expect(canonicalJson(a)).toContain('"sequence":["b","a"]');
  expect(canonicalJson(a)).not.toBe(
    canonicalJson(
      scene({ nodes: [node("n", { props: { numbers: [0, 1e21, 0.1], sequence: ["a", "b"] } })] }),
    ),
  );
});
it("arch p24: omits undefined properties and excludes non-scene session state", () => {
  const input = {
    ...scene(),
    plugins: undefined,
    camera: { x: 100 },
    presence: [],
    engineState: "private",
  };
  // Build runtime optional properties without widening the declared Scene contract.
  const value = scene();
  Object.assign(value, input);
  expect(canonicalJson(value)).toBe(canonicalJson(scene()));
  const n = node("n");
  Object.assign(n.props, { omitted: undefined });
  expect(canonicalJson(scene({ nodes: [n] }))).not.toContain("omitted");
});
it("arch p24: rejects nonfinite numbers at any serialized depth", () => {
  for (const value of [NaN, Infinity, -Infinity])
    expect(() =>
      canonicalJson(scene({ nodes: [node("n", { props: { nested: [value] } })] })),
    ).toThrow();
});
it("arch p24: passes canonical bytes to the injected hash and returns its digest", async () => {
  const expectedJson =
    '{"assets":[],"edges":[],"format":"blanco","id":"b","nodes":[],"title":"","version":1}';
  const expectedDigest = "2bbd1b0f3097bdfd6cf11f4711ea0f9a8f54925df7376098a0dc4bbaa5f92b0d";
  let calls = 0;
  const hash = (bytes: Uint8Array): Promise<string> => {
    calls++;
    expect(Array.from(bytes)).toEqual(Array.from(expectedJson, (char) => char.charCodeAt(0)));
    return Promise.resolve(expectedDigest);
  };
  expect(await canonicalDigest(scene(), hash)).toBe(expectedDigest);
  expect(calls).toBe(1);
});
it("arch p24: encodes non-ASCII titles as UTF-8 and escapes lone surrogates", async () => {
  const prefix = '{"assets":[],"edges":[],"format":"blanco","id":"b","nodes":[],"title":"';
  const suffix = '\\ud800","version":1}';
  const expected = [
    ...Array.from(prefix, (char) => char.charCodeAt(0)),
    0xe5,
    0x8d,
    0xa1,
    0xe7,
    0x89,
    0x87,
    0xf0,
    0x9f,
    0x98,
    0x80,
    0xc3,
    0xa9,
    ...Array.from(suffix, (char) => char.charCodeAt(0)),
  ];
  await canonicalDigest(scene({ title: "卡片😀é\ud800" }), (bytes) => {
    expect(Array.from(bytes)).toEqual(expected);
    return Promise.resolve("a".repeat(64));
  });
});
