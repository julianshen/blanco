import type { Camera, Editor } from "@blanco/editor";
import type { Cleanup, Id, Point, PresenceValue } from "@blanco/model";
import type { PresencePort } from "@blanco/session";
import type { PresenceColor, StagePresence, StagePresenceMember } from "@blanco/konva";
import {
  GEOMETRY_MAX_MAGNITUDE,
  GEOMETRY_MAX_ZOOM,
  GEOMETRY_MIN_ZOOM,
  screenToWorld,
} from "@blanco/geometry";
import { breakpoint } from "@blanco/theme";

type WireMembers = Parameters<Parameters<PresencePort["subscribe"]>[0]>[0];
export type TextPresence = PresenceValue["text"];

const palette: readonly PresenceColor[] = [
  "presence.2",
  "presence.3",
  "presence.4",
  "presence.5",
  "presence.6",
  "presence.1",
];

interface Viewport {
  readonly width: number;
  readonly height: number;
}

export interface ViewPresence extends StagePresence {
  viewport(size: Viewport | undefined): void;
  follow(actorId: Id): void;
  readonly stopFollowing: () => boolean;
  readonly readFollow: () => StagePresenceMember | undefined;
  readonly subscribeFollow: (listener: () => void) => Cleanup;
  cursor(point: Point | undefined): void;
  textReporter(): (value: TextPresence) => void;
  dispose(): void;
}

export function createViewPresence(editor: Editor, port: PresencePort): ViewPresence {
  const listeners = new Set<() => void>();
  const followListeners = new Set<() => void>();
  const order = new Map<string, number>();
  let nextColor = 0;
  let members: readonly StagePresenceMember[] = [];
  let cursor: Point | undefined;
  let viewport: Viewport | undefined;
  let following: Id | null = null;
  let followed: StagePresenceMember | undefined;
  let camera = editor.view().camera;
  let applyingFollow = false;
  let text: TextPresence;
  let textOwner: symbol | undefined;
  let disposed = false;
  let last = "";
  const below = (width: number): MediaQueryList | undefined =>
    typeof globalThis.matchMedia === "function"
      ? matchMedia(`(width < ${String(width)}px)`)
      : undefined;
  const phone = below(breakpoint.tablet.min);
  const tablet = below(breakpoint.desktop.min);

  const publish = (): void => {
    if (disposed || applyingFollow || editor.preview() !== null) return;
    const { selection, camera } = editor.view();
    const center = viewport
      ? screenToWorld(camera, { x: viewport.width / 2, y: viewport.height / 2 })
      : undefined;
    const device = phone?.matches ? "phone" : tablet?.matches ? "tablet" : "desktop";
    const value: PresenceValue = {
      device,
      selection,
      ...(center?.ok ? { view: { center: center.value, zoom: camera.zoom } } : {}),
      ...(cursor === undefined ? {} : { cursor }),
      ...(text === undefined ? {} : { text }),
      ...(following === null ? {} : { following }),
    };
    const serialized = JSON.stringify(value);
    if (serialized === last) return;
    last = serialized;
    port.set(value);
  };
  const setFollowed = (member: StagePresenceMember | undefined): void => {
    if (
      followed?.actorId === member?.actorId &&
      followed?.name === member?.name &&
      followed?.color === member?.color
    )
      return;
    followed = member;
    for (const listener of [...followListeners]) if (followListeners.has(listener)) listener();
  };

  const stopFollowing = (): boolean => {
    if (following === null) return false;
    following = null;
    setFollowed(undefined);
    publish();
    return true;
  };

  const targetCamera = (view: PresenceValue["view"]): Camera | undefined => {
    if (!viewport || !view || view.zoom < GEOMETRY_MIN_ZOOM || view.zoom > GEOMETRY_MAX_ZOOM)
      return undefined;
    const x = viewport.width / 2 - view.center.x * view.zoom;
    const y = viewport.height / 2 - view.center.y * view.zoom;
    if (
      ![x, y].every(
        (offset) => Number.isFinite(offset) && Math.abs(offset) <= GEOMETRY_MAX_MAGNITUDE,
      )
    )
      return undefined;
    return { zoom: view.zoom, offsetX: x, offsetY: y };
  };

  const syncCamera = (member: StagePresenceMember): void => {
    const next = targetCamera(member.value.view);
    if (!next) return;
    const previous = editor.view().camera;
    applyingFollow = true;
    try {
      if (next.zoom !== previous.zoom) {
        editor.execute(
          "core.view.zoom",
          {
            factor: next.zoom / previous.zoom,
            at: { x: previous.offsetX, y: previous.offsetY },
          },
          "host",
        );
      }
      const zoomed = editor.view().camera;
      const dx = next.offsetX - zoomed.offsetX,
        dy = next.offsetY - zoomed.offsetY;
      if (dx || dy) editor.execute("core.view.pan", { dx, dy }, "host");
    } finally {
      applyingFollow = false;
    }
    publish();
  };

  const receive = (incoming: WireMembers): void => {
    if (disposed) return;
    const current = new Set(incoming.map(({ actorId }) => actorId));
    for (const id of order.keys()) if (!current.has(id)) order.delete(id);
    const ordered = incoming.map((member) => {
      let rank = order.get(member.actorId);
      if (rank === undefined) {
        rank = nextColor++;
        order.set(member.actorId, rank);
      }
      return {
        ...member,
        name: member.name.trim() || member.actorId,
        rank,
        color: palette[rank % palette.length] ?? "presence.2",
      };
    });
    members = ordered.sort((a, b) => a.rank - b.rank).map(({ rank: _rank, ...member }) => member);
    if (following !== null) {
      const member = members.find(({ actorId }) => actorId === following);
      if (member?.value.view) {
        setFollowed(member);
        syncCamera(member);
      } else stopFollowing();
    }
    for (const listener of [...listeners]) if (listeners.has(listener)) listener();
  };

  const stop = [
    editor.subscribeView((view) => {
      const changedCamera = view.camera !== camera;
      camera = view.camera;
      if (changedCamera && !applyingFollow) stopFollowing();
      publish();
    }),
    editor.subscribePreview(publish),
    port.subscribe(receive),
  ];
  phone?.addEventListener("change", publish);
  tablet?.addEventListener("change", publish);
  publish();
  return {
    read: () => members,
    subscribe(listener) {
      if (disposed) return () => undefined;
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    readFollow: () => followed,
    subscribeFollow(listener) {
      if (disposed) return () => undefined;
      followListeners.add(listener);
      return () => {
        followListeners.delete(listener);
      };
    },
    viewport(size) {
      if (disposed) return;
      viewport = size;
      const member = members.find(({ actorId }) => actorId === following);
      if (size && member) syncCamera(member);
      else publish();
    },
    follow(actorId) {
      if (disposed) return;
      const member = members.find((candidate) => candidate.actorId === actorId);
      if (!member || !targetCamera(member.value.view)) return;
      following = actorId;
      setFollowed(member);
      syncCamera(member);
    },
    stopFollowing,
    cursor(point) {
      cursor = point;
      publish();
    },
    textReporter() {
      const owner = Symbol();
      return (value) => {
        if (value === undefined && textOwner !== owner) return;
        textOwner = value === undefined ? undefined : owner;
        text = value;
        publish();
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const unsubscribe of stop) unsubscribe();
      phone?.removeEventListener("change", publish);
      tablet?.removeEventListener("change", publish);
      listeners.clear();
      followListeners.clear();
      followed = undefined;
      members = [];
      port.set(null);
    },
  };
}
