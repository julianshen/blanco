import { useLayoutEffect, useRef, useState } from "react";
import type { Editor } from "@blanco/editor";
import type { Cleanup, Id, Scene } from "@blanco/model";
import { revision, sceneObject } from "./bound-scene";

interface Confirmation {
  readonly id: Id;
  readonly session: Editor["session"];
  readonly revision: string | undefined;
  readonly epoch: number;
  readonly dependencies: ((scene: Scene) => unknown) | undefined;
  unsubscribe?: Cleanup;
  invalid?: string;
}

function changed(
  pending: Confirmation,
  snapshot: ReturnType<Editor["session"]["snapshot"]>,
): string {
  const object =
    sceneObject(snapshot.scene, pending.id, "node") ??
    sceneObject(snapshot.scene, pending.id, "edge");
  if (!object) return "The selected object no longer exists.";
  return snapshot.epoch !== pending.epoch ||
    revision([object, pending.dependencies?.(snapshot.scene)]) !== pending.revision
    ? "The object or its dependencies changed. Review the action again."
    : "";
}

/** [draft] Capture one object and optional related records. A stale or consumed confirmation cannot run. */
export function useBoundConfirmation(
  editor: Pick<Editor, "session">,
  id: Id | null,
  dependencies?: (scene: Scene) => unknown,
): {
  readonly pending: boolean;
  readonly problem: string;
  open(review?: (scene: Scene) => unknown): boolean;
  cancel(): void;
  confirm(action: (id: Id, scene: Scene) => void): boolean;
} {
  const active = useRef<Confirmation | null>(null);
  const current = useRef<{ readonly session: Editor["session"]; readonly id: Id | null } | null>(
    null,
  );
  const [opened, setOpened] = useState<Confirmation | null>(null);
  const [failure, setFailure] = useState("");
  const { session } = editor;

  const discard = (): void => {
    active.current?.unsubscribe?.();
    active.current = null;
  };
  useLayoutEffect(
    () => () => {
      active.current?.unsubscribe?.();
      active.current = null;
    },
    [session],
  );
  useLayoutEffect(() => {
    current.current = { session, id };
    const pending = active.current;
    if (pending && pending.id !== id) {
      const message = "The selection changed. Review the action again.";
      pending.invalid = message;
      pending.unsubscribe?.();
      setFailure(message);
    }
    return () => {
      current.current = null;
    };
  }, [session, id]);

  const ownsScope = (): boolean =>
    current.current?.session === session && current.current.id === id;

  return {
    pending: opened !== null && opened.id === id && opened.session === session && !failure,
    problem:
      failure ||
      (opened && (opened.id !== id || opened.session !== session)
        ? "The selection changed. Review the action again."
        : ""),
    open(review = dependencies) {
      if (!ownsScope()) return false;
      discard();
      const snapshot = session.snapshot();
      const object =
        id === null
          ? undefined
          : (sceneObject(snapshot.scene, id, "node") ?? sceneObject(snapshot.scene, id, "edge"));
      if (!object) {
        setOpened(null);
        setFailure("The selected object no longer exists.");
        return false;
      }
      const pending: Confirmation = {
        id: object.id,
        session,
        epoch: snapshot.epoch,
        dependencies: review,
        revision: revision([object, review?.(snapshot.scene)]),
      };
      active.current = pending;
      pending.unsubscribe = session.subscribe(({ snapshot }) => {
        const why = changed(pending, snapshot);
        if (why && active.current === pending) {
          pending.invalid ??= why;
          setFailure(pending.invalid);
        }
      });
      setOpened(pending);
      setFailure("");
      return true;
    },
    cancel() {
      if (!ownsScope()) return;
      discard();
      setOpened(null);
      setFailure("");
    },
    confirm(action) {
      if (!ownsScope()) return false;
      const pending = active.current;
      if (!pending) return false;
      discard();
      setOpened(null);
      const snapshot = session.snapshot();
      const problem =
        pending.id !== id || pending.session !== session
          ? "The selection changed. Review the action again."
          : (pending.invalid ?? changed(pending, snapshot));
      setFailure(problem);
      if (problem) return false;
      action(pending.id, snapshot.scene);
      return true;
    },
  };
}
