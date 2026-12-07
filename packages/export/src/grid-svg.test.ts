import type { Scene } from "@blanco/model";
import { color, size } from "@blanco/theme";
import { expect, it } from "vitest";
import { exportSvg } from "./svg";

const scene: Scene = {
  format: "blanco",
  version: 1,
  id: "grid-export",
  title: "Grid",
  nodes: [
    {
      id: "reference",
      type: "core.rect",
      v: 1,
      parentId: null,
      order: "a0",
      pose: { x: 17, y: -9, w: 32, h: 32, r: 0 },
      props: {},
      texts: {},
      assetIds: [],
    },
  ],
  edges: [],
  assets: [],
};

const request = {
  scene,
  scope: { kind: "board" },
  shape: () => undefined,
  fallback: "placeholder",
} as const;

it("R-28 G-08: image export is plain by default and opt-in grid sits behind the same content", () => {
  const plain = exportSvg(request);
  expect(plain).toMatchObject({ ok: true });
  if (!plain.ok) throw new Error(plain.problem.message);
  expect(plain.value.svg).not.toContain("blanco-grid");

  for (const mode of ["dots", "lines"] as const) {
    const withGrid = exportSvg({ ...request, includeGrid: mode });
    expect(withGrid).toMatchObject({
      ok: true,
      value: { width: plain.value.width, height: plain.value.height },
    });
    if (!withGrid.ok) throw new Error(withGrid.problem.message);
    const { svg } = withGrid.value;
    expect(svg).toContain('fill="' + color["surface.canvas"] + '"');
    if (mode === "dots") {
      expect(svg).toContain(
        'id="blanco-grid" x="-8" y="-8" width="16" height="16" patternUnits="userSpaceOnUse"',
      );
      expect(svg).toContain('r="0.75"');
    } else {
      expect(svg).toContain(
        `id="blanco-grid" x="-8" y="-8" width="${String(size["canvas.grid.spacing"])}" height="${String(size["canvas.grid.spacing"])}" patternUnits="userSpaceOnUse"`,
      );
      expect(svg).toContain(
        `id="blanco-grid-major" x="-32" y="-32" width="${String(size["canvas.grid.spacing"] * 4)}" height="${String(size["canvas.grid.spacing"] * 4)}" patternUnits="userSpaceOnUse"`,
      );
      expect(svg).toContain(`stroke="${color["canvas.grid.lineMinor"]}"`);
      expect(svg).toContain(`stroke="${color["canvas.grid.line"]}"`);
      expect(svg).toContain(`stroke-width="${String(size["canvas.grid.lineWidth"])}"`);
      const minor = svg.indexOf('fill="url(#blanco-grid)"');
      const major = svg.indexOf('fill="url(#blanco-grid-major)"');
      expect(minor).toBeGreaterThan(0);
      expect(major).toBeGreaterThan(minor);
      expect(major).toBeLessThan(svg.indexOf('data-id="reference"'));
    }
  }
});
