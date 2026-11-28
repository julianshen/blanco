import { expect, it } from "vitest";
import type { Scene } from "@blanco/model";
import { exportPng } from "./png";
import { exportSvg } from "./svg";

it("D-02: PNG rejects scaled dimensions beyond the limit before accessing browser APIs", async () => {
  const result = await exportPng({ svg: "", width: 8192.1, height: 1 });
  expect(result.ok ? null : result.problem.code).toBe("TOO_LARGE");
  const explicit = await exportPng({ svg: "", width: 1, height: 16385, scale: 1 });
  expect(explicit.ok ? null : explicit.problem.code).toBe("TOO_LARGE");
});

it("D-02: PNG accepts 16384-px side and rejects 16385-px side at explicit scale", async () => {
  const accepted = await exportPng({
    svg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
    width: 16384,
    height: 1,
    scale: 1,
  });
  expect(accepted.ok ? "ok" : accepted.problem.code).not.toBe("TOO_LARGE");
  expect(accepted.ok ? "ok" : accepted.problem.code).not.toBe("VALIDATION");

  const rejected = await exportPng({
    svg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
    width: 16385,
    height: 1,
    scale: 1,
  });
  expect(rejected.ok ? null : rejected.problem.code).toBe("TOO_LARGE");
});

it("D-02: PNG default scale is 2 [draft]", async () => {
  const atLimitWithDefault = await exportPng({
    svg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
    width: 8192,
    height: 1,
  });
  expect(atLimitWithDefault.ok ? "ok" : atLimitWithDefault.problem.code).not.toBe("TOO_LARGE");
  expect(atLimitWithDefault.ok ? "ok" : atLimitWithDefault.problem.code).not.toBe("VALIDATION");

  const overLimitWithDefault = await exportPng({
    svg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
    width: 8193,
    height: 1,
  });
  expect(overLimitWithDefault.ok ? null : overLimitWithDefault.problem.code).toBe("TOO_LARGE");
});

it("D-02: PNG rejects nonfinite and nonpositive dimensions and scale", async () => {
  for (const [width, height, scale] of [
    [Infinity, 1, 1],
    [1, 0, 1],
    [1, 1, -1],
  ] as const) {
    const result = await exportPng({ svg: "", width, height, scale });
    expect(result.ok ? null : result.problem.code).toBe("VALIDATION");
  }
});

const scene: Scene = {
  format: "blanco",
  version: 1,
  id: "board",
  title: "Image",
  nodes: [
    {
      id: "image",
      type: "core.image",
      v: 1,
      parentId: null,
      order: "a0",
      pose: { x: 15, y: 20, w: 60, h: 40, r: 0 },
      props: { assetId: "attachment" },
      assetIds: ["attachment"],
      texts: {},
    },
  ],
  edges: [],
  assets: [],
};
const request = {
  scene,
  shape: () => undefined,
  scope: { kind: "board" },
  fallback: "omit",
} as const;
const image = "data:image/png;base64,YWJj";

it("arch p6: SVG embeds available images and returns the dimensions of the rendered document", () => {
  const result = exportSvg({ ...request, imageSources: new Map([["attachment", image]]) });
  if (!result.ok) throw new Error(result.problem.message);
  expect(result.value).toMatchObject({ width: 92, height: 72, missing: [] });
  expect(result.value.svg).toContain(`href="${image}"`);
  expect(result.value.svg).toContain('<g data-id="image" transform="matrix(1 0 0 1 15 20)">');
  expect(result.value.svg).toContain('width="60" height="40"');
});

it("arch p6: SVG reports unavailable images and applies placeholder or omission", () => {
  const unsafe = new Map([["attachment", "https://cdn.invalid/a.png"]]);
  const omitted = exportSvg({ ...request, imageSources: unsafe });
  const placeholder = exportSvg({ ...request, fallback: "placeholder", imageSources: unsafe });
  if (!omitted.ok || !placeholder.ok) throw new Error("Expected SVG");
  const missing = [{ id: "image", type: "core.image", reason: "asset" }];
  expect(omitted.value.missing).toEqual(missing);
  expect(placeholder.value.missing).toEqual(missing);
  expect(omitted.value.svg).not.toContain('data-id="image"');
  expect(placeholder.value.svg).toContain('stroke-dasharray="4 4"');
  expect(placeholder.value.svg).not.toContain("cdn.invalid");
});
