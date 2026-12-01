import { expect, it } from "vitest";
import type { Result, Scene, SceneNode } from "@blanco/model";
import { coreRules, coreShapes, createRuleSet } from "@blanco/rules";
import type { Session } from "@blanco/session";
import { createSharedAdapter } from "./index";
import { createAuthority, type Authority } from "./testing/authority";

function must<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.problem.message);
  return result.value;
}

const rules = must(createRuleSet({ shapes: coreShapes, rules: [coreRules] }));
const rect = coreShapes.find(({ type }) => type === "core.rect");
if (!rect) throw new Error("Missing core rectangle");
const defaults = rect.defaults();

function node(id: string, order: string): SceneNode {
  return { ...defaults, id, order, type: "core.rect", v: 1, parentId: null, assetIds: [] };
}

function seed(): Scene {
  return {
    format: "blanco",
    version: 1,
    id: "room",
    title: "Room",
    nodes: [node("card", "h")],
    edges: [],
    assets: [],
  };
}

function setup(): Authority {
  return createAuthority(seed(), rules);
}

async function online(h: Authority): Promise<Session> {
  const session = must(await createSharedAdapter(h.options("a")).open({ boardId: "room" }));
  await h.flush();
  expect(session.status().kind).toBe("online");
  return session;
}

it("OC-04: a retryable close reconnects with backoff", async () => {
  const h = setup();
  const session = await online(h);
  const hellos = h.hellos.length;
  h.disconnect("a", { code: 1011, reason: "UNAVAILABLE" });
  expect(session.status().kind).toBe("offline");
  await h.advance(30_000);
  expect(h.hellos.length).toBe(hellos + 1);
  expect(session.status().kind).toBe("online");
  await session.close();
});

it("OC-04: an auth close gets a fresh ticket before reconnecting", async () => {
  const h = setup();
  const session = await online(h);
  const hellos = h.hellos.length;
  h.disconnect("a", { code: 1008, reason: "UNAUTHENTICATED" });
  await h.advance(30_000);
  expect(h.hellos.length).toBe(hellos + 1);
  expect(session.status().kind).toBe("online");
  await session.close();
});

it("OC-04: a second UNAUTHENTICATED before ready stops instead of looping", async () => {
  const h = setup();
  const session = await online(h);
  const hellos = h.hellos.length;
  h.disconnect("a", { code: 1008, reason: "UNAUTHENTICATED" });
  await h.advance(30_000, () => false);
  expect(h.hellos.length).toBe(hellos + 1);
  h.disconnect("a", { code: 1008, reason: "UNAUTHENTICATED" });
  expect(session.status()).toEqual({ kind: "closed" });
  await h.advance(30_000);
  expect(h.hellos.length).toBe(hellos + 1);
  expect(session.status()).toEqual({ kind: "closed" });
  await session.close();
});

it("OC-04: a ready resets the one re-authentication allowance", async () => {
  const h = setup();
  const session = await online(h);
  const hellos = h.hellos.length;
  h.disconnect("a", { code: 1008, reason: "UNAUTHENTICATED" });
  await h.advance(30_000);
  expect(h.hellos.length).toBe(hellos + 1);
  expect(session.status().kind).toBe("online");
  h.disconnect("a", { code: 1008, reason: "UNAUTHENTICATED" });
  await h.advance(30_000);
  expect(h.hellos.length).toBe(hellos + 2);
  expect(session.status().kind).toBe("online");
  await session.close();
});

it("OC-04: a permission-removed close stops and does not reconnect", async () => {
  const h = setup();
  const session = await online(h);
  const hellos = h.hellos.length;
  h.disconnect("a", { code: 1008, reason: "Access removed" });
  expect(session.status()).toEqual({ kind: "closed" });
  await h.advance(30_000);
  expect(h.hellos.length).toBe(hellos);
  expect(session.status()).toEqual({ kind: "closed" });
  await session.close();
});

it("OC-04: an incompatible-version close stops and does not reconnect", async () => {
  const h = setup();
  const session = await online(h);
  const hellos = h.hellos.length;
  h.disconnect("a", { code: 1008, reason: "INCOMPATIBLE_VERSION" });
  expect(session.status()).toEqual({ kind: "closed" });
  await h.advance(30_000);
  expect(h.hellos.length).toBe(hellos);
  expect(session.status()).toEqual({ kind: "closed" });
  await session.close();
});

it("OC-04: a shutdown close reconnects with backoff", async () => {
  const h = setup();
  const session = await online(h);
  const hellos = h.hellos.length;
  h.disconnect("a", { code: 1001, reason: "Server shutting down" });
  expect(session.status().kind).toBe("offline");
  await h.advance(30_000);
  expect(h.hellos.length).toBe(hellos + 1);
  expect(session.status().kind).toBe("online");
  await session.close();
});
