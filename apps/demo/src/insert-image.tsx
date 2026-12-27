import type { Id } from "@blanco/model";
import { Button, Input, revealWorkspace, useEditor } from "@blanco/react";
import type { SharedClientSession } from "@blanco/shared-client";
import { color } from "@blanco/theme";
import {
  createRef,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";

interface UploadRow {
  readonly assetId: Id;
  readonly name: string;
  readonly problem?: string;
}

export function InsertImage({
  shared,
  children,
}: {
  readonly shared?: SharedClientSession;
  readonly children: (open: (() => void) | undefined) => ReactNode;
}): ReactNode {
  const editor = useEditor();
  const inputRef = useRef<HTMLInputElement>(null);
  const [notice, setError] = useState<string | { assetId: Id; message: string }>("");
  const error = typeof notice === "string" ? notice : notice.message;
  const [busy, setBusy] = useState(false);
  const [unreserved, setUnreserved] = useState<File>();
  const [uploads, setUploads] = useState<readonly UploadRow[]>([]);
  const waiting = useRef(new Map<Id, { name: string; inserted: boolean }>());
  const nextInsert = useRef(0);
  const [insertions, setInsertions] = useState<
    readonly (UploadRow & { key: number; marker: RefObject<HTMLDivElement | null> })[]
  >([]);
  const [offline, setOffline] = useState(shared?.status().kind === "offline");
  useEffect(
    () =>
      shared?.subscribeStatus((status) => {
        setOffline(status.kind === "offline");
      }),
    [shared],
  );
  const insert = useCallback(
    (assetId: Id, name: string) => {
      const row = { assetId, name, key: nextInsert.current++, marker: createRef<HTMLDivElement>() };
      const finish = (message?: string): void => {
        // Leave the receipt outcome on this exact row for the reload observer after removal.
        if (message === undefined && row.marker.current)
          row.marker.current.dataset["blancoInsertionConfirmed"] = "true";
        setInsertions((rows) =>
          message === undefined
            ? rows.filter((item) => item !== row)
            : rows.map((item) => (item === row ? { ...row, problem: message } : item)),
        );
      };
      setInsertions((rows) => [...rows, row]);
      const outcome = editor.execute("core.asset.insert", { assetId }, "toolbar");
      if (!outcome.ok) {
        finish(outcome.problem.message);
        return;
      }
      const image = editor.session
        .snapshot()
        .scene.nodes.find(
          (node) => node.type === "core.image" && outcome.value.affected.includes(node.id),
        );
      if (image) revealWorkspace(editor, inputRef.current, image.id);
      if (!outcome.value.receipt) {
        finish();
        return;
      }
      void outcome.value.receipt.settled
        .then((settled) => {
          finish(settled.ok ? undefined : settled.problem.message);
        })
        .catch(() => {
          finish("Could not insert image");
        });
    },
    [editor],
  );
  const updateUpload = useCallback(
    (id: Id) => {
      const upload = waiting.current.get(id);
      if (!upload || !shared) return;
      const { name } = upload;
      const status = shared.assets.status(id);
      const failure = status === "failed" ? shared.assets.problem(id) : undefined;
      if (failure && !failure.retryable) {
        waiting.current.delete(id);
        shared.assets.discardStaged?.(id);
        setError({ assetId: id, message: failure.message });
        setUploads((rows) => rows.filter((row) => row.assetId !== id));
        return;
      }
      const problem = status === "failed" ? (failure?.message ?? "Upload failed") : undefined;
      if (status === "ready") {
        upload.inserted = true;
        waiting.current.delete(id);
        insert(id, name);
      }
      setUploads((previous) => {
        const other = previous.filter(({ assetId }) => assetId !== id);
        return status === "ready"
          ? other
          : [...other, { assetId: id, name, ...(problem === undefined ? {} : { problem }) }];
      });
    },
    [insert, shared],
  );
  useEffect(
    () =>
      shared?.resources.subscribe((kind, id) => {
        if (kind === "asset") updateUpload(id);
      }),
    [shared, updateUpload],
  );
  const canInsert = editor.session.capabilities.includes("assets");
  const allowed = canInsert && (!shared || shared.role === "owner" || shared.role === "editor");
  function stage(file: File): void {
    const priorWaiting = new Map(waiting.current);
    setBusy(true);
    setError("");
    setUnreserved(undefined);
    void editor.session.assets
      .stage(file, file.name)
      .then((staged) => {
        if (!staged.ok) {
          setError(staged.problem.message);
          if (shared && staged.problem.retryable) setUnreserved(file);
          return;
        }
        const { assetId } = staged.value;
        if (shared) {
          // A re-pick can finish the original upload and notify its listener before stage resolves.
          const prior = priorWaiting.get(assetId);
          // Re-picks reuse a single image row, so release the additional stage claim.
          if (prior?.inserted || waiting.current.has(assetId)) {
            shared.assets.discardStaged?.(assetId);
            return;
          }
          if (prior) {
            setError((current) =>
              typeof current !== "string" && current.assetId === assetId ? "" : current,
            );
          }
          waiting.current.set(assetId, { name: file.name, inserted: false });
          updateUpload(assetId);
        } else {
          insert(assetId, file.name);
        }
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Could not read asset bytes");
      })
      .finally(() => {
        setBusy(false);
      });
  }
  const uploadFeedback = allowed && (uploads.length > 0 || !!error || !!unreserved);
  const reservesFeedbackSpace =
    !!error ||
    !!unreserved ||
    uploads.some((row) => row.problem !== undefined) ||
    insertions.some((row) => row.problem !== undefined);
  return (
    <>
      {children(allowed ? () => inputRef.current?.click() : undefined)}
      {allowed && (
        <Input
          ref={inputRef}
          data-blanco-upload={
            unreserved || uploads.some((row) => row.problem)
              ? "failed"
              : busy || uploads.length
                ? "pending"
                : undefined
          }
          type="file"
          aria-label="Insert image file"
          aria-hidden="true"
          tabIndex={-1}
          accept="image/png,image/jpeg,image/webp"
          disabled={busy}
          style={{ display: "none" }}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) stage(file);
          }}
        />
      )}
      {(insertions.length > 0 || uploadFeedback) && (
        <section
          hidden={
            offline && !uploadFeedback && !insertions.some((row) => row.problem !== undefined)
          }
          aria-label="Image insertion feedback"
          className="demo-image-feedback"
          data-blanco-occupied={reservesFeedbackSpace ? "" : undefined}
        >
          {insertions.map((row) =>
            row.problem === undefined ? (
              <div
                key={row.key}
                ref={row.marker}
                role="status"
                hidden={offline}
                data-blanco-upload={offline ? "outbox" : "pending"}
                data-blanco-insertion-name={row.name}
              >
                {row.name} · Waiting for image insertion
              </div>
            ) : (
              <div key={row.key} data-blanco-upload="insert-failed">
                <span role="alert">
                  {row.name} · Could not add image to the board. {row.problem}
                </span>
                {allowed && (
                  <Button
                    type="button"
                    onClick={() => {
                      setInsertions((rows) => rows.filter((item) => item !== row));
                      insert(row.assetId, row.name);
                    }}
                  >
                    Retry insertion
                  </Button>
                )}
                <Button
                  type="button"
                  onClick={() => {
                    editor.session.assets.discardStaged?.(row.assetId);
                    setInsertions((rows) => rows.filter((item) => item !== row));
                  }}
                >
                  Dismiss insertion
                </Button>
              </div>
            ),
          )}
          {uploads.length > 0 && (
            <ul aria-label="Image uploads">
              {uploads.map(({ assetId, name, problem }) => (
                <li key={assetId}>
                  {problem === undefined ? (
                    <span role="status">{name} · Upload pending</span>
                  ) : (
                    <>
                      <span role="alert">
                        {name} · {problem}
                      </span>
                      <Button
                        type="button"
                        onClick={() => {
                          void shared?.assets.retry(assetId).then((result) => {
                            if (!result.ok && shared.assets.status(assetId) !== "failed") {
                              setError(result.problem.message);
                            }
                          });
                        }}
                      >
                        Retry upload
                      </Button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          {error && (
            <span role="alert" style={{ color: color["text.danger"] }}>
              {error}
            </span>
          )}
          {unreserved && (
            <Button
              type="button"
              onClick={() => {
                stage(unreserved);
              }}
            >
              Retry reservation
            </Button>
          )}
        </section>
      )}
    </>
  );
}
