import * as Primitive from "@radix-ui/react-tooltip";
import { motion, size } from "@blanco/theme";
import { useState, type ReactElement, type ReactNode } from "react";

export function TooltipProvider({ children }: { readonly children: ReactNode }): ReactNode {
  return <Primitive.Provider delayDuration={motion.fast}>{children}</Primitive.Provider>;
}

export function Tooltip({
  children,
  label,
  accessibleLabel,
  shortcut,
}: {
  readonly children: ReactElement;
  readonly label: string;
  readonly shortcut?: string | undefined;
  readonly accessibleLabel?: string;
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
            aria-label={accessibleLabel}
            side={
              anchor?.closest(".blanco-header")
                ? "bottom"
                : anchor?.closest(".blanco-dock, .blanco-history-tools, .blanco-zoom-tools")
                  ? "top"
                  : "right"
            }
            sideOffset={size.space["2"]}
          >
            {shortcut && label.includes(shortcut) ? (
              <>
                {label.slice(0, label.lastIndexOf(shortcut))}
                <kbd>{shortcut}</kbd>
                {label.slice(label.lastIndexOf(shortcut) + shortcut.length)}
              </>
            ) : (
              label
            )}
          </Primitive.Content>
        </Primitive.Portal>
      )}
    </Primitive.Root>
  );
}
