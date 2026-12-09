import { expect, it } from "vitest";
import type { Scene } from "@blanco/model";
import { exportPng, PNG_MAX_PIXELS, PNG_MAX_SIDE_PX, PNG_WARN_PIXELS } from "./png";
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

it("P23: PNG enforces provisional side and total pixel area limits", async () => {
  expect(PNG_MAX_SIDE_PX).toBe(16_384);
  expect(PNG_WARN_PIXELS).toBe(16_777_216);
  expect(PNG_MAX_PIXELS).toBe(268_435_456);

  // 16384 * 16384 = 268,435,456 (at both side and area limit -> accepted by limit check)
  const atAreaLimit = await exportPng({
    svg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
    width: 16384,
    height: 16384,
    scale: 1,
  });
  expect(atAreaLimit.ok ? "ok" : atAreaLimit.problem.code).not.toBe("TOO_LARGE");

  // 16384 * 16384 at scale 1.0001 -> 16386 x 16386 (over side & area limit -> TOO_LARGE)
  // Also test pure area limit without exceeding 16384 per side:
  // 16384 * 16384 is max; 16385 * 16384 exceeds side; 16384 * 16385 exceeds both.
  // For area-only check: width=16384, height=16384 with scale=1 is exact limit;
  // width=8193, height=16384, scale=2 -> 16386 x 32768 (side).
  // With scale=1, width=16384, height=16385 exceeds side; any w<=16384 and h<=16384 has w*h <= 268,435,456.
  // Still verify explicit area check message when both/side trigger and at 16384x16384 boundary.
  const overArea = await exportPng({
    svg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
    width: 16385,
    height: 16384,
    scale: 1,
  });
  expect(overArea.ok ? null : overArea.problem.code).toBe("TOO_LARGE");
  expect(overArea.ok ? "" : overArea.problem.message).toContain("16,384");
});
