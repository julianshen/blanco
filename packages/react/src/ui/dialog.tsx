import { color } from "@blanco/theme";
import * as Primitive from "@radix-ui/react-dialog";
import { useState, type ReactElement, type ReactNode, type RefObject } from "react";

export interface DialogProps {
  readonly container: RefObject<HTMLElement | null>;
  readonly trigger?: ReactElement;
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly modal?: boolean;
  readonly scrim?: boolean;
  readonly outsideDismiss?: boolean;
  readonly onEscapeKeyDown?: (event: KeyboardEvent) => void;
  readonly onOpenAutoFocus?: (event: Event) => void;
  readonly onCloseAutoFocus?: (event: Event) => void;
  readonly children: ReactElement;
}

export function Dialog({
  container,
  trigger,
  open,
  onOpenChange,
  modal = true,
  outsideDismiss = false,
  scrim = false,
  onEscapeKeyDown,
  onOpenAutoFocus,
  onCloseAutoFocus,
  children,
}: DialogProps): ReactNode {
  const [internalOpen, setInternalOpen] = useState(false);
  return (
    <Primitive.Root
      open={open ?? internalOpen}
      onOpenChange={onOpenChange ?? setInternalOpen}
      modal={modal}
    >
      {trigger && <Primitive.Trigger asChild>{trigger}</Primitive.Trigger>}
      {container.current && (
        <Primitive.Portal container={container.current}>
          {scrim && (
            <Primitive.Overlay
              style={{
                position: "absolute",
                inset: 0,
                zIndex: 14,
                background: color.scrim,
                opacity: 0.32,
              }}
            />
          )}
          <Primitive.Content
            asChild
            aria-modal={modal || undefined}
            aria-describedby={undefined}
            className="blanco-ui-dialog"
            onOpenAutoFocus={onOpenAutoFocus}
            onCloseAutoFocus={onCloseAutoFocus}
            onEscapeKeyDown={onEscapeKeyDown}
            onInteractOutside={(event) => {
              if (!outsideDismiss) event.preventDefault();
            }}
          >
            {children}
          </Primitive.Content>
        </Primitive.Portal>
      )}
    </Primitive.Root>
  );
}

export function DialogTitle({ children }: { readonly children: ReactElement }): ReactNode {
  return <Primitive.Title asChild>{children}</Primitive.Title>;
}
