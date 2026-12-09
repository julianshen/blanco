import { size } from "@blanco/theme";

export interface PenStyle {
  readonly width: number;
  readonly stroke: string;
}

export const PEN_WIDTHS = [
  { name: "Thin", value: size["pen.width.thin"] },
  { name: "Medium", value: size["pen.width.medium"] },
  { name: "Thick", value: size["pen.width.thick"] },
] as const;

export const DEFAULT_PEN_STYLE: PenStyle = {
  width: size["pen.width.medium"],
  stroke: "text.primary",
};

export interface PenPreferences {
  readonly read: () => PenStyle;
  readonly subscribe: (listener: () => void) => () => void;
  readonly setWidth: (width: number) => void;
  readonly setStroke: (stroke: string) => void;
}

/** Per-board pen width and colour preference (not persisted in the scene). */
export function createPenPreferences(initial: PenStyle = DEFAULT_PEN_STYLE): PenPreferences {
  let current = initial;
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of listeners) listener();
  };
  return {
    read: () => current,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setWidth: (width) => {
      if (current.width === width) return;
      current = { ...current, width };
      notify();
    },
    setStroke: (stroke) => {
      if (current.stroke === stroke) return;
      current = { ...current, stroke };
      notify();
    },
  };
}
