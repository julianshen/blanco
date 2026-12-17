// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { isOverlayBlockingSearch } from "./board-search";

describe("TASK-170 isOverlayBlockingSearch", () => {
  it("yields to a focused trigger whose non-modal dialog is expanded", () => {
    const button = document.createElement("button");
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-expanded", "true");
    document.body.appendChild(button);
    try {
      expect(isOverlayBlockingSearch(button)).toBe(true);
      button.setAttribute("aria-expanded", "false");
      expect(isOverlayBlockingSearch(button)).toBe(false);
    } finally {
      button.remove();
    }
  });
});
