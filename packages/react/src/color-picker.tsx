import { isShapeType } from "./shape-choices";
import { useBoardContext } from "./board-provider";
import { placementKind } from "./placement-colours";
import { PEN_COLOURS } from "./pen-options";
import { Check, Plus } from "lucide-react";
import {
  useSyncExternalStore,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import type { JsonValue, SceneNode } from "@blanco/model";
import { color } from "@blanco/theme";
import { Icon } from "./ui/button";
import { readableInk } from "@blanco/konva";
import { ColourField, isHex } from "./ui/colour-field";
import { useEditor } from "./hooks";
import { noColour, pickerCss } from "./colour-picker-styles";
import { MenuItem } from "./ui/menu";

export type FillProperty = "stroke" | "color" | "fill" | "fillPattern" | "fillOpacity";
export type PickerValue = JsonValue | undefined;

export function closedShape(node: SceneNode): boolean {
  return node.v === 1 && isShapeType(node.type);
}

export function styleValue(node: SceneNode, field: FillProperty): JsonValue {
  if (field === "fillPattern")
    return node.props[field] ?? ((node.props["fill"] ?? null) === null ? "none" : "solid");
  if (field === "fillOpacity") return node.props[field] ?? 100;
  return node.props[field] ?? null;
}

const columns = 6;
const recentLimit = 4;
const recentsKey = (boardId: string) => `blanco.recent-custom-colours.${boardId}`;

function recentColors(boardId: string): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(recentsKey(boardId)) ?? "[]");
    return Array.isArray(stored) ? stored.filter(isHex).slice(0, recentLimit) : [];
  } catch {
    return [];
  }
}

function rememberColor(boardId: string, value: string): void {
  try {
    localStorage.setItem(
      recentsKey(boardId),
      JSON.stringify(
        [value, ...recentColors(boardId).filter((item) => item !== value)].slice(0, recentLimit),
      ),
    );
  } catch {
    // The picker still works when the browser blocks storage.
  }
}

function title(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

const stickyPalette = Object.entries(color).flatMap(([token, sample]) =>
  token.startsWith("sticky.")
    ? [{ name: title(token.slice(7)), value: token.slice(7), sample }]
    : [],
);
const shapePalette = stickyPalette.map((entry) => ({ ...entry, value: `sticky.${entry.value}` }));
const shapeExtras = [
  { name: "White", value: "surface.panel", sample: color["surface.panel"] },
  { name: "Accent purple", value: "accent.purple", sample: color["accent.purple"] },
  { name: "Accent blue", value: "accent.blue", sample: color["accent.blue"] },
  { name: "Accent green", value: "accent.green", sample: color["accent.green"] },
];
const strokeExtras = [
  { name: "None", value: null, sample: "transparent" },
  { name: "Outline grey", value: "border.strong", sample: color["border.strong"] },
  ...shapeExtras,
];
const penExtras = PEN_COLOURS.map((entry) => ({ ...entry, sample: color[entry.value] }));

export function colorChoice(value: string | null): { name: string; sample: string } {
  const known =
    penExtras.find((entry) => entry.value === value) ??
    strokeExtras.find((entry) => entry.value === value) ??
    shapePalette.find((entry) => entry.value === value) ??
    stickyPalette.find((entry) => entry.value === value);
  if (known) return known;
  const name = value
    ? title(
        value
          .replace(/[._-]/gu, " ")
          .replace(/([a-z])([A-Z])/gu, "$1 $2")
          .toLowerCase(),
      )
    : "None";
  const sample =
    value && Object.hasOwn(color, value)
      ? color[value as keyof typeof color]
      : isHex(value)
        ? value
        : "transparent";
  return { name, sample };
}
function sampleForCustom(current: PickerValue): string {
  const sample = typeof current === "string" ? colorChoice(current).sample : undefined;
  return isHex(sample) ? sample : color["sticky.yellow"];
}

const patterns = [
  { name: "None", value: "none" },
  { name: "Solid", value: "solid" },
  { name: "Hatch", value: "hatch" },
] as const;

function navigateGrid(event: KeyboardEvent<HTMLDivElement>, stride = columns): void {
  const delta: Readonly<Record<string, number>> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -stride,
    ArrowDown: stride,
  };
  const step = delta[event.key];
  if (step === undefined) return;
  const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled")];
  const index = buttons.findIndex((button) => button === event.target);
  if (index < 0) return;
  event.preventDefault();
  event.stopPropagation();
  buttons[(((index + step) % buttons.length) + buttons.length) % buttons.length]?.focus();
}

function navigateOptions(event: KeyboardEvent<HTMLDivElement>): void {
  navigateGrid(event, 1);
}

export function ColorPicker({
  kind,
  current,
  pattern,
  opacity,
  apply,
  supportsPattern = false,
  supportsCustom = true,
  disabled = false,
  menu = false,
  closeCustom,
}: {
  readonly kind: "sticky" | "shape" | "stroke" | "pen";
  readonly current: PickerValue;
  readonly pattern?: PickerValue;
  readonly opacity?: PickerValue;
  readonly apply: (field: FillProperty, value: JsonValue) => void;
  readonly supportsPattern?: boolean;
  readonly supportsCustom?: boolean;
  readonly disabled?: boolean;
  readonly menu?: boolean;
  readonly closeCustom?: () => void;
}): ReactNode {
  const boardId = useEditor().session.boardId;
  const [editing, setEditing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const restoreTrigger = useRef(false);
  useLayoutEffect(() => {
    if (!editing && restoreTrigger.current) {
      trigger.current?.focus();
      restoreTrigger.current = false;
    }
  }, [editing]);
  const palette = kind === "pen" ? penExtras : kind === "sticky" ? stickyPalette : shapePalette;
  const extras =
    kind === "sticky" ? [] : kind === "stroke" ? strokeExtras : kind === "pen" ? [] : shapeExtras;
  const existingSamples = new Set(
    [...palette, ...extras].map((entry) => entry.sample.toLowerCase()),
  );
  const recents = supportsCustom
    ? recentColors(boardId).filter((hex) => !existingSamples.has(hex.toLowerCase()))
    : [];
  const selected =
    palette.find(({ value }) => value === current)?.name ??
    (current === undefined
      ? "Mixed"
      : current === null
        ? "None"
        : typeof current === "string"
          ? isHex(current)
            ? `Custom · ${current}`
            : colorChoice(current).name
          : "Mixed");
  const colourField =
    kind === "sticky" ? "color" : kind === "stroke" || kind === "pen" ? "stroke" : "fill";
  const action = (key: string, control: React.JSX.Element, choose: () => void) =>
    menu ? (
      <MenuItem key={key} disabled={disabled} onSelect={choose}>
        {control}
      </MenuItem>
    ) : (
      control
    );

  const swatch = ({
    name,
    value,
    sample,
  }: {
    name: string;
    value: string | null;
    sample: string;
  }) => {
    const active = current === value;
    const choose = () => {
      apply(colourField, value);
    };
    return action(
      value ?? "none",
      <button
        key={value ?? "none"}
        type="button"
        aria-label={name}
        title={name}
        aria-pressed={menu ? undefined : active}
        aria-current={menu && active ? true : undefined}
        disabled={disabled}
        onClick={menu ? undefined : choose}
      >
        <ColourSwatch value={value} sample={sample} active={active} />
      </button>,
      choose,
    );
  };

  const custom = () => {
    setEditing(true);
  };
  const customButton = (
    <button
      ref={trigger}
      type="button"
      title="Custom"
      aria-label="Custom"
      disabled={disabled}
      onClick={menu ? undefined : custom}
    >
      <span className="blanco-color-circle">
        <Icon icon={Plus} />
      </span>
    </button>
  );
  const close = () => {
    if (closeCustom) closeCustom();
    else {
      restoreTrigger.current = true;
      setEditing(false);
    }
  };
  const option = (
    field: "fillPattern" | "fillOpacity",
    value: JsonValue,
    name: string,
    active: boolean,
  ) => {
    const choose = () => {
      apply(field, value);
    };
    return action(
      name,
      <button
        data-blanco-text-action
        key={name}
        type="button"
        aria-pressed={menu ? undefined : active}
        aria-current={menu && active ? true : undefined}
        disabled={disabled}
        onClick={menu ? undefined : choose}
      >
        {name}
        {active && <Icon icon={Check} />}
      </button>,
      choose,
    );
  };

  return (
    <div
      className="blanco-color-picker"
      role={menu ? undefined : "group"}
      aria-label={menu ? undefined : kind === "sticky" ? "Colour" : `${colourField} colour`}
    >
      <style>{pickerCss}</style>
      {editing ? (
        <ColourField
          initial={sampleForCustom(current)}
          menu={menu}
          close={close}
          apply={(value) => {
            apply(colourField, value);
            rememberColor(boardId, value);
          }}
        />
      ) : (
        <>
          <p className="blanco-color-header">{selected}</p>
          <div className="blanco-color-grid" onKeyDownCapture={navigateGrid}>
            {palette.map(swatch)}
            {supportsCustom &&
              (menu ? (
                <MenuItem
                  disabled={disabled}
                  onSelect={(event) => {
                    event.preventDefault();
                    custom();
                  }}
                >
                  {customButton}
                </MenuItem>
              ) : (
                customButton
              ))}
          </div>
          {extras.length > 0 && (
            <div role="group" aria-label="Other colours">
              <p>Other colours</p>
              <div className="blanco-color-grid" onKeyDownCapture={navigateGrid}>
                {extras.map(swatch)}
              </div>
            </div>
          )}
          {recents.length > 0 && (
            <div>
              <p>Recent colours</p>
              <div className="blanco-color-grid" onKeyDownCapture={navigateGrid}>
                {recents.map((value) => swatch({ name: value, value, sample: value }))}
              </div>
            </div>
          )}
          {supportsPattern && (
            <>
              <p>Pattern{pattern === undefined ? " · Mixed" : ""}</p>
              <div
                className="blanco-color-options"
                role="group"
                aria-label="Pattern"
                onKeyDownCapture={navigateOptions}
              >
                {patterns.map(({ name, value }) =>
                  option("fillPattern", value, name, pattern === value),
                )}
              </div>
              <p>Opacity{opacity === undefined ? " · Mixed" : ""}</p>
              <div
                className="blanco-color-options"
                role="group"
                aria-label="Opacity"
                onKeyDownCapture={navigateOptions}
              >
                {[25, 50, 75, 100].map((value) =>
                  option("fillOpacity", value, `${String(value)}%`, opacity === value),
                )}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

function ColourSwatch({
  value,
  sample,
  active,
}: {
  value: string | null;
  sample: string;
  active: boolean;
}): ReactNode {
  return (
    <span
      aria-hidden="true"
      className="blanco-color-circle"
      style={{
        background: value === null ? noColour : sample,
        color: readableInk(sample === "transparent" ? color["surface.panel"] : sample),
      }}
    >
      {active && <Icon icon={Check} />}
    </span>
  );
}
export function PlacementChips({ type }: { type: string | null }): ReactNode {
  const { placementColours } = useBoardContext();
  const kind = placementKind(type);
  const selected = useSyncExternalStore(
    placementColours.subscribe,
    () => (kind ? placementColours.read(kind) : null),
    () => null,
  );
  if (!kind) return null;
  const choices: { value: string | null; name: string; sample: string }[] =
    kind === "sticky"
      ? [...stickyPalette]
      : [{ value: null, name: "None", sample: "transparent" }, ...shapePalette, ...shapeExtras];
  if (typeof selected === "string" && !choices.some((c) => c.value === selected))
    choices.push({ value: selected, ...colorChoice(selected) });
  return (
    <div className="blanco-color-picker blanco-placement-colours">
      <style>{pickerCss}</style>
      <div
        className="blanco-color-grid"
        role="radiogroup"
        aria-label="Placement colour"
        onKeyDown={(e) => {
          if (!["ArrowLeft", "ArrowUp", "ArrowDown", "ArrowRight"].includes(e.key)) return;
          navigateGrid(e, 1);
          const next = document.activeElement;
          if (next instanceof HTMLButtonElement && e.currentTarget.contains(next)) next.click();
        }}
      >
        {choices.map(({ value, name, sample }) => (
          <button
            key={value ?? "none"}
            type="button"
            role="radio"
            aria-label={name}
            title={name}
            aria-checked={value === selected}
            tabIndex={value === selected ? 0 : -1}
            onClick={() => {
              placementColours.set(kind, value);
            }}
          >
            <ColourSwatch value={value} sample={sample} active={value === selected} />
          </button>
        ))}
      </div>
    </div>
  );
}
