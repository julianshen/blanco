import type { Editor } from "@blanco/editor";
import type { Id, Pose, Scene, SceneNode } from "@blanco/model";
import { EQUIPMENT, PATH } from "./fab-data";

type Session = Editor["session"];
type Snapshot = ReturnType<Session["snapshot"]>;
type Change = Parameters<Parameters<Session["subscribe"]>[0]>[0];

const canvasView = Symbol("Fab canvas view");
const hiddenLayer = Symbol("Hidden Fab layer");

interface LayerNode extends SceneNode {
  readonly [hiddenLayer]?: "clearance" | "route";
}

export function hidesLayer(node: LayerNode, layer: "clearance" | "route"): boolean {
  return node[hiddenLayer] === layer;
}

export interface PlacementRequest {
  readonly nodeId: Id;
  readonly snapshot: Snapshot;
  readonly pose: Pose;
  readonly problem?: string;
}

interface Layers {
  readonly clearance: boolean;
  readonly route: boolean;
}

interface FabCanvasView {
  grid(): boolean;
  setGrid(enabled: boolean): void;
  layers(): Layers;
  setLayer(layer: keyof Layers, visible: boolean): void;
  request(request: PlacementRequest): void;
  takeRequest(id: Id): PlacementRequest | undefined;
  subscribeRequest(listener: () => void): () => void;
}

interface ViewSession extends Session {
  readonly [canvasView]?: FabCanvasView;
}

export function fabCanvasView(session: ViewSession): FabCanvasView | undefined {
  return session[canvasView];
}

/**
 * [draft] One presentation session per Fab canvas mount. The backing session remains the source
 * for persistence and export. Opaque layer flags travel with nodes to PaintPort, without altering
 * the authoritative scene or taking hidden objects out of collision checks.
 */
export function createFabCanvasSession(session: Session): Session {
  const changes = new Set<(change: Change) => void>();
  const requests = new Set<() => void>();
  let pending: PlacementRequest | undefined;
  let grid = true;
  let layers: Layers = { clearance: true, route: true };
  let cached: { readonly raw: Scene; readonly layers: Layers; readonly scene: Scene } | undefined;

  function project(snapshot: Snapshot): Snapshot {
    if (layers.clearance && layers.route) return snapshot;
    const raw = snapshot.scene;
    if (cached?.raw !== raw || cached.layers !== layers) {
      const nodes = raw.nodes.map((node): LayerNode => {
        if (!layers.route && node.type === PATH) return { ...node, [hiddenLayer]: "route" };
        if (!layers.clearance && node.type === EQUIPMENT)
          return { ...node, [hiddenLayer]: "clearance" };
        return node;
      });
      cached = { raw, layers, scene: { ...raw, nodes } };
    }
    return { ...snapshot, scene: cached.scene };
  }

  const view: FabCanvasView = {
    grid: () => grid,
    setGrid(enabled) {
      grid = enabled;
    },
    layers: () => layers,
    setLayer(layer, visible) {
      if (visible === layers[layer]) return;
      layers = { ...layers, [layer]: visible };
      const snapshot = project(session.snapshot());
      for (const listener of changes) listener({ source: "local", snapshot, affected: [] });
    },
    request(request) {
      pending = request;
      for (const listener of requests) listener();
    },
    takeRequest(id) {
      if (pending?.nodeId !== id) return;
      const request = pending;
      pending = undefined;
      return request;
    },
    subscribeRequest(listener) {
      requests.add(listener);
      return () => {
        requests.delete(listener);
      };
    },
  };

  const facade: ViewSession = {
    ...session,
    [canvasView]: view,
    snapshot: () => project(session.snapshot()),
    subscribe(listener) {
      changes.add(listener);
      const detach = session.subscribe((change) => {
        listener({ ...change, snapshot: project(change.snapshot) });
      });
      return () => {
        detach();
        changes.delete(listener);
      };
    },
  };
  return facade;
}
