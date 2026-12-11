import { defaultGrid, type GridPreferences } from "@blanco/editor";
import type { GridPreferenceStore } from "@blanco/react";

function readGrid(value: unknown): GridPreferences {
  if (typeof value !== "object" || value === null || !("mode" in value) || !("snap" in value))
    return defaultGrid;
  const { mode, snap } = value;
  return (mode === "dots" || mode === "lines" || mode === "none") && typeof snap === "boolean"
    ? {
        ...("minimap" in value && typeof value.minimap === "boolean"
          ? { minimap: value.minimap }
          : {}),
        ...("wheel" in value && (value.wheel === "trackpad" || value.wheel === "mouse")
          ? { wheel: value.wheel }
          : {}),
        ...("dimensions" in value && typeof value.dimensions === "boolean"
          ? { dimensions: value.dimensions }
          : {}),
        mode,
        snap,
        ...("guides" in value && typeof value.guides === "boolean" ? { guides: value.guides } : {}),
      }
    : defaultGrid;
}

export function createBoardGrid(
  initial: unknown,
  save?: (grid: GridPreferences) => void,
): GridPreferenceStore {
  let grid = readGrid(initial);
  const listeners = new Set<() => void>();
  return {
    read: () => grid,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    set(next) {
      if (
        next.mode === grid.mode &&
        next.snap === grid.snap &&
        next.guides === grid.guides &&
        next.dimensions === grid.dimensions &&
        next.wheel === grid.wheel &&
        next.minimap === grid.minimap
      )
        return;
      grid = { ...next };
      save?.(grid);
      for (const listener of listeners) listener();
    },
  };
}

export function createSharedGrid(
  origin: string,
  boardId: string,
  actorId: string,
): GridPreferenceStore {
  const key = `blanco.grid:${JSON.stringify([origin, boardId, actorId])}`;
  let initial: unknown;
  try {
    initial = JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    // Browsers may deny access to storage.
  }
  return {
    personalKey: key,
    ...createBoardGrid(initial, (grid) => {
      try {
        localStorage.setItem(key, JSON.stringify(grid));
      } catch {
        // The active board still uses the preference for this view.
      }
    }),
  };
}
