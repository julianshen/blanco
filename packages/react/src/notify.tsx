import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { CommandOutcome, Editor } from "@blanco/editor";
import { color, shadow, size, type as typography } from "@blanco/theme";
import { Button } from "./ui/button";

/** [draft] A completed action's confirmation. Undo is offered only when history can still reverse it. */
export interface Notice {
  readonly message: string;
  readonly undo?: (() => boolean) | undefined;
  readonly valid?: (() => boolean) | undefined;
  readonly subscribe?: ((onChange: () => void) => () => void) | undefined;
}

export type Notify = (
  message: string,
  options?: Pick<Notice, "undo" | "valid" | "subscribe">,
) => void;

interface StoredNotice extends Notice {
  readonly id: number;
}

const NotificationContext = createContext<Notify | null>(null);

const ignore: Notify = () => undefined;
const DISMISS_AFTER_MS = 5_000;

const notificationCss = `
.blanco-notification {
  position: absolute;
  z-index: 5;
  display: flex;
  align-items: center;
  gap: ${String(size.space["2"])}px;
  max-inline-size: min(28rem, calc(100% - 2 * ${String(size.space["3"])}px));
  padding: ${String(size.space["1"])}px ${String(size.space["2"])}px;
  border: 1px solid ${color["border.subtle"]};
  border-radius: ${String(size.radius.lg)}px;
  background: ${color["surface.panel"]};
  box-shadow: ${shadow.float};
  color: ${color["text.primary"]};
  font-size: ${String(typography.body.size)}px;
  line-height: ${String(typography.body.lineHeight)};
  inset-block-end: calc(var(--blanco-shell-inset) + var(--blanco-ui-target) + 2 * var(--blanco-shell-gap));
  inset-inline-start: 50%;
  transform: translateX(-50%);
}
.blanco-notification [role="status"] {
  min-inline-size: 0;
  overflow-wrap: anywhere;
}
.blanco-notification .blanco-ui-button {
  flex: none;
  min-block-size: ${String(size["target.desktop"])}px;
}
[data-blanco-phone] .blanco-notification {
  inset-block-end: calc(var(--phone-bar-height) + var(--phone-space));
  inset-inline: max(var(--phone-space), env(safe-area-inset-left, 0px))
    max(var(--phone-space), env(safe-area-inset-right, 0px));
  max-inline-size: none;
  transform: none;
}
[data-blanco-phone] .blanco-notification .blanco-ui-button {
  min-block-size: ${String(size["target.min"])}px;
  min-inline-size: ${String(size["target.min"])}px;
}
[data-blanco-phone] .blanco-root:has(.blanco-phone-sheet) .blanco-notification {
  inset-block-start: calc(${String(size["header.height"])}px + env(safe-area-inset-top, 0px) + ${String(size.space["2"])}px);
  inset-block-end: auto;
}
`;

/** [draft] One polite live region and one dismissible notice per board. [R-28 G-12, guide p5] */
export function Notifications({
  children,
  onNotifyReady,
}: {
  readonly children: ReactNode;
  readonly onNotifyReady?: ((notify: Notify) => void) | undefined;
}): ReactNode {
  const [notice, setNotice] = useState<StoredNotice | null>(null);
  const sequence = useRef(0);
  const notify = useCallback<Notify>((message, options) => {
    sequence.current += 1;
    setNotice({
      id: sequence.current,
      message,
      ...(options?.undo ? { undo: options.undo } : {}),
      ...(options?.valid ? { valid: options.valid } : {}),
      ...(options?.subscribe ? { subscribe: options.subscribe } : {}),
    });
  }, []);
  useEffect(() => {
    onNotifyReady?.(notify);
  }, [notify, onNotifyReady]);
  useEffect(() => {
    if (!notice) return;
    const current = notice.id;
    const timer = setTimeout(() => {
      setNotice((value) => (value?.id === current ? null : value));
    }, DISMISS_AFTER_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [notice]);
  useEffect(() => {
    if (!notice?.subscribe || !notice.valid) return;
    const current = notice.id;
    const isValid = notice.valid;
    return notice.subscribe(() => {
      if (!isValid()) {
        setNotice((value) => (value?.id === current ? null : value));
      }
    });
  }, [notice]);
  useEffect(() => {
    if (!notice) return;
    const dismiss = (event: globalThis.KeyboardEvent): void => {
      if (event.defaultPrevented || event.isComposing || event.key !== "Escape") return;
      setNotice(null);
    };
    globalThis.addEventListener("keydown", dismiss);
    return () => {
      globalThis.removeEventListener("keydown", dismiss);
    };
  }, [notice]);
  const dismiss = useCallback(() => {
    setNotice(null);
  }, []);
  return (
    <NotificationContext.Provider value={notify}>
      {children}
      {notice && <NotificationView notice={notice} dismiss={dismiss} />}
    </NotificationContext.Provider>
  );
}

function NotificationView({
  notice,
  dismiss,
}: {
  readonly notice: StoredNotice;
  readonly dismiss: () => void;
}): ReactNode {
  return (
    <div className="blanco-notification" data-blanco-notification="">
      <style>{notificationCss}</style>
      <span key={notice.id} role="status" aria-live="polite" aria-atomic="true">
        {notice.message}
      </span>
      {notice.undo && (
        <Button
          variant="ghost"
          onClick={() => {
            notice.undo?.();
            dismiss();
          }}
        >
          Undo
        </Button>
      )}
    </div>
  );
}

/** Returns the nearest board's notifier, or a no-op outside a board. [draft] */
export function useNotify(): Notify {
  return useContext(NotificationContext) ?? ignore;
}

/**
 * Waits for the transaction to be confirmed before showing the notice, so a save failure never
 * appears as a transient success. Undo is offered only while history still targets that txn.
 * [R-28 G-12, hard rule 8, K-09]
 */
export async function notifyAfterCommand(
  editor: Editor,
  notify: Notify,
  outcome: CommandOutcome,
  message: string,
): Promise<void> {
  const receipt = outcome.receipt;
  if (!receipt) return;
  const settled = await receipt.settled;
  if (!settled.ok) return;
  const txnId = receipt.txnId;
  const history = editor.session.history;
  const undo =
    history?.undoTarget() === txnId
      ? () => {
          if (editor.session.history?.undoTarget() !== txnId) return false;
          return editor.execute("core.history.undo", {}, "menu").ok;
        }
      : undefined;
  notify(
    message,
    undo
      ? {
          undo,
          valid: () => editor.session.history?.undoTarget() === txnId,
          subscribe: (onChange) => history?.subscribe(onChange) ?? (() => undefined),
        }
      : {},
  );
}
