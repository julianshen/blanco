import { expect, test, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { writeNativeFile } from "@blanco/export";
import type {} from "../src/index";

async function openBlank(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
}
const imageInput = (page: Page) => page.locator('input[aria-label="Insert image file"]');
const scene = (page: Page) => page.evaluate(() => window.__blancoTest?.snapshot());
const pixel = (page: Page) =>
  page
    .locator("#board canvas")
    .first()
    .evaluate((el) =>
      Array.from((el as HTMLCanvasElement).getContext("2d")!.getImageData(60, 60, 1, 1).data),
    );
const green = [23, 197, 41, 255];
async function fixture(page: Page, color = green, mimeType = "image/png") {
  const bytes = await page.evaluate(
    ({ rgba, type }) => {
      const canvas = document.createElement("canvas");
      canvas.width = 8;
      canvas.height = 4;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = `rgb(${rgba.slice(0, 3).join(",")})`;
      ctx.fillRect(0, 0, 8, 4);
      const data = canvas.toDataURL(type);
      if (!data.startsWith(`data:${type};base64,`)) throw new Error("Image encoder unavailable");
      return atob(data.split(",")[1]!);
    },
    { rgba: color, type: mimeType },
  );
  return { name: "fixture", mimeType, buffer: Buffer.from(bytes, "binary") };
}
async function rawCounts(page: Page) {
  return page.evaluate(async () => {
    const id = window.__blancoTest!.snapshot().id;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("blanco");
      req.onsuccess = () => {
        resolve(req.result);
      };
      req.onerror = () => {
        reject(new Error("Could not open IndexedDB", { cause: req.error }));
      };
    });
    try {
      const names = ["boards", "nodes", "assets", "journal"];
      const tx = db.transaction(names);
      const read = <T>(r: IDBRequest<T>) =>
        new Promise<T>((resolve, reject) => {
          r.onsuccess = () => {
            resolve(r.result);
          };
          r.onerror = () => {
            reject(new Error("Could not read IndexedDB", { cause: r.error }));
          };
        });
      const range = IDBKeyRange.bound([id], [id, []]);
      const [record, nodes, assets, journal] = await Promise.all([
        read<unknown>(tx.objectStore("boards").get([id])),
        read(tx.objectStore("nodes").count(range)),
        read(tx.objectStore("assets").count(range)),
        read(tx.objectStore("journal").count(range)),
      ]);
      if (
        !record ||
        typeof record !== "object" ||
        !("head" in record) ||
        typeof record.head !== "number"
      )
        throw new Error("Missing board head");
      return { head: record.head, nodes, assets, journal };
    } finally {
      db.close();
    }
  });
}

test("RV30-01: a valid PNG signature and dimensions without pixel data cannot stage", async ({
  page,
}) => {
  await openBlank(page);
  const { buffer } = await fixture(page);
  const truncated = buffer.subarray(0, 24);
  const decoded = await page.evaluate(async (bytes) => {
    try {
      const image = await createImageBitmap(
        new Blob([new Uint8Array(bytes)], { type: "image/png" }),
      );
      image.close();
      return true;
    } catch {
      return false;
    }
  }, Array.from(truncated));
  expect(decoded).toBe(false);
  await imageInput(page).setInputFiles({
    name: "truncated.png",
    mimeType: "image/png",
    buffer: truncated,
  });
  await expect(page.getByRole("alert")).toContainText("not a valid");
  expect(await rawCounts(page)).toEqual({ head: 0, nodes: 0, assets: 0, journal: 0 });
  for (const [i, type] of ["image/png", "image/jpeg", "image/webp"].entries()) {
    await imageInput(page).setInputFiles(await fixture(page, green, type));
    await expect
      .poll(() => rawCounts(page))
      .toEqual({
        head: i + 1,
        nodes: i + 1,
        assets: i + 1,
        journal: i + 1,
      });
    expect((await scene(page))?.assets[i]).toMatchObject({ mediaType: type, width: 8, height: 4 });
  }
});

async function importImage(
  page: Page,
  file: Awaited<ReturnType<typeof fixture>>,
  assetId: string,
): Promise<void> {
  const sha256 = createHash("sha256").update(file.buffer).digest("hex");
  const archive = writeNativeFile(
    {
      format: "blanco",
      version: 1,
      id: "source",
      title: "Imported images",
      nodes: [
        {
          id: "img",
          type: "core.image",
          v: 1,
          parentId: null,
          order: "h",
          pose: { x: 0, y: 0, w: 100, h: 100, r: 0 },
          props: { assetId },
          texts: {},
          assetIds: [assetId],
        },
      ],
      edges: [],
      assets: [
        {
          id: assetId,
          sha256,
          name: "image.png",
          mediaType: "image/png",
          width: 8,
          height: 4,
          size: file.buffer.length,
        },
      ],
    },
    new Map([[sha256, new Uint8Array(file.buffer)]]),
  );
  if (!archive.ok) throw new Error(archive.problem.message);
  await page.getByLabel("Import file").setInputFiles({
    name: "image.blanco",
    mimeType: "application/zip",
    buffer: Buffer.from(archive.value),
  });
  await expect(page.getByRole("heading", { name: "Imported images" })).toBeVisible();
}

test("RV30-02: two native imports cannot assign one ID to different bytes", async ({ page }) => {
  await page.goto("/");
  const assetId = "shared-portable-id";
  const observed = [];
  for (const color of [green, [35, 67, 222, 255]]) {
    const file = await fixture(page, color);
    await importImage(page, file, assetId);
    await expect.poll(() => pixel(page)).toEqual(color);
    observed.push({ boardId: (await scene(page))?.id, asset: (await scene(page))?.assets[0] });
    await page.getByRole("link", { name: "Your boards" }).click();
  }
  expect(observed[0]?.boardId).not.toBe(observed[1]?.boardId);
  expect(observed[0]?.asset?.sha256).not.toBe(observed[1]?.asset?.sha256);
  expect(observed[0]?.asset?.id).not.toBe(observed[1]?.asset?.id);
});

test("RV30-03: same-stage recovery renders after a delayed IndexedDB commit", async ({ page }) => {
  await openBlank(page);
  const file = await fixture(page);
  await imageInput(page).setInputFiles(file);
  await expect.poll(() => pixel(page)).toEqual(green);
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await page.evaluate(async () => {
    const snapshot = window.__blancoTest!.snapshot();
    const id = snapshot.assets[0]!.id;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open("blanco");
      r.onsuccess = () => {
        resolve(r.result);
      };
      r.onerror = () => {
        reject(new Error("Could not read IndexedDB", { cause: r.error }));
      };
    });
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("assets", "readwrite");
        tx.oncomplete = () => {
          resolve();
        };
        tx.onabort = () => {
          reject(new Error("Could not delete fixture asset", { cause: tx.error }));
        };
        tx.objectStore("assets").delete([snapshot.id, id]);
      });
    } finally {
      db.close();
    }
  });
  await page.reload();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await expect.poll(async () => (await pixel(page))[3]).toBe(255);
  expect(await pixel(page)).not.toEqual(green);
  expect((await scene(page))?.nodes).toHaveLength(1);
  await page.evaluate(() => {
    window.__blancoTest!.delayWrites();
  });
  await imageInput(page).setInputFiles(file);
  await expect.poll(async () => (await scene(page))?.nodes.length).toBe(2);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            resolve();
          }),
        ),
      ),
  );
  expect(await pixel(page)).not.toEqual(green);
  await page.evaluate(() => {
    window.__blancoTest!.releaseWrites();
  });
  await expect.poll(() => rawCounts(page)).toEqual({ head: 2, nodes: 2, assets: 1, journal: 2 });
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await expect.poll(() => pixel(page)).toEqual(green);
});

test("RV30-06: dispose revokes the URL of an in-flight fallback decode", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "createImageBitmap", { value: undefined });
    const create = URL.createObjectURL.bind(URL),
      revoke = URL.revokeObjectURL.bind(URL);
    const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src")!;
    URL.createObjectURL = function (blob) {
      const value = create(blob);
      document.documentElement.dataset["assetUrl"] = value;
      return value;
    };
    URL.revokeObjectURL = function (value) {
      if (value === document.documentElement.dataset["assetUrl"])
        document.documentElement.dataset["assetRevoked"] = "yes";
      revoke(value);
    };
    Object.defineProperty(HTMLImageElement.prototype, "src", {
      ...src,
      set(value: string) {
        if (value.startsWith("blob:"))
          document.documentElement.dataset["assetDecodePending"] = "yes";
        else src.set!.call(this, value);
      },
    });
  });
  await page.goto("/");
  await importImage(page, await fixture(page), "pending-image");
  await expect(page.locator("html")).toHaveAttribute("data-asset-decode-pending", "yes");
  await page.evaluate(() => {
    window.__blancoTest!.disposeStage();
  });
  await expect(page.locator("#board canvas")).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute("data-asset-revoked", "yes", {
    timeout: 1000,
  });
});
