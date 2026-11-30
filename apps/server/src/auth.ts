import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Actor } from "@blanco/model";

export interface DemoIdentity extends Actor {
  readonly role: "editor" | "commenter" | "viewer";
}

/** Seed identities from B-01. Board roles come from membership, not from this list. */
export const DEMO_IDENTITIES: readonly DemoIdentity[] = [
  { id: "ian", name: "Ian", role: "editor" },
  { id: "yuki", name: "Yuki", role: "editor" },
  { id: "viewer", name: "Vera", role: "viewer" },
  { id: "commenter", name: "Cora", role: "commenter" },
];

export interface TokenClaims {
  readonly actor: Actor;
  readonly expiresAt: number;
}

export interface Auth {
  issue(actor: Actor, now: number, ttlMs: number): string;
  verify(token: string, now: number): TokenClaims | undefined;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function encode(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

function decode(value: string): string {
  return Buffer.from(value, "base64url").toString("utf8");
}

/** HMAC demo tokens. The secret is per process; restarting reissues demo sessions. */
export function createAuth(secret: Uint8Array = randomBytes(32)): Auth {
  const sign = (payload: string): string =>
    createHmac("sha256", secret).update(payload).digest("base64url");

  return {
    issue(actor, now, ttlMs) {
      const payload = encode(JSON.stringify({ sub: actor.id, name: actor.name, exp: now + ttlMs }));
      return `${payload}.${sign(payload)}`;
    },
    verify(token, now) {
      const [payload, signature, extra] = token.split(".");
      if (payload === undefined || signature === undefined || extra !== undefined) return undefined;
      const expected = Buffer.from(sign(payload), "utf8");
      const received = Buffer.from(signature, "utf8");
      if (expected.length !== received.length || !timingSafeEqual(expected, received))
        return undefined;
      let parsed: unknown;
      try {
        parsed = JSON.parse(decode(payload));
      } catch {
        return undefined;
      }
      if (!record(parsed)) return undefined;
      const id = parsed["sub"];
      const name = parsed["name"];
      const exp = parsed["exp"];
      if (typeof id !== "string" || typeof name !== "string" || typeof exp !== "number")
        return undefined;
      if (!Number.isSafeInteger(exp) || exp <= now) return undefined;
      return { actor: { id, name }, expiresAt: exp };
    },
  };
}

export function bearerToken(header: string | undefined): string | undefined {
  if (header === undefined) return undefined;
  const match = /^Bearer ([^\s]+)$/.exec(header.trim());
  return match?.[1];
}
