import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test as base, type Page } from "@playwright/test";
import type { HttpBodies } from "@blanco/model";
import { PNG } from "pngjs";
import { launchSharedServer, removeFixtureDirectory } from "./shared-server-process.test";
import { identity, request } from "./shared-server-wire.test";

const serverDir = fileURLToPath(new URL("../../server/", import.meta.url));

const test = base.extend<{ service: Awaited<ReturnType<typeof launchSharedServer>> }>({
  service: async ({ browserName: _browserName }, run) => {
    const service = await launchSharedServer();
    try {
      await run(service);
    } finally {
      await service.close();
    }
  },
});

async function previewServer(origin: string, assetDir: string) {
  const child = spawn(
    process.execPath,
    [
      "--import",
      "tsx",
      "--input-type=module",
      "-e",
      `import { createFileAssetStore } from "./src/assets.ts";
      import { startServer } from "./src/server.ts";
      import { PgliteStorage } from "./src/storage.ts";
      class NativeNoneStorage extends PgliteStorage {
        createBoard(input) {
          return super.createBoard({ ...input, exportPolicy: { ...input.exportPolicy, native: "none" } });
        }
      }
      const [origin, assetDir] = process.argv.slice(1);
      const service = await startServer({
        config: { port: 0, allowedOrigins: [origin], databaseUrl: "memory://",
          demoIdentityEnabled: true, inviteSecretKey: "asset-preview-browser-fixture" },
        storage: new NativeNoneStorage("memory://"),
        assetStore: createFileAssetStore(assetDir),
      });
      process.stdout.write(service.url + "\\n");
      process.once("SIGTERM", () => { void service.close().then(() => process.exit(0), () => process.exit(1)); });`,
      origin,
      assetDir,
    ],
    { cwd: serverDir, stdio: ["ignore", "pipe", "pipe"] },
  );
  const exited = once(child, "exit");
  let stderr = "";
  child.stderr.on("data", (chunk: Buffer) => {
    stderr += chunk.toString();
  });
  const server = await Promise.race([
    new Promise<string>((resolve) => {
      child.stdout.once("data", (data: Buffer) => {
        resolve(data.toString().trim());
      });
    }),
    exited.then(() => {
      throw new Error(`Preview server exited: ${stderr}`);
    }),
  ]);
  return {
    server,
    async stop() {
      child.kill("SIGTERM");
      await exited;
    },
  };
}

function imageBytes(): Buffer {
  const png = new PNG({ width: 2000, height: 1500 });
  for (let offset = 0; offset < png.data.length; offset += 4) {
    png.data[offset] = 23;
    png.data[offset + 1] = 197;
    png.data[offset + 2] = 41;
    png.data[offset + 3] = 255;
  }
  return PNG.sync.write(png);
}

function roomUrl(origin: string, server: string, room: string, actor: string): string {
  return `${origin}/?shared=1&room=${encodeURIComponent(room)}&identity=${actor}&server=${encodeURIComponent(server)}`;
}

async function frameImage(page: Page, phone: boolean): Promise<void> {
  if (phone) {
    await page.getByRole("button", { name: "More", exact: true }).tap();
    await page.getByRole("button", { name: "Fit board", exact: true }).tap();
  } else {
    // Presence negotiation replaces the two opening layers with a three-layer stage.
    const layers = page.locator("#board .konvajs-content > canvas");
    await expect(layers).toHaveCount(3);
    const box = await layers.first().evaluate((el) => {
      const { x, y, width, height } = el.getBoundingClientRect();
      return { x, y, width, height };
    });
    expect(box.width).toBeGreaterThan(0);
    expect(box.height).toBeGreaterThan(0);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, 300);
    await page.keyboard.up("Control");
  }
}

async function assertImageVisible(page: Page): Promise<void> {
  const canvas = page.locator("#board canvas").first();
  const bounds = await canvas.evaluate((element) => {
    const canvasElement = element as HTMLCanvasElement;
    const context = canvasElement.getContext("2d");
    if (!context) throw new Error("Missing canvas context");
    const { width, height } = canvasElement;
    const data = context.getImageData(0, 0, width, height).data;
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const offset = (y * width + x) * 4;
        if (
          (data[offset + 3] ?? 0) === 255 &&
          (data[offset] ?? 255) < 40 &&
          (data[offset + 1] ?? 0) > 190 &&
          (data[offset + 2] ?? 255) < 60
        ) {
          minX = Math.min(minX, x);
          minY = Math.min(minY, y);
          maxX = Math.max(maxX, x);
          maxY = Math.max(maxY, y);
        }
      }
    }
    return { width, height, minX, minY, maxX, maxY };
  });
  if (bounds.maxX < bounds.minX || bounds.maxY < bounds.minY)
    throw new Error("The preview image is not on the canvas");
  expect(bounds.maxX - bounds.minX).toBeGreaterThan(10);
  expect(bounds.maxY - bounds.minY).toBeGreaterThan(10);
  const box = await canvas.boundingBox();
  const header = await page.locator("header").first().boundingBox();
  if (!box || !header) throw new Error("Missing canvas or header bounds");
  const centerX = box.x + ((bounds.minX + bounds.maxX) / 2 / bounds.width) * box.width;
  const centerY = box.y + ((bounds.minY + bounds.maxY) / 2 / bounds.height) * box.height;
  const top = box.y + (bounds.minY / bounds.height) * box.height;
  const bottom = box.y + (bounds.maxY / bounds.height) * box.height;
  expect(top).toBeGreaterThan(header.y + header.height);
  expect(centerY).toBeGreaterThan(header.y + header.height);
  expect(bottom).toBeLessThanOrEqual(page.viewportSize()?.height ?? 0);
  const pixel = await canvas.evaluate(
    (element, point) => {
      const context = (element as HTMLCanvasElement).getContext("2d");
      if (!context) throw new Error("Missing canvas context");
      return Array.from(context.getImageData(point.x, point.y, 1, 1).data);
    },
    {
      x: Math.round((bounds.minX + bounds.maxX) / 2),
      y: Math.round((bounds.minY + bounds.maxY) / 2),
    },
  );
  const [red = 0, green = 0, blue = 0, alpha = 0] = pixel;
  expect(alpha).toBe(255);
  expect(red).toBeLessThan(40);
  expect(green).toBeGreaterThan(190);
  expect(blue).toBeLessThan(60);
  expect(centerX).toBeGreaterThan(0);
}

test("R-09: the editor uploads a 1024px preview and a viewer with native none sees it", async ({
  browser,
  service,
}, info) => {
  test.setTimeout(60_000);
  const directory = await mkdtemp(join(tmpdir(), "blanco-preview-e2e-"));
  const backend = await previewServer(service.origin, join(directory, "assets"));
  const editor = await browser.newPage();
  const viewer = await browser.newPage();
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const owner = await identity(backend.server, "ian");
    const { boardId } = await request<HttpBodies["board"]>(backend.server, "/boards", {
      token: owner.token,
      key: "preview-board",
      body: { title: "Preview board" },
    });
    const guest = await identity(backend.server, "viewer");
    const invite = await request<HttpBodies["createInviteResponse"]>(
      backend.server,
      `/boards/${boardId}/invites`,
      {
        token: owner.token,
        key: "preview-viewer-invite",
        body: { role: "viewer", expiresAt: Date.now() + 60_000 },
      },
    );
    await request<HttpBodies["redeemInviteResponse"]>(backend.server, "/invites/redeem", {
      token: guest.token,
      key: "preview-viewer-redeem",
      body: { secret: invite.secret },
    });

    await editor.goto(roomUrl(service.origin, backend.server, boardId, "ian"));
    await expect(editor.getByLabel("Save state", { exact: true })).toHaveText("Synced");
    const reservation = editor.waitForRequest(
      (request) =>
        request.method() === "POST" && request.url().includes(`/boards/${boardId}/assets`),
    );
    await editor.locator('input[type="file"][aria-label="Insert image file"]').setInputFiles({
      name: "large.png",
      mimeType: "image/png",
      buffer: imageBytes(),
    });
    const reserved = await reservation;
    const body = reserved.postDataJSON() as {
      assetId: string;
      preview?: { bytes: number; mediaType: string };
    };
    expect(body.preview).toMatchObject({ mediaType: "image/webp" });
    expect(body.preview?.bytes).toBeGreaterThan(0);
    const assetUrl = `${backend.server}/api/v1/boards/${boardId}/assets/${body.assetId}`;
    const headers = { Authorization: `Bearer ${owner.token}` };
    await expect.poll(async () => (await fetch(assetUrl, { headers })).status).toBe(200);
    await expect
      .poll(async () => (await fetch(`${assetUrl}?variant=preview`, { headers })).status)
      .toBe(200);
    const preview = await (await fetch(`${assetUrl}?variant=preview`, { headers })).arrayBuffer();
    const dimensions = await editor.evaluate(
      async (bytes) => {
        const bitmap = await createImageBitmap(
          new Blob([new Uint8Array(bytes)], { type: "image/webp" }),
        );
        const result = { width: bitmap.width, height: bitmap.height };
        bitmap.close();
        return result;
      },
      Array.from(new Uint8Array(preview)),
    );
    expect(dimensions).toEqual({ width: 1024, height: 768 });

    await viewer.goto(roomUrl(service.origin, backend.server, boardId, "viewer"));
    await expect(viewer.getByText("View only", { exact: true })).toBeVisible();
    await frameImage(viewer, false);
    await expect
      .poll(async () => {
        try {
          await assertImageVisible(viewer);
          return true;
        } catch {
          return false;
        }
      })
      .toBe(true);
    await expect(viewer.getByRole("status").filter({ hasText: "Image unavailable" })).toHaveCount(
      0,
    );
    const viewerHeaders = { Authorization: `Bearer ${guest.token}` };
    expect((await fetch(`${assetUrl}?variant=preview`, { headers: viewerHeaders })).status).toBe(
      200,
    );
    expect((await fetch(`${assetUrl}?variant=original`, { headers: viewerHeaders })).status).toBe(
      403,
    );
    await viewer.screenshot({ path: info.outputPath("viewer-desktop.png"), fullPage: true });

    await phone.goto(roomUrl(service.origin, backend.server, boardId, "viewer"));
    await expect(phone.getByText("View only", { exact: true })).toBeVisible();
    await frameImage(phone, true);
    await expect
      .poll(async () => {
        try {
          await assertImageVisible(phone);
          return true;
        } catch {
          return false;
        }
      })
      .toBe(true);
    await phone.screenshot({ path: info.outputPath("viewer-phone.png"), fullPage: true });
  } finally {
    await Promise.all([editor.close(), viewer.close(), phone.close()]);
    await backend.stop();
    await removeFixtureDirectory(directory);
  }
});
