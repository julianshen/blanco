import type {
  Capability,
  Cleanup,
  Op,
  Result,
  Role,
  Scene,
  SceneNode,
  TextAddress,
} from "@blanco/model";
import type {
  AssetPort,
  Change,
  Receipt,
  Session,
  SessionStatus,
  Snapshot,
  SubmitOptions,
  TextBinding,
} from "@blanco/session";

export function makeNode(id: string, patch: Partial<SceneNode> = {}): SceneNode {
  return {
    id,
    type: "test.box",
    v: 1,
    parentId: null,
    order: "h",
    pose: { x: 0, y: 0, w: 100, h: 50, r: 0 },
    props: {},
    texts: {},
    assetIds: [],
    ...patch,
  };
}

export function makeScene(nodes: readonly SceneNode[] = [makeNode("n1"), makeNode("n2")]): Scene {
  return {
    format: "blanco",
    version: 1,
    id: "board-1",
    title: "Test Board",
    nodes,
    edges: [],
    assets: [],
  };
}

export interface FakeSessionControl {
  readonly session: Session;
  readonly submitted: { readonly ops: readonly Op[]; readonly options?: SubmitOptions }[];
  readonly closeCalls: () => number;
  emitScene(next: Scene): void;
}

export function createFakeSession(
  options: {
    readonly scene?: Scene;
    readonly role?: Role;
    readonly status?: SessionStatus;
    readonly capabilities?: readonly Capability[];
  } = {},
): FakeSessionControl {
  let currentScene = options.scene ?? makeScene();
  const role = options.role ?? "editor";
  const status = options.status ?? { kind: "online", pending: 0 };
  const capabilities = options.capabilities ?? ["history", "presence", "export"];
  const listeners = new Set<(change: Change) => void>();
  const statusListeners = new Set<(s: SessionStatus) => void>();
  const submitted: { readonly ops: readonly Op[]; readonly options?: SubmitOptions }[] = [];
  let closes = 0;

  const snapshot = (): Snapshot => ({
    scene: currentScene,
    epoch: 1,
    seq: 1,
    pendingIds: [],
  });

  const assets: AssetPort = {
    stage: () =>
      Promise.resolve({
        ok: false,
        problem: { code: "UNAVAILABLE", message: "unused", requestId: "test", retryable: false },
      }),
    status: () => "unavailable",
    retry: () =>
      Promise.resolve({
        ok: false,
        problem: { code: "UNAVAILABLE", message: "unused", requestId: "test", retryable: false },
      }),
    read: () =>
      Promise.resolve({
        ok: false,
        problem: { code: "UNAVAILABLE", message: "unused", requestId: "test", retryable: false },
      }),
  };

  const session: Session = {
    boardId: currentScene.id,
    role,
    capabilities,
    snapshot,
    subscribe(listener): Cleanup {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    status: () => status,
    subscribeStatus(listener): Cleanup {
      statusListeners.add(listener);
      return () => {
        statusListeners.delete(listener);
      };
    },
    submit(ops, opts): Result<Receipt> {
      submitted.push(opts ? { ops, options: opts } : { ops });
      return {
        ok: true,
        value: {
          txnId: opts?.txnId ?? `txn-${String(submitted.length)}`,
          affected: [],
          local: "persisted",
          settled: Promise.resolve({
            ok: true,
            value: { seq: 2, epoch: 1, outcome: "applied", skipped: [] },
          }),
        },
      };
    },
    text(at: TextAddress): TextBinding {
      return {
        at,
        read: () => "",
        anchorAt: (i) => String(i),
        indexOf: (a) => Number(a),
        replace: () => ({
          ok: false,
          problem: { code: "UNAVAILABLE", message: "unused", requestId: "test", retryable: false },
        }),
        subscribe: () => () => undefined,
        release: () => undefined,
      };
    },
    assets,
    close() {
      closes += 1;
      return Promise.resolve();
    },
  };

  return {
    session,
    submitted,
    closeCalls: () => closes,
    emitScene(next: Scene) {
      currentScene = next;
      const snap = snapshot();
      for (const listener of [...listeners]) {
        listener({ source: "remote", affected: [], snapshot: snap });
      }
    },
  };
}

export function createTestId(): () => string {
  let n = 0;
  return () => `test-id-${String(++n)}`;
}
