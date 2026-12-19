import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { color, size } from "@blanco/theme";
import { ChevronDown } from "lucide-react";
import { ColorPicker, colorChoice } from "./color-picker";
import { markerColours, PEN_WIDTHS, type PenPreferences, type PenStyle } from "./pen-options";
import { Button } from "./ui/button";

function widthName(width: number): string {
  return PEN_WIDTHS.find((entry) => entry.value === width)?.name ?? String(width);
}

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

function PenStyleChip({
  style,
  pressed,
  phone,
  label,
  onSelect,
}: {
  readonly style: PenStyle;
  readonly pressed: boolean;
  readonly phone: boolean;
  readonly label: string;
  readonly onSelect: () => void;
}): ReactNode {
  const colour = colorChoice(style.stroke);
  const title = `${widthName(style.width)} · ${colour.name}`;
  const visible = phone ? colour.name : title;
  return (
    <Button
      variant="ghost"
      className="blanco-pen-chip"
      aria-label={`${label}: ${visible}`}
      aria-pressed={pressed}
      title={title}
      style={{
        minWidth: phone ? size["target.min"] : size["target.desktop"],
        minHeight: phone ? size["target.min"] : size["target.desktop"],
      }}
      onClick={onSelect}
    >
      <span
        className="blanco-pen-chip-sample"
        aria-hidden="true"
        style={{
          width: size.space["4"],
          height: style.width,
          background: colour.sample,
          borderRadius: style.width,
        }}
      />
      <span className="blanco-pen-chip-label">{visible}</span>
    </Button>
  );
}

export function PenPresets({
  preferences,
  phone = false,
}: {
  readonly preferences: PenPreferences;
  readonly phone?: boolean;
}): ReactNode {
  const pressed = useSyncExternalStore(
    preferences.subscribe,
    useCallback(() => preferences.active(), [preferences]),
  );
  return (
    <div className="blanco-pen-chips" role="group" aria-label="Pen presets">
      <span className="blanco-pen-group-label" aria-hidden="true">
        Presets
      </span>
      {preferences.presets().map((style, i) => (
        <PenStyleChip
          key={i}
          style={style}
          pressed={pressed === i}
          phone={phone}
          label={"Preset " + String(i + 1)}
          onSelect={() => {
            preferences.select(i);
          }}
        />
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
    <div className="blanco-marker-row" role="group" aria-label="Highlighter colour">
      <span className="blanco-pen-group-label" aria-hidden="true">
        Highlighter
      </span>
      {markerColours.map(({ value: token, name }) => (
        <Button
          key={token}
          variant="ghost"
          className="blanco-pen-chip"
          aria-label={name}
          aria-pressed={token === style.stroke}
          style={{ minWidth: size["target.min"], minHeight: size["target.min"] }}
          onClick={() => {
            preferences.setMarker(token);
          }}
        >
          <span
            className="blanco-pen-chip-sample"
            aria-hidden="true"
            style={{
              width: size.space["4"],
              height: size.space["4"],
              background: color[token],
              borderRadius: size.radius.sm,
            }}
          />
          <span className="blanco-pen-chip-label">{name}</span>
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
  const panelId = useId();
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
  const colour = colorChoice(style.stroke);
  return (
    <div
      className="blanco-pen-row"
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
        className="blanco-pen-style"
        aria-label="Pen style"
        aria-haspopup="dialog"
        aria-expanded={expanded}
        aria-controls={expanded ? panelId : undefined}
        title={`${widthName(style.width)} · ${colour.name}`}
        onClick={() => {
          setExpanded(!expanded);
        }}
      >
        <span
          aria-hidden="true"
          className="blanco-pen-style-swatch"
          style={{ background: colour.sample }}
        />
        <span>Style</span>
        <ChevronDown aria-hidden="true" size={size.space["3"]} strokeWidth={size["icon.stroke"]} />
      </Button>
      {expanded && (
        <div id={panelId} className="blanco-pen-panel" role="dialog" aria-label="Pen style options">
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
