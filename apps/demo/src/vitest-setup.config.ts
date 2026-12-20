import { afterAll, beforeAll, beforeEach, vi } from "vitest";

export const scrollIntoView = vi.fn();

beforeAll(() => {
  if (typeof Element === "undefined") return;
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    configurable: true,
    value: scrollIntoView,
  });
});

beforeEach(() => {
  scrollIntoView.mockClear();
});

afterAll(() => {
  if (typeof Element !== "undefined") {
    Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  }
  scrollIntoView.mockReset();
});
