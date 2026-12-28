import { Input } from "@blanco/react";
import {
  canonicalDigestSync,
  canonicalJson,
  newId,
  type Checkpoint,
  type HttpBodies,
  type Id,
  type JsonValue,
  type Problem,
  type Result,
  type Role,
  type Scene,
  type SceneAsset,
  type SceneEdge,
  type SceneNode,
  type VersionSummary,
} from "@blanco/model";
import type { SessionStatus } from "@blanco/session";
import type { SharedClientSession } from "@blanco/shared-client";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type Ref,
} from "react";
import { demoIdentities, isDemoIdentity } from "./shared-server-api";
import { useKeyboardDialog } from "./sheet-viewport";
import "./shared-versions.css";

type PreviewResponse = HttpBodies["previewRestoreResponse"];
interface Change {
  readonly id: Id;
  readonly name: string;
  readonly action: "Add" | "Remove" | "Change";
}
interface RestorePlan {
  readonly baseline: HttpBodies["restoreRequest"];
  readonly key: string;
  readonly objects: readonly Change[];
  readonly assets: readonly Change[];
}
type Page =
  | { readonly kind: "list" }
  | { readonly kind: "preview"; readonly version: VersionSummary; readonly plan?: RestorePlan };

const formatTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

function useEpoch(session: SharedClientSession): number {
  return useSyncExternalStore(
    useCallback((listener) => session.subscribe(listener), [session]),
    () => session.snapshot().epoch,
  );
}

export function RestoreNotice({ session }: { readonly session: SharedClientSession }): ReactNode {
  const epoch = useEpoch(session);
  const [initialEpoch, setInitialEpoch] = useState(epoch);
  // The session can mount before the first authoritative checkpoint arrives.
  if (initialEpoch === 0 && epoch > 0) setInitialEpoch(epoch);
  return (
    <output aria-label="Version notice" className="demo-version-notice" role="status">
      {initialEpoch > 0 && epoch > initialEpoch ? "A version was restored" : ""}
    </output>
  );
}

export function VersionsAction({
  phone = false,
  onOpen,
  buttonRef,
  expanded,
}: {
  readonly phone?: boolean;
  readonly onOpen: () => void;
  readonly buttonRef?: Ref<HTMLButtonElement>;
  readonly expanded: boolean;
}): ReactNode {
  return (
    <button
      type="button"
      ref={buttonRef}
      className={phone ? undefined : "demo-versions-trigger"}
      aria-expanded={expanded}
      onClick={(event) => {
        if (phone) {
          // Host actions use the existing More sheet's Back button to dismiss it.
          event.currentTarget
            .closest('[role="dialog"]')
            ?.querySelector<HTMLButtonElement>("header button")
            ?.click();
        }
        onOpen();
      }}
    >
      Versions
    </button>
  );
}

function call<T>(
  session: SharedClientSession,
  operation: string,
  input: JsonValue,
): Promise<Result<T>> {
  return session.resources.call(operation, input) as Promise<Result<T>>;
}

function describeObjects(node: SceneNode | SceneEdge): string {
  const task = node.props["taskId"];
  const title = node.texts["title"] ?? node.texts["label"];
  const name = [typeof task === "string" ? task : "", title].filter(Boolean).join(" ");
  if (name) return name;
  return node.type === "core.image" ? "Image" : node.id;
}

function changes<T extends { readonly id: Id }>(
  current: readonly T[],
  target: readonly T[],
  label: (item: T) => string,
  equal: (before: T, after: T) => boolean,
): Change[] {
  const old = new Map(current.map((item) => [item.id, item]));
  const diff: Change[] = [];
  for (const item of target) {
    const prior = old.get(item.id);
    old.delete(item.id);
    if (!prior) {
      diff.push({ id: item.id, name: label(item), action: "Add" });
    } else if (!equal(prior, item)) {
      const before = label(prior);
      const after = label(item);
      diff.push({
        id: item.id,
        name: before === after ? after : `${before} → ${after}`,
        action: "Change",
      });
    }
  }
  for (const item of old.values()) diff.push({ id: item.id, name: label(item), action: "Remove" });
  return diff;
}

function sceneChanges(current: Scene, target: Scene) {
  const sameNode = (before: SceneNode, after: SceneNode): boolean =>
    canonicalJson({ ...current, nodes: [before], edges: [], assets: [] }) ===
    canonicalJson({ ...current, nodes: [after], edges: [], assets: [] });
  const sameEdge = (before: SceneEdge, after: SceneEdge): boolean =>
    canonicalJson({ ...current, nodes: [], edges: [before], assets: [] }) ===
    canonicalJson({ ...current, nodes: [], edges: [after], assets: [] });
  const sameAsset = (before: SceneAsset, after: SceneAsset): boolean =>
    canonicalJson({ ...current, nodes: [], edges: [], assets: [before] }) ===
    canonicalJson({ ...current, nodes: [], edges: [], assets: [after] });
  return {
    objects: [
      ...changes(current.nodes, target.nodes, describeObjects, sameNode),
      ...changes(current.edges, target.edges, describeObjects, sameEdge),
    ],
    assets: changes(current.assets, target.assets, (asset) => asset.name, sameAsset),
  };
}

function listChanges(name: string, empty: string, list: readonly Change[]): ReactNode {
  return (
    <section>
      <h3>{name}</h3>
      {list.length ? (
        <ul aria-label={name}>
          {list.map(({ id, name, action }) => (
            <li key={id}>
              {action} · {name}
            </li>
          ))}
        </ul>
      ) : (
        <p>{empty}</p>
      )}
    </section>
  );
}

export function VersionsPanel({
  session,
  role,
  status,
  onClose,
}: {
  readonly session: SharedClientSession;
  readonly role: Role;
  readonly status: SessionStatus;
  readonly onClose: () => void;
}): ReactNode {
  const epoch = useEpoch(session);
  const [page, setPage] = useState<Page>({ kind: "list" });
  const [versions, setVersions] = useState<readonly VersionSummary[]>([]);
  const [name, setName] = useState("");
  const [issue, setIssue] = useState<Problem | string>();
  const [pending, setPending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const refreshList = (): void => {
    setRefresh((prior) => prior + 1);
  };
  const createRetry = useRef<{ readonly name: string; readonly key: string }>(undefined);
  const busy = useRef(false);
  const dialog = useRef<HTMLElement>(null);
  useKeyboardDialog(dialog);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const canCreate = role === "editor" || role === "owner";
  const canRestore = role === "owner";
  const canCapture = status.kind === "online" && status.pending === 0;
  const view = canRestore ? page : { kind: "list" as const };

  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [view.kind]);

  useEffect(
    () =>
      session.resources.subscribe((kind) => {
        if (kind === "version" || kind === "*") setRefresh((prior) => prior + 1);
      }),
    [session],
  );

  useEffect(() => {
    let active = true;
    void call<HttpBodies["listVersionsResponse"]>(session, "listVersions", null).then((result) => {
      if (!active) return;
      setLoading(false);
      if (result.ok) setVersions([...result.value.versions].reverse());
      else setIssue(result.problem);
    });
    return () => {
      active = false;
    };
  }, [epoch, refresh, session]);

  function run(action: () => Promise<void>): void {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setIssue(undefined);
    void action().finally(() => {
      busy.current = false;
      setPending(false);
    });
  }

  function create(): void {
    const trimmed = name.trim();
    if (!trimmed || !canCreate || !canCapture) return;
    const key = createRetry.current?.name === trimmed ? createRetry.current.key : newId();
    createRetry.current = { name: trimmed, key };
    run(async () => {
      const body = { name: trimmed } satisfies HttpBodies["createVersionRequest"];
      const result = await call<HttpBodies["createVersionResponse"]>(session, "createVersion", {
        body,
        key,
      });
      if (!result.ok) {
        setIssue(result.problem);
        return;
      }
      createRetry.current = undefined;
      setName((prior) => (prior === name ? "" : prior));
      setVersions((prior) => [
        result.value.version,
        ...prior.filter(({ versionId }) => versionId !== result.value.version.versionId),
      ]);
      refreshList();
    });
  }

  function preview(version: VersionSummary): void {
    if (!canRestore) return;
    setPage({ kind: "preview", version });
    run(async () => {
      const result = await call<PreviewResponse>(session, "previewRestore", {
        versionId: version.versionId,
      });
      if (!result.ok) {
        setIssue(result.problem);
        return;
      }
      const { expectedEpoch, expectedSeq, stateUrl, version: selected } = result.value;
      const target = await call<Checkpoint>(session, "readVersionCheckpoint", { stateUrl });
      if (!target.ok) {
        setIssue(target.problem);
        return;
      }
      const checkpoint = target.value;
      const snapshot = session.snapshot();
      if (
        snapshot.epoch !== expectedEpoch ||
        snapshot.seq !== expectedSeq ||
        snapshot.pendingIds.length
      ) {
        setIssue("Let the board sync, then preview again.");
        return;
      }
      if (
        selected.versionId !== version.versionId ||
        checkpoint.boardId !== snapshot.scene.id ||
        checkpoint.epoch !== selected.epoch ||
        checkpoint.seq !== selected.seq ||
        checkpoint.digest !== canonicalDigestSync(checkpoint.scene)
      ) {
        setIssue("The version checkpoint could not be verified.");
        return;
      }
      // Restore closes saved workshop rounds. Include that change in the public preview.
      const targetScene = {
        ...checkpoint.scene,
        nodes: checkpoint.scene.nodes.map((node) =>
          node.type === "blanco.workshop.round"
            ? { ...node, props: { ...node.props, closed: true } }
            : node,
        ),
      };
      setPage({
        kind: "preview",
        version: selected,
        plan: {
          baseline: { expectedEpoch, expectedSeq },
          key: newId(),
          ...sceneChanges(snapshot.scene, targetScene),
        },
      });
    });
  }

  function restore(version: VersionSummary, plan: RestorePlan): void {
    if (!canRestore) return;
    run(async () => {
      const result = await call<HttpBodies["restoreVersionResponse"]>(session, "restoreVersion", {
        versionId: version.versionId,
        body: { ...plan.baseline },
        key: plan.key,
      });
      if (!result.ok) {
        setIssue(result.problem);
        if (result.problem.code === "CONFLICT") setPage({ kind: "preview", version });
        return;
      }
      setPage({ kind: "list" });
      refreshList();
    });
  }

  return (
    <section
      data-blanco-occupied="panel"
      ref={dialog}
      className="demo-versions-panel"
      role="dialog"
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.nativeEvent.isComposing && !pending) {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <header className="demo-versions-heading">
        <h2 id={titleId} ref={heading} tabIndex={-1}>
          Versions
        </h2>
        <button type="button" aria-label="Close versions" disabled={pending} onClick={onClose}>
          Close
        </button>
      </header>
      {issue && <p role="alert">{typeof issue === "string" ? issue : issue.message}</p>}
      {view.kind === "list" ? (
        <>
          {canCreate && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                create();
              }}
            >
              <label>
                Version name
                <Input
                  value={name}
                  data-blanco-pending-text={name !== ""}
                  onChange={(event) => {
                    setName(event.currentTarget.value);
                  }}
                />
              </label>
              <button type="submit" disabled={!name.trim() || !canCapture || pending}>
                Create version
              </button>
              {!canCapture && <p>Sync the board before creating a version.</p>}
            </form>
          )}
          <div className="demo-versions-list-title">
            <h3>Named versions</h3>
            <button
              type="button"
              aria-label="Refresh versions"
              disabled={pending}
              onClick={() => {
                setIssue(undefined);
                refreshList();
              }}
            >
              Refresh
            </button>
          </div>
          {loading ? (
            <p role="status">Loading versions…</p>
          ) : versions.length ? (
            <ul className="demo-versions-list" aria-label="Named versions">
              {versions.map((version) => {
                const date = new Date(version.createdAt);
                const author = isDemoIdentity(version.createdBy)
                  ? demoIdentities[version.createdBy]
                  : version.createdBy;
                return (
                  <li key={version.versionId}>
                    <div>
                      <h4>{version.name}</h4>
                      <p>
                        <span>{author}</span> <span aria-hidden="true">·</span>{" "}
                        <time dateTime={date.toISOString()}>{formatTime.format(date)}</time>
                      </p>
                    </div>
                    {canRestore && (
                      <button
                        type="button"
                        aria-label={`Restore ${version.name}`}
                        disabled={pending}
                        onClick={() => {
                          preview(version);
                        }}
                      >
                        Restore
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p>No named versions yet.</p>
          )}
        </>
      ) : (
        <>
          <h3>Restore preview · {view.version.name}</h3>
          {view.plan ? (
            <>
              {listChanges("Changed objects", "No object changes.", view.plan.objects)}
              {listChanges("Changed assets", "No asset changes.", view.plan.assets)}
              <p>Restoring replaces the current board. The previous board is kept as a version.</p>
            </>
          ) : pending ? (
            <p role="status">Loading preview…</p>
          ) : null}
          <div className="demo-versions-actions">
            <button
              type="button"
              aria-label="Back to named versions"
              disabled={pending}
              onClick={() => {
                setIssue(undefined);
                setPage({ kind: "list" });
              }}
            >
              Back
            </button>
            {view.plan ? (
              <button
                type="button"
                className="demo-version-primary"
                disabled={pending}
                onClick={() => {
                  if (view.plan) restore(view.version, view.plan);
                }}
              >
                Confirm restore
              </button>
            ) : (
              !pending && (
                <button
                  type="button"
                  className="demo-version-primary"
                  onClick={() => {
                    preview(view.version);
                  }}
                >
                  Preview again
                </button>
              )
            )}
          </div>
        </>
      )}
    </section>
  );
}
