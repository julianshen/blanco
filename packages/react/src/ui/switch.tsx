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
          background: checked ? color["action.primary"] : color["border.control"],
          padding: size.space["1"],
          border: 0,
          borderRadius: size.radius.pill,
          width: size["target.chip"],
          display: "flex",
          justifyContent: checked ? "end" : "start",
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
      </Primitive.Root>
      {label}
    </label>
  );
}
