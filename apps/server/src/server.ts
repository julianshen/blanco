import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { Server } from "node:http";
import type { Config } from "./config.ts";
import { loadConfig } from "./config.ts";
import type { Auth } from "./auth.ts";
import { createAuth } from "./auth.ts";
import type { Clock } from "./http.ts";
import { createHttpHandler } from "./http.ts";
import type { StoragePort } from "./storage.ts";
import { PgliteStorage } from "./storage.ts";
import type { Validators } from "./validation.ts";
import { createValidators } from "./validation.ts";
import type { RuleSet } from "@blanco/rules";
import { createServerRuleSet } from "./rules.ts";
import { createSubmitService } from "./submit.ts";
import type { WebSocketGateway } from "./ws.ts";
import { attachWebSocket } from "./ws.ts";
import { AclBus, ResetBus, ResourceBus } from "./events.ts";
import type { AssetStore } from "./assets.ts";
import { createFileAssetStore } from "./assets.ts";

export interface ServerOptions {
  readonly config?: Partial<Config>;
  readonly clock?: Clock;
  readonly newId?: () => string;
  readonly storage?: StoragePort;
  readonly validators?: Validators;
  readonly auth?: Auth;
  readonly rules?: RuleSet;
  readonly assetStore?: AssetStore;
}

export interface RunningServer {
  readonly server: Server;
  readonly port: number;
  readonly url: string;
  readonly config: Config;
  readonly storage: StoragePort;
  readonly validators: Validators;
  readonly clock: Clock;
  readonly auth: Auth;
  readonly rules: RuleSet;
  /** Test and diagnostic accessor for the sockets currently joined to a room. */
  roomSize(boardId: string): number;
  close(): Promise<void>;
}

function mergeConfig(overrides: Partial<Config> | undefined): Config {
  const base = loadConfig();
  if (!overrides) return base;
  return {
    port: overrides.port ?? base.port,
    host: overrides.host ?? base.host,
    publicApiBase: overrides.publicApiBase ?? base.publicApiBase,
    allowedOrigins: overrides.allowedOrigins ?? base.allowedOrigins,
    databaseUrl: overrides.databaseUrl ?? base.databaseUrl,
    demoIdentityEnabled: overrides.demoIdentityEnabled ?? base.demoIdentityEnabled,
    ticketTtlMs: overrides.ticketTtlMs ?? base.ticketTtlMs,
    tokenTtlMs: overrides.tokenTtlMs ?? base.tokenTtlMs,
    checkpointCommits: overrides.checkpointCommits ?? base.checkpointCommits,
    checkpointBytes: overrides.checkpointBytes ?? base.checkpointBytes,
    assetDir: overrides.assetDir ?? base.assetDir,
    presenceExpiryMs: overrides.presenceExpiryMs ?? base.presenceExpiryMs,
    inviteSecretKey: overrides.inviteSecretKey ?? base.inviteSecretKey,
  };
}

export async function startServer(options: ServerOptions = {}): Promise<RunningServer> {
  const config = mergeConfig(options.config);
  if (!config.inviteSecretKey.trim())
    throw new Error("INVITE_SECRET_KEY is required to start the server");
  const clock: Clock = options.clock ?? { now: () => Date.now() };
  const newId = options.newId ?? (() => randomUUID());
  const storage = options.storage ?? new PgliteStorage(config.databaseUrl);
  await storage.init();
  const validators = options.validators ?? (await createValidators());
  const auth = options.auth ?? createAuth();
  const rules = options.rules ?? createServerRuleSet();
  const assetStore = options.assetStore ?? createFileAssetStore(config.assetDir);
  const resetBus = new ResetBus();
  const aclBus = new AclBus();
  const resourceBus = new ResourceBus();
  const submit = createSubmitService({
    storage,
    rules,
    clock,
    checkpointLimits: {
      commits: config.checkpointCommits,
      bytes: config.checkpointBytes,
    },
    resetBus,
    resourceBus,
  });

  const handler = createHttpHandler({
    config,
    storage,
    validators,
    auth,
    clock,
    newId,
    submit,
    resetBus,
    resourceBus,
    aclBus,
    rules,
    assetStore,
  });
  const server = createServer(handler);
  const gateway: WebSocketGateway = attachWebSocket(server, {
    config,
    storage,
    validators,
    clock,
    newId,
    submit,
    resetBus,
    resourceBus,
    aclBus,
  });

  await new Promise<void>((resolve, reject) => {
    const onError = (error: Error): void => {
      server.off("listening", onListening);
      reject(error);
    };
    const onListening = (): void => {
      server.off("error", onError);
      resolve();
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(config.port, config.host);
  });

  const address = server.address();
  const port = typeof address === "object" && address !== null ? address.port : config.port;
  let closing: Promise<void> | undefined;

  return {
    server,
    port,
    url: `http://${config.host}:${String(port)}`,
    config,
    storage,
    validators,
    clock,
    auth,
    rules,
    roomSize: (boardId) => gateway.roomSize(boardId),
    close() {
      closing ??= (async () => {
        await gateway.close();
        if (server.listening) {
          await new Promise<void>((resolve, reject) => {
            server.close((error) => {
              if (error) reject(error);
              else resolve();
            });
          });
        }
        await storage.close();
      })();
      return closing;
    },
  };
}
