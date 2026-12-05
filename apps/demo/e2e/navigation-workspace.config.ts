import type { Page } from "@playwright/test";

/** Measured on the mounted stage, including the Back panel for the active journey. */
export function navigationWorkspace(
  page: Page,
): Promise<{ centerX: number; centerY: number; width: number; height: number }> {
  return page.evaluate(() => {
    const stage = document.querySelector<HTMLElement>("[data-blanco-stage]");
    const board = stage?.closest("[data-blanco-board]");
    if (!board || !stage) throw new Error("Missing board stage");
    const rect = stage.getBoundingClientRect();
    const visible = (selector: string) =>
      [...board.querySelectorAll(selector)]
        .filter((el) => el.getClientRects().length > 0)
        .map((el) => el.getBoundingClientRect());
    const back = visible(".blanco-search-result,.blanco-sections-focused");
    const top = Math.max(
      rect.top,
      ...visible("header.blanco-header,[data-blanco-header-tools]").map((r) => r.bottom),
      ...back.filter((r) => r.top < rect.top + rect.height / 2).map((r) => r.bottom),
    );
    const bottom = Math.min(
      rect.bottom,
      ...visible(
        ".blanco-phone-sheet,.blanco-phone-selection,.blanco-phone-fit,.blanco-phone-bar,.blanco-dock,.blanco-history-tools,.blanco-zoom-tools",
      ).map((r) => r.top),
      ...back.filter((r) => r.top >= rect.top + rect.height / 2).map((r) => r.top),
    );
    const right = Math.min(rect.right, ...visible(".blanco-desktop-inspector").map((r) => r.left));
    return {
      centerX: (right - rect.left) / 2,
      centerY: (top + bottom) / 2 - rect.top,
      width: right - rect.left,
      height: bottom - top,
    };
  });
}
