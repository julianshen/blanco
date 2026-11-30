import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import type { ValidateFunction } from "ajv/dist/2020.js";
import { HTTP_BODY_NAMES } from "@blanco/model";
import type { HttpBodies } from "@blanco/model";

const CONTRACTS_URL = new URL("../../../contracts-draft/", import.meta.url);
const HTTP_SCHEMA_ID = "https://blanco.invalid/contracts-draft/v1/http.schema.json";
const CLIENT_SCHEMA_ID = "https://blanco.invalid/contracts-draft/v1/client-frame.schema.json";
const SERVER_SCHEMA_ID = "https://blanco.invalid/contracts-draft/v1/server-frame.schema.json";
const PROBLEM_SCHEMA_ID = "https://blanco.invalid/contracts-draft/v1/openapi-problem.schema.json";
const CHECKPOINT_SCHEMA_ID = "https://blanco.invalid/contracts-draft/v1/checkpoint.schema.json";

export type BodyName = keyof HttpBodies | "problem" | "clientFrame" | "serverFrame" | "checkpoint";

export interface ValidationResult {
  readonly ok: boolean;
  readonly errors: string;
}

export interface Validators {
  validate(name: BodyName, value: unknown): ValidationResult;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

async function readJson(url: URL): Promise<unknown> {
  return JSON.parse(await readFile(fileURLToPath(url), "utf8")) as unknown;
}

/** Loads the draft schemas from disk and compiles the bodies TASK-49 uses. Ajv 8, 2020-12. */
export async function createValidators(): Promise<Validators> {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  const schemas = await readdir(fileURLToPath(new URL("schemas/", CONTRACTS_URL)));
  for (const file of schemas.filter((name) => name.endsWith(".schema.json")).sort()) {
    const schema = await readJson(new URL(`schemas/${file}`, CONTRACTS_URL));
    ajv.addSchema(schema as object);
  }

  const openapi = await readJson(new URL("openapi.json", CONTRACTS_URL));
  if (!record(openapi) || !record(openapi["components"]))
    throw new Error("OpenAPI components missing");
  const components = openapi["components"];
  if (!record(components["schemas"])) throw new Error("OpenAPI schemas missing");
  const problem = components["schemas"]["Problem"];
  if (!record(problem)) throw new Error("OpenAPI Problem schema missing");
  ajv.addSchema({ ...problem, $id: PROBLEM_SCHEMA_ID });

  const compiled = new Map<BodyName, ValidateFunction>();
  for (const name of HTTP_BODY_NAMES) {
    const validate = ajv.getSchema(`${HTTP_SCHEMA_ID}#/$defs/${name}`);
    if (!validate) throw new Error(`Missing HTTP schema for ${name}`);
    compiled.set(name, validate);
  }
  for (const [name, id] of [
    ["clientFrame", CLIENT_SCHEMA_ID],
    ["serverFrame", SERVER_SCHEMA_ID],
    ["problem", PROBLEM_SCHEMA_ID],
    ["checkpoint", CHECKPOINT_SCHEMA_ID],
  ] as const) {
    const validate = ajv.getSchema(id);
    if (!validate) throw new Error(`Missing schema ${id}`);
    compiled.set(name, validate);
  }

  return {
    validate(name, value) {
      const validate = compiled.get(name);
      if (!validate) throw new Error(`Unknown schema ${name}`);
      const ok = validate(value);
      return { ok, errors: ok ? "" : ajv.errorsText(validate.errors) };
    },
  };
}
