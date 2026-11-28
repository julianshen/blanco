import { describe, expect, it } from "vitest";
import type { Pose } from "@blanco/model";
import { clientToWorld, hitToleranceInWorld, screenToWorld, worldToScreen } from "./camera";
import { pointInPose } from "./hit";
import {
  GEOMETRY_MAX_MAGNITUDE,
  GEOMETRY_MAX_ZOOM,
  GEOMETRY_MIN_ZOOM,
  type CameraView,
} from "./types";

const EPS = 1e-9;

describe("camera and hit tolerance", () => {
  it("arch p5 camera: worldToScreen implements world * zoom + cameraOffset", () => {
    const camera: CameraView = { zoom: 2, offsetX: 100, offsetY: -40 };
    expect(worldToScreen(camera, { x: 15, y: 25 })).toEqual({ x: 130, y: 10 });
  });

  it("arch p5 camera: screen -> world -> screen round-trips within 1e-9", () => {
    const camera: CameraView = { zoom: 1.75, offsetX: -42.5, offsetY: 18.25 };
    const screenCss = { x: 312.4, y: 198.6 };
    const world = screenToWorld(camera, screenCss);
    expect(world.ok).toBe(true);
    if (!world.ok) return;

    const back = worldToScreen(camera, world.value);
    expect(Math.abs(back.x - screenCss.x)).toBeLessThan(EPS);
    expect(Math.abs(back.y - screenCss.y)).toBeLessThan(EPS);
  });

  it("arch p5 camera: clientToWorld subtracts container top-left before dividing by zoom", () => {
    const camera: CameraView = { zoom: 2, offsetX: 20, offsetY: 10 };
    const containerTopLeft = { x: 48, y: 64 };
    const client = { x: 148, y: 124 };
    // screenCss = (100, 60); world = ((100 - 20)/2, (60 - 10)/2) = (40, 25)
    expect(clientToWorld(camera, client, containerTopLeft)).toEqual({
      ok: true,
      value: { x: 40, y: 25 },
    });
  });

  it("arch p5 hit tolerance: 3 CSS px outside a rectangle is hit with tolerance 4 at zoom 0.5 and zoom 4", () => {
    const rect: Pose = { x: 10, y: 20, w: 40, h: 30, r: 0 };

    for (const zoom of [0.5, 4]) {
      const tolWorld = hitToleranceInWorld(4, zoom);
      expect(tolWorld.ok).toBe(true);
      if (!tolWorld.ok) continue;

      // 3 CSS px to the right of the rectangle's right edge (x = 50) is 3 / zoom in world units.
      const pointOutside = { x: rect.x + rect.w + 3 / zoom, y: rect.y + 10 };
      expect(pointInPose(rect, pointOutside, 0)).toBe(false);
      expect(pointInPose(rect, pointOutside, tolWorld.value)).toBe(true);

      // 5 CSS px outside is beyond tolerance 4.
      const pointTooFar = { x: rect.x + rect.w + 5 / zoom, y: rect.y + 10 };
      expect(pointInPose(rect, pointTooFar, tolWorld.value)).toBe(false);
    }
  });

  it("camera and hitToleranceInWorld return zero-zoom instead of NaN when zoom is 0 or negative", () => {
    for (const badZoom of [0, -1]) {
      expect(screenToWorld({ zoom: badZoom, offsetX: 0, offsetY: 0 }, { x: 10, y: 10 })).toEqual({
        ok: false,
        error: "zero-zoom",
      });
      expect(
        clientToWorld({ zoom: badZoom, offsetX: 0, offsetY: 0 }, { x: 10, y: 10 }, { x: 0, y: 0 }),
      ).toEqual({
        ok: false,
        error: "zero-zoom",
      });
      expect(hitToleranceInWorld(4, badZoom)).toEqual({
        ok: false,
        error: "zero-zoom",
      });
    }
  });

  it("GeometryResult camera functions return non-finite instead of ok with NaN or Infinity", () => {
    expect(GEOMETRY_MAX_MAGNITUDE).toBe(1e12);
    expect(GEOMETRY_MIN_ZOOM).toBe(1e-6);
    expect(GEOMETRY_MAX_ZOOM).toBe(1e6);

    expect(
      screenToWorld({ zoom: 2, offsetX: 0, offsetY: 0 }, { x: Number.POSITIVE_INFINITY, y: 0 }),
    ).toEqual({ ok: false, error: "non-finite" });
    expect(
      clientToWorld({ zoom: 2, offsetX: 0, offsetY: 0 }, { x: Number.NaN, y: 0 }, { x: 0, y: 0 }),
    ).toEqual({ ok: false, error: "non-finite" });
    expect(hitToleranceInWorld(Number.POSITIVE_INFINITY, 2)).toEqual({
      ok: false,
      error: "non-finite",
    });
  });
});
