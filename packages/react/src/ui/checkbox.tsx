import * as Primitive from "@radix-ui/react-checkbox";
import { Check } from "lucide-react";
import type { ReactElement } from "react";

export function Checkbox(props: {
  readonly checked: boolean;
  readonly disabled?: boolean;
  readonly onCheckedChange: (checked: boolean) => void;
}): ReactElement {
  return (
    <Primitive.Root
      checked={props.checked}
      disabled={props.disabled}
      onCheckedChange={(value) => {
        props.onCheckedChange(value === true);
      }}
      className="blanco-ui-checkbox"
    >
      <span data-check-mark="" aria-hidden="true">
        <Primitive.Indicator>
          <Check aria-hidden="true" width="100%" height="100%" />
        </Primitive.Indicator>
      </span>
    </Primitive.Root>
  );
}
