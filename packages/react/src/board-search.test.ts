// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { isOverlayBlockingSearch } from "./board-search";

describe("TASK-170 isOverlayBlockingSearch", () => {
  it("does not block Esc when the search trigger is focused", () => {
    const searchButton = document.createElement("button");
    searchButton.className = "blanco-search-trigger";
    searchButton.setAttribute("aria-haspopup", "dialog");
    searchButton.setAttribute("aria-expanded", "true");
    document.body.appendChild(searchButton);
    try {
      expect(isOverlayBlockingSearch(searchButton)).toBe(false);
    } finally {
      searchButton.remove();
    }
  });

  it("does not yield to an expanded dialog trigger without aria-controls", () => {
    const button = document.createElement("button");
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-expanded", "true");
    document.body.append(button);
    try {
      button.focus();
      expect(isOverlayBlockingSearch(button)).toBe(false);
    } finally {
      button.remove();
    }
  });

  it("yields to a focused trigger whose controlled non-search dialog is open and visible", () => {
    const button = document.createElement("button");
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-expanded", "true");
    button.setAttribute("aria-controls", "pen-panel-test");

    const dialog = document.createElement("div");
    dialog.id = "pen-panel-test";
    dialog.setAttribute("role", "dialog");

    document.body.append(button, dialog);
    try {
      expect(isOverlayBlockingSearch(button)).toBe(true);
      dialog.setAttribute("hidden", "");
      expect(isOverlayBlockingSearch(button)).toBe(false);
      dialog.removeAttribute("hidden");
      dialog.className = "blanco-search-panel";
      expect(isOverlayBlockingSearch(button)).toBe(false);
      dialog.className = "";
      button.setAttribute("aria-expanded", "false");
      expect(isOverlayBlockingSearch(button)).toBe(false);
    } finally {
      button.remove();
      dialog.remove();
    }
  });
});
