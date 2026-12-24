import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { color } from "@blanco/theme";
import { Button } from "./button";

interface HSV {
  hue: number;
  saturation: number;
  value: number;
}

export function isHex(value: unknown): value is string {
  return typeof value === "string" && value.length === 7 && /^#[0-9a-f]{6}$/u.test(value);
}

function fromHex(value: string, lastHue = 0): HSV {
  const channel = (start: number) => Number.parseInt(value.slice(start, start + 2), 16) / 255;
  const r = channel(1),
    g = channel(3),
    b = channel(5);
  const high = Math.max(r, g, b),
    delta = high - Math.min(r, g, b);
  if (!delta) return { hue: lastHue, saturation: 0, value: high };
  const sector =
    high === r ? (g - b) / delta : high === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return { hue: (sector * 60 + 360) % 360, saturation: delta / high, value: high };
}

function toHex({ hue, saturation, value }: HSV): string {
  const byte = (offset: number) => {
    const k = (offset + hue / 60) % 6;
    const channel = value * (1 - saturation * Math.max(0, Math.min(k, 4 - k, 1)));
    return Math.round(channel * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${byte(5)}${byte(3)}${byte(1)}`;
}

// The plane samples the same HSV model as its pointer and keyboard controls.
const spectrum = Array.from({ length: 7 }, (_, sector) =>
  toHex({ hue: sector * 60, saturation: 1, value: 1 }),
).join(", ");
const planeBackground = `linear-gradient(to top, ${color["surface.panel"]}, transparent), linear-gradient(to right, ${spectrum})`;

function clamp(value: number) {
  return Math.min(1, Math.max(0, value));
}

export function ColourField({
  initial,
  apply,
  close,
  menu,
}: {
  readonly initial: string;
  readonly apply: (value: string) => void;
  readonly close: () => void;
  readonly menu: boolean;
}): ReactNode {
  const [draft, setDraft] = useState(initial);
  const [sample, setSample] = useState(() => fromHex(initial));
  const [error, setError] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  const pick = (hue: number, saturation: number) => {
    const next = {
      hue: (hue + 360) % 360,
      saturation: clamp(saturation),
      value: sample.value || 1,
    };
    setSample(next);
    setDraft(toHex(next));
    setError(false);
  };
  const point = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    pick(
      clamp((event.clientX - box.left) / box.width) * 359,
      1 - (event.clientY - box.top) / box.height,
    );
  };
  const arrows = (event: KeyboardEvent<HTMLDivElement>) => {
    switch (event.key) {
      case "ArrowLeft":
        pick(sample.hue - 1, sample.saturation);
        break;
      case "ArrowRight":
        pick(sample.hue + 1, sample.saturation);
        break;
      case "ArrowUp":
        pick(sample.hue, sample.saturation + 0.01);
        break;
      case "ArrowDown":
        pick(sample.hue, sample.saturation - 0.01);
        break;
      default:
        return;
    }
    event.preventDefault();
  };
  return (
    <form
      className="blanco-custom-colour"
      role={menu ? "dialog" : undefined}
      aria-label="Custom colour"
      data-blanco-pending-text={draft !== initial}
      onSubmit={(event) => {
        event.preventDefault();
        const value = draft.trim().toLowerCase();
        if (!isHex(value)) {
          setError(true);
          input.current?.focus();
          return;
        }
        apply(value);
        close();
      }}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape") {
          event.preventDefault();
          close();
        }
      }}
    >
      <p>Custom colour</p>
      <div
        className="blanco-colour-plane"
        style={{ backgroundImage: planeBackground }}
        role="slider"
        tabIndex={0}
        aria-label="Hue and saturation"
        aria-valuemin={0}
        aria-valuemax={359}
        aria-valuenow={Math.round(sample.hue)}
        aria-valuetext={`${String(Math.round(sample.hue))} degrees hue, ${String(Math.round(sample.saturation * 100))} percent saturation. Left and right change hue, up and down change saturation.`}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.currentTarget.focus();
          event.currentTarget.setPointerCapture(event.pointerId);
          point(event);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) point(event);
        }}
        onKeyDown={arrows}
      >
        <span className="blanco-colour-shade" style={{ opacity: 1 - sample.value }} />
        <span
          className="blanco-colour-marker"
          style={{
            left: `${String((sample.hue / 360) * 100)}%`,
            top: `${String((1 - sample.saturation) * 100)}%`,
            backgroundColor: toHex(sample),
          }}
        />
      </div>
      <label>
        Hex colour
        <input
          ref={input}
          value={draft}
          spellCheck={false}
          autoCapitalize="none"
          aria-invalid={error}
          onChange={(event) => {
            const text = event.currentTarget.value;
            setDraft(text);
            setError(false);
            const value = text.trim().toLowerCase();
            if (isHex(value)) setSample(fromHex(value, sample.hue));
          }}
        />
      </label>
      {error && (
        <p role="alert" style={{ color: color["text.danger"] }}>
          Enter a six-digit hex colour such as #a1b2c3.
        </p>
      )}
      <div className="blanco-colour-actions">
        <Button type="submit" variant="primary" aria-label="Apply colour">
          Apply
        </Button>
        <Button onClick={close}>Cancel</Button>
      </div>
    </form>
  );
}
