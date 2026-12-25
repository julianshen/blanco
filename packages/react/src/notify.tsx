import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { CommandOutcome, Editor } from "@blanco/editor";
import { color, motion, shadow, size, type as typography } from "@blanco/theme";
import { boardElements } from "./board-dom";
import { observePlacement, freePlace, occupiedBounds } from "./floating-placement";
import { Button } from "./ui/button";

/** [draft] A completed action's confirmation. Undo is offered only when history can still reverse it. */
export interface Notice {
  readonly priority?: "polite" | "assertive";
  readonly message: string;
  readonly undo?: (() => boolean) | undefined;
  readonly valid?: (() => boolean) | undefined;
  readonly subscribe?: ((onChange: () => void) => () => void) | undefined;
}

export type Notify = (
  message: string,
  options?: Pick<Notice, "undo" | "valid" | "subscribe" | "priority">,
) => void;

interface StoredNotice extends Notice {
  readonly id: number;
}

const NotificationContext = createContext<Notify | null>(null);

const ignore: Notify = () => undefined;
const notificationCss = `
.blanco-notification-lane { position:absolute; z-index:5; display:grid; gap:${String(size.space["1"])}px; justify-items:center; width:max-content; max-width:calc(100% - ${String(2 * size.space["3"])}px); }
.blanco-notification-lane:has([data-blanco-assertive-notice]) { grid-template-columns:minmax(0,1fr); pointer-events:none; }
.blanco-notification-lane:has([data-blanco-assertive-notice]) > .blanco-notification:not(:has([data-blanco-assertive-notice])) { pointer-events:auto; }
.blanco-notification { box-sizing:border-box; display:flex; align-items:center; gap:${String(size.space["2"])}px; min-height:${String(size["target.desktop"])}px; width:max-content; max-width:100%; padding:0 ${String(size.space["3"])}px; border-radius:${String(size.radius.lg)}px; background:${color["surface.inverse"]}; color:${color["text.onInverse"]}; box-shadow:${shadow.float}; font-size:${String(typography.body.size)}px; }
.blanco-notification span { min-width:0; overflow-wrap:anywhere; }
[data-blanco-board] .blanco-notification .blanco-ui-button {min-height:${String(size["target.desktop"])}px; color:${color["text.linkOnInverse"]};}
[data-blanco-phone] .blanco-notification .blanco-ui-button {min-height:${String(size["target.min"])}px;}
`;

/** Board-local feedback, with independent expiry and undo validity for the two newest notices. */
export function Notifications({
  children,
  onNotifyReady,
  assertiveNotice,
}: {
  readonly children: ReactNode;
  readonly assertiveNotice?: string | null | undefined;
  readonly onNotifyReady?: ((notify: Notify) => void) | undefined;
}): ReactNode {
  const [notices, setNotices] = useState<readonly StoredNotice[]>([]);
  const sequence = useRef(0);
  const lane = useRef<HTMLDivElement>(null);
  const notify = useCallback<Notify>((message, options) => {
    const notice = { id: ++sequence.current, message, ...options };
    setNotices((previous) => [...previous.slice(-1), notice]);
  }, []);
  const dismiss = useCallback((id: number) => {
    setNotices((old) => old.filter((n) => n.id !== id));
  }, []);
  useEffect(() => {
    onNotifyReady?.(notify);
  }, [notify, onNotifyReady]);
  useEffect(() => {
    if (!notices.length) return;
    const close = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.key !== "Escape") return;
      const board = lane.current?.closest<HTMLElement>("[data-blanco-board]");
      if (
        board &&
        (board.querySelector('[role="menu"],[role="dialog"]') ||
          (event.target instanceof Element &&
            event.target.closest("[data-blanco-board]") !== board))
      )
        return;
      setNotices((old) => old.slice(0, -1));
    };
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("keydown", close);
    };
  }, [notices.length]);
  const hasReservedNotice = Boolean(assertiveNotice);
  useLayoutEffect(() => {
    const element = lane.current,
      board = element?.closest<HTMLElement>("[data-blanco-board]");
    if (!element || !board?.clientWidth) return;
    const stop = observePlacement(board, element, () => {
      const viewport = board.getBoundingClientRect(),
        width = element.offsetWidth,
        height = element.offsetHeight;
      const docks = boardElements(board, ".blanco-dock,.blanco-phone-bar,.blanco-phone-selection")
        .map((i) => i.getBoundingClientRect())
        .filter((r) => r.width && r.height);
      const open = !!board.querySelector(
        '.blanco-dock [aria-expanded="true"],.blanco-phone-sheet,.blanco-phone-menu,[data-blanco-phone-more][aria-expanded="true"]',
      );
      const toastGap = board.hasAttribute("data-blanco-phone") ? size.space["2"] : size.space["3"];
      board.style.setProperty("--phone-notice-clearance", String(height + toastGap) + "px");
      const target = {
        x: viewport.x + (viewport.width - width) / 2,
        y: open
          ? viewport.y + size["chrome.inset"] + size.space["3"]
          : Math.min(viewport.bottom, ...docks.map((r) => r.top)) - height - toastGap,
        width,
        height,
      };
      const result = freePlace(viewport, target, occupiedBounds(board, element));
      element.style.left = String((result?.x ?? target.x) - viewport.x) + "px";
      element.style.top = String((result?.y ?? target.y) - viewport.y) + "px";
    });
    return () => {
      stop();
      board.style.removeProperty("--phone-notice-clearance");
    };
  }, [notices.length, hasReservedNotice]);
  return (
    <NotificationContext.Provider value={notify}>
      {children}
      {(hasReservedNotice || notices.length > 0) && (
        <div ref={lane} className="blanco-notification-lane">
          <style>{notificationCss}</style>
          {hasReservedNotice && (
            <div className="blanco-notification" data-blanco-notification="">
              <span data-blanco-assertive-notice="" role="alert" aria-atomic="true">
                {assertiveNotice}
              </span>
            </div>
          )}
          {notices.map((notice) => (
            <NotificationView key={notice.id} notice={notice} dismiss={dismiss} />
          ))}
        </div>
      )}
    </NotificationContext.Provider>
  );
}

function NotificationView({
  notice,
  dismiss,
}: {
  readonly notice: StoredNotice;
  readonly dismiss: (id: number) => void;
}): ReactNode {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const timer = setTimeout(
      () => {
        dismiss(notice.id);
      },
      notice.undo ? motion.toastHoldAction : motion.toastHold,
    );
    return () => {
      clearTimeout(timer);
    };
  }, [dismiss, notice, paused]);
  useEffect(() => {
    if (!notice.subscribe || !notice.valid) return;
    const valid = notice.valid;
    return notice.subscribe(() => {
      if (!valid()) dismiss(notice.id);
    });
  }, [dismiss, notice]);
  return (
    <div
      className="blanco-notification"
      data-blanco-notification=""
      onMouseEnter={() => {
        setPaused(true);
      }}
      onMouseLeave={() => {
        setPaused(false);
      }}
    >
      <span
        key={notice.id}
        role={notice.priority === "assertive" ? "alert" : "status"}
        aria-live={notice.priority ?? "polite"}
        aria-atomic="true"
      >
        {notice.message}
      </span>
      {notice.undo && (
        <Button
          variant="ghost"
          onClick={() => {
            notice.undo?.();
            dismiss(notice.id);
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
