import { useState, type ReactNode, type RefObject } from "react";
import {
  connectorDefaults,
  connectorStyles,
  type SceneEdge,
  type ConnectorStyleField,
} from "@blanco/model";
import { color, size } from "@blanco/theme";
import { Button } from "./ui/button";
import { Select } from "./ui/fields";
import { Dialog, DialogTitle } from "./ui/dialog";
import type { Area } from "./floating-placement";
import { Menu, MenuItem } from "./ui/menu";

import { useBoardContext } from "./board-provider";
import { applyConnectorStyle, commonConnectorValue } from "./connector-style";

type Stroke = (typeof connectorStyles.stroke)[number];
const strokeNames: Record<Stroke, string> = {
  "border.strong": "Outline grey",
  "text.primary": "Ink",
  "action.primary": "Purple",
  "status.success": "Teal",
  "status.danger": "Red",
  "status.warning": "Amber",
  "presence.3": "Rust",
  "presence.4": "Blue",
  "presence.5": "Plum",
  "presence.6": "Olive",
};

function strokeToken(value: string): Stroke {
  return connectorStyles.stroke.find((token) => token === value) ?? connectorDefaults.stroke;
}

const fields = [
  ["stroke", "Colour"],
  ["strokeWidth", "Width"],
  ["dash", "Dash"],
  ["startArrow", "Start arrow"],
  ["endArrow", "End arrow"],
] as const;
function name(field: ConnectorStyleField, value: string | undefined): string {
  if (value === undefined) return "Mixed";
  if (field === "stroke") return strokeNames[strokeToken(value)];
  return value.charAt(0).toUpperCase() + value.slice(1);
}
function Swatch({ value }: { readonly value: string }): ReactNode {
  return (
    <span
      aria-hidden
      style={{
        display: "inline-block",
        width: size.space["3"],
        height: size.space["3"],
        borderRadius: size.radius.pill,
        background: color[strokeToken(value)],
        border: `${String(size["selection.outlineMember"])}px solid ${color["border.strong"]}`,
      }}
    />
  );
}
export function ConnectorStyleControls({
  edges,
  phoneRoot,
  selectionBounds = [],
}: {
  readonly edges: readonly SceneEdge[];
  readonly selectionBounds?: readonly Area[];
  readonly phoneRoot?: RefObject<HTMLElement | null>;
}): ReactNode {
  const { editor, onProblem } = useBoardContext();
  const [open, setOpen] = useState(false);
  if (phoneRoot)
    return (
      <Dialog
        container={phoneRoot}
        open={open}
        onOpenChange={setOpen}
        trigger={<Button>Line style</Button>}
      >
        <section
          className="blanco-phone-sheet blanco-line-style-sheet"
          data-height="full"
          style={{
            display: "grid",
            gap: size.space["2"],
            padding: size.space["3"],
            overflow: "auto",
          }}
        >
          <DialogTitle>
            <h2>Line style</h2>
          </DialogTitle>
          {fields.map(([field, label]) => {
            const value = commonConnectorValue(edges, field);
            return (
              <label key={field} style={{ display: "grid", gap: size.space["1"] }}>
                {label}
                <Select
                  aria-label={label}
                  value={value ?? ""}
                  onChange={(event) => {
                    applyConnectorStyle(editor, edges, field, event.target.value, onProblem);
                  }}
                >
                  {value === undefined && (
                    <option disabled value="">
                      Mixed
                    </option>
                  )}
                  {connectorStyles[field].map((choice) => (
                    <option key={choice} value={choice}>
                      {name(field, choice)}
                    </option>
                  ))}
                </Select>
              </label>
            );
          })}
          <Button
            onClick={() => {
              setOpen(false);
            }}
          >
            Done
          </Button>
        </section>
      </Dialog>
    );
  return fields.map(([field, label]) => {
    const value = commonConnectorValue(edges, field),
      current = name(field, value);
    return (
      <Menu
        key={field}
        label={label}
        placement="header"
        selectionBounds={selectionBounds}
        onCloseAutoFocus={(event) => {
          const doc = event.target instanceof HTMLElement ? event.target.ownerDocument : undefined;
          if (doc?.activeElement && doc.activeElement !== doc.body) event.preventDefault();
        }}
        trigger={
          <Button
            variant="ghost"
            aria-label={label + ": " + current}
            title={label + ": " + current}
            className="blanco-line-style"
          >
            {field === "stroke" && value && <Swatch value={value} />} {label}
            <small>{current}</small>
          </Button>
        }
      >
        {connectorStyles[field].map((choice) => (
          <MenuItem
            key={choice}
            onSelect={() => {
              applyConnectorStyle(editor, edges, field, choice, onProblem);
            }}
          >
            <Button variant="ghost" aria-label={name(field, choice)}>
              {field === "stroke" && <Swatch value={choice} />} {name(field, choice)}
              {value === choice && <span aria-hidden> ✓</span>}
            </Button>
          </MenuItem>
        ))}
      </Menu>
    );
  });
}
