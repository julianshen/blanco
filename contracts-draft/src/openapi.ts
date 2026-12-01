/**
 * Builds the draft OpenAPI 3.1 document from the operation table, so the two cannot disagree.
 * Source: architecture spec p17, product spec p24. Bodies are referenced from `schemas/` for the
 * operations that have a draft; the rest are left open.
 */

import {
  type JsonValue,
  OPERATIONS,
  type Operation,
  PROBLEM_CODES,
  PROBLEM_RETRYABLE,
  PROBLEM_STATUS,
} from "@blanco/model";

type JsonObject = Record<string, JsonValue>;

const PROBLEM_REF: JsonObject = { $ref: "#/components/schemas/Problem" };

function problemResponse(description: string): JsonObject {
  return { description, content: { "application/json": { schema: PROBLEM_REF } } };
}

function parameters(operation: Operation): JsonValue[] {
  const fromPath = [...operation.path.matchAll(/\{(\w+)\}/g)].map((match): JsonObject => ({
    name: match[1] ?? "",
    in: "path",
    required: true,
    schema: { type: "string" },
  }));
  const key: JsonObject[] = operation.idempotent
    ? [
        {
          name: "Idempotency-Key",
          in: "header",
          required: operation.method === "POST",
          schema: { type: "string", minLength: 1, maxLength: 128 },
        },
      ]
    : [];
  const querySpec =
    operation.id === "putAssetContent"
      ? [{ name: "variant", required: false, values: ["preview", "original"], default: "original" }]
      : (operation.query ?? []);
  const query = querySpec.map((parameter): JsonObject => ({
    name: parameter.name,
    in: "query",
    required: parameter.required,
    schema:
      "minimum" in parameter
        ? { type: "integer", minimum: parameter.minimum }
        : {
            type: "string",
            ...("values" in parameter ? { enum: [...parameter.values] } : {}),
            ...(parameter.default === undefined ? {} : { default: parameter.default }),
          },
  }));
  return [...fromPath, ...query, ...key];
}

function jsonContent(ref: string): JsonObject {
  return { "application/json": { schema: { $ref: `schemas/${ref}` } } };
}

function requestBody(operation: Operation): JsonObject {
  return operation.request === undefined
    ? {}
    : {
        requestBody: {
          required: operation.requestOptional !== true,
          content: jsonContent(operation.request),
        },
      };
}

function success(operation: Operation): JsonObject {
  return operation.response === undefined
    ? { description: "Success. Body not drafted." }
    : { description: "Success.", content: jsonContent(operation.response) };
}

function operationObject(operation: Operation): JsonObject {
  const description =
    operation.id === "getAsset"
      ? "A board member can read the stored preview. The original and any preview fallback to the original require the native export policy. (R-09, TASK-101)"
      : operation.id === "putAssetContent"
        ? "Stores the reserved original by default, or the reserved preview when variant=preview. Validates room scope, digest, size and media type for the selected content. (R-09, TASK-101)"
        : operation.also;
  return {
    operationId: operation.id,
    ...(description === undefined ? {} : { description }),
    "x-min-role": operation.minRole,
    security: operation.minRole === "public" ? [] : [{ hostToken: [] }],
    parameters: parameters(operation),
    ...requestBody(operation),
    responses: {
      "2XX": success(operation),
      default: problemResponse("Problem. See components.schemas.Problem."),
    },
  };
}

export function buildOpenApi(): JsonObject {
  const paths: Record<string, JsonObject> = {};
  for (const operation of OPERATIONS) {
    const item = (paths[operation.path] ??= {});
    item[operation.method.toLowerCase()] = operationObject(operation);
  }
  return {
    openapi: "3.1.0",
    info: {
      title: "Blanco reference service (draft)",
      version: "1.0.0-draft",
      description:
        "Draft written from the architecture specification p17. Not the original openapi.json.",
    },
    servers: [{ url: "/api/v1" }],
    paths,
    components: {
      securitySchemes: {
        hostToken: {
          type: "http",
          scheme: "bearer",
          description: "Access token issued by the host's identity service. [arch p17]",
        },
      },
      schemas: {
        Problem: {
          type: "object",
          required: ["code", "requestId", "retryable", "message"],
          properties: {
            code: { enum: [...PROBLEM_CODES] },
            requestId: { type: "string" },
            retryable: { type: "boolean" },
            message: { type: "string" },
            affected: { type: "array", items: { type: "string" } },
          },
        },
      },
    },
    "x-problem-status": { ...PROBLEM_STATUS },
    "x-problem-retryable": { ...PROBLEM_RETRYABLE },
  };
}
