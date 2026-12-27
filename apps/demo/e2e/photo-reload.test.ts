import { expect, test, type Page } from "@playwright/test";
import type { ClientFrame, HttpBodies, SceneNode } from "@blanco/model";
import { openExample } from "./demo-example.config";
import { launchSharedServer } from "./shared-server-process.test";
import { identity, rawSubmit, request, watchRoom } from "./shared-server-wire.test";
import type {} from "../src/index";

const photo = {
  name: "rack-photo.png",
  mimeType: "image/png",
  buffer: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAECAIAAAA8r+mnAAAAFUlEQVR42mMUP6rJgA0wMeAApEsAAGXMAQ0bvhEpAAAAAElFTkSuQmCC",
    "base64",
  ),
};

async function offerUpdate(page: Page) {
  const status = page.getByRole("status", { name: "Offline availability" });
  await expect(status).toHaveText("Ready offline");
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    if (!reg.active) throw new Error("Missing active worker");
    const url = new URL(reg.active.scriptURL);
    url.searchParams.set("version", "rack-photo");
    await navigator.serviceWorker.register(url, { scope: reg.scope });
  });
  await expect(status).toHaveText("Update available");
}

async function update(page: Page) {
  await page.getByRole("button", { name: "Board actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Update available", exact: true }).click();
}

// Pause the selected File only. Asset decoding, staging, submission and reload use the real adapters.
async function holdPhoto(page: Page) {
  await page.evaluate(() => {
    document.addEventListener(
      "change",
      (event) => {
        const target = event.target;
        const file = target instanceof HTMLInputElement ? target.files?.[0] : undefined;
        if (file?.name !== "rack-photo.png") return;
        const read = file.arrayBuffer.bind(file);
        file.arrayBuffer = async () => {
          document.documentElement.dataset["readingPhoto"] = "true";
          await new Promise<void>((resolve) => {
            window.addEventListener(
              "release-photo",
              () => {
                resolve();
              },
              { once: true },
            );
          });
          return read();
        };
      },
      { once: true, capture: true },
    );
  });
}
const releasePhoto = (page: Page) =>
  page.evaluate(() => {
    window.dispatchEvent(new Event("release-photo"));
  });

for (const [kind, example, target, input] of [
  ["Rack", "Data center rack", "spare", "Photo file"],
  ["Fab", "Fab layout", "eq-l07-b", "Site photo file"],
] as const)
  for (const [width, height] of [
    [320, 844],
    [390, 844],
    [1440, 900],
  ] as const) {
    test(`R7-C: local ${kind} photo refusal offers retry and dismiss at ${String(width)}px`, async ({
      page,
    }, info) => {
      await page.setViewportSize({ width, height });
      await openExample(page, example);
      await offerUpdate(page);
      await page.evaluate(
        (id) => window.__blancoTest?.execute("core.select.set", { ids: [id] }),
        target,
      );
      if (width < 1440) {
        await page.getByRole("button", { name: "Details", exact: true }).click();
        const expand = page.getByRole("button", { name: "Expand sheet" });
        if (await expand.count()) await expand.click();
      }
      const chooser = page.getByLabel(input).last();
      await holdPhoto(page);
      await chooser.setInputFiles(photo);
      await expect(page.locator("html")).toHaveAttribute("data-reading-photo", "true");
      await page.evaluate(
        (id) => window.__blancoTest?.execute("core.node.delete", { ids: [id] }),
        target,
      );
      await expect
        .poll(() =>
          page.evaluate(
            (id) => window.__blancoTest?.snapshot().nodes.some((n) => n.id === id),
            target,
          ),
        )
        .toBe(false);
      await releasePhoto(page);
      await update(page);
      await expect(
        page
          .locator("[data-blanco-assertive-notice]")
          .filter({ hasText: /incomplete|retry|could not be added/i })
          .first(),
      ).toBeVisible();
      await page.screenshot({
        path: info.outputPath(`${kind.toLowerCase()}-photo-${String(width)}.png`),
      });
      const retry = page.getByRole("button", { name: "Retry photo" });
      const dismiss = page.getByRole("button", { name: "Dismiss photo" });
      await expect(retry).toBeVisible();
      await expect(dismiss).toBeVisible();
      if (width < 1440) {
        const feedback = page.locator(".blanco-photo-feedback");
        const row = await feedback.boundingBox();
        const notice = await page
          .locator(".blanco-notification:has([data-blanco-assertive-notice])")
          .boundingBox();
        if (!row || !notice) throw new Error("Photo feedback and Update refusal must be visible");
        expect(notice.y + notice.height <= row.y || row.y + row.height <= notice.y).toBe(true);
        for (const action of [retry, dismiss]) {
          const box = await action.boundingBox();
          expect(box?.height).toBeGreaterThanOrEqual(44);
          expect(box?.width).toBeGreaterThanOrEqual(44);
        }
      }
      if (width === 1440) {
        await page.evaluate(() => window.__blancoTest?.execute("core.history.undo", {}));
        await expect
          .poll(() =>
            page.evaluate(
              (id) => window.__blancoTest?.snapshot().nodes.some((n) => n.id === id),
              target,
            ),
          )
          .toBe(true);
        await retry.click();
        await expect
          .poll(() =>
            page.evaluate(
              (id) =>
                window.__blancoTest?.snapshot().nodes.find((n) => n.id === id)?.assetIds.length,
              target,
            ),
          )
          .toBe(1);
      } else await dismiss.click();
      await expect(dismiss).toHaveCount(0);
      await Promise.all([page.waitForEvent("load"), update(page)]);
    });
  }

test("R7-D: split panes show one refused attachment in its originating pane", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openExample(page, "Data center rack");
  await page.evaluate(() => window.__blancoTest?.execute("core.select.set", { ids: ["spare"] }));
  await holdPhoto(page);
  await page.getByLabel("Photo file").last().setInputFiles(photo);
  await expect(page.locator("html")).toHaveAttribute("data-reading-photo", "true");
  await page.evaluate(() => window.__blancoTest?.execute("core.node.delete", { ids: ["spare"] }));
  await releasePhoto(page);
  await expect(page.getByRole("button", { name: "Retry photo" })).toBeVisible();
  await page.getByRole("button", { name: "Board actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Split view", exact: true }).click();
  const left = page.getByRole("region", { name: "Left view", exact: true });
  await expect(page.getByRole("region", { name: "Whiteboard" })).toHaveCount(2);
  await page.screenshot({ path: info.outputPath("split-photo.png") });
  await expect(page.locator('[data-blanco-upload="photo-failed"]')).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Retry photo" })).toHaveCount(1);
  await page.evaluate(() => window.__blancoTest?.execute("core.history.undo", {}));
  await left.getByRole("button", { name: "Retry photo" }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__blancoTest?.snapshot().nodes.find((n) => n.id === "spare")?.assetIds.length,
      ),
    )
    .toBe(1);
});

for (const upload of ["new", "ready", "refused PUT"] as const) {
  test(`R7-C: shared Rack deselection while staging submits the photo before Update fences writes (${upload})`, async ({
    page,
    baseURL,
  }) => {
    if (!baseURL) throw new Error("Missing preview URL");
    const server = await launchSharedServer({ previewOrigin: new URL(baseURL).origin });
    try {
      const { token } = await identity(server.server, "ian");
      const { boardId } = await request<HttpBodies["board"]>(server.server, "/boards", {
        token,
        key: "rack-photo",
        body: { title: "Rack photo staging" },
      });
      const frames = await rawSubmit(server.server, token, boardId, "rack-seed", [
        {
          op: "node.add",
          node: {
            id: "rack",
            type: "blanco.rack.rack",
            v: 1,
            parentId: null,
            order: "a1",
            pose: { x: 100, y: 100, w: 120, h: 100, r: 0 },
            props: { capacityU: 42, photos: {}, annotations: {} },
            texts: { title: "Rack" },
            assetIds: [],
          },
        },
      ]);
      expect(frames.some((f) => f.t === "ack")).toBe(true);
      const wire = await watchRoom(page);
      const waitForRackPhoto = async (kind: "ack" | "commit") => {
        await expect
          .poll(
            () => {
              const submission = wire.sent.find(
                (f) =>
                  f.t === "submit" &&
                  f.txn.ops.some(
                    (op) => op.op === "node.assets" && op.id === "rack" && op.assetIds.length > 0,
                  ),
              );
              if (submission?.t !== "submit") return false;
              return wire.received.some((f) => f.t === kind && f.txnId === submission.txn.id);
            },
            { message: `Expected a matching ${kind} for the Rack photo submission` },
          )
          .toBe(true);
      };
      await page.goto(
        "/?shared=1&server=" +
          encodeURIComponent(server.server) +
          "&room=" +
          encodeURIComponent(boardId),
      );
      await offerUpdate(page);
      if (upload === "ready") {
        // Reuse an already uploaded image to isolate the session fence from PUT readiness.
        await page.getByLabel("Insert image file").setInputFiles(photo);
        await expect.poll(() => wire.received.some((frame) => frame.t === "ack")).toBe(true);
      } else if (upload === "refused PUT") {
        await page.route(
          "**/content",
          (route) =>
            route.fulfill({
              status: 503,
              json: {
                code: "UNAVAILABLE",
                requestId: "rack-put",
                message: "Photo storage unavailable",
                retryable: true,
              },
            }),
          { times: 1 },
        );
      }
      const stage = page.locator("[data-blanco-stage]").first();
      const selectRack = async () => {
        await page.getByRole("button", { name: "Board outline", exact: true }).click();
        const outline = page.getByRole("dialog", { name: "Board outline" });
        await outline.getByRole("button", { name: /Rack/ }).first().press("Enter");
      };
      await selectRack();
      const chooser = page.getByLabel("Photo file").first();
      await holdPhoto(page);
      await chooser.setInputFiles(photo);
      await expect(page.locator("html")).toHaveAttribute("data-reading-photo", "true");
      await stage.click({ position: { x: 12, y: 150 } });
      await expect(chooser).toHaveCount(0);
      await update(page);
      await expect(page.locator(".blanco-root")).toHaveAttribute("inert", "");
      if (upload === "refused PUT") {
        await releasePhoto(page);
        await expect(page.locator("[data-blanco-assertive-notice]")).toContainText("upload failed");
        await page.getByRole("button", { name: "Retry photo" }).click();
        await expect.poll(() => wire.received.some((frame) => frame.t === "ack")).toBe(true);
        await Promise.all([page.waitForEvent("load"), update(page)]);
      } else {
        // A deadline aborts this Update only. The photo may still be uploading or saving.
        const refusal = page
          .locator("[data-blanco-assertive-notice]")
          .filter({ hasNotText: /^Saving before reload…$/ });
        const outcome = async (action: (page: Page) => Promise<void>) => {
          const loaded = page.waitForEvent("load").then(() => undefined);
          await action(page);
          return Promise.race([loaded, refusal.textContent()]);
        };
        const message = await outcome(releasePhoto);
        if (message !== undefined) {
          expect(message).toBe(
            "Still waiting for a save or image upload. Keep this tab open and try again.",
          );
          process.stdout.write(
            `R7-C Rack (${upload}): Update deadline reached, waiting for photo ACK\n`,
          );
          await waitForRackPhoto("ack");
          expect(await outcome(update)).toBeUndefined();
        }
      }
      // Reload may precede the ACK. Check the actual Rack transaction and the reopened photo.
      await waitForRackPhoto("commit");
      await expect(page.getByLabel("Save state", { exact: true })).toHaveText("Synced");
      await selectRack();
      await expect(page.getByText("Photos (1)", { exact: true })).toBeVisible();
    } finally {
      await server.close();
    }
  });
}

test("R7-D: a rack slot drop must not mark unapplied mount fields saved for Update", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1200 });
  await openExample(page, "Data center rack");
  await offerUpdate(page);
  await page.evaluate(() => window.__blancoTest?.execute("core.select.set", { ids: ["rack-a"] }));
  const form = page.getByRole("group", { name: "Mount equipment", exact: true });
  const start = form.getByLabel("Start U", { exact: true });
  await start.fill("31");
  await expect(form).toHaveAttribute("data-blanco-pending-text", "true");
  const source = page
    .getByRole("group", { name: "Unassigned equipment" })
    .getByRole("button", { name: /Spare switch/ });
  const slot = page.locator('[data-rack-slot-u="20"]');
  await source.dragTo(slot);
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__blancoTest?.snapshot().nodes.find((n) => n.id === "spare")?.props["startU"],
      ),
    )
    .toBe(20);
  await expect(start).toHaveValue("31");
  await expect.soft(form).toHaveAttribute("data-blanco-pending-text", "true");
  await update(page);
  await expect(page.locator("[data-blanco-assertive-notice]")).toHaveText(
    "Finish editing your text or apply pending choices, then try again.",
  );
  await expect(start).toHaveValue("31");
});

test("R8-A: Update refuses an unapplied Fab placement after an inspector drag", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1200 });
  await openExample(page, "Fab layout");
  await offerUpdate(page);
  await page.evaluate(() => window.__blancoTest?.execute("core.select.set", { ids: ["eq-l07-b"] }));
  const x = page.getByLabel("X (mm)", { exact: true });
  const original = Number(await x.inputValue());
  const draft = String(original + 10);
  await x.fill(draft);
  const handle = page.getByRole("button", { name: "Drag to shift X" });
  await handle.scrollIntoViewIfNeeded();
  const box = await handle.boundingBox();
  if (!box) throw new Error("Missing placement handle");
  const start = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(start, y);
  await page.mouse.down();
  await page.mouse.move(start + 20, y);
  await page.mouse.up();
  const confirm = page.getByRole("button", { name: "Confirm placement" });
  const appliedX = () =>
    page.evaluate(
      () => window.__blancoTest?.snapshot().nodes.find((n) => n.id === "eq-l07-b")?.pose.x,
    );
  await expect.poll(appliedX).toBe(original + 20);
  await expect(confirm).toHaveCount(0);
  await expect(x).toHaveValue(draft);
  await update(page);
  await expect(page.locator("[data-blanco-assertive-notice]")).toHaveText(
    "Finish editing your text or apply pending choices, then try again.",
  );
  await expect(x).toHaveValue(draft);
  await page.getByRole("button", { name: "Apply placement" }).click();
  await expect.poll(appliedX).toBe(Number(draft));
  await expect(confirm).toHaveCount(0);
});

test("R8-C: a refused scalar can be retyped and saved before Update", async ({ page, baseURL }) => {
  const srv = await launchSharedServer({ previewOrigin: new URL(baseURL!).origin });
  try {
    const { token } = await identity(srv.server, "ian");
    const { boardId } = await request<HttpBodies["board"]>(srv.server, "/boards", {
      token,
      key: "test",
      body: { title: "Scalar retry" },
    });
    await rawSubmit(srv.server, token, boardId, "seed", [
      {
        op: "node.add",
        node: {
          id: "probe",
          type: "core.freehand",
          v: 1,
          parentId: null,
          order: "a1",
          pose: { x: 100, y: 100, w: 50, h: 10, r: 0 },
          props: { points: [0, 0, 50, 10], width: 2, highlighter: false },
          texts: {},
          assetIds: [],
        },
      },
    ]);
    let refused = false;
    await page.routeWebSocket("**/ws", (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((data) => {
        const frame = JSON.parse(String(data)) as ClientFrame;
        if (!refused && frame.t === "submit" && frame.txn.ops.some((op) => op.op === "field.set")) {
          refused = true;
          ws.send(
            JSON.stringify({
              t: "reject",
              txnId: frame.txn.id,
              problem: {
                code: "PERMISSION_DENIED",
                message: "First edit refused",
                requestId: "refuse",
                retryable: false,
              },
            }),
          );
        } else server.send(data);
      });
    });
    await page.goto("/?shared=1&server=" + encodeURIComponent(srv.server) + "&room=" + boardId);
    await offerUpdate(page);
    const stage = page.locator("[data-blanco-stage]").first();
    const field = page.getByRole("textbox", { name: "highlighter", exact: true });
    const open = async () => {
      await stage.focus();
      await page.keyboard.press("Control+a");
      await page.getByRole("button", { name: "Details", exact: true }).click();
    };
    await open();
    await field.fill("true");
    await field.press("Tab");
    await expect(
      page.getByText("Highlighter was not changed to true. First edit refused"),
    ).toBeVisible();
    await expect(field).toHaveValue("false");
    await field.fill("true");
    await field.press("Tab");
    await expect(page.getByText(/was not changed to/)).toHaveCount(0);
    await expect(field).toHaveValue("true");
    await Promise.all([
      page.waitForEvent("load"),
      (async () => {
        await update(page);
        await expect(
          page.getByText("Finish editing your text or apply pending choices, then try again."),
        ).toHaveCount(0);
      })(),
    ]);
    await expect(page.getByLabel("Save state", { exact: true })).toHaveText("Synced");
    await open();
    await expect(field).toHaveValue("true");
  } finally {
    await srv.close();
  }
});

for (const kind of ["Rack", "Fab"] as const) {
  for (const width of [390, 1440]) {
    test(`R8-G: shared ${kind} dismisses two refused photo uploads at ${String(width)}px`, async ({
      page,
      baseURL,
    }, info) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      const server = await launchSharedServer({ previewOrigin: new URL(baseURL!).origin });
      try {
        const { token } = await identity(server.server, "ian");
        const { boardId } = await request<HttpBodies["board"]>(server.server, "/boards", {
          token,
          key: "photo",
          body: { title: "Photo recovery" },
        });
        const common = {
          v: 1,
          parentId: null,
          order: "a1",
          pose: { x: 100, y: 100, w: 120, h: 80, r: 0 },
          assetIds: [],
        };
        const nodes: SceneNode[] =
          kind === "Rack"
            ? [
                {
                  ...common,
                  id: "rack",
                  type: "blanco.rack.rack",
                  props: { capacityU: 42, photos: {}, annotations: {} },
                  texts: { title: "Rack target" },
                },
              ]
            : [
                {
                  ...common,
                  id: "plan",
                  type: "blanco.fab.plan",
                  pose: { x: 0, y: 0, w: 900, h: 600, r: 0 },
                  props: { unit: "mm", scale: 1, planVersion: "1", sourcePlanId: null },
                  texts: { name: "Plan" },
                },
                {
                  ...common,
                  id: "fab",
                  type: "blanco.fab.equipment",
                  order: "a2",
                  props: { planId: "plan", unit: "mm", clearance: 0, sourceId: null },
                  texts: { name: "Fab target" },
                },
              ];
        const frames = await rawSubmit(
          server.server,
          token,
          boardId,
          "seed",
          nodes.map((node) => ({ op: "node.add", node })),
        );
        expect(frames.some((frame) => frame.t === "ack")).toBe(true);
        await page.goto(
          "/?shared=1&server=" +
            encodeURIComponent(server.server) +
            "&room=" +
            encodeURIComponent(boardId),
        );
        await offerUpdate(page);
        let rejected = 0;
        await page.route("**/content", async (route) => {
          if (route.request().method() !== "PUT") return route.continue();
          rejected++;
          await route.fulfill({
            status: 503,
            json: {
              code: "UNAVAILABLE",
              requestId: "put",
              message: "Photo storage unavailable",
              retryable: true,
            },
          });
        });
        await page.getByRole("button", { name: "Board outline", exact: true }).click();
        await page
          .getByRole("dialog", { name: "Board outline" })
          .getByRole("button", { name: /target/i })
          .first()
          .press("Enter");
        const chooser = page.getByLabel(kind === "Rack" ? "Photo file" : "Site photo file").last();
        await chooser.setInputFiles(photo);
        await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
        const row = page.locator(".blanco-photo-feedback");
        const retry = row.getByRole("button", { name: "Retry photo" });
        const dismiss = row.getByRole("button", { name: "Dismiss photo" });
        await retry.click();
        await expect.poll(() => rejected).toBe(2);
        await expect(retry).toBeVisible();
        await expect(dismiss).toBeVisible();
        if (width === 390) {
          const box = await dismiss.boundingBox();
          expect(box?.width).toBeGreaterThanOrEqual(44);
          expect(box?.height).toBeGreaterThanOrEqual(44);
        }
        await page.screenshot({ path: info.outputPath("failed.png") });
        await dismiss.click();
        await expect(row).toHaveCount(0);
        await page.screenshot({ path: info.outputPath("dismissed.png") });
        await Promise.all([page.waitForEvent("load"), update(page)]);
        await expect(page.getByLabel("Save state", { exact: true })).toHaveText("Synced");
        expect(rejected).toBe(2);
      } finally {
        await server.close();
      }
    });
  }
}
