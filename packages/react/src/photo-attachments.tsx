import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Editor } from "@blanco/editor";
import type { Id } from "@blanco/model";
import { color, shadow, size } from "@blanco/theme";
import { Button } from "./ui/button";

interface Photo {
  readonly key: number;
  readonly origin: Editor;
  readonly target: Id;
  readonly command: string;
  readonly file: File;
  readonly assetId?: Id;
  readonly phase: "staging" | "submitted" | "failed" | "upload-failed" | "notice";
  readonly message?: string;
}

function usePhotoQueue(assets: Editor["session"]["assets"]) {
  const [photos, setPhotos] = useState<readonly Photo[]>([]);
  const [panes, setPanes] = useState<readonly Editor[]>([]);
  const register = useCallback((editor: Editor) => {
    setPanes((current) => [...current, editor]);
    return () => {
      setPanes((current) => current.filter((pane) => pane !== editor));
    };
  }, []);
  const sequence = useRef(0);
  const remove = (key: number) => {
    setPhotos((prior) => prior.filter((p) => p.key !== key));
  };
  const replace = (photo: Photo) => {
    setPhotos((prior) => prior.map((p) => (p.key === photo.key ? photo : p)));
  };

  async function attach(editor: Editor, photo: Photo) {
    let assetId = photo.assetId;
    try {
      if (assetId === undefined) {
        const result = await editor.session.assets.stage(photo.file, photo.file.name);
        if (!result.ok) {
          replace({
            ...photo,
            phase: result.problem.retryable ? "failed" : "notice",
            message: result.problem.message,
          });
          return;
        }
        assetId = result.value.assetId;
      }
      const status = editor.session.assets.status(assetId);
      if (status === "pending" || status === "failed") {
        // Shared stage reserves an ID before the PUT completes. Join its active PUT,
        // or restart the failed PUT when the user retries.
        const uploaded = await editor.session.assets.retry(assetId);
        if (!uploaded.ok) {
          replace({
            ...photo,
            assetId,
            phase: uploaded.problem.retryable ? "upload-failed" : "notice",
            message: uploaded.problem.message,
          });
          return;
        }
      }
      const attached = editor.execute(
        photo.command,
        { id: photo.target, value: assetId },
        "toolbar",
      );
      if (!attached.ok) {
        replace({ ...photo, assetId, phase: "failed", message: attached.problem.message });
        return;
      }
      // From submit onwards the adapter owns the reload fence, including its durable offline queue.
      replace({ ...photo, assetId, phase: "submitted" });
      const settled = await attached.value.receipt?.settled;
      if (settled && !settled.ok) {
        replace({
          ...photo,
          assetId,
          phase: editor.session.status().kind === "local" ? "failed" : "notice",
          message: settled.problem.message,
        });
        return;
      }
      remove(photo.key);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not stage photo";
      if (assetId !== undefined) replace({ ...photo, assetId, phase: "failed", message });
      else replace({ ...photo, phase: "notice", message });
    }
  }

  return {
    photos,
    panes,
    register,
    assets,
    pick(
      editor: Editor,
      target: Id,
      command: string,
      file: File,
      report: (message: string) => void,
    ) {
      const photo: Photo = {
        key: ++sequence.current,
        origin: editor,
        target,
        command,
        file,
        phase: "staging",
      };
      setPhotos((prior) => [...prior, photo]);
      report("");
      void attach(editor, photo);
    },
    retry(editor: Editor, photo: Photo) {
      replace({ ...photo, phase: "staging" });
      void attach(editor, photo);
    },
    dismiss(editor: Editor, photo: Photo) {
      if (photo.assetId !== undefined) editor.session.assets.discardStaged?.(photo.assetId);
      remove(photo.key);
    },
  };
}
type Queue = ReturnType<typeof usePhotoQueue>;
const PhotoContext = createContext<Queue | null>(null);

/** [draft] Shares pending photo operations across views of the same asset port. */
export function PhotoAttachmentScope({
  assets,
  children,
}: {
  readonly assets: Editor["session"]["assets"];
  readonly children: ReactNode;
}): ReactNode {
  const parent = useContext(PhotoContext);
  const queue = usePhotoQueue(assets);
  return (
    <PhotoContext.Provider value={parent?.assets === assets ? parent : queue}>
      {children}
    </PhotoContext.Provider>
  );
}

function Feedback({
  editor,
  queue,
}: {
  readonly editor: Editor;
  readonly queue: Queue;
}): ReactNode {
  // If the originating pane was closed, hand recovery to one remaining pane.
  const photos = queue.photos.filter(
    (photo) =>
      (queue.panes.includes(photo.origin) ? photo.origin : (queue.panes[0] ?? photo.origin)) ===
      editor,
  );
  const failed = photos.filter((photo) => photo.phase !== "staging" && photo.phase !== "submitted");
  return (
    <>
      {photos.some((photo) => photo.phase === "staging") && (
        <span hidden data-blanco-upload="pending" />
      )}
      {failed.length > 0 && (
        <div
          className="blanco-photo-feedback"
          data-blanco-occupied=""
          style={{
            position: "absolute",
            insetInlineStart: size.space["3"],
            insetInlineEnd: size.space["3"],
            top: 2 * size["header.height"],
            zIndex: size["palette.layer"] - 1,
            display: "grid",
            gap: size.space["2"],
            justifyItems: "start",
            pointerEvents: "none",
            maxHeight: "50%",
            overflowY: "auto",
          }}
        >
          {failed.map((photo) => (
            <div
              key={photo.key}
              data-blanco-upload={
                photo.phase === "notice"
                  ? undefined
                  : photo.phase === "upload-failed"
                    ? "failed"
                    : "photo-failed"
              }
              style={{
                maxWidth: "100%",
                boxSizing: "border-box",
                display: "flex",
                flexWrap: "wrap",
                gap: size.space["2"],
                alignItems: "center",
                pointerEvents: "auto",
                background: color["surface.panel"],
                padding: size.space["2"],
                color: color["text.primary"],
                borderRadius: size.radius.md,
                boxShadow: shadow.float,
              }}
            >
              <div role="alert" style={{ overflowWrap: "anywhere" }}>
                <strong>{photo.file.name}</strong> · <span>{photo.message}</span>
              </div>
              {photo.phase !== "notice" && (
                <Button
                  onClick={() => {
                    queue.retry(editor, photo);
                  }}
                >
                  Retry photo
                </Button>
              )}
              {(photo.phase !== "upload-failed" || editor.session.assets.discardStaged) && (
                <Button
                  onClick={() => {
                    queue.dismiss(editor, photo);
                  }}
                >
                  Dismiss photo
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

export function PhotoAttachmentFeedback({ editor }: { readonly editor: Editor }): ReactNode {
  const queue = useContext(PhotoContext);
  const register = queue?.register;
  useLayoutEffect(() => register?.(editor), [editor, register]);
  return queue && <Feedback editor={editor} queue={queue} />;
}

/** [draft] Standalone plugin inspectors also own a queue when mounted without BoardProvider. */
export function usePhotoAttachment(
  editor: Editor,
  target: Id,
  command: string,
  report: (message: string) => void,
): { readonly busy: boolean; readonly pick: (file: File) => void; readonly feedback: ReactNode } {
  const parent = useContext(PhotoContext);
  const standalone = usePhotoQueue(editor.session.assets);
  const queue = parent?.assets === editor.session.assets ? parent : standalone;
  return {
    busy: queue.photos.some(
      (p) =>
        p.target === target &&
        p.command === command &&
        (p.phase === "staging" || p.phase === "submitted"),
    ),
    pick: (file: File) => {
      queue.pick(editor, target, command, file, report);
    },
    feedback: queue === standalone && <Feedback editor={editor} queue={queue} />,
  };
}
