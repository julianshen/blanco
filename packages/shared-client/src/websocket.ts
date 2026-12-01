import {
  ASSET_MEDIA_TYPES,
  CAPABILITIES,
  ENGINES,
  LIMITS,
  OP_TYPES,
  PROBLEM_CODES,
  RESOURCE_KINDS,
  ROLES,
} from "@blanco/model";
import type { ServerFrame } from "@blanco/model";
import type { ConnectionClose, Transport } from "./contracts";
import { Listeners, validHistoryDescription } from "./values";

type Socket = Pick<
  WebSocket,
  "readyState" | "addEventListener" | "removeEventListener" | "send" | "close"
>;

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function oneOf(value: unknown, choices: readonly string[]): boolean {
  return typeof value === "string" && choices.includes(value);
}

function stringFields(value: Record<string, unknown>, ...keys: string[]): boolean {
  return keys.every((key) => typeof value[key] === "string");
}

function watermark(value: unknown, minimum: number): boolean {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= minimum;
}

function actor(value: unknown): boolean {
  return record(value) && stringFields(value, "id", "name");
}

function asset(value: unknown): boolean {
  if (!record(value)) return false;
  const { id, name, sha256, mediaType, size, width, height } = value;
  return (
    typeof id === "string" &&
    id.length > 0 &&
    typeof name === "string" &&
    typeof sha256 === "string" &&
    /^[0-9a-f]{64}$/.test(sha256) &&
    oneOf(mediaType, ASSET_MEDIA_TYPES) &&
    typeof size === "number" &&
    watermark(size, 1) &&
    size <= LIMITS.assetBytes &&
    watermark(width, 1) &&
    watermark(height, 1)
  );
}

function problem(value: unknown): boolean {
  return (
    record(value) &&
    oneOf(value["code"], PROBLEM_CODES) &&
    stringFields(value, "message", "requestId") &&
    typeof value["retryable"] === "boolean" &&
    (value["affected"] === undefined ||
      (Array.isArray(value["affected"]) &&
        value["affected"].every((id: unknown) => typeof id === "string")))
  );
}

function presence(value: unknown): boolean {
  if (value === null) return true;
  if (
    !record(value) ||
    !oneOf(value["device"], ["desktop", "phone", "tablet"]) ||
    !Array.isArray(value["selection"]) ||
    !value["selection"].every((id: unknown) => typeof id === "string")
  )
    return false;
  const cursor = value["cursor"];
  if (
    cursor !== undefined &&
    (!record(cursor) || !Number.isFinite(cursor["x"]) || !Number.isFinite(cursor["y"]))
  )
    return false;
  const view = value["view"];
  if (view !== undefined) {
    if (
      !record(view) ||
      typeof view["zoom"] !== "number" ||
      !Number.isFinite(view["zoom"]) ||
      view["zoom"] <= 0
    )
      return false;
    const center = view["center"];
    if (!record(center) || !Number.isFinite(center["x"]) || !Number.isFinite(center["y"]))
      return false;
  }
  const text = value["text"];
  if (text !== undefined) {
    if (
      !record(text) ||
      !stringFields(text, "anchor") ||
      (text["head"] !== undefined && !stringFields(text, "head"))
    )
      return false;
    const at = text["at"];
    if (!record(at) || !stringFields(at, "field")) return false;
    if (typeof at["nodeId"] === "string") {
      if (at["edgeId"] !== undefined || (at["partId"] !== undefined && !stringFields(at, "partId")))
        return false;
    } else if (
      !stringFields(at, "edgeId") ||
      at["nodeId"] !== undefined ||
      at["partId"] !== undefined
    )
      return false;
  }
  return value["following"] === undefined || stringFields(value, "following");
}

/** Validates envelope fields before the state machine can use them. applyOps checks op bodies. */
function validFrame(value: unknown): value is ServerFrame {
  if (!record(value)) return false;
  const epoch = watermark(value["epoch"], 1);
  switch (value["t"]) {
    case "welcome":
      return (
        epoch &&
        watermark(value["head"], 0) &&
        actor(value["actor"]) &&
        oneOf(value["role"], ROLES) &&
        oneOf(value["engine"], ENGINES) &&
        stringFields(value, "rulesVersion", "sessionId") &&
        Array.isArray(value["capabilities"]) &&
        value["capabilities"].every((item: unknown) => oneOf(item, CAPABILITIES))
      );
    case "ready":
      return epoch && watermark(value["seq"], 0);
    case "reset":
      return epoch && watermark(value["seq"], 0) && stringFields(value, "stateUrl");
    case "commit":
      return (
        epoch &&
        watermark(value["seq"], 1) &&
        watermark(value["at"], 0) &&
        actor(value["actor"]) &&
        stringFields(value, "txnId") &&
        (value["description"] === undefined || validHistoryDescription(value["description"])) &&
        (value["assets"] === undefined ||
          (Array.isArray(value["assets"]) && value["assets"].every(asset))) &&
        Array.isArray(value["ops"]) &&
        value["ops"].every((op: unknown) => record(op) && oneOf(op["op"], OP_TYPES))
      );
    case "ack":
      return (
        epoch &&
        watermark(value["seq"], 1) &&
        stringFields(value, "txnId") &&
        oneOf(value["outcome"], ["applied", "partial", "noop"]) &&
        (value["skipped"] === undefined ||
          (Array.isArray(value["skipped"]) &&
            value["skipped"].every(
              (item: unknown) => record(item) && stringFields(item, "id", "field", "reason"),
            )))
      );
    case "reject":
      return stringFields(value, "txnId") && problem(value["problem"]);
    case "error":
      return problem(value["problem"]);
    case "role.changed":
      return value["role"] === null || oneOf(value["role"], ROLES);
    case "pong":
      return stringFields(value, "nonce");
    case "presence.set":
      return actor(value["actor"]) && stringFields(value, "sessionId") && presence(value["value"]);
    case "resource.changed":
      return oneOf(value["kind"], RESOURCE_KINDS) && stringFields(value, "id");
    default:
      return false;
  }
}

/** [draft] Browser JSON transport. */
export function createWebSocketTransport(
  makeSocket: (url: string) => Socket = (url) => new WebSocket(url),
): Transport {
  return {
    connect(url) {
      const socket = makeSocket(url);
      const messages = new Listeners<ServerFrame>();
      const closes = new Listeners<ConnectionClose>();
      const buffered: string[] = [];
      let stopped = false;

      function stop(close: ConnectionClose = { code: 1006, reason: "" }): void {
        if (stopped) return;
        stopped = true;
        buffered.length = 0;
        socket.removeEventListener("open", onOpen);
        socket.removeEventListener("message", onMessage);
        socket.removeEventListener("error", onError);
        socket.removeEventListener("close", onSocketClose);
        if (socket.readyState < 2) socket.close();
        messages.clear();
        closes.emit(close);
        closes.clear();
      }

      function onOpen(): void {
        try {
          for (const message of buffered.splice(0)) socket.send(message);
        } catch {
          stop();
        }
      }

      function onError(): void {
        stop();
      }

      function onSocketClose(event: CloseEvent): void {
        const code = (event as Event & { readonly code?: unknown }).code;
        const reason = (event as Event & { readonly reason?: unknown }).reason;
        stop({
          code: typeof code === "number" ? code : 1006,
          reason: typeof reason === "string" ? reason : "",
        });
      }

      function onMessage(event: MessageEvent<unknown>): void {
        if (
          typeof event.data !== "string" ||
          new TextEncoder().encode(event.data).byteLength > LIMITS.frameBytes
        ) {
          stop();
          return;
        }
        let frame: unknown;
        try {
          frame = JSON.parse(event.data);
        } catch {
          stop();
          return;
        }
        if (validFrame(frame)) messages.emit(frame);
        else if (!(record(frame) && frame["t"] === "presence.set")) stop();
      }

      socket.addEventListener("open", onOpen);
      socket.addEventListener("message", onMessage);
      socket.addEventListener("error", onError);
      socket.addEventListener("close", onSocketClose);
      return {
        send(frame) {
          if (stopped || socket.readyState > 1) throw new Error("The room socket is closed");
          const data = JSON.stringify(frame);
          if (socket.readyState === 0) buffered.push(data);
          else socket.send(data);
        },
        close: stop,
        onMessage: (listener) => messages.add(listener),
        onClose: (listener) => closes.add(listener),
      };
    },
  };
}
