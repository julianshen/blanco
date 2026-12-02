import { expect, it } from "vitest";
import { gridGap, snapGridPoint, snapGridPose } from "./grid";
import { applyTransform, poseToTransform } from "./transform";

it("R-28 G-06: density thins in powers of two below twelve screen pixels", () => {
  expect([1, 0.75, 0.5, 0.25, 0.125].map((zoom) => gridGap(zoom, 16))).toEqual([
    16, 12, 16, 16, 16,
  ]);
});

it("R-28 G-07 hard rule 12: snap uses board coordinates and preserves the rest of the pose", () => {
  expect(snapGridPoint({ x: 23, y: -27 })).toEqual({ x: 16, y: -32 });
  const pose = { x: 13, y: 11, w: 200, h: 100, r: 0.2 };
  const parent = poseToTransform({ x: 15, y: 25, w: 80, h: 60, r: Math.PI / 2 });
  const snapped = snapGridPose(pose, parent);
  const center = applyTransform(parent, { x: snapped.x + pose.w / 2, y: snapped.y + pose.h / 2 });
  expect(center.x - pose.w / 2).toBeCloseTo(-80);
  expect(center.y - pose.h / 2).toBeCloseTo(80);
  expect(snapped).toMatchObject({ w: pose.w, h: pose.h, r: pose.r });
});
