import type { Id } from "@blanco/model";
import { Input, revealWorkspace, useEditor } from "@blanco/react";
import type { SharedClientSession } from "@blanco/shared-client";
import { color, size } from "@blanco/theme";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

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
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [unreserved, setUnreserved] = useState<File>();
  const [uploads, setUploads] = useState<readonly UploadRow[]>([]);
  const waiting = useRef(new Map<Id, string>());
  const insert = useCallback(
    (assetId: Id) => {
      const outcome = editor.execute("core.asset.insert", { assetId }, "toolbar");
      if (!outcome.ok) {
        setError(outcome.problem.message);
        return;
      }
      const image = editor.session
        .snapshot()
        .scene.nodes.find(
          (node) => node.type === "core.image" && outcome.value.affected.includes(node.id),
        );
      if (image) revealWorkspace(editor, inputRef.current, image.id);
      void outcome.value.receipt?.settled
        .then((settled) => {
          if (!settled.ok) setError(settled.problem.message);
        })
        .catch(() => {
          setError("Could not insert image");
        });
    },
    [editor],
  );
  const updateUpload = useCallback(
    (id: Id) => {
      const name = waiting.current.get(id);
      if (name === undefined || !shared) return;
      const status = shared.assets.status(id);
      const failure = status === "failed" ? shared.assets.problem(id) : undefined;
      if (failure && !failure.retryable) {
        waiting.current.delete(id);
        setError(failure.message);
        setUploads((rows) => rows.filter((row) => row.assetId !== id));
        return;
      }
      const problem = status === "failed" ? (failure?.message ?? "Upload failed") : undefined;
      if (status === "ready") {
        waiting.current.delete(id);
        insert(id);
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
          waiting.current.set(assetId, file.name);
          updateUpload(assetId);
        } else {
          insert(assetId);
        }
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Could not read asset bytes");
      })
      .finally(() => {
        setBusy(false);
      });
  }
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
      {allowed && (uploads.length > 0 || error || unreserved) && (
        <section aria-label="Image insertion feedback" className="demo-image-feedback">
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
                      <button
                        type="button"
                        style={{ minHeight: size["target.min"] }}
                        onClick={() => {
                          void shared?.assets.retry(assetId).then((result) => {
                            if (!result.ok && shared.assets.status(assetId) !== "failed") {
                              setError(result.problem.message);
                            }
                          });
                        }}
                      >
                        Retry upload
                      </button>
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
            <button
              type="button"
              style={{ minHeight: size["target.min"] }}
              onClick={() => {
                stage(unreserved);
              }}
            >
              Retry reservation
            </button>
          )}
        </section>
      )}
    </>
  );
}
