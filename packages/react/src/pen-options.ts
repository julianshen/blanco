import { size } from "@blanco/theme";

export interface PenStyle {
  readonly highlighter?: boolean;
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
  readonly marker: () => PenStyle;
  setMarker(stroke: string): void;
  presets(): readonly PenStyle[];
  active(): number;
  select(index: number): void;
  readonly subscribe: (listener: () => void) => () => void;
  readonly setWidth: (width: number) => void;
  readonly setStroke: (stroke: string) => void;
}

export const PEN_COLOURS = [
  { name: "Ink", value: "text.primary" },
  { name: "Red", value: "pen.red" },
  { name: "Blue", value: "pen.blue" },
  { name: "Green", value: "pen.green" },
] as const;
export const markerColours = [
  { value: "marker.yellow", name: "Yellow" },
  { value: "marker.green", name: "Green" },
  { value: "marker.pink", name: "Pink" },
  { value: "marker.blue", name: "Blue" },
] as const;
export function createPenPreferences(
  initial: PenStyle = { width: PEN_WIDTHS[0].value, stroke: "text.primary" },
  key?: string,
): PenPreferences {
  let slots: PenStyle[] = [
    initial,
    { width: PEN_WIDTHS[1].value, stroke: "pen.red" },
    { width: PEN_WIDTHS[2].value, stroke: "pen.blue" },
  ];
  let active = 0;
  let edited = false;
  let marker: PenStyle = {
    highlighter: true,
    width: size["pen.width.medium"] * size["marker.widthFactor"],
    stroke: "marker.yellow",
  };
  if (key)
    try {
      const stored = localStorage.getItem(key + ".marker");
      if (markerColours.some((c) => c.value === stored) && stored)
        marker = { ...marker, stroke: stored };
    } catch {
      /* Storage is optional. */
    }
  if (key)
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
      if (
        saved &&
        typeof saved === "object" &&
        "slots" in saved &&
        Array.isArray(saved.slots) &&
        saved.slots.length === 3 &&
        saved.slots.every(
          (p: unknown) =>
            p &&
            typeof p === "object" &&
            "width" in p &&
            PEN_WIDTHS.some((w) => w.value === p.width) &&
            "stroke" in p &&
            PEN_COLOURS.some((c) => c.value === p.stroke),
        ) &&
        "active" in saved &&
        typeof saved.active === "number" &&
        Number.isInteger(saved.active) &&
        saved.active >= 0 &&
        saved.active < 3
      ) {
        slots = saved.slots as PenStyle[];
        active = saved.active;
      }
    } catch {
      /* Private browsing can disable storage. */
    }
  const listeners = new Set<() => void>();
  const notify = () => {
    if (key)
      try {
        localStorage.setItem(key, JSON.stringify({ slots, active }));
      } catch {
        /* Keep the in-memory choice. */
      }
    for (const listener of listeners) listener();
  };
  const read = () => slots[active] ?? initial;
  const edit = (patch: Partial<PenStyle>) => {
    slots = slots.map((s, i) => (i === active ? { ...s, ...patch } : s));
    edited = true;
    notify();
  };
  return {
    read,
    marker: () => marker,
    setMarker(stroke) {
      if (stroke === marker.stroke || !markerColours.some((c) => c.value === stroke)) return;
      marker = { ...marker, stroke };
      if (key)
        try {
          localStorage.setItem(key + ".marker", stroke);
        } catch {
          /* Keep the current choice. */
        }
      notify();
    },
    active: () => (edited ? -1 : active),
    presets: () => slots,
    select(index) {
      if (Number.isInteger(index) && index >= 0 && index < 3 && (active !== index || edited)) {
        active = index;
        edited = false;
        notify();
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setWidth(width) {
      if (width !== read().width) edit({ width });
    },
    setStroke(stroke) {
      if (stroke !== read().stroke) edit({ stroke });
    },
  };
}
