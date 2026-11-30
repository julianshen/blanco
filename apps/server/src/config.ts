import { resolve } from "node:path";

export interface Config {
  readonly port: number;
  readonly host: string;
  readonly publicApiBase: string;
  readonly allowedOrigins: readonly string[];
  readonly databaseUrl: string;
  readonly demoIdentityEnabled: boolean;
  readonly ticketTtlMs: number;
  readonly tokenTtlMs: number;
  readonly checkpointCommits: number;
  readonly checkpointBytes: number;
  /** Directory for uploaded asset bytes. */
  readonly assetDir: string;
  /** Reference presence expiry: about 30 s without an update [arch p18]. */
  readonly presenceExpiryMs: number;
  /** HMAC key for invite secrets. Required at startup. */
  readonly inviteSecretKey: string;
}

function booleanValue(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
}

function integerValue(value: string | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

/** Reads the settings named in "Operations" (arch p23) with demo defaults. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const databaseUrl = env["DATABASE_URL"] ?? ".data/pglite";
  return {
    port: integerValue(env["PORT"], 8787),
    host: env["HOST"] ?? "127.0.0.1",
    publicApiBase: env["PUBLIC_API_BASE"] ?? "/api/v1",
    allowedOrigins: (env["ALLOWED_ORIGINS"] ?? "")
      .split(",")
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0),
    databaseUrl: databaseUrl === "memory://" ? databaseUrl : resolve(databaseUrl),
    demoIdentityEnabled: booleanValue(env["DEMO_IDENTITY_ENABLED"], false),
    ticketTtlMs: integerValue(env["TICKET_TTL_MS"], 60_000),
    tokenTtlMs: integerValue(env["TOKEN_TTL_MS"], 12 * 60 * 60_000),
    checkpointCommits: integerValue(env["CHECKPOINT_COMMITS"], 500),
    checkpointBytes: integerValue(env["CHECKPOINT_BYTES"], 5 * 1024 * 1024),
    assetDir: resolve(env["ASSET_DIR"] ?? ".data/assets"),
    presenceExpiryMs: integerValue(env["PRESENCE_EXPIRY_MS"], 30_000),
    inviteSecretKey: env["INVITE_SECRET_KEY"] ?? "",
  };
}
