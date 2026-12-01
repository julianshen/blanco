import { describe, expect, it, vi } from "vitest";
import { sha256Hex, type Result } from "@blanco/model";
import { coreRules, coreShapes, createRuleSet } from "@blanco/rules";
import { createSharedAdapter, type SharedAdapterOptions } from "./index";
import { createAuthority } from "./testing/authority";

function must<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.problem.message);
  return result.value;
}

const rules = must(createRuleSet({ shapes: coreShapes, rules: [coreRules] }));
const original = new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" });
const preview = new Blob([new Uint8Array([4, 5])], { type: "image/webp" });

async function open(extra: Partial<SharedAdapterOptions> = {}) {
  const h = createAuthority(
    {
      format: "blanco",
      version: 1,
      id: "room",
      title: "Room",
      nodes: [],
      edges: [],
      assets: [],
    },
    rules,
    { assets: {} },
  );
  const options = h.options("a");
  const session = must(
    await createSharedAdapter({
      ...options,
      makePreview: () => Promise.resolve(preview),
      ...extra,
    }).open({
      boardId: "room",
    }),
  );
  await h.flush();
  return { h, session, options };
}

describe("R-09 asset preview", () => {
  it("declares the preview and uploads the original before the preview", async () => {
    const { session, options } = await open();
    const transport = options.assetTransport;
    if (!transport) throw new Error("Missing asset transport");
    const reserve = vi.spyOn(transport, "reserve");
    const put = vi.spyOn(transport, "put");
    try {
      const { assetId } = must(await session.assets.stage(original, "picture.png"));
      expect(reserve).toHaveBeenCalledWith(
        "room",
        {
          assetId,
          sha256: sha256Hex(new Uint8Array([1, 2, 3])),
          bytes: 3,
          mediaType: "image/png",
          name: "picture.png",
          preview: {
            sha256: sha256Hex(new Uint8Array([4, 5])),
            mediaType: "image/webp",
            bytes: 2,
          },
        },
        expect.any(String),
        expect.any(AbortSignal),
      );
      await vi.waitFor(() => {
        expect(session.assets.status(assetId)).toBe("ready");
      });
      expect(put.mock.calls.map((call) => call[4])).toEqual([undefined, "preview"]);
      expect(put.mock.calls.map((call) => call[2])).toEqual([original, preview]);
    } finally {
      await session.close();
    }
  });

  it("retries a failed preview upload without re-uploading the original", async () => {
    const { h, session, options } = await open();
    const transport = options.assetTransport;
    if (!transport) throw new Error("Missing asset transport");
    const basePut = transport.put.bind(transport);
    let failPreview = true;
    const wrapped = {
      ...transport,
      async put(
        boardId: string,
        assetId: string,
        file: Blob,
        signal: AbortSignal,
        variant?: "preview" | "original",
      ) {
        if (variant === "preview" && failPreview) {
          failPreview = false;
          return {
            ok: false as const,
            problem: {
              code: "UNAVAILABLE" as const,
              message: "Preview upload failed",
              requestId: "preview",
              retryable: true,
            },
          };
        }
        return basePut(boardId, assetId, file, signal, variant);
      },
    };
    const put = vi.spyOn(wrapped, "put");
    const configured = must(
      await createSharedAdapter({
        ...options,
        assetTransport: wrapped,
        makePreview: () => Promise.resolve(preview),
      }).open({ boardId: "room" }),
    );
    await h.flush();
    try {
      const { assetId } = must(await configured.assets.stage(original, "picture.png"));
      await vi.waitFor(() => {
        expect(configured.assets.status(assetId)).toBe("failed");
      });
      expect(put.mock.calls.filter((call) => call[4] === undefined)).toHaveLength(1);
      expect(put.mock.calls.filter((call) => call[4] === "preview")).toHaveLength(1);
      must(await configured.assets.retry(assetId));
      await vi.waitFor(() => {
        expect(configured.assets.status(assetId)).toBe("ready");
      });
      expect(put.mock.calls.filter((call) => call[4] === undefined)).toHaveLength(1);
      expect(put.mock.calls.filter((call) => call[4] === "preview")).toHaveLength(2);
    } finally {
      await configured.close();
      await session.close();
    }
  });

  it("reports a failed preview maker with the approved message", async () => {
    const { session, options } = await open({
      makePreview: () => Promise.reject(new Error("decoder failed")),
    });
    const transport = options.assetTransport;
    if (!transport) throw new Error("Missing asset transport");
    const reserve = vi.spyOn(transport, "reserve");
    try {
      const result = await session.assets.stage(original, "picture.png");
      expect(result).toMatchObject({
        ok: false,
        problem: { message: "Could not prepare a preview of the image." },
      });
      expect(reserve).not.toHaveBeenCalled();
    } finally {
      await session.close();
    }
  });
});
