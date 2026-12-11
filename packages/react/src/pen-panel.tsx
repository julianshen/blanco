import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { color, size } from "@blanco/theme";
import { ColorPicker, colorChoice } from "./color-picker";
import { markerColours, PEN_WIDTHS, type PenPreferences } from "./pen-options";
import { Button } from "./ui/button";

export function PenWidthControl({
  value,
  disabled = false,
  onChange,
}: {
  readonly value: number;
  readonly disabled?: boolean;
  readonly onChange: (width: number) => void;
}): ReactNode {
  return (
    <div className="blanco-pen-widths" role="group" aria-label="Pen width">
      {PEN_WIDTHS.map((entry) => (
        <Button
          key={entry.name}
          variant={value === entry.value ? "primary" : "ghost"}
          aria-pressed={value === entry.value}
          disabled={disabled}
          onClick={() => {
            onChange(entry.value);
          }}
        >
          <span
            className="blanco-pen-width-preview"
            aria-hidden="true"
            style={{
              width: size.space["4"],
              height: entry.value,
              borderRadius: entry.value,
              background: "currentColor",
              display: "inline-block",
              flexShrink: 0,
            }}
          />
          <span>{entry.name}</span>
        </Button>
      ))}
    </div>
  );
}

export function PenPresets({
  preferences,
  phone = false,
}: {
  readonly preferences: PenPreferences;
  readonly phone?: boolean;
}): ReactNode {
  useSyncExternalStore(preferences.subscribe, preferences.read);
  return (
    <div role="group" aria-label="Pen presets" style={{ display: "flex" }}>
      {preferences.presets().map((style, i) => (
        <Button
          key={i}
          variant="ghost"
          aria-label={"Pen: preset " + String(i + 1)}
          aria-pressed={preferences.active() === i}
          title={
            (PEN_WIDTHS.find((w) => w.value === style.width)?.name ?? String(style.width)) +
            " · " +
            colorChoice(style.stroke).name
          }
          style={{
            minWidth: phone ? size["target.min"] : size["target.desktop"],
            minHeight: phone ? size["target.min"] : size["target.desktop"],
          }}
          onClick={() => {
            preferences.select(i);
          }}
        >
          <span
            aria-hidden="true"
            style={{
              display: "block",
              width: size.space["4"],
              height: style.width,
              background: colorChoice(style.stroke).sample,
              borderRadius: style.width,
            }}
          />
        </Button>
      ))}
    </div>
  );
}
export function MarkerOptions({
  preferences,
}: {
  readonly preferences: PenPreferences;
}): ReactNode {
  const style = useSyncExternalStore(preferences.subscribe, preferences.marker);
  return (
    <div role="group" aria-label="Highlighter colour" style={{ display: "flex" }}>
      {markerColours.map((token) => (
        <Button
          key={token}
          variant="ghost"
          aria-label={token.slice(7, 8).toUpperCase() + token.slice(8)}
          aria-pressed={token === style.stroke}
          style={{ minWidth: size["target.min"], minHeight: size["target.min"] }}
          onClick={() => {
            preferences.setMarker(token);
          }}
        >
          <span
            aria-hidden="true"
            style={{
              display: "block",
              width: size.space["4"],
              height: size.space["4"],
              background: color[token],
              borderRadius: size.radius.sm,
            }}
          />
        </Button>
      ))}
    </div>
  );
}
export function PenPanel({ preferences }: { readonly preferences: PenPreferences }): ReactNode {
  const style = useSyncExternalStore(
    useCallback((listener) => preferences.subscribe(listener), [preferences]),
    preferences.read,
  );
  const [expanded, setExpanded] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!expanded) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setExpanded(false);
    };
    document.addEventListener("pointerdown", outside, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
    };
  }, [expanded]);
  const close = () => {
    setExpanded(false);
    trigger.current?.focus();
  };
  const width = PEN_WIDTHS.find((entry) => entry.value === style.width);
  const colour = colorChoice(style.stroke);
  return (
    <div
      style={{ display: "flex", alignItems: "center" }}
      ref={root}
      role="region"
      aria-label="Pen options"
      onKeyDown={(event) => {
        if (expanded && event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
    >
      <PenPresets preferences={preferences} />
      <Button
        ref={trigger}
        variant="ghost"
        aria-label="Pen settings"
        aria-expanded={expanded}
        onClick={() => {
          setExpanded(!expanded);
        }}
      >
        <span
          aria-hidden="true"
          style={{
            width: size.space["4"],
            height: style.width,
            background: colour.sample,
            borderRadius: style.width,
          }}
        />
        {width?.name} · {colour.name}
      </Button>
      {expanded && (
        <div className="blanco-pen-panel">
          <PenWidthControl value={style.width} onChange={preferences.setWidth} />
          <ColorPicker
            kind="pen"
            current={style.stroke}
            supportsCustom={false}
            apply={(_field, choice) => {
              if (typeof choice === "string") {
                preferences.setStroke(choice);
                close();
              }
            }}
          />
        </div>
      )}
    </div>
  );
}
