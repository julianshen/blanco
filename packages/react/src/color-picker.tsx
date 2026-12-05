import { Check } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { JsonValue, SceneNode } from "@blanco/model";
import { color, size } from "@blanco/theme";
import { Button, Icon } from "./ui/button";
import { MenuItem } from "./ui/menu";

export type FillProperty = "stroke" | "color" | "fill" | "fillPattern" | "fillOpacity";
export type PickerValue = JsonValue | undefined;

export function closedShape(node: SceneNode): boolean {
  return node.v === 1 && ["core.rect", "core.ellipse", "core.diamond"].includes(node.type);
}

export function styleValue(node: SceneNode, field: FillProperty): JsonValue {
  if (field === "fillPattern")
    return node.props[field] ?? ((node.props["fill"] ?? null) === null ? "none" : "solid");
  if (field === "fillOpacity") return node.props[field] ?? 100;
  return node.props[field] ?? null;
}

const RECENTS = "blanco.recent-custom-colours";
const columns = 4;
const hex = /^#[0-9a-f]{6}$/u;

function validHex(value: unknown): value is string {
  return typeof value === "string" && value.length === 7 && hex.test(value);
}

function recentColors(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(RECENTS) ?? "[]");
    return Array.isArray(stored) ? stored.filter(validHex).slice(0, columns) : [];
  } catch {
    return [];
  }
}

function rememberColor(value: string): void {
  try {
    localStorage.setItem(
      RECENTS,
      JSON.stringify([value, ...recentColors().filter((item) => item !== value)].slice(0, columns)),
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
const shapePalette = [
  { name: "White", value: "surface.panel", sample: color["surface.panel"] },
  ...stickyPalette.map((entry) => ({ ...entry, value: `sticky.${entry.value}` })),
  { name: "Accent purple", value: "accent.purple", sample: color["accent.purple"] },
  { name: "Accent blue", value: "accent.blue", sample: color["accent.blue"] },
  { name: "Accent green", value: "accent.green", sample: color["accent.green"] },
];
const strokePalette = [
  { name: "None", value: null, sample: "transparent" },
  { name: "Outline grey", value: "border.strong", sample: color["border.strong"] },
  ...shapePalette,
];

export function colorChoice(value: string | null): { name: string; sample: string } {
  const known =
    strokePalette.find((entry) => entry.value === value) ??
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
      : validHex(value)
        ? value
        : "transparent";
  return { name, sample };
}
const patterns = [
  { name: "None", value: "none" },
  { name: "Solid", value: "solid" },
  { name: "Hatch", value: "hatch" },
] as const;

const pickerCss = `
.blanco-color-picker { display: grid; gap: ${String(size.space["2"])}px; }
.blanco-color-picker p { margin: 0; }
.blanco-color-current { display: flex; flex-wrap: wrap; align-items: center; gap: ${String(size.space["2"])}px; }
.blanco-color-grid { display: grid; grid-template-columns: repeat(${String(columns)}, max-content); align-items: center; }
.blanco-color-grid button, .blanco-color-options button, .blanco-custom-colour button, .blanco-custom-colour input {
  min-width: ${String(size["target.desktop"])}px;
  min-height: ${String(size["target.desktop"])}px;
}
.blanco-color-grid button {
  display: grid; place-items: center; border: 0; border-radius: ${String(size.radius.md)}px;
  background: transparent; color: inherit; cursor: pointer; padding: 0;
}
.blanco-color-circle {
  box-sizing: border-box; width: ${String(size.space["5"])}px; height: ${String(size.space["5"])}px;
  display: grid; place-items: center; border-radius: 50%; border: 1px solid ${color["border.strong"]};
}
.blanco-color-grid button:focus-visible, .blanco-color-options button:focus-visible {
  outline: 2px solid ${color["focus.ring"]}; outline-offset: -2px;
}
.blanco-color-options { display: flex; flex-wrap: wrap; gap: ${String(size.space["1"])}px; }
.blanco-color-options button {
  font: inherit; color: inherit; cursor: pointer;
  border: 1px solid ${color["border.default"]}; border-radius: ${String(size.radius.md)}px;
  background: ${color["surface.panel"]};
}
.blanco-color-options button:is([aria-pressed="true"], [aria-current="true"]) { background: ${color["surface.primarySubtle"]}; }
.blanco-custom-colour { display: grid; gap: ${String(size.space["2"])}px; }
.blanco-custom-colour label { display: grid; }
@media (pointer: coarse), (max-width: 1023px) {
  .blanco-color-grid button, .blanco-color-options button, .blanco-custom-colour button, .blanco-custom-colour input {
    min-width: ${String(size["target.min"])}px; min-height: ${String(size["target.min"])}px;
  }
}
`;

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
  buttons[(index + step + buttons.length) % buttons.length]?.focus();
}

function navigateOptions(event: KeyboardEvent<HTMLDivElement>): void {
  navigateGrid(event, 1);
}

export function CustomColorForm({
  initial,
  apply,
  close,
}: {
  readonly initial: PickerValue;
  readonly apply: (value: string) => void;
  readonly close: () => void;
}): ReactNode {
  const [draft, setDraft] = useState(validHex(initial) ? initial : "#");
  const [error, setError] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  return (
    <form
      className="blanco-custom-colour"
      onSubmit={(event) => {
        event.preventDefault();
        const value = draft.trim().toLowerCase();
        if (!validHex(value)) {
          setError(true);
          input.current?.focus();
          return;
        }
        apply(value);
        rememberColor(value);
        close();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          event.preventDefault();
          close();
        }
      }}
    >
      <style>{pickerCss}</style>
      <label>
        Colour sample
        <input
          type="color"
          value={validHex(draft) ? draft : "#000000"}
          onChange={(event) => {
            setDraft(event.currentTarget.value);
            setError(false);
          }}
        />
      </label>
      <label>
        Hex colour
        <input
          ref={input}
          value={draft}
          aria-invalid={error}
          onChange={(event) => {
            setDraft(event.currentTarget.value);
            setError(false);
          }}
        />
      </label>
      {error && <p role="alert">Enter a six-digit hex colour such as #a1b2c3.</p>}
      <div className="blanco-color-options">
        <button type="submit">Apply colour</button>
        <button type="button" onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  );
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
  openCustom,
}: {
  readonly kind: "sticky" | "shape" | "stroke";
  readonly current: PickerValue;
  readonly pattern?: PickerValue;
  readonly opacity?: PickerValue;
  readonly apply: (field: FillProperty, value: JsonValue) => void;
  readonly supportsPattern?: boolean;
  readonly supportsCustom?: boolean;
  readonly disabled?: boolean;
  readonly menu?: boolean;
  readonly openCustom?: () => void;
}): ReactNode {
  const [editing, setEditing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const palette =
    kind === "sticky" ? stickyPalette : kind === "stroke" ? strokePalette : shapePalette;
  const recents = supportsCustom ? recentColors() : [];
  const selected =
    palette.find(({ value }) => value === current)?.name ??
    (current === undefined
      ? "Mixed"
      : current === null
        ? "None"
        : typeof current === "string"
          ? colorChoice(current).name
          : "Mixed");
  const colourField = kind === "sticky" ? "color" : kind === "stroke" ? "stroke" : "fill";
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
        <span aria-hidden="true" className="blanco-color-circle" style={{ background: sample }}>
          {active && (
            <span style={{ background: color["surface.panel"], borderRadius: "50%" }}>
              <Icon icon={Check} />
            </span>
          )}
        </span>
      </button>,
      choose,
    );
  };

  const custom = () => {
    if (openCustom) openCustom();
    else setEditing(true);
  };
  const close = () => {
    setEditing(false);
    trigger.current?.focus();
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
      aria-label={menu ? undefined : `${colourField} colour`}
    >
      <style>{pickerCss}</style>
      <div className="blanco-color-current">
        <div className="blanco-color-grid" onKeyDown={navigateGrid}>
          {palette.map(swatch)}
        </div>
        {kind === "stroke" && typeof current === "string" && (
          <span
            aria-hidden="true"
            className="blanco-color-circle"
            style={{ background: colorChoice(current).sample }}
          />
        )}
        <p className={current === undefined ? "blanco-selection-mixed" : undefined}>{selected}</p>
      </div>
      {recents.length > 0 && (
        <div>
          <p>Recent colours</p>
          <div className="blanco-color-grid" onKeyDown={navigateGrid}>
            {recents.map((value) => swatch({ name: value, value, sample: value }))}
          </div>
        </div>
      )}
      {supportsCustom &&
        action(
          "custom",
          <Button
            ref={trigger}
            type="button"
            disabled={disabled}
            onClick={menu ? undefined : custom}
          >
            Custom
          </Button>,
          custom,
        )}
      {editing && (
        <CustomColorForm
          initial={current}
          apply={(value) => {
            apply(colourField, value);
          }}
          close={close}
        />
      )}
      {supportsPattern && (
        <>
          <p>Pattern{pattern === undefined ? " · Mixed" : ""}</p>
          <div
            className="blanco-color-options"
            role="group"
            aria-label="Pattern"
            onKeyDown={navigateOptions}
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
            onKeyDown={navigateOptions}
          >
            {[25, 50, 75, 100].map((value) =>
              option("fillOpacity", value, `${String(value)}%`, opacity === value),
            )}
          </div>
        </>
      )}
    </div>
  );
}
