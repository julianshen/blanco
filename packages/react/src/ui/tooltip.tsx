import * as Primitive from "@radix-ui/react-tooltip";
import { motion, size } from "@blanco/theme";
import { useState, type ReactElement, type ReactNode } from "react";

export function TooltipProvider({ children }: { readonly children: ReactNode }): ReactNode {
  return <Primitive.Provider delayDuration={motion.fast}>{children}</Primitive.Provider>;
}

export function Tooltip({
  children,
  label,
}: {
  readonly children: ReactElement;
  readonly label: string;
}): ReactNode {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  // Keep tooltips in their board and in the toolbar's accessibility subtree.
  const container = anchor?.closest(".blanco-tool") ?? anchor?.closest("[data-blanco-board]");
  return (
    <Primitive.Root>
      <Primitive.Trigger asChild ref={setAnchor}>
        {children}
      </Primitive.Trigger>
      {container && (
        <Primitive.Portal container={container}>
          <Primitive.Content
            className="blanco-ui-tooltip"
            side={anchor?.closest("header.blanco-header") ? "bottom" : "right"}
            sideOffset={size.space["2"]}
          >
            {label}
          </Primitive.Content>
        </Primitive.Portal>
      )}
    </Primitive.Root>
  );
}
