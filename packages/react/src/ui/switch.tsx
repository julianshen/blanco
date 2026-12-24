import * as Primitive from "@radix-ui/react-switch";
import { color, size } from "@blanco/theme";
import { useId, type ReactNode } from "react";

export function Switch({
  label,
  checked,
  onCheckedChange,
}: {
  readonly label: string;
  readonly checked: boolean;
  readonly onCheckedChange: (checked: boolean) => void;
}): ReactNode {
  const id = useId();
  return (
    <label
      htmlFor={id}
      style={{
        display: "flex",
        alignItems: "center",
        gap: size.space["2"],
        minHeight: "var(--blanco-ui-target)",
      }}
    >
      <Primitive.Root
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        style={{
          display: "grid",
          placeItems: "center",
          minWidth: "var(--blanco-ui-target)",
          minHeight: "var(--blanco-ui-target)",
          background: "transparent",
          padding: 0,
          border: 0,
        }}
      >
        <span
          aria-hidden="true"
          style={{
            display: "flex",
            justifyContent: checked ? "end" : "start",
            boxSizing: "border-box",
            width: size["target.chip"],
            padding: size.space["1"],
            borderRadius: size.radius.pill,
            background: checked ? color["action.primary"] : color["border.control"],
          }}
        >
          <Primitive.Thumb
            style={{
              background: color["surface.panel"],
              width: size.space["4"],
              height: size.space["4"],
              borderRadius: "50%",
            }}
          />
        </span>
      </Primitive.Root>
      {label}
    </label>
  );
}
