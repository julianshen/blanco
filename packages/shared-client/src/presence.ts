import { LIMITS } from "@blanco/model";
import type {
  Cleanup,
  PresenceFrame,
  PresenceSetFrame,
  PresenceValue,
  Result,
} from "@blanco/model";
import type { PresencePort } from "@blanco/session";
import type { SharedAdapterOptions } from "./contracts";
import { copy, err, failure, Listeners, ok } from "./values";

type Members = Parameters<Parameters<PresencePort["subscribe"]>[0]>[0];
const interval = Math.ceil(1000 / LIMITS.presencePerSecond);
const expiry = 30_000;

interface Member {
  readonly data: Members[number];
  readonly cancel: Cleanup;
}

export class SharedPresence implements PresencePort {
  private readonly changes = new Listeners<Members>();
  private readonly peers = new Map<string, Member>();
  private own: PresenceValue | null | undefined;
  private timer: Cleanup | undefined;
  private sentAt = -Infinity;
  private send: ((frame: PresenceSetFrame) => void) | undefined;
  private closed = false;

  constructor(
    private readonly clock: SharedAdapterOptions["clock"],
    private readonly actorId: string,
  ) {}

  set(value: PresenceValue | null): Result<void> {
    if (this.closed) return err(failure("UNAVAILABLE", this.actorId, "The session is closed"));
    if (new TextEncoder().encode(JSON.stringify(value)).byteLength > LIMITS.presenceBytes)
      return err(failure("TOO_LARGE", this.actorId, "Presence exceeds 4 KiB"));
    this.own = copy(value);
    this.flush();
    return ok(undefined);
  }

  subscribe(listener: (members: Members) => void): Cleanup {
    const stop = this.closed ? () => undefined : this.changes.add(listener);
    try {
      listener(this.members());
    } catch (error) {
      stop();
      throw error;
    }
    return stop;
  }

  ready(send: (frame: PresenceSetFrame) => void): void {
    this.send = send;
    this.flush();
  }

  pause(): void {
    this.timer?.();
    this.timer = undefined;
    this.send = undefined;
  }

  disable(): void {
    this.pause();
    if (this.peers.size === 0) return;
    for (const peer of this.peers.values()) peer.cancel();
    this.peers.clear();
    this.publish();
  }

  close(): void {
    this.closed = true;
    this.pause();
    for (const peer of this.peers.values()) peer.cancel();
    this.peers.clear();
    this.changes.clear();
  }

  receive(frame: PresenceFrame): void {
    if (frame.actor.id === this.actorId) return;
    const id = JSON.stringify([frame.actor.id, frame.sessionId]);
    const prior = this.peers.get(id);
    prior?.cancel();
    this.peers.delete(id);
    if (frame.value !== null) {
      const data = copy({ actorId: frame.actor.id, name: frame.actor.name, value: frame.value });
      this.peers.set(id, {
        data,
        cancel: this.clock.schedule(expiry, () => {
          this.peers.delete(id);
          this.publish();
        }),
      });
    }
    if (prior || frame.value !== null) this.publish();
  }

  private members(): Members {
    const latest = new Map<string, Members[number]>();
    for (const { data } of this.peers.values()) latest.set(data.actorId, data);
    return Object.freeze([...latest.values()]);
  }

  private publish(): void {
    this.changes.emit(this.members());
  }

  private flush(): void {
    if (this.own === undefined || !this.send || this.timer) return;
    const now = this.clock.now();
    const delay = interval - (now - this.sentAt);
    if (delay > 0) {
      this.timer = this.clock.schedule(delay, () => {
        this.timer = undefined;
        this.flush();
      });
      return;
    }
    this.sentAt = now;
    this.send({ t: "presence.set", value: this.own });
  }
}
