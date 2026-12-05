import * as Primitive from "@radix-ui/react-dropdown-menu";
import { size } from "@blanco/theme";
import { useState, type ReactElement, type ReactNode } from "react";

export function Menu({
  trigger,
  label,
  children,
  buttonGroup = false,
  placement = "rail",
  within = "[data-blanco-board]",
  onOpenChange,
  onCloseAutoFocus,
}: {
  readonly trigger: ReactElement;
  readonly label: string;
  readonly children: ReactNode;
  readonly buttonGroup?: boolean;
  readonly placement?: "rail" | "header" | "dock";
  readonly within?: string;
  readonly onOpenChange?: (open: boolean) => void;
  readonly onCloseAutoFocus?: (event: Event) => void;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const changeOpen = (value: boolean) => {
    setOpen(value);
    onOpenChange?.(value);
  };
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const container = anchor?.closest(within);
  return (
    <Primitive.Root open={open} onOpenChange={changeOpen} modal={false}>
      <Primitive.Trigger
        asChild
        ref={setAnchor}
        aria-haspopup={buttonGroup ? undefined : "menu"}
        onPointerDown={(event) => {
          // Native clicks cover touch, mouse and assistive-technology activation.
          event.preventDefault();
        }}
        onClick={() => {
          changeOpen(!open);
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          changeOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowRight") {
            event.preventDefault();
            changeOpen(true);
          }
        }}
      >
        {trigger}
      </Primitive.Trigger>
      {container && (
        <Primitive.Portal container={container}>
          <Primitive.Content
            className="blanco-ui-menu"
            side={placement === "header" ? "bottom" : placement === "dock" ? "top" : "right"}
            align={placement === "header" ? "end" : placement === "dock" ? "center" : "start"}
            sideOffset={size.space["2"]}
            role={buttonGroup ? "group" : "menu"}
            aria-label={label}
            aria-labelledby={undefined}
            onCloseAutoFocus={(event) => {
              onCloseAutoFocus?.(event);
              if (event.defaultPrevented || placement !== "header" || !anchor) return;
              const { activeElement, body } = anchor.ownerDocument;
              if (activeElement !== body && activeElement !== anchor) event.preventDefault();
            }}
            loop
          >
            {children}
          </Primitive.Content>
        </Primitive.Portal>
      )}
    </Primitive.Root>
  );
}

export function MenuItem({
  children,
  button = false,
  disabled = false,
  onSelect,
}: {
  readonly children: ReactElement;
  readonly button?: boolean;
  readonly disabled?: boolean;
  readonly onSelect: () => void;
}): ReactNode {
  return (
    <Primitive.Item
      asChild
      role={button ? "button" : "menuitem"}
      disabled={disabled}
      onSelect={onSelect}
    >
      {children}
    </Primitive.Item>
  );
}
