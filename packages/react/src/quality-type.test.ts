import { expect, it } from "vitest";
import { size, type } from "@blanco/theme";

it("R-28 TASK-124a: UI weights are 400, 500 and panel-heading 600", () => {
  expect(type.body.weight).toBe(400);
  expect(type.caption.weight).toBe(400);
  expect(type.metadata.weight).toBe(400);
  expect(type.button.weight).toBe(500);
  expect(type.bodyStrong.weight).toBe(500);
  expect(type.label.weight).toBe(500);
  expect(type.title.weight).toBe(600);
  expect(type.heading.weight).toBe(600);
});

it("R-28 TASK-124a: board name and chip tokens use the review values", () => {
  expect(type.boardName).toMatchObject({ size: 16, weight: 500 });
  expect(size["target.chip"]).toBe(36);
  expect(size["icon.sizeLarge"]).toBe(24);
});
