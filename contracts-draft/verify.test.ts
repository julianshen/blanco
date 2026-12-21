import type { Editor } from "@blanco/editor";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Ajv2020, type ValidateFunction } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import {
  ASSET_MEDIA_TYPES,
  connectorStyles,
  CAPABILITIES,
  CLIENT_FRAME_TYPES,
  ENGINES,
  HTTP_BODY_NAMES,
  LIMITS,
  LINKABLE_TYPES,
  OPERATIONS,
  OP_TYPES,
  PROBLEM_CODES,
  ROLES,
  SERVER_FRAME_TYPES,
  type ClientFrame,
  type HttpBodies,
  type Op,
  type Operation,
  type Problem,
  type SceneNode,
  type ServerFrame,
} from "@blanco/model";
import { LOCAL_STORES, REOPEN_ORDER, WRITE_GROUPS } from "@blanco/local";
import { DOMAIN_COMMANDS } from "./src/domains";
import { buildOpenApi } from "./src/openapi";

const here = path.dirname(fileURLToPath(import.meta.url));
const BASE = "https://blanco.invalid/contracts-draft/v1/";

function readJson(relative: string): unknown {
  return JSON.parse(fs.readFileSync(path.join(here, relative), "utf8"));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function at(value: unknown, ...keys: string[]): unknown {
  let current = value;
  for (const key of keys) {
    current = isRecord(current) ? current[key] : undefined;
  }
  return current;
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

const SCHEMA_FILES = [
  "http.schema.json",
  "model.schema.json",
  "scene.schema.json",
  "manifest.schema.json",
  "client-frame.schema.json",
  "server-frame.schema.json",
  "checkpoint.schema.json",
  "domains.schema.json",
];

const schemas = new Map(SCHEMA_FILES.map((file) => [file, readJson(`schemas/${file}`)]));
const ajv = new Ajv2020({ allErrors: true, strict: true });
for (const schema of schemas.values()) {
  ajv.addSchema(schema as object);
}

function validator(ref: string): ValidateFunction {
  const found = ajv.getSchema(BASE + ref);
  if (!found) throw new Error(`No schema at ${ref}`);
  return found;
}

function problems(ref: string, data: unknown): string[] {
  const validate = validator(ref);
  return validate(data)
    ? []
    : (validate.errors ?? []).map((e) => `${e.instancePath} ${e.message ?? ""}`);
}

it("X-03: hosts report one viewport size", () => {
  const args: Parameters<Editor["setViewport"]> = [{ width: 800, height: 600 }];
  const arity: 1 = args.length;
  expect(arity).toBe(1);
  expect(validator("model.schema.json#/$defs/viewportSize")(args[0])).toBe(true);
});

const scene = readJson("examples/scene.json");
const frames = fs
  .readFileSync(path.join(here, "examples/move-card.ndjson"), "utf8")
  .split("\n")
  .filter((line) => line.length > 0)
  .map((line) => JSON.parse(line) as unknown);

function discriminators(schema: unknown, key: string): unknown[] {
  return list(at(schema, "oneOf")).map((branch) => at(branch, "properties", key, "const"));
}

describe("local store layout (R-20)", () => {
  const names = Object.keys(LOCAL_STORES);

  it("arch p12: every write group and the reopen order name declared stores", () => {
    for (const stores of Object.values(WRITE_GROUPS)) {
      for (const store of stores) expect(names).toContain(store);
    }
    for (const store of REOPEN_ORDER) expect(names).toContain(store);
  });

  it("arch p12: reopening reads the lease first and the snapshot before the journal", () => {
    expect(REOPEN_ORDER[0]).toBe("leases");
    expect(REOPEN_ORDER.indexOf("edges")).toBeLessThan(REOPEN_ORDER.indexOf("journal"));
    expect(REOPEN_ORDER.indexOf("journal")).toBeLessThan(REOPEN_ORDER.indexOf("drafts"));
  });

  it("arch p12: journal and outbox share a key so one record serves recovery and resend", () => {
    expect(LOCAL_STORES.outbox.keyPath).toEqual(LOCAL_STORES.journal.keyPath);
  });
});

describe("schemas", () => {
  it.each(SCHEMA_FILES)("%s compiles under JSON Schema 2020-12", (file) => {
    expect(at(schemas.get(file), "$id")).toBe(BASE + file);
    expect(() => validator(file)).not.toThrow();
  });
});

it("R-28 G-15: scene, submit and commit support optional creator member IDs", () => {
  const fixture = readJson("examples/creator-scene.json");
  const [node, legacy] = list(at(fixture, "nodes"));
  expect(at(node, "createdBy")).toBe("ian");
  expect(at(legacy, "createdBy")).toBeUndefined();
  expect(problems("scene.schema.json", fixture)).toEqual([]);
  if (!isRecord(node)) throw new Error("Missing attributed fixture node");
  const op = { op: "node.add", node };
  expect(problems("model.schema.json#/$defs/op", op)).toEqual([]);
  expect(
    problems("model.schema.json#/$defs/op", { ...op, node: { ...node, createdBy: 42 } }),
  ).not.toEqual([]);
});

it("Owner request G-18 hard rules 10 and 11: fill schemas constrain only known core v1 styles", () => {
  const fixture = readJson("examples/fill-pattern-scene.json");
  expect(problems("scene.schema.json", fixture)).toEqual([]);
  const [, shape] = list(at(fixture, "nodes"));
  if (!isRecord(shape)) throw new Error("Missing styled shape");
  const submitted = (node: unknown) =>
    problems("model.schema.json#/$defs/op", { op: "node.add", node });
  for (const fill of ["accent", "danger", "surface.brand", "warning"]) {
    expect(submitted({ ...shape, props: { fill } }), fill).toEqual([]);
  }
  expect(
    submitted({ ...shape, props: { fill: "#abc", fillPattern: "hatch", fillOpacity: 50 } }),
  ).not.toEqual([]);
  expect(
    submitted({ ...shape, props: { fill: "#a1b2c3", fillPattern: "hatch", fillOpacity: 30 } }),
  ).not.toEqual([]);
  expect(
    submitted({ ...shape, v: 2, props: { fill: { vendor: ["opaque"] }, fillPattern: "future" } }),
  ).toEqual([]);
});

describe("TR-46 fixtures (arch p16)", () => {
  it("scene.json conforms to the scene schema", () => {
    expect(problems("scene.schema.json", scene)).toEqual([]);
  });

  it("scene.json passes the semantic checks of arch p5", () => {
    const nodes = list(at(scene, "nodes"));
    const ids = nodes.map((node) => at(node, "id"));
    expect(new Set(ids).size).toBe(ids.length);
    const parentOf = new Map(nodes.map((node) => [at(node, "id"), at(node, "parentId")]));
    for (const [id, parent] of parentOf) {
      expect(parent === null || parentOf.has(parent), `parent of ${String(id)}`).toBe(true);
      const seen = new Set([id]);
      for (let up = parent; up !== null && up !== undefined; up = parentOf.get(up)) {
        expect(seen.has(up), `cycle through ${String(id)}`).toBe(false);
        seen.add(up);
      }
    }
  });

  it("starts with TR-46 in the doing column", () => {
    const card = list(at(scene, "nodes")).find((node) => at(node, "id") === "TR-46");
    expect(at(card, "parentId")).toBe("doing");
  });

  it("has six frames from hello to ack, each valid for its direction", () => {
    expect(frames.map((entry) => at(entry, "frame", "t"))).toEqual([
      "hello",
      "welcome",
      "ready",
      "submit",
      "commit",
      "ack",
    ]);
    for (const entry of frames) {
      const ref =
        at(entry, "dir") === "c2s" ? "client-frame.schema.json" : "server-frame.schema.json";
      expect(problems(ref, at(entry, "frame")), JSON.stringify(entry)).toEqual([]);
    }
  });

  it("moves TR-46 to review as seq 42 of epoch 3 under txn-ian-17", () => {
    const [hello, welcome, , submit, commit, ack] = frames.map((entry) => at(entry, "frame"));
    expect([at(hello, "epoch"), at(hello, "since")]).toEqual([3, 41]);
    expect([at(welcome, "epoch"), at(welcome, "head")]).toEqual([3, 41]);
    expect(at(submit, "txn", "id")).toBe("txn-ian-17");
    expect(at(submit, "txn", "baseSeq")).toBe(41);
    expect(list(at(submit, "txn", "ops"))[0]).toEqual({
      op: "node.place",
      id: "TR-46",
      parentId: "review",
      order: "h",
    });
    expect([at(commit, "seq"), at(commit, "txnId")]).toEqual([42, "txn-ian-17"]);
    expect(at(commit, "ops")).toEqual(at(submit, "txn", "ops"));
    expect([at(ack, "seq"), at(ack, "txnId"), at(ack, "outcome")]).toEqual([
      42,
      "txn-ian-17",
      "applied",
    ]);
  });

  it("the Kanban manifest conforms and declares the types the scene uses", () => {
    const manifest = readJson("examples/kanban.manifest.json");
    expect(problems("manifest.schema.json", manifest)).toEqual([]);
    const used = new Set(list(at(scene, "nodes")).map((node) => at(node, "type")));
    expect(list(at(manifest, "shapeTypes")).sort()).toEqual([...used].sort());
  });

  it("a checkpoint built from the scene conforms", () => {
    const checkpoint = {
      format: "blanco-checkpoint",
      version: 1,
      boardId: "board-city",
      epoch: 3,
      seq: 41,
      engine: "yjs-v1",
      rulesVersion: "blanco.kanban@1.0.0",
      digest: "0".repeat(64),
      scene,
      tombstones: [],
      engineState: [{ at: { nodeId: "TR-46", field: "acceptance" }, data: "AA==" }],
    };
    expect(problems("checkpoint.schema.json", checkpoint)).toEqual([]);
  });
});

describe("negative fixtures (T-01, T-03)", () => {
  const node = list(at(scene, "nodes"))[0];
  const withNode = (patch: Record<string, unknown>): unknown => ({
    ...(scene as object),
    nodes: [{ ...(node as object), ...patch }],
  });
  const submit = (ops: unknown[]): unknown => ({
    t: "submit",
    txn: { boardId: "board-city", epoch: 3, baseSeq: 41, id: "txn-x", ops },
  });
  const place = { op: "node.place", id: "TR-46", parentId: "review", order: "h" };

  it.each([
    ["zero width", withNode({ pose: { x: 0, y: 0, w: 0, h: 10, r: 0 } })],
    ["missing order", withNode({ order: undefined })],
    ["order key ending in 0", withNode({ order: "a0" })],
    ["uppercase order key", withNode({ order: "H" })],
    ["unnamespaced type", withNode({ type: "card" })],
    ["unknown node property", withNode({ zIndex: 3 })],
    ["wrong format", { ...(scene as object), format: "excalidraw" }],
    ["newer major version", { ...(scene as object), version: 2 }],
  ])("scene schema rejects %s", (_name, data) => {
    expect(problems("scene.schema.json", data)).not.toEqual([]);
  });

  it.each([
    ["an unknown operation", submit([{ op: "board.overwrite", scene }])],
    ["an empty transaction", submit([])],
    [
      `more than ${String(LIMITS.opsPerTransaction)} operations`,
      submit(Array.from({ length: 101 }, () => place)),
    ],
    [
      "epoch 0 in a transaction",
      { t: "submit", txn: { boardId: "b", epoch: 0, baseSeq: 0, id: "t", ops: [place] } },
    ],
    ["a server frame sent by a client", { t: "commit", epoch: 3, seq: 42 }],
    ["hello without a ticket", { t: "hello", protocol: 2, epoch: 0, since: 0 }],
    [
      "hello with no baseline and a watermark",
      { t: "hello", ticket: "x", protocol: 2, epoch: 0, since: 41 },
    ],
  ])("client frame schema rejects %s", (_name, data) => {
    expect(problems("client-frame.schema.json", data)).not.toEqual([]);
  });

  it.each([
    ["a protocol-relative URL", "//outside.example/checkpoint"],
    ["a backslash authority", "/\\outside.example/checkpoint"],
    ["an absolute URL", "https://outside.example/checkpoint"],
  ])("server frame schema rejects reset to %s (arch p18 same-origin)", (_name, stateUrl) => {
    const reset = { t: "reset", epoch: 3, seq: 41, stateUrl };
    expect(problems("server-frame.schema.json", reset)).not.toEqual([]);
  });

  it("server frame schema accepts reset to an origin-relative path", () => {
    const reset = { t: "reset", epoch: 3, seq: 41, stateUrl: "/api/v1/boards/board-city/state" };
    expect(problems("server-frame.schema.json", reset)).toEqual([]);
  });

  it("every accepted part text address maps to an accepted text key", () => {
    const pointer = "model.schema.json#/$defs/textAddress";
    expect(problems(pointer, { nodeId: "n", partId: "p/q", field: "label" })).not.toEqual([]);
    expect(problems(pointer, { nodeId: "n", partId: "p", field: "label" })).toEqual([]);
    expect(problems("model.schema.json#/$defs/texts", { "p/label": "x" })).toEqual([]);
  });

  it("a labelled edge can be created and its label addressed", () => {
    const put = {
      op: "edge.put",
      id: "e1",
      type: "blanco.core.edge",
      v: 1,
      a: { kind: "point", x: 0, y: 0 },
      b: { kind: "point", x: 10, y: 0 },
      order: "h",
      props: {},
      texts: { label: "yes" },
    };
    expect(problems("model.schema.json#/$defs/op", put)).toEqual([]);
    const address = { edgeId: "e1", field: "label" };
    expect(problems("model.schema.json#/$defs/textAddress", address)).toEqual([]);
  });

  it("accepts the baseline request hello with epoch 0 and since 0 (arch p18)", () => {
    const hello = { t: "hello", ticket: "x", protocol: 2, epoch: 0, since: 0 };
    expect(problems("client-frame.schema.json", hello)).toEqual([]);
  });
});

describe("TypeScript declarations and schemas agree", () => {
  const model = schemas.get("model.schema.json");

  it.each([
    [
      "client frame types",
      discriminators(schemas.get("client-frame.schema.json"), "t"),
      CLIENT_FRAME_TYPES,
    ],
    [
      "server frame types",
      discriminators(schemas.get("server-frame.schema.json"), "t"),
      SERVER_FRAME_TYPES,
    ],
    ["operation types", discriminators(at(model, "$defs", "op"), "op"), OP_TYPES],
    ["roles", list(at(model, "$defs", "role", "enum")), ROLES],
    ["capabilities", list(at(model, "$defs", "capability", "enum")), CAPABILITIES],
    ["engines", list(at(model, "$defs", "engine", "enum")), ENGINES],
    [
      "problem codes",
      list(at(model, "$defs", "problem", "properties", "code", "enum")),
      PROBLEM_CODES,
    ],
    [
      "asset media types",
      list(at(model, "$defs", "asset", "properties", "mediaType", "enum")),
      ASSET_MEDIA_TYPES,
    ],
    [
      "domain commands",
      Object.keys(at(schemas.get("domains.schema.json"), "$defs", "inputs") ?? {}),
      DOMAIN_COMMANDS,
    ],
  ])("%s", (_name, fromSchema, fromTypes) => {
    expect(fromSchema).toEqual([...fromTypes]);
  });

  it("schema limits match LIMITS", () => {
    expect(at(model, "$defs", "txn", "properties", "ops", "maxItems")).toBe(
      LIMITS.opsPerTransaction,
    );
    expect(at(model, "$defs", "asset", "properties", "size", "maximum")).toBe(LIMITS.assetBytes);
  });
});

describe("domain command inputs (arch p20, p21)", () => {
  const samples: Record<(typeof DOMAIN_COMMANDS)[number], unknown> = {
    "blanco.org.reparent": { positionId: "eng-director", managerId: "gm" },
    "blanco.workshop.vote": { roundId: "round-1", ideaId: "idea-walking-time", delta: 1 },
    "blanco.kanban.move": { cardId: "TR-46", columnId: "review", position: { at: "first" } },
    "blanco.architecture.connect": {
      edgeId: "e1",
      from: { nodeId: "job-queue", portId: "out" },
      to: { nodeId: "image-worker", portId: "in" },
      event: "image.ready",
    },
    "blanco.flow.insertStep": {
      edgeId: "e1",
      stepId: "s9",
      newEdgeId: "e2",
      laneId: "reviewer",
      kind: "activity",
    },
    "blanco.sequence.reorder": {
      eventId: "m3",
      position: { at: "after", id: "m2" },
      fragmentId: null,
    },
    "blanco.rack.mount": {
      equipmentId: "eq-1",
      rackId: "R02",
      startU: 7,
      heightU: 2,
      face: "front",
    },
    "blanco.fab.placeEquipment": {
      planId: "plan-b",
      equipmentId: "EQ-L07",
      x: 8200,
      y: 5100,
      rotation: 90,
      unit: "mm",
    },
  };

  it("U-07: unmounting needs no slot, and U-05: a step may be outside every lane", () => {
    const inputs = "domains.schema.json#/$defs/inputs";
    const unmount = { equipmentId: "eq-1", rackId: null };
    expect(problems(`${inputs}/blanco.rack.mount`, unmount)).toEqual([]);
    const step = { edgeId: "e1", stepId: "s9", newEdgeId: "e2", laneId: null, kind: "activity" };
    expect(problems(`${inputs}/blanco.flow.insertStep`, step)).toEqual([]);
  });

  it.each(DOMAIN_COMMANDS)("%s accepts its sample and rejects an empty input", (command) => {
    const pointer = `domains.schema.json#/$defs/inputs/${command}`;
    expect(problems(pointer, samples[command])).toEqual([]);
    expect(problems(pointer, {})).not.toEqual([]);
  });
});

const inviteDescription = {
  inviteId: "invite-1",
  role: "editor",
  expiresAt: 1_800_000_000_000,
  maxUses: 1,
  useCount: 0,
  revokedAt: null,
} as const;
const memberDescription = { memberId: "yuki", role: "editor" } as const;

const inviteMemberBodies = {
  listInvitesResponse: { invites: [inviteDescription] },
  createInviteRequest: { role: "editor", expiresAt: inviteDescription.expiresAt },
  createInviteResponse: { invite: inviteDescription, secret: "opaque-secret" },
  revokeInviteResponse: { inviteId: "invite-1", revokedAt: 1_700_000_000_000 },
  redeemInviteRequest: { secret: "opaque-secret" },
  redeemInviteResponse: { boardId: "board-city", role: "editor" },
  listMembersResponse: { members: [memberDescription] },
  setMemberRoleRequest: { role: "owner" },
  setMemberRoleResponse: { member: { ...memberDescription, role: "owner" } },
  removeMemberResponse: { memberId: "viewer" },
} satisfies Partial<HttpBodies>;

describe("TASK-66: invite and member HTTP contracts", () => {
  const expectations = [
    [
      "listInvites",
      "get",
      "/boards/{boardId}/invites",
      "owner",
      false,
      null,
      "listInvitesResponse",
    ],
    [
      "createInvite",
      "post",
      "/boards/{boardId}/invites",
      "owner",
      true,
      "createInviteRequest",
      "createInviteResponse",
    ],
    [
      "revokeInvite",
      "delete",
      "/boards/{boardId}/invites/{inviteId}",
      "owner",
      true,
      null,
      "revokeInviteResponse",
    ],
    [
      "redeemInvite",
      "post",
      "/invites/redeem",
      "authenticated",
      true,
      "redeemInviteRequest",
      "redeemInviteResponse",
    ],
    [
      "listMembers",
      "get",
      "/boards/{boardId}/members",
      "viewer",
      false,
      null,
      "listMembersResponse",
    ],
    [
      "setMemberRole",
      "patch",
      "/boards/{boardId}/members/{memberId}",
      "owner",
      true,
      "setMemberRoleRequest",
      "setMemberRoleResponse",
    ],
    [
      "removeMember",
      "delete",
      "/boards/{boardId}/members/{memberId}",
      "owner",
      true,
      null,
      "removeMemberResponse",
    ],
  ] as const;

  it.each(expectations)(
    "publishes %s with its method, role and bodies",
    (id, method, path, role, idempotent, request, response) => {
      const document = buildOpenApi();
      const operation = at(document, "paths", path, method);
      expect(at(operation, "operationId")).toBe(id);
      expect(at(operation, "x-min-role")).toBe(role);
      expect(at(operation, "security")).toEqual([{ hostToken: [] }]);
      const params = list(at(operation, "parameters"));
      expect(params.some((entry) => at(entry, "in") === "query")).toBe(false);
      const key = params.find((entry) => at(entry, "name") === "Idempotency-Key");
      expect(key !== undefined).toBe(idempotent);
      if (idempotent) expect(at(key, "required")).toBe(method === "post");
      if (request === null) expect(at(operation, "requestBody")).toBeUndefined();
      else {
        expect(at(operation, "requestBody", "required")).toBe(true);
        expect(at(operation, "requestBody", "content", "application/json", "schema", "$ref")).toBe(
          `schemas/http.schema.json#/$defs/${request}`,
        );
      }
      expect(
        at(operation, "responses", "2XX", "content", "application/json", "schema", "$ref"),
      ).toBe(`schemas/http.schema.json#/$defs/${response}`);
      expect(
        at(operation, "responses", "default", "content", "application/json", "schema", "$ref"),
      ).toBe("#/components/schemas/Problem");
    },
  );

  it.each(Object.entries(inviteMemberBodies))(
    "%s accepts its typed sample and rejects extra fields",
    (name, body) => {
      const pointer = `http.schema.json#/$defs/${name}`;
      expect(problems(pointer, body)).toEqual([]);
      expect(problems(pointer, { ...body, extra: "unexpected" })).not.toEqual([]);
      if (name !== "createInviteResponse" && name !== "redeemInviteRequest")
        expect(problems(pointer, { ...body, secret: "opaque-secret" })).not.toEqual([]);
    },
  );

  it("rejects missing and unknown roles, and reserves owner for member management", () => {
    for (const role of [...ROLES, "administrator", undefined]) {
      const invite = { role, expiresAt: inviteDescription.expiresAt };
      const member = { role };
      expect(problems("http.schema.json#/$defs/createInviteRequest", invite).length === 0).toBe(
        role === "editor" || role === "viewer" || role === "commenter",
      );
      expect(problems("http.schema.json#/$defs/setMemberRoleRequest", member).length === 0).toBe(
        ROLES.some((known) => role === known),
      );
    }
    expect(
      problems("http.schema.json#/$defs/redeemInviteResponse", {
        boardId: "board-city",
        role: "owner",
      }),
    ).not.toEqual([]);
  });

  it("limits invitation uses and checks expiry shape", () => {
    const pointer = "http.schema.json#/$defs/createInviteRequest";
    const request = inviteMemberBodies.createInviteRequest;
    expect(problems(pointer, { ...request, maxUses: 3 })).toEqual([]);
    for (const maxUses of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, null])
      expect(problems(pointer, { ...request, maxUses })).not.toEqual([]);
    for (const expiresAt of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1, null, undefined])
      expect(problems(pointer, { ...request, expiresAt })).not.toEqual([]);
  });

  it("keeps credentials out of nested descriptions and requires the body secret", () => {
    const leaking = { ...inviteDescription, secret: "opaque-secret" };
    expect(
      problems("http.schema.json#/$defs/listInvitesResponse", { invites: [leaking] }),
    ).not.toEqual([]);
    expect(
      problems("http.schema.json#/$defs/createInviteResponse", {
        invite: leaking,
        secret: "opaque-secret",
      }),
    ).not.toEqual([]);
    expect(
      problems("http.schema.json#/$defs/listMembersResponse", {
        members: [{ ...memberDescription, secret: "opaque-secret" }],
      }),
    ).not.toEqual([]);
    for (const body of [{}, { secret: "" }, { ticket: "opaque-secret" }])
      expect(problems("http.schema.json#/$defs/redeemInviteRequest", body)).not.toEqual([]);
    expect(
      problems("http.schema.json#/$defs/createInviteResponse", { invite: inviteDescription }),
    ).not.toEqual([]);
  });
});

describe("HTTP operations (arch p17)", () => {
  it("operation ids are unique", () => {
    const ids = OPERATIONS.map((operation) => operation.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("no two operations share a method and path", () => {
    const keys = OPERATIONS.map((operation) => `${operation.method} ${operation.path}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("every body an operation names is a compiled schema", () => {
    for (const operation of OPERATIONS as readonly Operation[]) {
      for (const ref of [operation.request, operation.response]) {
        if (ref !== undefined) expect(() => validator(ref), operation.id).not.toThrow();
      }
    }
  });

  const sampleVersion: HttpBodies["createVersionResponse"]["version"] = {
    versionId: "version-1",
    boardId: "board-city",
    name: "Before editing",
    checkpointId: "checkpoint-1",
    epoch: 2,
    seq: 12,
    createdBy: "ian",
    createdAt: 1_700_000_000_000,
    restoredFrom: null,
    assetIds: ["asset-1"],
  };

  it("a typed sample of every drafted body validates (arch p17, product p24)", () => {
    const policy = { native: "viewer", image: "viewer", clipboard: "none" } as const;
    const board: HttpBodies["board"] = {
      boardId: "board-city",
      title: "City Guide Launch",
      epoch: 3,
      head: 41,
      role: "editor",
      capabilities: ["presence", "history"],
      exportPolicy: policy,
      assets: [],
    };
    const comment = {
      id: "comment-1",
      authorId: "owner",
      body: "Hello",
      createdAt: 1000,
      editedAt: null,
    };
    const thread = {
      id: "thread-1",
      anchor: { kind: "part", nodeId: "card", partId: "label" } as const,
      lastWorld: { x: 14, y: -20 },
      targetMissing: true,
      createdBy: "owner",
      createdAt: 1000,
      resolvedAt: null,
      comments: [comment],
    };
    const samples: HttpBodies = {
      myHistoryResponse: {
        boardId: "board-a",
        actorId: "ian",
        epoch: 1,
        asOfSeq: 0,
        revision: 0,
        undo: { kind: "unavailable", reason: "empty" },
        redo: { kind: "unavailable", reason: "empty" },
      },
      health: { status: "ok" },
      demoSessionRequest: { identity: "ian" },
      demoSession: { token: "t", actor: { id: "ian", name: "Ian" }, expiresAt: 1 },
      createBoardRequest: { title: "City Guide Launch" },
      exportPolicy: policy,
      board,
      renameBoardRequest: { title: "City Guide", expectedEpoch: 3, expectedSeq: 41 },
      sessionTicket: {
        ticket: "one-use",
        expiresAt: 1,
        channels: { ws: "/api/v1/boards/board-city/ws" },
        epoch: 3,
        head: 41,
        role: "editor",
      },
      reserveAssetRequest: {
        assetId: "asset-1",
        sha256: "a".repeat(64),
        mediaType: "image/png",
        bytes: 1024,
        preview: { sha256: "b".repeat(64), mediaType: "image/webp", bytes: 128 },
      },
      assetReservation: {
        assetId: "asset-1",
        status: "pending",
        contentPath: "/api/v1/boards/board-city/assets/asset-1/content",
        previewContentPath: "/api/v1/boards/board-city/assets/asset-1/content?variant=preview",
      },
      listActivityResponse: {
        entries: [
          {
            id: "activity-1",
            actor: { id: "ian", name: "Ian" },
            at: 1,
            kind: "commit",
            affected: ["TR-46"],
            outcome: "applied",
            description: "Move card",
          },
        ],
        next: "cursor",
      },
      listVersionsResponse: { versions: [sampleVersion] },
      createVersionRequest: { name: "Before editing" },
      createVersionResponse: { version: sampleVersion },
      previewRestoreResponse: {
        version: sampleVersion,
        expectedEpoch: 3,
        expectedSeq: 41,
        stateUrl: "/api/v1/boards/board-city/state?epoch=2&seq=12",
      },
      restoreRequest: { expectedEpoch: 3, expectedSeq: 41 },
      restoreVersionResponse: { versionId: "version-1", epoch: 4, head: 0 },
      ...inviteMemberBodies,
      listThreadsResponse: { threads: [thread] },
      createThreadRequest: { anchor: thread.anchor, body: "Hello" },
      threadResponse: { thread },
      setThreadStateRequest: { resolved: false },
      commentWriteRequest: { body: "Reply" },
      commentResponse: { comment },
      deleteCommentResponse: { commentId: comment.id },
    };
    expect(Object.keys(samples).sort()).toEqual([...HTTP_BODY_NAMES].sort());
    for (const name of HTTP_BODY_NAMES) {
      const pointer = `http.schema.json#/$defs/${name}`;
      expect(problems(pointer, samples[name]), name).toEqual([]);
      if (name !== "createVersionRequest") expect(problems(pointer, {}), name).not.toEqual([]);
    }
  });

  it("openapi.json is the document built from the operation table", () => {
    const file = path.join(here, "openapi.json");
    const built = buildOpenApi();
    if (process.env["WRITE_OPENAPI"] === "1") {
      fs.writeFileSync(file, `${JSON.stringify(built, null, 2)}\n`);
    }
    expect(readJson("openapi.json")).toEqual(JSON.parse(JSON.stringify(built)));
  });

  it("TASK-83: activity is bounded metadata and its notice carries kind and ID only", () => {
    const pointer = "http.schema.json#/$defs/listActivityResponse";
    const entry = {
      id: "change-1",
      actor: { id: "yuki", name: "Yuki" },
      at: 2,
      kind: "commit",
      affected: ["TR-46"],
      outcome: "applied",
    } as const;
    expect(problems(pointer, { entries: [entry], next: null })).toEqual([]);
    expect(
      problems(pointer, { entries: Array.from({ length: 26 }, () => entry), next: null }),
    ).not.toEqual([]);
    expect(problems(pointer, { entries: [{ ...entry, scene: {} }], next: null })).not.toEqual([]);
    expect(
      problems(pointer, {
        entries: [{ ...entry, kind: "version", description: "No" }],
        next: null,
      }),
    ).not.toEqual([]);
    const notice = { t: "resource.changed", kind: "activity", id: entry.id } satisfies ServerFrame;
    expect(problems("server-frame.schema.json", notice)).toEqual([]);
    expect(problems("server-frame.schema.json", { ...notice, entry })).not.toEqual([]);
  });

  it("TASK-82: version routes describe the bodies returned by the server", () => {
    const preview = {
      version: sampleVersion,
      expectedEpoch: 3,
      expectedSeq: 41,
      stateUrl: "/api/v1/boards/board-city/state?epoch=2&seq=12",
    } satisfies HttpBodies["previewRestoreResponse"];
    expect(problems("http.schema.json#/$defs/createVersionRequest", {})).toEqual([]);
    expect(problems("http.schema.json#/$defs/restoreRequest", { expectedSeq: 41 })).not.toEqual([]);
    expect(problems("http.schema.json#/$defs/restoreRequest", { expectedEpoch: 3 })).not.toEqual(
      [],
    );
    expect(
      problems("http.schema.json#/$defs/previewRestoreResponse", {
        ...preview,
        stateUrl: "https://example.org/state",
      }),
    ).not.toEqual([]);
  });

  it("TASK-79: thread anchors use one shape and writes accept only their own fields", () => {
    const thread = "http.schema.json#/$defs/createThreadRequest";
    for (const anchor of [
      { kind: "point", at: { x: 14, y: -20 } },
      { kind: "node", nodeId: "card" },
      { kind: "part", nodeId: "card", partId: "label" },
    ]) {
      expect(problems(thread, { anchor, body: "Hello" })).toEqual([]);
    }
    for (const anchor of [
      { kind: "node", nodeId: "card", at: { x: 0, y: 0 } },
      { kind: "part", nodeId: "card" },
      { kind: "point", at: { x: 1 } },
    ]) {
      expect(problems(thread, { anchor, body: "Hello" })).not.toEqual([]);
    }
    expect(
      problems(thread, { anchor: { kind: "node", nodeId: "card" }, body: "  \n " }),
    ).not.toEqual([]);
    expect(
      problems("http.schema.json#/$defs/commentWriteRequest", {
        body: "Reply",
        authorId: "forged",
      }),
    ).not.toEqual([]);
    expect(
      problems("http.schema.json#/$defs/setThreadStateRequest", { resolved: "true" }),
    ).not.toEqual([]);
  });

  it("TASK76-C02: getAsset defaults to preview and offers original", () => {
    expect(
      at(buildOpenApi(), "paths", "/boards/{boardId}/assets/{assetId}", "get", "parameters"),
    ).toContainEqual({
      name: "variant",
      in: "query",
      required: false,
      schema: { type: "string", enum: ["preview", "original"], default: "preview" },
    });
  });
});

describe("one typed sample of every operation and frame validates", () => {
  const card: SceneNode = {
    id: "TR-99",
    type: "blanco.kanban.card",
    v: 1,
    parentId: "doing",
    order: "t",
    pose: { x: 12, y: 196, w: 216, h: 64, r: 0 },
    props: { taskId: "TR-99" },
    texts: { title: "New card", "c1/label": "Checklist item" },
    assetIds: [],
  };
  const acceptance = { nodeId: "TR-46", field: "acceptance" };
  const actor = { id: "yuki", name: "Yuki" };
  const problem: Problem = {
    code: "RULE_VIOLATION",
    requestId: "req-1",
    retryable: false,
    message: "In Review is at its limit of 3 cards.",
    affected: ["TR-46"],
  };

  const ops: Op[] = [
    { op: "node.add", node: card },
    {
      op: "node.place",
      id: "TR-46",
      parentId: "review",
      order: "h",
      pose: { x: 12, y: 44, w: 216, h: 64, r: 0 },
      between: { after: null, before: "TR-38" },
    },
    { op: "node.remove", id: "TR-45" },
    { op: "node.lock", id: "TR-41", locked: true },
    { op: "node.assets", id: "TR-46", assetIds: ["asset-1"] },
    {
      op: "edge.put",
      id: "e1",
      type: "core.connector",
      v: 1,
      a: { kind: "bound", target: "TR-41", portId: "right", fallback: { x: 10, y: 10 } },
      b: { kind: "point", x: 300, y: 120 },
      order: "h",
      props: { route: "elbow", stroke: "presence.4", strokeWidth: "thick", dash: "dashed" },
    },
    { op: "edge.remove", id: "e1" },
    { op: "asset.attach", assetId: "asset-1" },
    { op: "field.set", target: "node", id: "TR-46", path: ["tags"], value: ["maps"] },
    { op: "field.unset", target: "node", id: "TR-46", path: ["deadline"] },
    { op: "text.edit", at: acceptance, engine: "yjs-v1", base: "AA==", data: "AQID" },
    {
      op: "text.replaceIf",
      at: acceptance,
      expectedHash: "a".repeat(64),
      text: "卡片顯示步行時間",
    },
    {
      op: "domain.run",
      command: "blanco.kanban.move",
      input: { cardId: "TR-46", columnId: "review", position: { at: "first" } },
    },
    { op: "history.undo", txnId: "txn-ian-17" },
    { op: "history.redo", txnId: "txn-ian-17" },
  ];

  const clientFrames: ClientFrame[] = [
    { t: "hello", ticket: "ticket", protocol: 2, epoch: 0, since: 0 },
    { t: "ping", nonce: "n1" },
    {
      t: "submit",
      txn: {
        boardId: "board-city",
        epoch: 3,
        baseSeq: 42,
        id: "txn-all",
        ops: ops.filter((op) => op.op !== "history.undo" && op.op !== "history.redo"),
        dependsOn: ["txn-ian-17"],
      },
    },
    {
      t: "presence.set",
      value: { device: "phone", selection: ["TR-46"], text: { at: acceptance, anchor: "AQ==" } },
    },
    { t: "presence.set", value: null },
  ];

  const serverFrames: ServerFrame[] = [
    {
      t: "welcome",
      epoch: 3,
      head: 42,
      role: "editor",
      capabilities: ["presence", "richTextMerge"],
      engine: "yjs-v1",
      rulesVersion: "blanco.kanban@1.0.0",
      actor,
      sessionId: "sess-yuki-phone",
    },
    { t: "reset", epoch: 4, seq: 0, stateUrl: "/api/v1/boards/board-city/state?epoch=4&seq=0" },
    { t: "ready", epoch: 4, seq: 0 },
    { t: "commit", epoch: 3, seq: 43, txnId: "txn-yuki-9", actor, ops, at: 1795867260000 },
    {
      t: "ack",
      txnId: "txn-ian-18",
      epoch: 3,
      seq: 44,
      outcome: "partial",
      skipped: [{ id: "TR-46", field: "placement", reason: "Moved since by Mei." }],
    },
    { t: "reject", txnId: "txn-ian-19", problem },
    { t: "pong", nonce: "n1" },
    {
      t: "presence.set",
      actor,
      sessionId: "sess-yuki-phone",
      value: { device: "phone", selection: [] },
    },
    { t: "presence.set", actor, sessionId: "sess-yuki-phone", value: null },
    { t: "role.changed", role: "viewer" },
    { t: "role.changed", role: null },
    { t: "resource.changed", kind: "thread", id: "thread-7" },
    { t: "error", problem: { ...problem, code: "RATE_LIMITED", retryable: true } },
  ];

  it("covers every operation type", () => {
    expect([...new Set(ops.map((op) => op.op))]).toEqual([...OP_TYPES]);
  });

  it.each(ops)("operation $op", (op) => {
    expect(problems("model.schema.json#/$defs/op", op)).toEqual([]);
  });

  it("covers every frame type", () => {
    expect([...new Set(clientFrames.map((frame) => frame.t))]).toEqual([...CLIENT_FRAME_TYPES]);
    expect([...new Set(serverFrames.map((frame) => frame.t))]).toEqual([...SERVER_FRAME_TYPES]);
  });

  it.each(clientFrames)("client frame $t", (frame) => {
    expect(problems("client-frame.schema.json", frame)).toEqual([]);
  });

  it.each(serverFrames)("server frame $t", (frame) => {
    expect(problems("server-frame.schema.json", frame)).toEqual([]);
  });

  it("TASK76-C01: commit assets carry complete scene metadata", () => {
    const server = serverFrames.find((frame) => frame.t === "commit");
    if (!server) throw new Error("Missing commit frame fixture");
    const commit: ServerFrame = {
      ...server,
      ops: [{ op: "asset.attach", assetId: "asset-1" }],
      assets: [
        {
          id: "asset-1",
          sha256: "a".repeat(64),
          name: "pixel.png",
          mediaType: "image/png",
          size: 128,
          width: 8,
          height: 4,
        },
      ],
    };
    expect(problems("server-frame.schema.json", commit)).toEqual([]);
    expect(
      problems("server-frame.schema.json", { ...commit, assets: [{ id: "asset-1" }] }),
    ).not.toEqual([]);
  });

  it.each([
    ["ordinary text", "Move card", true],
    ["literal comparison", "Compare 5 < 8", true],
    ["200 Unicode characters", "📍".repeat(200), true],
    ["201 Unicode characters", "📍".repeat(201), false],
    ["markup", "Move <strong>card</strong>", false],
    ["multiline markup", "Move card\n<!-- hidden -->", false],
    ["NUL character", "Move\0card", false],
    ["unpaired surrogate", "Move\uD800card", false],
    ["non-string", 7, false],
  ])(
    "TASK-61: both frame schemas enforce the same description contract (%s)",
    (_label, description, valid) => {
      const client = clientFrames.find((frame) => frame.t === "submit");
      const server = serverFrames.find((frame) => frame.t === "commit");
      if (!client || !server) throw new Error("Missing transaction frame fixture");
      const submit = { ...client, txn: { ...client.txn, description } };
      const commit = { ...server, description };
      expect(problems("client-frame.schema.json", submit).length === 0).toBe(valid);
      expect(problems("server-frame.schema.json", commit).length === 0).toBe(valid);
    },
  );

  it("TASK-61: typed transaction and commit descriptions remain optional", () => {
    const client = clientFrames.find((frame) => frame.t === "submit");
    const server = serverFrames.find((frame) => frame.t === "commit");
    if (!client || !server) throw new Error("Missing transaction frame fixture");
    const describedSubmit: ClientFrame = {
      ...client,
      txn: { ...client.txn, description: "Move card" },
    };
    const describedCommit: ServerFrame = { ...server, description: "Move card" };
    expect(problems("client-frame.schema.json", describedSubmit)).toEqual([]);
    expect(problems("server-frame.schema.json", describedCommit)).toEqual([]);
    expect(problems("client-frame.schema.json", client)).toEqual([]);
    expect(problems("server-frame.schema.json", server)).toEqual([]);
  });
});

it("R-25 T-06: protocol 2 and submit-only history revisions are required", () => {
  const hello = { t: "hello", ticket: "x", epoch: 0, since: 0 };
  expect(problems("client-frame.schema.json", { ...hello, protocol: 2 })).toEqual([]);
  expect(problems("client-frame.schema.json", { ...hello, protocol: 1 })).not.toEqual([]);
  const submit = (...ops: unknown[]) => ({
    t: "submit",
    txn: { boardId: "board-city", id: "attempt", epoch: 1, baseSeq: 0, ops },
  });
  for (const op of ["history.undo", "history.redo"]) {
    const target = { op, txnId: "first" };
    expect(
      problems("client-frame.schema.json", submit({ ...target, expectedRevision: 0 })),
    ).toEqual([]);
    expect(problems("client-frame.schema.json", submit(target))).not.toEqual([]);
    for (const expectedRevision of [-1, 0.5, "0"]) {
      expect(
        problems("client-frame.schema.json", submit({ ...target, expectedRevision })),
      ).not.toEqual([]);
    }
    expect(
      problems(
        "client-frame.schema.json",
        submit({ ...target, expectedRevision: 0 }, { ...target, expectedRevision: 1 }),
      ),
    ).not.toEqual([]);
    expect(problems("model.schema.json#/$defs/op", target)).toEqual([]);
  }
});

it("R-25 T-06: history reads validate both head shapes and reject extra or invalid fields", () => {
  const shape = "http.schema.json#/$defs/myHistoryResponse";
  const body = {
    boardId: "board-city",
    actorId: "ian",
    epoch: 1,
    asOfSeq: 2,
    revision: 1,
    undo: { kind: "target", txnId: "first" },
    redo: { kind: "unavailable", reason: "empty" },
  };
  expect(problems(shape, body)).toEqual([]);
  for (const reason of ["expired", "new-epoch"]) {
    expect(problems(shape, { ...body, redo: { kind: "unavailable", reason } })).toEqual([]);
  }
  for (const bad of [
    { ...body, epoch: 0 },
    { ...body, asOfSeq: -1 },
    { ...body, revision: 0.5 },
    { ...body, undo: { kind: "target" } },
    { ...body, redo: { kind: "unavailable", reason: "before-cutover" } },
    { ...body, redo: { kind: "unavailable", reason: "empty", txnId: "first" } },
    { ...body, actor: "yuki" },
  ])
    expect(problems(shape, bad)).not.toEqual([]);
});

it.each(["core.triangle", "core.star", "core.callout", "core.blockArrow"])(
  "%s uses the v1 closed shape style schema",
  (type) => {
    const [shape] = list(at(scene, "nodes"));
    if (!isRecord(shape)) throw new Error("Missing scene node");
    const submit = (fillOpacity: number) =>
      problems("model.schema.json#/$defs/op", {
        op: "node.add",
        node: {
          ...shape,
          type,
          v: 1,
          props: { fill: "#a1b2c3", stroke: null, fillPattern: "hatch", fillOpacity },
        },
      });
    expect(submit(25)).toEqual([]);
    expect(submit(24)).not.toEqual([]);
  },
);

it("X-09 object link definitions match the model and constrain core node.add and field.set writes", () => {
  const schema = schemas.get("model.schema.json");
  expect(at(schema, "$defs", "linkableType", "enum")).toEqual([...LINKABLE_TYPES]);
  const [sample] = list(at(scene, "nodes"));
  if (!isRecord(sample)) throw new Error("Missing node");
  const add = (type: string, link: unknown) =>
    problems("model.schema.json#/$defs/op", {
      op: "node.add",
      node: { ...sample, type, v: 1, props: { link } },
    });
  const field = (value: unknown) =>
    problems("model.schema.json#/$defs/op", {
      op: "field.set",
      target: "node",
      id: "a",
      path: ["link"],
      value,
    });
  for (const type of LINKABLE_TYPES) {
    expect(add(type, { kind: "node", id: "dest" })).toEqual([]);
    expect(add(type, { kind: "url", href: "javascript:alert(1)" })).not.toEqual([]);
  }
  expect(add("plugin.card", { kind: "url", href: "https://example.org" })).not.toEqual([]);
  expect(field({ kind: "url", href: "MAILTO:team@example.org" })).toEqual([]);
  expect(field({ kind: "url", href: "data:text/html,body" })).not.toEqual([]);
});

it("X-04: stored freehand v1 strokes load with known keys only", () => {
  const props = { points: [0, 0, 12, 16], width: 4, stroke: "marker.green", highlighter: true };
  const node = {
    id: "ink",
    type: "core.freehand",
    v: 1,
    parentId: null,
    order: "a",
    pose: { x: 0, y: 0, w: 12, h: 16, r: 0 },
    props,
    texts: {},
    assetIds: [],
  };
  const validate = validator("model.schema.json#/$defs/node");
  expect(validate(node)).toBe(true);
  expect(validate({ ...node, props: { ...props, unknownBrush: true } })).toBe(false);
});

it("B08: interchange and transaction validation share the connector stroke palette", () => {
  expect(
    at(
      readJson("schemas/model.schema.json"),
      "$defs",
      "connectorProps",
      "properties",
      "stroke",
      "enum",
    ),
  ).toEqual(connectorStyles.stroke);
});
