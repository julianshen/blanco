import * as Primitive from "@radix-ui/react-popover";
import type { ReactElement, ReactNode, RefObject } from "react";

/** For a board-relative panel whose host layout already supplies its insets. */
export function Popover({
  container,
  children,
  onOpenAutoFocus,
  onCloseAutoFocus,
}: {
  readonly container: RefObject<HTMLElement | null>;
  readonly children: ReactElement;
  readonly onOpenAutoFocus: (event: Event) => void;
  readonly onCloseAutoFocus: (event: Event) => void;
}): ReactNode {
  if (!container.current) return null;
  return (
    <Primitive.Root open modal={false}>
      <Primitive.Portal container={container.current}>
        <Primitive.Content
          asChild
          className="blanco-ui-dialog blanco-ui-positioned-popover"
          onOpenAutoFocus={onOpenAutoFocus}
          onCloseAutoFocus={onCloseAutoFocus}
          onEscapeKeyDown={(event) => {
            // Board-local panels own Escape within their content, even with another board open.
            event.preventDefault();
          }}
          onInteractOutside={(event) => {
            event.preventDefault();
          }}
        >
          {children}
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}
