import type { Result } from "@blanco/model";
import { Button, FileField } from "@blanco/react";
import type { Session } from "@blanco/session";
import { color } from "@blanco/theme";
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { ExportDialog, type ExportPreferences } from "./export-dialog";
export { canExportBoardPicture } from "./export-dialog";

export function BoardFiles({
  preferences,
  importFile,
  source,
  title,
  desktop,
}: {
  readonly importFile?: (file: File) => Promise<Result<void>>;
  readonly preferences: RefObject<ExportPreferences>;
  readonly source: Session;
  readonly title?: string;
  readonly desktop?: {
    readonly action: "picture" | "import" | "selection";
    readonly close: () => void;
    readonly restoreFocus: () => void;
  };
}): ReactNode {
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [board, setBoard] = useState<HTMLElement | null>(null);
  const marker = useCallback((node: HTMLElement | null) => {
    setBoard(node?.closest("[data-blanco-board]") ?? null);
  }, []);
  const opener = useRef<HTMLButtonElement>(null);
  const open = desktop ? desktop.action !== "import" : menu;
  const close = (): void => {
    if (desktop) {
      desktop.close();
      if (desktop.action === "import") desktop.restoreFocus();
    } else setMenu(false);
  };
  useEffect(() => {
    if (desktop?.action !== "import") return;
    const dismiss = (event: KeyboardEvent): void => {
      if (event.key !== "Escape" || event.isComposing || event.defaultPrevented) return;
      event.preventDefault();
      desktop.close();
      desktop.restoreFocus();
    };
    window.addEventListener("keydown", dismiss, true);
    return () => {
      window.removeEventListener("keydown", dismiss, true);
    };
  }, [desktop]);
  return (
    <section
      ref={marker}
      data-blanco-pending-text={busy || undefined}
      aria-label="Board files"
      data-blanco-export-open={open ? "" : undefined}
    >
      {!desktop && (
        <Button
          ref={opener}
          variant="ghost"
          aria-expanded={open}
          onClick={() => {
            setMenu(true);
          }}
        >
          Export
        </Button>
      )}
      {importFile && (!desktop || desktop.action === "import") && (
        <FileField
          label="Import .blanco"
          accept=".blanco"
          disabled={busy}
          pick={(file) => {
            setBusy(true);
            setNotice("");
            void importFile(file)
              .then((result) => {
                if (!result.ok) setNotice(result.problem.message);
              })
              .catch((error: unknown) => {
                setNotice(error instanceof Error ? error.message : "The file operation failed");
              })
              .finally(() => {
                setBusy(false);
              });
          }}
        />
      )}
      {desktop?.action === "import" && <Button onClick={close}>Close board files</Button>}
      {notice && (
        <p role="alert" style={{ color: color["text.danger"] }}>
          {notice}
        </p>
      )}
      {open && board && (
        <ExportDialog
          initialSelection={desktop?.action === "selection"}
          preferences={preferences}
          source={source}
          title={title}
          container={{ current: board }}
          close={close}
          restoreFocus={
            desktop?.restoreFocus ??
            (() => {
              opener.current?.focus({ preventScroll: true });
            })
          }
        />
      )}
    </section>
  );
}
