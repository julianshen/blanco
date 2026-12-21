import { describe, expect, it } from "vitest";
import type { ShapeDefinition } from "@blanco/editor";
import type { Scene, SceneEdge, SceneNode } from "@blanco/model";
import { font } from "@blanco/theme";
import { exportSvg } from "./svg";

function escapeXml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function assertValidXmlCodePoint(cp: number, context: string): void {
  const valid =
    cp === 0x9 ||
    cp === 0xa ||
    cp === 0xd ||
    (cp >= 0x20 && cp <= 0xd7ff) ||
    (cp >= 0xe000 && cp <= 0xfffd) ||
    (cp >= 0x10000 && cp <= 0x10ffff);
  if (!valid) {
    throw new Error(`Invalid XML character reference &#${String(cp)}; in ${context}`);
  }
}

function assertValidXmlChars(str: string, context: string): void {
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = str.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        i += 1;
        continue;
      }
      throw new Error(`Lone high surrogate in ${context}`);
    }
    if (code >= 0xdc00 && code <= 0xdfff) {
      throw new Error(`Lone low surrogate in ${context}`);
    }
    if (
      code <= 0x8 ||
      code === 0xb ||
      code === 0xc ||
      (code >= 0xe && code <= 0x1f) ||
      code === 0xfffe ||
      code === 0xffff
    ) {
      throw new Error(`Invalid XML char U+${code.toString(16)} in ${context}`);
    }
  }
}

function assertValidXmlEntities(str: string, context: string): void {
  let idx = str.indexOf("&");
  while (idx !== -1) {
    const semi = str.indexOf(";", idx + 1);
    if (semi === -1) throw new Error(`Unterminated entity in ${context}`);
    const ref = str.slice(idx + 1, semi);
    if (ref.startsWith("#x") || ref.startsWith("#X")) {
      const hex = ref.slice(2);
      if (!/^[0-9a-fA-F]+$/.test(hex)) throw new Error(`Invalid hex ref &${ref}; in ${context}`);
      assertValidXmlCodePoint(Number.parseInt(hex, 16), context);
    } else if (ref.startsWith("#")) {
      const dec = ref.slice(1);
      if (!/^\d+$/.test(dec)) throw new Error(`Invalid decimal ref &${ref}; in ${context}`);
      assertValidXmlCodePoint(Number.parseInt(dec, 10), context);
    } else if (!["amp", "lt", "gt", "quot", "apos"].includes(ref)) {
      throw new Error(`Unknown entity &${ref}; in ${context}`);
    }
    idx = str.indexOf("&", semi + 1);
  }
}

/** Strict XML well-formedness validator (tags, attributes, duplicates, entities, code points). */
function assertWellFormedXml(xml: string): void {
  const stack: string[] = [];
  let rootCount = 0;
  let i = 0;
  while (i < xml.length) {
    const lt = xml.indexOf("<", i);
    if (lt === -1) {
      const rest = xml.slice(i);
      if (rest.includes(">")) throw new Error("Unescaped > in text");
      assertValidXmlChars(rest, "text");
      assertValidXmlEntities(rest, "text");
      if (stack.length === 0 && rest.trim().length > 0) {
        throw new Error("Text outside root element");
      }
      break;
    }
    const text = xml.slice(i, lt);
    assertValidXmlChars(text, "text");
    assertValidXmlEntities(text, "text");
    if (stack.length === 0 && text.trim().length > 0) {
      throw new Error("Text outside root element");
    }
    const gt = xml.indexOf(">", lt + 1);
    if (gt === -1) throw new Error("Unclosed < tag");
    const rawTag = xml.slice(lt + 1, gt).trim();
    if (rawTag.startsWith("?") || rawTag.startsWith("!")) {
      i = gt + 1;
      continue;
    }
    if (rawTag.startsWith("/")) {
      const name = rawTag.slice(1).trim();
      const top = stack.pop();
      if (top !== name)
        throw new Error(`Mismatched closing tag </${name}> (expected </${top ?? ""}>)`);
      i = gt + 1;
      continue;
    }
    if (stack.length === 0) {
      rootCount += 1;
      if (rootCount > 1) throw new Error("Multiple root elements");
    }
    const selfClosing = rawTag.endsWith("/");
    const body = selfClosing ? rawTag.slice(0, -1).trim() : rawTag;
    const spaceIdx = body.search(/\s/);
    const name = spaceIdx === -1 ? body : body.slice(0, spaceIdx);
    if (!/^[a-zA-Z_:][\w:.-]*$/.test(name)) throw new Error(`Invalid tag name: ${name}`);
    const attrStr = spaceIdx === -1 ? "" : body.slice(spaceIdx + 1);
    const seenAttrs = new Set<string>();
    let pos = 0;
    while (pos < attrStr.length) {
      while (pos < attrStr.length && /\s/.test(attrStr[pos] ?? "")) pos += 1;
      if (pos >= attrStr.length) break;
      const eq = attrStr.indexOf("=", pos);
      if (eq === -1) throw new Error(`Malformed attribute in <${name}>: ${attrStr.slice(pos)}`);
      const attrName = attrStr.slice(pos, eq).trim();
      if (!/^[a-zA-Z_:][\w:.-]*$/.test(attrName)) {
        throw new Error(`Invalid attribute name ${attrName} in <${name}>`);
      }
      if (seenAttrs.has(attrName)) {
        throw new Error(`Duplicate attribute ${attrName} in <${name}>`);
      }
      seenAttrs.add(attrName);
      let qPos = eq + 1;
      while (qPos < attrStr.length && /\s/.test(attrStr[qPos] ?? "")) qPos += 1;
      const quote = attrStr[qPos];
      if (quote !== '"' && quote !== "'") throw new Error(`Unquoted attribute in <${name}>`);
      const endQuote = attrStr.indexOf(quote, qPos + 1);
      if (endQuote === -1) throw new Error(`Unclosed attribute quote in <${name}>`);
      const val = attrStr.slice(qPos + 1, endQuote);
      if (val.includes("<")) throw new Error(`Unescaped < in attribute of <${name}>`);
      assertValidXmlChars(val, `attribute ${attrName}`);
      assertValidXmlEntities(val, `attribute ${attrName}`);
      pos = endQuote + 1;
    }
    if (!selfClosing) stack.push(name);
    i = gt + 1;
  }
  if (rootCount !== 1) throw new Error("Missing root element");
  if (stack.length > 0) throw new Error(`Unclosed tags: ${stack.join(", ")}`);
}

function makeShape(type: string, withExporter = true): ShapeDefinition {
  return {
    type,
    v: 1,
    defaults: () => ({ pose: { x: 0, y: 0, w: 10, h: 10, r: 0 }, props: {}, texts: {} }),
    validate: () => [],
    migrateOne: (n) => ({ ok: true, value: n }),
    geometry: {
      bounds: (n) => ({ x: 0, y: 0, w: n.pose.w, h: n.pose.h, r: 0 }),
      hitTest: () => true,
      ports: (n) => [{ id: "e", at: { x: n.pose.w, y: n.pose.h / 2 }, accepts: "both" }],
    },
    accessibleName: () => type,
    ...(withExporter
      ? {
          exportSvg: (node: SceneNode) =>
            `<g><rect width="${String(node.pose.w)}" height="${String(node.pose.h)}" /><text>${escapeXml(node.texts["label"] ?? "")}</text></g>`,
        }
      : {}),
    fieldAccess: () => "writable",
  };
}

function makeNode(id: string, patch: Partial<SceneNode> = {}): SceneNode {
  return {
    id,
    type: "test.rect",
    v: 1,
    parentId: null,
    order: id,
    pose: { x: 0, y: 0, w: 20, h: 10, r: 0 },
    props: {},
    texts: {},
    assetIds: [],
    ...patch,
  };
}

function makeScene(nodes: SceneNode[], edges: SceneEdge[] = []): Scene {
  return { format: "blanco", version: 1, id: "board", title: "Test", nodes, edges, assets: [] };
}

const lookup = (type: string): ShapeDefinition | undefined => {
  if (type === "test.rect") return makeShape("test.rect", true);
  if (type === "test.noexp") return makeShape("test.noexp", false);
  if (type === "core.image") return makeShape("core.image", false);
  return undefined;
};

describe("exportSvg (TASK-14)", () => {
  it("produces well-formed XML with viewBox including 16-unit margin and edges after nodes", () => {
    const n1 = makeNode("n1", { pose: { x: 10, y: 20, w: 30, h: 40, r: 0 } });
    const n2 = makeNode("n2", { pose: { x: 100, y: 50, w: 20, h: 20, r: 0 } });
    const e1: SceneEdge = {
      id: "e1",
      type: "core.connector",
      v: 1,
      order: "a",
      props: { startArrow: "none", endArrow: "arrow" },
      texts: { label: "a & b" },
      a: { kind: "bound", target: "n1", portId: "e", fallback: { x: 0, y: 0 } },
      b: { kind: "point", x: 100, y: 60 },
    };
    const res = exportSvg({
      scene: makeScene([n1, n2], [e1]),
      shape: lookup,
      scope: { kind: "board" },
      fallback: "placeholder",
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    assertWellFormedXml(res.value.svg);
    // Bounds: n1 [10..40, 20..60], n2 [100..120, 50..70], e1 [40..100, 40..60]
    // Union: [10..120, 20..70], +16 margin => [-6, 4, 142, 82]
    expect(res.value.svg).toContain('viewBox="-6 4 142 82"');
    expect(res.value.svg).toContain("marker-end=");
    expect(res.value.svg).toContain("a &amp; b");
    expect(res.value.svg.indexOf('data-id="n2"')).toBeLessThan(
      res.value.svg.indexOf('data-id="e1"'),
    );
  });

  it("arch p5: rotated child of a translated parent gets composed matrix", () => {
    const parent = makeNode("p", { pose: { x: 100, y: 50, w: 20, h: 20, r: Math.PI / 2 } });
    const child = makeNode("c", {
      parentId: "p",
      pose: { x: 0, y: 0, w: 10, h: 10, r: 0 },
    });
    const res = exportSvg({
      scene: makeScene([parent, child]),
      shape: lookup,
      scope: { kind: "board" },
      fallback: "placeholder",
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    assertWellFormedXml(res.value.svg);
    // 90deg clockwise rotation around parent center (110, 60): [0, 1, -1, 0, 120, 50]
    const childMatch = /data-id="c" transform="matrix\(([^)]+)\)"/.exec(res.value.svg);
    expect(childMatch).not.toBeNull();
    const nums = (childMatch?.[1] ?? "").split(" ").map(Number);
    expect(nums[0]).toBeCloseTo(0, 5);
    expect(nums[1]).toBeCloseTo(1, 5);
    expect(nums[2]).toBeCloseTo(-1, 5);
    expect(nums[3]).toBeCloseTo(0, 5);
    expect(nums[4]).toBeCloseTo(120, 5);
    expect(nums[5]).toBeCloseTo(50, 5);
  });

  it("scope: section and selection exports include descendants and nothing else; empty scope returns VALIDATION", () => {
    const sec = makeNode("sec", { pose: { x: 0, y: 0, w: 100, h: 100, r: 0 } });
    const child = makeNode("child", {
      parentId: "sec",
      pose: { x: 10, y: 10, w: 10, h: 10, r: 0 },
    });
    const outside = makeNode("outside", { pose: { x: 500, y: 500, w: 10, h: 10, r: 0 } });
    const s = makeScene([sec, child, outside]);

    const secRes = exportSvg({
      scene: s,
      shape: lookup,
      scope: { kind: "section", id: "sec" },
      fallback: "placeholder",
    });
    expect(secRes.ok).toBe(true);
    if (secRes.ok) {
      expect(secRes.value.svg).toContain('data-id="sec"');
      expect(secRes.value.svg).toContain('data-id="child"');
      expect(secRes.value.svg).not.toContain('data-id="outside"');
    }

    const selRes = exportSvg({
      scene: s,
      shape: lookup,
      scope: { kind: "selection", ids: ["sec"] },
      fallback: "placeholder",
    });
    expect(selRes.ok).toBe(true);
    if (selRes.ok) {
      expect(selRes.value.svg).toContain('data-id="child"');
      expect(selRes.value.svg).not.toContain('data-id="outside"');
    }

    const emptyRes = exportSvg({
      scene: s,
      shape: lookup,
      scope: { kind: "selection", ids: [] },
      fallback: "placeholder",
    });
    expect(emptyRes.ok).toBe(false);
    if (!emptyRes.ok) expect(emptyRes.problem.code).toBe("VALIDATION");
  });

  it("arch p6: unknown type, no-exporter, and core.image listed in missing and drawn or omitted per fallback", () => {
    const s = makeScene([
      makeNode("u", { type: "unknown.type" }),
      makeNode("n", { type: "test.noexp" }),
      makeNode("img", { type: "core.image" }),
    ]);

    const ph = exportSvg({
      scene: s,
      shape: lookup,
      scope: { kind: "board" },
      fallback: "placeholder",
    });
    expect(ph.ok).toBe(true);
    if (ph.ok) {
      assertWellFormedXml(ph.value.svg);
      expect(ph.value.missing).toEqual([
        { id: "img", type: "core.image", reason: "asset" },
        { id: "n", type: "test.noexp", reason: "no-exporter" },
        { id: "u", type: "unknown.type", reason: "unknown-type" },
      ]);
      expect(ph.value.svg).toContain("stroke-dasharray");
      expect(ph.value.svg).toContain("unknown.type");
      expect(ph.value.svg).toContain("test.noexp");
      expect(ph.value.svg).toContain("core.image");
    }

    const omitted = exportSvg({
      scene: s,
      shape: lookup,
      scope: { kind: "board" },
      fallback: "omit",
    });
    expect(omitted.ok).toBe(true);
    if (omitted.ok) {
      assertWellFormedXml(omitted.value.svg);
      expect(omitted.value.missing).toHaveLength(3);
      expect(omitted.value.svg).not.toContain('data-id="u"');
      expect(omitted.value.svg).not.toContain('data-id="n"');
      expect(omitted.value.svg).not.toContain('data-id="img"');
    }
  });

  it("paint order follows order keys (parents before children, siblings by compareOrder)", () => {
    const s = makeScene([
      makeNode("b", { order: "z" }),
      makeNode("a", { order: "a" }),
      makeNode("c", { parentId: "a", order: "0" }),
    ]);
    const res = exportSvg({
      scene: s,
      shape: lookup,
      scope: { kind: "board" },
      fallback: "placeholder",
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const iA = res.value.svg.indexOf('data-id="a"');
    const iC = res.value.svg.indexOf('data-id="c"');
    const iB = res.value.svg.indexOf('data-id="b"');
    expect(iA).toBeLessThan(iC);
    expect(iC).toBeLessThan(iB);
  });

  it("escapes <, &, quotes and preserves non-BMP characters deterministically", () => {
    const text = `a < b & "c" 'd' 🚀`;
    const s = makeScene([makeNode("n1", { texts: { label: text } })]);
    const r1 = exportSvg({
      scene: s,
      shape: lookup,
      scope: { kind: "board" },
      fallback: "placeholder",
    });
    const r2 = exportSvg({
      scene: s,
      shape: lookup,
      scope: { kind: "board" },
      fallback: "placeholder",
    });
    expect(r1.ok && r2.ok).toBe(true);
    if (!r1.ok || !r2.ok) return;
    expect(r1.value.svg).toBe(r2.value.svg);
    assertWellFormedXml(r1.value.svg);
    expect(r1.value.svg).toContain("a &lt; b &amp; &quot;c&quot; &apos;d&apos; 🚀");
  });

  it("RV14-01: section/selection edge scope includes bound-in-scope or explicitly selected edges only", () => {
    const sec = makeNode("sec", { pose: { x: 0, y: 0, w: 100, h: 100, r: 0 } });
    const child = makeNode("child", {
      parentId: "sec",
      pose: { x: 10, y: 10, w: 10, h: 10, r: 0 },
    });
    const outside = makeNode("outside", { pose: { x: 500, y: 500, w: 10, h: 10, r: 0 } });
    const boundPlusPoint: SceneEdge = {
      id: "e-bp",
      type: "core.connector",
      v: 1,
      order: "a",
      props: {},
      texts: { label: "in-scope" },
      a: { kind: "bound", target: "child", portId: "e", fallback: { x: 0, y: 0 } },
      b: { kind: "point", x: 50, y: 50 },
    };
    const twoPoints: SceneEdge = {
      id: "e-pp",
      type: "core.connector",
      v: 1,
      order: "b",
      props: {},
      texts: { label: "free-edge" },
      a: { kind: "point", x: 0, y: 0 },
      b: { kind: "point", x: 20, y: 20 },
    };
    const crossEdge: SceneEdge = {
      id: "e-cross",
      type: "core.connector",
      v: 1,
      order: "c",
      props: {},
      texts: { label: "cross-edge" },
      a: { kind: "bound", target: "child", portId: "e", fallback: { x: 0, y: 0 } },
      b: { kind: "bound", target: "outside", portId: "e", fallback: { x: 500, y: 500 } },
    };
    const s = makeScene([sec, child, outside], [boundPlusPoint, twoPoints, crossEdge]);

    const secRes = exportSvg({
      scene: s,
      shape: lookup,
      scope: { kind: "section", id: "sec" },
      fallback: "placeholder",
    });
    expect(secRes.ok).toBe(true);
    if (secRes.ok) {
      expect(secRes.value.svg).toContain('data-id="e-bp"');
      expect(secRes.value.svg).not.toContain('data-id="e-pp"');
      expect(secRes.value.svg).not.toContain('data-id="e-cross"');
    }

    const selWithPoint = exportSvg({
      scene: s,
      shape: lookup,
      scope: { kind: "selection", ids: ["sec", "e-pp"] },
      fallback: "placeholder",
    });
    expect(selWithPoint.ok).toBe(true);
    if (selWithPoint.ok) {
      expect(selWithPoint.value.svg).toContain('data-id="e-bp"');
      expect(selWithPoint.value.svg).toContain('data-id="e-pp"');
      expect(selWithPoint.value.svg).not.toContain('data-id="e-cross"');
    }
  });

  it("RV14-02: core.connector startArrow and endArrow props control marker-start and marker-end", () => {
    const makeEdge = (id: string, startArrow: string, endArrow: string): SceneEdge => ({
      id,
      type: "core.connector",
      v: 1,
      order: id,
      props: { startArrow, endArrow },
      texts: {},
      a: { kind: "point", x: 0, y: 0 },
      b: { kind: "point", x: 50, y: 0 },
    });

    const styled = exportSvg({
      scene: makeScene(
        [],
        [
          {
            ...makeEdge("styled", "arrow", "arrow"),
            props: {
              stroke: "accent.blue",
              strokeWidth: "thick",
              dash: "dotted",
              startArrow: "arrow",
              endArrow: "arrow",
            },
          },
        ],
      ),
      shape: lookup,
      scope: { kind: "board" },
      fallback: "placeholder",
    });
    expect(styled.ok).toBe(true);
    if (styled.ok) {
      expect(styled.value.svg).toContain('stroke-dasharray="4 8"');
      expect(styled.value.svg.match(/stroke-width="4"/gu)).toHaveLength(2);
      expect(styled.value.svg).toContain('markerWidth="24"');
      expect(styled.value.svg).toContain('marker-start="url(#blanco-arrow-');
      expect(styled.value.svg).toContain('marker-end="url(#blanco-arrow-');
    }
    const startOnly = exportSvg({
      scene: makeScene([], [makeEdge("e-s", "arrow", "none")]),
      shape: lookup,
      scope: { kind: "board" },
      fallback: "placeholder",
    });
    expect(startOnly.ok).toBe(true);
    if (startOnly.ok) {
      expect(startOnly.value.svg).toContain('marker-start="url(#blanco-arrow)"');
      expect(startOnly.value.svg).not.toContain("marker-end=");
    }

    const endOnly = exportSvg({
      scene: makeScene([], [makeEdge("e-e", "none", "arrow")]),
      shape: lookup,
      scope: { kind: "board" },
      fallback: "placeholder",
    });
    expect(endOnly.ok).toBe(true);
    if (endOnly.ok) {
      expect(endOnly.value.svg).toContain('marker-end="url(#blanco-arrow)"');
      expect(endOnly.value.svg).not.toContain("marker-start=");
    }

    const noneArrows = exportSvg({
      scene: makeScene([], [makeEdge("e-n", "none", "none")]),
      shape: lookup,
      scope: { kind: "board" },
      fallback: "placeholder",
    });
    expect(noneArrows.ok).toBe(true);
    if (noneArrows.ok) {
      expect(noneArrows.value.svg).not.toContain("marker-start=");
      expect(noneArrows.value.svg).not.toContain("marker-end=");
    }
  });

  it("RV14-03: rotated local fallback bounds are drawn rotated inside node transform", () => {
    const rotBoundsShape: ShapeDefinition = {
      ...makeShape("test.rotbounds", false),
      geometry: {
        bounds: () => ({ x: 0, y: 0, w: 100, h: 20, r: Math.PI / 2 }),
        hitTest: () => true,
        ports: () => [],
      },
    };
    const res = exportSvg({
      scene: makeScene([
        makeNode("rb", { type: "test.rotbounds", pose: { x: 0, y: 0, w: 100, h: 20, r: 0 } }),
      ]),
      shape: (t) => (t === "test.rotbounds" ? rotBoundsShape : undefined),
      scope: { kind: "board" },
      fallback: "placeholder",
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    assertWellFormedXml(res.value.svg);
    // The placeholder rect/text must be wrapped in a local transform for r = Math.PI / 2
    expect(res.value.svg).toMatch(
      /<g transform="matrix\([^)]+\)"><rect x="0" y="0" width="100" height="20"/,
    );
  });

  it("RV14-04: matrix serialization uses shortest round-trip numbers without 6-decimal rounding loss", () => {
    const res = exportSvg({
      scene: makeScene([makeNode("big", { pose: { x: 0, y: 0, w: 1e9, h: 10, r: 1e-7 } })]),
      shape: lookup,
      scope: { kind: "board" },
      fallback: "placeholder",
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const match = /data-id="big" transform="matrix\(([^)]+)\)"/.exec(res.value.svg);
    expect(match).not.toBeNull();
    const nums = (match?.[1] ?? "").split(" ").map(Number);
    // sin(1e-7) ≈ 1e-7 must not be rounded to 0
    expect(Math.abs(nums[1] ?? 0)).toBeGreaterThan(5e-8);
  });

  it("RV14-05: assertWellFormedXml rejects duplicate attributes and disallowed XML characters/refs", () => {
    expect(() => {
      assertWellFormedXml('<svg a="1" a="2"></svg>');
    }).toThrow();
    expect(() => {
      assertWellFormedXml('<svg a="&#0;"/>');
    }).toThrow();
    expect(() => {
      assertWellFormedXml("<svg><text>\u0000</text></svg>");
    }).toThrow();
  });

  it("TASK-135: SVG for core.text, core.section, core.rect, and core.sticky uses escaped font.ui and never system-ui", () => {
    const stickyShape: ShapeDefinition = {
      ...makeShape("core.sticky", false),
      exportSvg: (n) =>
        `<g><rect width="${String(n.pose.w)}" height="${String(n.pose.h)}" /><text font-family="system-ui, sans-serif">${escapeXml(n.texts["body"] ?? "")}</text></g>`,
    };
    const rectShape: ShapeDefinition = {
      ...makeShape("core.rect", false),
      exportSvg: (n) =>
        `<g><rect width="${String(n.pose.w)}" height="${String(n.pose.h)}" /><text>${escapeXml(n.texts["label"] ?? "")}</text></g>`,
    };
    const shape = (type: string): ShapeDefinition | undefined => {
      if (type === "core.sticky") return stickyShape;
      if (type === "core.rect") return rectShape;
      if (type === "core.text" || type === "core.section") return makeShape(type, false);
      return undefined;
    };
    const res = exportSvg({
      scene: makeScene([
        makeNode("t1", {
          type: "core.text",
          pose: { x: 0, y: 0, w: 120, h: 72, r: 0 },
          texts: { body: "Text" },
        }),
        makeNode("s1", { type: "core.section", texts: { title: "Section" } }),
        makeNode("r1", {
          type: "core.rect",
          pose: { x: 0, y: 0, w: 120, h: 72, r: 0 },
          texts: { label: "Rect" },
        }),
        makeNode("k1", {
          type: "core.sticky",
          props: { color: "yellow" },
          texts: { body: "Note" },
        }),
      ]),
      shape,
      scope: { kind: "board" },
      fallback: "placeholder",
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    assertWellFormedXml(res.value.svg);
    expect(res.value.svg).not.toContain("system-ui");
    const textTags = res.value.svg.match(/<text\b[^>]*>/gu) ?? [];
    expect(textTags.length).toBeGreaterThanOrEqual(4);
    const expectedFont = `font-family="${escapeXml(font.ui)}"`;
    for (const tag of textTags) {
      expect(tag).toContain(expectedFont);
    }
  });
});
