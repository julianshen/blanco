import { useCallback, useSyncExternalStore, type ReactNode } from "react";
import { color, size } from "@blanco/theme";
import { ColorPicker } from "./color-picker";
import { PEN_WIDTHS, type PenPreferences } from "./pen-options";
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
          variant="ghost"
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

export function PenPanel({ preferences }: { readonly preferences: PenPreferences }): ReactNode {
  const style = useSyncExternalStore(
    useCallback((listener) => preferences.subscribe(listener), [preferences]),
    preferences.read,
  );
  return (
    <div
      className="blanco-pen-panel"
      role="region"
      aria-label="Pen options"
      style={{
        background: color["surface.panel"],
        borderColor: color["border.subtle"],
      }}
    >
      <PenWidthControl value={style.width} onChange={preferences.setWidth} />
      <ColorPicker
        kind="pen"
        current={style.stroke}
        supportsCustom={false}
        apply={(_field, choice) => {
          if (typeof choice === "string") preferences.setStroke(choice);
        }}
      />
    </div>
  );
}
