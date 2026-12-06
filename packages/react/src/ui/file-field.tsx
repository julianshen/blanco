import { size } from "@blanco/theme";
import type { ReactNode } from "react";

export function FileField({
  label,
  accept,
  disabled,
  pick,
}: {
  readonly label: string;
  readonly accept: string;
  readonly disabled: boolean;
  readonly pick: (file: File) => void;
}): ReactNode {
  return (
    <label>
      {label}{" "}
      <input
        type="file"
        accept={accept}
        aria-label={label}
        disabled={disabled}
        style={{ font: "inherit", minHeight: size["target.min"] }}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) pick(file);
        }}
      />
    </label>
  );
}
