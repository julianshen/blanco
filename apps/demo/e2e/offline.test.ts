import { expect, test, type Locator, type Page } from "@playwright/test";
import { size } from "@blanco/theme";
import type { ClientFrame, ServerFrame } from "@blanco/model";
import { identity, request } from "./shared-server-wire.test";
import { launchSharedServer, type SharedServerFixture } from "./shared-server-process.test";
import type {} from "../src/index";

test("D-03: waits for precache completion before showing Ready offline", async ({
  context,
  page,
}) => {
  let release: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let requested = false;
  await context.route("**/index.html", async (route) => {
    if (route.request().serviceWorker()) {
      requested = true;
      await gate;
    }
    await route.continue();
  });
  try {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Examples" })).toBeVisible();
    await expect.poll(() => requested).toBe(true);
    await expect(page.getByText("Preparing offline use…", { exact: true })).toBeVisible();
    await expect(page.getByText("Ready offline", { exact: true })).toHaveCount(0);
  } finally {
    release?.();
  }
  await expect(page.getByRole("status", { name: "Offline availability" })).toHaveText(
    "Ready offline",
  );
});

test("D-03: saves a sticky while offline and reopens it in a new tab", async ({
  context,
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("status", { name: "Offline availability" })).toHaveText(
    "Ready offline",
  );
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("heading", { name: "Untitled board" })).toBeVisible();
  const url = page.url();
  await context.setOffline(true);
  await page.getByRole("button", { name: "Sticky note", exact: true }).click();
  await page.keyboard.press("Enter");
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(1);
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  const nodes = await page.evaluate(() => window.__blancoTest?.snapshot().nodes);
  expect(nodes).toEqual([expect.objectContaining({ type: "core.sticky" })]);
  await page.close();

  const reopened = await context.newPage();
  const response = await reopened.goto(url);
  expect(response?.fromServiceWorker()).toBe(true);
  await expect(reopened.getByRole("heading", { name: "Untitled board" })).toBeVisible();
  await expect(reopened.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  expect(await reopened.evaluate(() => window.__blancoTest?.snapshot().nodes)).toEqual(nodes);
});

test("D-03, arch p12: a waiting update keeps the active worker in older tabs", async ({
  context,
  page,
}) => {
  const status = { name: "Offline availability" };
  await page.goto("/");
  await expect(page.getByRole("status", status)).toHaveText("Ready offline");
  const oldTab = await context.newPage();
  await oldTab.goto("/");
  await expect(oldTab.getByRole("status", status)).toHaveText("Ready offline");

  // A new script URL creates an update using the preview server's generated worker.
  await page.evaluate(async () => {
    const current = await navigator.serviceWorker.ready;
    if (!current.active) throw new Error("Missing active worker");
    const update = new URL(current.active.scriptURL);
    update.searchParams.set("version", "next");
    await navigator.serviceWorker.register(update, { scope: current.scope });
  });
  const workers = (tab: typeof page) =>
    tab.evaluate(async () => {
      const current = await navigator.serviceWorker.ready;
      const controlling = navigator.serviceWorker.controller;
      return {
        controlling: controlling && new URL(controlling.scriptURL).search,
        waiting: current.waiting && new URL(current.waiting.scriptURL).search,
      };
    });
  await expect(page.getByRole("status", status)).toHaveText("Update available");
  await expect(oldTab.getByRole("status", status)).toHaveText("Update available");
  expect(await workers(page)).toEqual({ controlling: "", waiting: "?version=next" });
  await page.close();
  expect(await workers(oldTab)).toEqual({ controlling: "", waiting: "?version=next" });
  const next = context
    .serviceWorkers()
    .find((worker) => new URL(worker.url()).search === "?version=next");
  if (!next) throw new Error("Missing waiting worker");
  await oldTab.close();
  await expect
    .poll(() =>
      next.evaluate(() => {
        const { registration } = self as unknown as { registration: ServiceWorkerRegistration };
        return registration.active?.scriptURL;
      }),
    )
    .toBe(next.url());
});

test("R5-G: preparation is informational while the board waits for its offline cache", async ({
  page,
  context,
}) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await context.route("**/index.html", async (route) => {
    if (route.request().serviceWorker()) await gate;
    await route.continue();
  });
  try {
    await page.goto("/");
    await page.getByRole("button", { name: "Blank board" }).click();
    await page.getByRole("button", { name: "Board actions", exact: true }).click();
    await expect(
      page.getByRole("menuitem", { name: "Preparing offline use…", exact: true }),
    ).toBeDisabled();
  } finally {
    release();
  }
  await expect(page.getByRole("menuitem", { name: "Ready offline", exact: true })).toBeDisabled();
});

async function expectBoardOffline(page: Page, root: Locator): Promise<void> {
  const live = page.getByRole("status", { name: "Offline availability" });
  await expect(live).toHaveText("Ready offline");
  await expect(live).toHaveAttribute("aria-live", "polite");
  expect(await live.evaluate((el) => el.closest(".blanco-root") === null)).toBe(true);
  await expect
    .poll(() => root.evaluate((el) => Math.abs(el.getBoundingClientRect().height - innerHeight)))
    .toBeLessThanOrEqual(1);
  await root.getByRole("button", { name: "Board actions", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Ready offline", exact: true })).toBeDisabled();
}

const sharedTest = test.extend<{ service: SharedServerFixture }>({
  service: async ({ baseURL }, provide) => {
    if (!baseURL) throw new Error("Missing production preview URL");
    const service = await launchSharedServer({ previewOrigin: new URL(baseURL).origin });
    try {
      await provide(service);
    } finally {
      await service.close();
    }
  },
});

sharedTest(
  "R5-G: shared board provides offline availability in the production preview",
  async ({ page, service }) => {
    await page.goto("/?server=" + encodeURIComponent(service.server));
    await page.getByLabel("Board title").fill("Shared offline verification");
    await page.getByRole("button", { name: "Create shared board" }).click();
    await expect(page.getByRole("heading", { name: "Shared offline verification" })).toBeVisible();
    await expect(page.getByLabel("Save state", { exact: true })).toHaveText("Synced");
    await expectBoardOffline(page, page.locator(".blanco-root"));
  },
);

test("R5-G: the right pane of a split board has its own offline menu entry", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await page.getByRole("button", { name: "Board actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Split view", exact: true }).click();
  await expectBoardOffline(
    page,
    page.getByRole("region", { name: "Right view" }).locator(".blanco-root"),
  );
  const labels = await page.getByRole("menuitem").allTextContents();
  expect(labels.indexOf("Close right view")).toBeGreaterThan(labels.indexOf("Ready offline"));
});

for (const phone of [true, false]) {
  test.describe(phone ? "Phone board" : "Desktop Kanban", () => {
    test.use({
      viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      hasTouch: phone,
      isMobile: phone,
    });
    test("R5-G: Board actions shows offline availability without covering the board", async ({
      page,
    }, info) => {
      await page.goto("/");
      const live = page.getByRole("status", { name: "Offline availability" });
      await expect(live).toHaveText("Ready offline");
      await page.getByRole("button", { name: phone ? "Blank board" : /Kanban task board/ }).click();
      const menu = page.getByRole("button", { name: "Board actions", exact: true });
      await expect(menu).toBeVisible();
      await page.screenshot({ path: info.outputPath("board.png") });
      const stage = page.locator("[data-blanco-stage]");
      expect
        .soft(
          await (phone ? stage : page.locator("main.demo-diagram")).evaluate((el) => {
            const canvas = el.getBoundingClientRect();
            return Array.from(
              document.querySelectorAll('[aria-label="Offline availability"]'),
            ).some((status) => {
              const box = status.getBoundingClientRect();
              return (
                box.width > 0 &&
                box.height > 0 &&
                box.left < canvas.right &&
                box.right > canvas.left &&
                box.top < canvas.bottom &&
                box.bottom > canvas.top
              );
            });
          }),
          "offline status intersects the canvas",
        )
        .toBe(false);
      if (phone) {
        // Collapse required WebKit, the iPhone profile and /blanco/. In Chromium
        // the status/canvas overlap assertion above catches the original chip.
        for (const el of [page.locator(".blanco-root"), stage]) {
          await expect.soft
            .poll(() =>
              el.evaluate((e) => Math.abs(e.getBoundingClientRect().height - innerHeight)),
            )
            .toBeLessThanOrEqual(1);
        }
        await page.getByRole("button", { name: "Add a sticky", exact: true }).tap();
        await expect
          .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.map((n) => n.type)))
          .toEqual(["core.sticky"]);
        await expect(
          page.getByRole("dialog", { name: "Sticky note" }).getByRole("textbox", { name: "body" }),
        ).toBeVisible();
        await page.getByRole("button", { name: "Done", exact: true }).click();
      } else {
        const header = page.locator("header.blanco-header");
        expect(
          await header.evaluate((el) =>
            [...el.querySelectorAll<HTMLElement>("button,a[href]")]
              .filter((control) => control.offsetWidth && control.offsetHeight)
              .every((control) => {
                const r = control.getBoundingClientRect();
                return control.contains(
                  document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
                );
              }),
          ),
        ).toBe(true);
        await expect(menu).toBeInViewport();
        await menu.click({ trial: true });
      }
      await menu.click();
      await page.screenshot({ path: info.outputPath("board-menu.png") });
      await expect(
        page.getByRole("menuitem", { name: "Ready offline", exact: true }),
      ).toBeDisabled();
      await expect(live).toHaveAttribute("aria-live", "polite");
      expect(
        await live.evaluate(
          (e) => e.closest(".blanco-root") === null && e.getBoundingClientRect().width <= 1,
        ),
      ).toBe(true);
    });
  });
}
for (const board of [false, true]) {
  test(`R5-H: apply a waiting update from the ${
    board ? "board menu" : "start page at 1440 and 390 px"
  }`, async ({ page, context }, info) => {
    await context.addInitScript(() => {
      sessionStorage.setItem("loads", String(Number(sessionStorage.getItem("loads")) + 1));
    });
    await page.goto("/");
    const live = page.getByRole("status", { name: "Offline availability" });
    await expect(live).toHaveText("Ready offline");
    if (board) await page.getByRole("button", { name: "Blank board" }).click();
    const other = await context.newPage();
    await other.goto("/");
    await expect(other.getByRole("status", { name: "Offline availability" })).toHaveText(
      "Ready offline",
    );
    const next = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      const url = new URL(reg.active!.scriptURL);
      url.searchParams.set("version", "next");
      await navigator.serviceWorker.register(url, { scope: reg.scope });
      return url.href;
    });
    await expect(live).toHaveText("Update available");
    if (board) await page.getByRole("button", { name: "Board actions", exact: true }).click();
    if (!board) {
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
        const button = page.getByRole("button", { name: "Update", exact: true });
        const textSize = await live.evaluate((el) => getComputedStyle(el).fontSize);
        await expect(button).toHaveCSS("font-size", textSize);
        const statusBox = await live.boundingBox();
        const buttonBox = await button.boundingBox();
        expect(buttonBox!.x - (statusBox!.x + statusBox!.width)).toBe(size.space["2"]);
        await page.screenshot({ path: info.outputPath(`start-update-${String(width)}.png`) });
      }
    }
    await page.screenshot({ path: info.outputPath("waiting.png") });
    const action = board
      ? page.getByRole("menuitem", { name: "Update available", exact: true })
      : page.getByRole("button", { name: "Update", exact: true });
    const waiting = context.serviceWorkers().find((worker) => worker.url() === next);
    if (!waiting) throw new Error("Missing waiting worker");
    const received = waiting.evaluate(
      () =>
        new Promise<unknown>((resolve) => {
          self.addEventListener(
            "message",
            (event) => {
              resolve((event as MessageEvent<unknown>).data);
            },
            { once: true },
          );
        }),
    );
    const [message] = await Promise.all([
      received,
      page.waitForEvent("load"),
      action.click({ timeout: 5000 }),
    ]);
    expect(message).toEqual({ type: "SKIP_WAITING" });
    expect(
      await page.evaluate(() => [
        sessionStorage.getItem("loads"),
        navigator.serviceWorker.controller?.scriptURL,
      ]),
    ).toEqual(["2", next]);
    expect(await other.evaluate(() => sessionStorage.getItem("loads"))).toBe("1");
  });
}

for (const route of ["local", "split", "shared"]) {
  sharedTest(
    "R7-B: waiting update becomes actionable in the open " + route + " palette",
    async ({ page, service }, info) => {
      await page.goto(route === "shared" ? "/?server=" + encodeURIComponent(service.server) : "/");
      if (route === "shared") {
        await page.getByLabel("Board title").fill("Palette update");
        await page.getByRole("button", { name: "Create shared board" }).click();
      } else await page.getByRole("button", { name: "Blank board" }).click();
      if (route === "split") {
        await page.getByRole("button", { name: "Board actions", exact: true }).click();
        await page.getByRole("menuitem", { name: "Split view", exact: true }).click();
      }
      const root =
        route === "split"
          ? page.getByRole("region", { name: "Right view" })
          : page.locator(".blanco-root");
      await expect(page.getByRole("status", { name: "Offline availability" }).first()).toHaveText(
        "Ready offline",
      );
      await root.getByRole("button", { name: "Board actions", exact: true }).click();
      await page.getByRole("menuitem", { name: "Command palette…" }).click();
      const input = page.getByRole("combobox", { name: "Command palette" });
      await input.fill("offline");
      await expect(
        page.getByRole("option", { name: /^(Ready offline|Preparing offline use)/ }),
      ).toHaveCount(0);
      await input.fill("update");
      const entry = page.getByRole("option", { name: "Update available", exact: true });
      await expect(entry).toHaveCount(0);
      const next = await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.ready;
        const url = new URL(reg.active!.scriptURL);
        url.searchParams.set("version", "palette");
        await navigator.serviceWorker.register(url, { scope: reg.scope });
        return url.href;
      });
      await expect(page.locator(".demo-offline-announcement").first()).toHaveText(
        "Update available",
      );
      await page.screenshot({ path: info.outputPath("update-palette.png") });
      await expect(entry).toHaveCount(1);
      await Promise.all([page.waitForEvent("load"), entry.click()]);
      await expect
        .poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL))
        .toBe(next);
    },
  );
}

for (const route of ["start", "local", "shared", "shared-write-error"] as const) {
  sharedTest(
    "R7-B: " + route + " tab reloads only after its own action and durable save",
    async ({ page, context, service }, info) => {
      let holdFirstSocket = false;
      if (route === "shared") {
        let first = true;
        await page.routeWebSocket("**/*", (socket) => {
          const original = first;
          first = false;
          const upstream = socket.connectToServer();
          socket.onMessage((message) => {
            if (!original || !holdFirstSocket) upstream.send(message);
          });
        });
      }
      await context.addInitScript(() => {
        sessionStorage.setItem("loads", String(Number(sessionStorage.getItem("loads")) + 1));
      });
      await page.goto("/");
      const live = page.getByRole("status", { name: "Offline availability" });
      await expect(live).toHaveText("Ready offline");
      if (route === "local") await page.getByRole("button", { name: "Blank board" }).click();
      if (route.startsWith("shared")) {
        await page.goto("/?server=" + encodeURIComponent(service.server));
        await page.getByLabel("Board title").fill("Saved before reload");
        await page.getByRole("button", { name: "Create shared board" }).click();
        await expect(page.getByLabel("Save state", { exact: true })).toHaveText("Synced");
      }
      const loads = await page.evaluate(() => sessionStorage.getItem("loads"));
      const updater = await context.newPage();
      await updater.goto("/");
      await expect(updater.getByRole("status", { name: "Offline availability" })).toHaveText(
        "Ready offline",
      );
      await updater.evaluate(async () => {
        const reg = await navigator.serviceWorker.ready;
        const url = new URL(reg.active!.scriptURL);
        url.searchParams.set("version", "r7");
        await navigator.serviceWorker.register(url, { scope: reg.scope });
      });
      await expect(live).toHaveText("Update available");
      await Promise.all([
        updater.waitForEvent("load"),
        updater.getByRole("button", { name: "Update", exact: true }).click(),
      ]);
      await expect(live).toHaveText("Updated in another tab");
      expect(await page.evaluate(() => sessionStorage.getItem("loads"))).toBe(loads);
      const menu = page.getByRole("button", { name: "Board actions", exact: true });
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
        if (route !== "start") await menu.click();
        await page.screenshot({ path: info.outputPath("notice-" + String(width) + ".png") });
        if (route !== "start") await page.keyboard.press("Escape");
      }
      await page.setViewportSize({ width: 1440, height: 900 });
      if (route === "start") {
        await Promise.all([
          page.waitForEvent("load"),
          page.getByRole("button", { name: "Reload", exact: true }).click(),
        ]);
      } else {
        holdFirstSocket = true;
        if (route === "local")
          await page.evaluate(() => {
            window.__blancoTest!.delayWrites();
          });
        else {
          // Keep the real queue transaction behind an IndexedDB writer until the test releases it.
          await page.evaluate(async () => {
            const dbName = (await indexedDB.databases()).find((db) =>
              db.name?.startsWith("blanco-shared:"),
            )?.name;
            if (!dbName) throw new Error("No shared outbox");
            await new Promise<void>((resolve, reject) => {
              const open = indexedDB.open(dbName);
              open.onerror = () => {
                reject(new Error(open.error?.message ?? "Could not open outbox"));
              };
              open.onsuccess = () => {
                const db = open.result,
                  tx = db.transaction("outbox", "readwrite");
                let hold = true;
                window.addEventListener(
                  "release-outbox",
                  () => {
                    hold = false;
                  },
                  { once: true },
                );
                tx.oncomplete = () => {
                  db.close();
                };
                const keep = (): void => {
                  const req = tx.objectStore("outbox").count();
                  req.onsuccess = () => {
                    resolve();
                    if (hold) keep();
                  };
                };
                keep();
              };
            });
          });
        }
        await page.getByRole("button", { name: "Sticky note", exact: true }).click();
        await page.keyboard.press("Enter");
        const text = page.getByRole("textbox", { name: "Edit text" });
        await text.fill("Kept across reload");
        await text.press("Escape");
        await menu.click();
        await page.getByRole("menuitem", { name: "Command palette…" }).click();
        await page.getByRole("combobox", { name: "Command palette" }).fill("reload");
        await page.getByRole("option", { name: "Reload", exact: true }).click();
        await expect(page.locator("[inert] [data-blanco-assertive-notice]")).toHaveText(
          "Saving before reload…",
        );
        await expect(page.getByRole("alert").and(page.locator(":not([inert] *)"))).toHaveText(
          "Saving before reload…",
        );
        expect(await page.evaluate(() => sessionStorage.getItem("loads"))).toBe(loads);
        if (route === "shared-write-error") {
          await page.evaluate(() => {
            const descriptor = Object.getOwnPropertyDescriptor(IDBObjectStore.prototype, "add");
            if (!descriptor) throw new Error("Missing outbox insertion method");
            const add = descriptor.value as typeof IDBObjectStore.prototype.add;
            IDBObjectStore.prototype.add = function (...args) {
              const request = add.apply(this, args);
              if (this.name === "outbox") {
                IDBObjectStore.prototype.add = add;
                this.transaction.abort();
              }
              return request;
            };
            window.dispatchEvent(new Event("release-outbox"));
          });
          await expect(
            page
              .getByRole("alert")
              .filter({ hasText: "Could not confirm your changes were saved" }),
          ).toBeVisible();
          expect(await page.evaluate(() => sessionStorage.getItem("loads"))).toBe(loads);
          return;
        }
        await Promise.all([
          page.waitForEvent("load"),
          page.evaluate(() => {
            window.__blancoTest?.releaseWrites();
            window.dispatchEvent(new Event("release-outbox"));
          }),
        ]);
        if (route === "local")
          await expect
            .poll(() =>
              page.evaluate(() =>
                window.__blancoTest?.snapshot().nodes.map((n) => n.texts["body"]),
              ),
            )
            .toEqual(["Kept across reload"]);
        else {
          await expect(page.getByLabel("Save state", { exact: true })).toHaveText("Synced");
          await page.getByRole("button", { name: "Board outline", exact: true }).click();
          await expect(
            page.getByRole("button", { name: "Sticky note: Kept across reload", exact: true }),
          ).toBeVisible();
        }
      }
      expect(await page.evaluate(() => Number(sessionStorage.getItem("loads")))).toBe(
        Number(loads) + 1,
      );
      await expect(live).toHaveText(/Ready offline|Update available/);
    },
  );
}

for (const field of ["inspector", "posted reply", "emptied reply"] as const) {
  sharedTest("R7-B: Update after a committed " + field, async ({ page, service }) => {
    const local = field === "inspector";
    await page.goto(local ? "/" : "/?server=" + encodeURIComponent(service.server));
    if (local) {
      await page.getByRole("button", { name: "Blank board" }).click();
      await page.getByRole("button", { name: "Sticky note", exact: true }).click();
      await page.keyboard.press("Enter");
      await page.getByRole("textbox", { name: "Edit text" }).press("Escape");
      await page.getByRole("button", { name: "Details", exact: true }).click();
    } else {
      await page.getByLabel("Board title").fill("Comment drafts");
      await page.getByRole("button", { name: "Create shared board" }).click();
      await expect(page.getByLabel("Save state", { exact: true })).toHaveText("Synced");
      await page
        .getByRole("toolbar", { name: "Board tools" })
        .getByRole("button", { name: "Comment", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Place comment on canvas", exact: true })
        .press("Enter");
      await page.getByRole("textbox", { name: "Comment", exact: true }).fill("First comment");
      await page.getByRole("button", { name: "Post comment", exact: true }).click();
      await expect(page.getByText("First comment", { exact: true })).toBeVisible();
    }
    const live = page.getByRole("status", { name: "Offline availability" });
    await expect(live).toHaveText("Ready offline");
    const next = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      const url = new URL(reg.active!.scriptURL);
      url.searchParams.set("version", "committed");
      await navigator.serviceWorker.register(url, { scope: reg.scope });
      return url.href;
    });
    await expect(live).toHaveText("Update available");
    const update = async () => {
      await page.getByRole("button", { name: "Board actions", exact: true }).click();
      await page.getByRole("menuitem", { name: "Update available", exact: true }).click();
    };
    if (local) {
      const body = page.locator('textarea[data-blanco-inspector-field="text:body"]');
      await body.fill("Committed inspector value");
      await body.press("Tab");
      await expect
        .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes[0]?.texts["body"]))
        .toBe("Committed inspector value");
      await expect(body).toBeVisible();
    } else {
      const reply = page.getByRole("textbox", { name: "Reply", exact: true });
      await reply.fill("Draft reply");
      await expect(reply).toHaveAttribute("data-blanco-pending-text", "true");
      await update();
      await expect(
        page.getByRole("alert").filter({ hasText: "Finish editing your text" }),
      ).toBeVisible();
      await expect(reply).toHaveValue("Draft reply");
      if (field === "posted reply") {
        await page.getByRole("button", { name: "Post reply", exact: true }).click();
        await expect(page.getByText("Draft reply", { exact: true })).toBeVisible();
      } else await reply.fill("");
      await expect(reply).toHaveValue("");
    }
    await Promise.all([page.waitForEvent("load"), update()]);
    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL))
      .toBe(next);
  });
}

test("R7-B: start page Update preserves every This tab only board", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(IDBFactory.prototype, "open", {
      value: () => {
        throw new DOMException("Storage refused", "SecurityError");
      },
    });
  });
  await page.goto("/");
  const live = page.getByRole("status", { name: "Offline availability" });
  await expect(live).toHaveText("Ready offline");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByLabel("Save state")).toHaveText("This tab only");
  await page.getByRole("link", { name: "Your boards" }).click();
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    const url = new URL(reg.active!.scriptURL);
    url.searchParams.set("version", "temporary");
    await navigator.serviceWorker.register(url, { scope: reg.scope });
  });
  await page.getByRole("button", { name: "Update", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Export" })).toContainText(
    "This tab only",
  );
  const gallery = page.locator(".gallery");
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await gallery.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    expect(await gallery.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    const strip = await page.locator(".demo-reload-message").boundingBox();
    expect(strip!.y).toBeGreaterThanOrEqual(0);
    expect.soft((await gallery.boundingBox())!.y).toBeGreaterThanOrEqual(strip!.y + strip!.height);
  }
  await gallery.evaluate((el) => {
    el.scrollTop = 0;
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("link", { name: "Untitled board" }).click();
  await expect(page.getByLabel("Save state")).toHaveText("This tab only");
  await page.getByRole("button", { name: "Board actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Update available", exact: true }).click();
  await expect(page.locator("[data-blanco-assertive-notice]")).toHaveText(
    "Export your This tab only boards, then remove them from Your boards before updating.",
  );
});

async function imageBoardWithUpdate(page: Page, service: SharedServerFixture): Promise<void> {
  await page.goto("/?server=" + encodeURIComponent(service.server));
  await page.getByLabel("Board title").fill("Image feedback");
  await page.getByRole("button", { name: "Create shared board" }).click();
  await expect(page.getByLabel("Save state", { exact: true })).toHaveText("Synced");
  await offerImageBoardUpdate(page);
}
async function offerImageBoardUpdate(page: Page): Promise<void> {
  const live = page.getByRole("status", { name: "Offline availability" });
  await expect(live).toHaveText("Ready offline");
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    const url = new URL(reg.active!.scriptURL);
    url.searchParams.set("version", "insert-refusal");
    await navigator.serviceWorker.register(url, { scope: reg.scope });
  });
  await expect(live).toHaveText("Update available");
}

// Hold the image wait in the real save path independently of either page's lifetime.
async function holdUpload(page: Page) {
  await page.evaluate(() => {
    const marker = document.createElement("span");
    marker.dataset["blancoUpload"] = "pending";
    marker.id = "held-upload";
    document.body.append(marker);
  });
}

async function holdUpdate(page: Page, board: boolean) {
  await offerImageBoardUpdate(page);
  await holdUpload(page);
  if (board) {
    await page.getByRole("button", { name: "Board actions", exact: true }).click();
    await page.getByRole("menuitem", { name: "Update available", exact: true }).click();
  } else await page.getByRole("button", { name: "Update", exact: true }).click();
  await expect(page.locator(board ? ".blanco-root" : ".gallery")).toHaveAttribute("inert", "");
  return page.evaluateHandle(() => document.querySelector('[role="alert"]:not([inert] *)'));
}

async function clickAt(page: Page, target: Locator) {
  const box = await target.boundingBox();
  if (!box) throw new Error("Missing edit control");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

async function checkBlocked(page: Page, target: Locator) {
  await clickAt(page, target);
  await target.evaluate((el) => {
    el.focus();
  });
  await page.keyboard.press("Enter");
  expect(
    await page.evaluate(
      () => document.activeElement?.isConnected && !document.activeElement.closest("[inert]"),
    ),
  ).toBe(true);
  await expect(page.getByRole("alert").and(page.locator(":not([inert] *)"))).toHaveText(
    "Saving before reload…",
  );
}

async function finishUpdate(page: Page) {
  await Promise.all([
    page.waitForEvent("load"),
    page.evaluate(() => document.querySelector("#held-upload")?.remove()),
  ]);
  expect(
    await page.evaluate(() => {
      const [entry] = performance.getEntriesByType("navigation");
      return entry instanceof PerformanceNavigationTiming && entry.type === "reload";
    }),
  ).toBe(true);
}

for (const width of [1280, 390]) {
  sharedTest(
    `R8-K: Share and Update cannot open over each other on a shared board at ${String(width)}px`,
    async ({ page, service }) => {
      await page.setViewportSize({ width, height: 850 });
      await imageBoardWithUpdate(page, service);
      await holdUpload(page);
      const actions = page.locator("[data-blanco-board-actions]");
      const share = page.getByRole("button", { name: "Share", exact: true, includeHidden: true });
      const dialog = page.locator(".blanco-root dialog.demo-share-dialog");
      const palette = page.getByRole("combobox", { name: "Command palette", includeHidden: true });
      const saving = page.locator('.demo-offline-announcement[role="alert"]');

      await share.click();
      await expect(dialog).toBeVisible();
      await clickAt(page, actions);
      await expect(
        page.getByRole("menuitem", { name: "Update available", includeHidden: true }),
      ).toHaveCount(0);
      await page.keyboard.press("Tab");
      await actions.evaluate((el) => {
        el.focus();
      });
      expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
      await page.keyboard.press(width === 390 ? "Meta+k" : "Control+k");
      await expect(palette).toHaveCount(1);
      if (width === 390) {
        // The phone palette mounts behind the native modal and cannot take input.
        await page.keyboard.type("update");
        await expect(palette).toHaveValue("");
        await expect(
          dialog.getByRole("button", { name: "Close", exact: true, includeHidden: true }),
        ).toBeFocused();
        await page.keyboard.press("Enter");
      }
      // On desktop opening the palette itself dismisses Share.
      await expect(dialog).toHaveCount(0);
      await expect(saving).toHaveCount(0);
      await palette.fill("update");
      await expect(
        page.getByRole("option", { name: "Update available", exact: true }),
      ).toBeEnabled();
      await page.keyboard.press("Enter");
      await expect(saving).toHaveText("Saving before reload…");

      await clickAt(page, share);
      await expect(dialog).toHaveCount(0);
      await share.evaluate((el) => {
        el.focus();
      });
      await page.keyboard.press("Enter");
      await expect(dialog).toHaveCount(0);
      await expect(saving).toHaveText("Saving before reload…");
      await finishUpdate(page);
      await expect(page.getByLabel("Save state")).toHaveText("Synced");
      await share.click();
      await expect(dialog).toBeVisible();
    },
  );
}

test("R8-K: Back to the start page cannot create a board while Update waits", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByLabel("Save state")).toHaveText("Saved locally");
  const announcement = await holdUpdate(page, true);
  await page.goBack();
  const gallery = page.locator(".gallery");
  await expect(gallery).toHaveAttribute("inert", "");
  await checkBlocked(
    page,
    gallery.getByRole("button", { name: "Blank board", includeHidden: true }),
  );
  await expect(gallery.locator(".gallery-boards a")).toHaveCount(1);
  expect(await announcement.evaluate((el) => el?.isConnected)).toBe(true);
  await finishUpdate(page);
  await expect(gallery.locator(".gallery-boards a")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Blank board" })).toBeEnabled();
});

test("R8-K: Forward to a local board blocks edits until the start page Update reloads", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByLabel("Save state")).toHaveText("Saved locally");
  const boardUrl = page.url();
  await page.goBack();
  await expect(page.locator(".gallery")).toBeVisible();
  const announcement = await holdUpdate(page, false);
  await page.goForward();
  await expect(page).toHaveURL(boardUrl);
  const root = page.locator(".blanco-root");
  await expect(root).toHaveAttribute("inert", "");
  await checkBlocked(
    page,
    root.getByRole("button", { name: "Sticky note", exact: true, includeHidden: true }),
  );
  await expect(root.locator("[data-blanco-assertive-notice]")).toHaveText("Saving before reload…");
  expect(await announcement.evaluate((el) => el?.isConnected)).toBe(true);
  expect(await page.evaluate(() => window.__blancoTest?.snapshot().nodes)).toEqual([]);
  await finishUpdate(page);
  await expect(page).toHaveURL(boardUrl);
  await expect(page.getByLabel("Save state")).toHaveText("Saved locally");
  await expect(root).not.toHaveAttribute("inert", "");
  expect(await page.evaluate(() => window.__blancoTest?.snapshot().nodes)).toEqual([]);
});

sharedTest(
  "R8-K: opening a shared board during start page Update blocks edits until reload",
  async ({ page, service }) => {
    const { token } = await identity(service.server, "ian");
    const { boardId } = await request<{ boardId: string }>(service.server, "/boards", {
      token,
      key: "update-navigation",
      body: { title: "Held board" },
    });
    await page.goto("/?e2eSharedServer=" + encodeURIComponent(service.server));
    const announcement = await holdUpdate(page, false);
    await page.evaluate((id) => {
      location.hash = "#board/" + id;
    }, boardId);
    const root = page.locator(".blanco-root");
    await expect(root).toHaveAttribute("inert", "");
    await expect(root.locator('[aria-label="Save state"]')).toHaveText("Synced");
    await checkBlocked(
      page,
      root.getByRole("button", { name: "Sticky note", exact: true, includeHidden: true }),
    );
    await expect(root.locator("[data-blanco-assertive-notice]")).toHaveText(
      "Saving before reload…",
    );
    expect(await announcement.evaluate((el) => el?.isConnected)).toBe(true);
    await finishUpdate(page);
    await expect(page.getByLabel("Save state")).toHaveText("Synced");
    await expect(page.getByRole("button", { name: "Sticky note", exact: true })).toBeEnabled();
    expect(await request(service.server, `/boards/${boardId}`, { token })).toMatchObject({
      head: 0,
    });
  },
);

function pickPixel(page: Page, name = "pixel.png"): Promise<void> {
  const file = page.getByLabel("Insert image file");
  return file.setInputFiles({
    name,
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAECAIAAAA8r+mnAAAAFUlEQVR42mMUP6rJgA0wMeAApEsAAGXMAQ0bvhEpAAAAAElFTkSuQmCC",
      "base64",
    ),
  });
}

sharedTest(
  "R7-C: rejected insertion stays usable across a refused Update and dismissing allows reload",
  async ({ page, service }, info) => {
    await page.routeWebSocket("**/ws", (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((data) => {
        const frame = JSON.parse(String(data)) as ClientFrame;
        if (frame.t === "submit" && frame.txn.ops.some((op) => op.op === "asset.attach")) {
          ws.send(
            JSON.stringify({
              t: "reject",
              txnId: frame.txn.id,
              problem: {
                code: "PERMISSION_DENIED",
                message: "Permission to insert this image was denied.",
                requestId: "insert-test",
                retryable: false,
              },
            }),
          );
        } else server.send(data);
      });
    });
    const { token } = await identity(service.server, "ian");
    const { boardId } = await request<{ boardId: string }>(service.server, "/boards", {
      token,
      key: "lane-geometry",
      body: { title: "Image feedback" },
    });
    await service.stop();
    await service.provisionMembers(boardId);
    await service.start();
    const room =
      "/?shared=1&server=" +
      encodeURIComponent(service.server) +
      "&room=" +
      encodeURIComponent(boardId);
    await page.goto(room);
    await offerImageBoardUpdate(page);
    const peer = await page.context().newPage();
    await peer.goto(room + "&identity=yuki");
    await peer.getByRole("region", { name: "Whiteboard" }).hover({ position: { x: 180, y: 270 } });

    const feedback = page.getByRole("region", { name: "Image insertion feedback" });
    const checkLayout = async (name: string, width: number) => {
      const button = feedback.getByRole("button", { name, exact: true });
      const metrics = await button.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        const region = el.closest("section")!;
        const area = region.getBoundingClientRect();
        const obstacles = [
          ...document.querySelectorAll(
            ".blanco-phone-fit,.blanco-phone-dock,.blanco-dock,.blanco-zoom-tools",
          ),
        ]
          .map((n) => n.getBoundingClientRect())
          .filter((r) => r.width && r.height);
        return {
          width: rect.width,
          height: rect.height,
          textFits: el.scrollWidth <= el.clientWidth,
          inBounds:
            area.left >= 0 && area.right <= innerWidth && region.scrollWidth <= region.clientWidth,
          overlaps: obstacles.some(
            (r) =>
              r.left < area.right &&
              r.right > area.left &&
              r.top < area.bottom &&
              r.bottom > area.top,
          ),
        };
      });
      if (width < 400) {
        expect.soft(metrics.width, name).toBeGreaterThanOrEqual(size["target.min"]);
        expect.soft(metrics.height, name).toBeGreaterThanOrEqual(size["target.min"]);
      }
      expect.soft(metrics.textFits && metrics.inBounds, name).toBe(true);
      expect.soft(metrics.overlaps, name).toBe(false);
    };
    const measure = async (names: string[], capture = false) => {
      for (const width of [320, 360, 390, 1440]) {
        await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
        await expect
          .poll(() =>
            page
              .locator("[data-blanco-board]")
              .first()
              .getAttribute("data-blanco-phone")
              .then((v) => v !== null),
          )
          .toBe(width !== 1440);
        for (const name of names) await checkLayout(name, width);
        if (capture && (width === 390 || width === 1440))
          await page.screenshot({ path: info.outputPath("insertion-" + String(width) + ".png") });
      }
    };
    const refuse = {
      status: 503,
      json: {
        code: "UNAVAILABLE",
        message: "Store unavailable",
        requestId: "store-test",
        retryable: true,
      },
    };
    await page.route("**/assets", (route) => route.fulfill(refuse), { times: 1 });
    await pickPixel(page);
    const reservation = feedback.getByRole("button", { name: "Retry reservation" });
    await expect(reservation).toBeVisible();
    await measure(["Retry reservation"]);
    await page.route("**/content", (route) => route.fulfill(refuse), { times: 1 });
    await reservation.click();
    const retry = feedback.getByRole("button", { name: "Retry upload" });
    await expect(retry).toBeVisible();
    await measure(["Retry upload"]);
    await retry.click();
    const dismiss = feedback.getByRole("button", { name: "Dismiss insertion" });
    await expect(dismiss).toBeVisible();
    await measure(["Retry insertion", "Dismiss insertion"], true);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Board actions", exact: true }).click();
    await page.getByRole("menuitem", { name: "Update available", exact: true }).click();
    await expect(
      page.getByText("The image could not be added. Retry or dismiss the insertion."),
    ).toBeVisible();
    await expect(page.locator(".blanco-root")).not.toHaveAttribute("inert", "");
    const dock = page.getByRole("toolbar", { name: "Phone tools" });
    await dock.getByRole("button", { name: "Sticky", exact: true }).click();
    await page.locator("[data-blanco-stage]").click({ position: { x: 170, y: 320 } });
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await page.getByRole("button", { name: "More selection actions" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Duplicate", exact: true }).click();
    const lane = page.locator(".blanco-notification-lane");
    const toast = lane.getByText(/Duplicated/);
    await expect(toast).toBeVisible();
    await toast.hover(); // Keep the ordinary toast visible across both measurements.
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      const avatar = page.locator('.blanco-phone-presence [data-blanco-avatar="yuki"]');
      await expect(avatar).toBeVisible();
      const access = page.getByRole("alert").filter({ hasText: "Your access changed" });
      await expect(access).toBeVisible();
      await expect(lane.getByRole("alert")).toHaveText(
        "The image could not be added. Retry or dismiss the insertion.",
      );
      const reservedBox = await lane.getByRole("alert").boundingBox();
      expect(reservedBox!.x).toBeGreaterThanOrEqual(0);
      expect(reservedBox!.x + reservedBox!.width).toBeLessThanOrEqual(width);
      const walls = [
        access,
        avatar,
        dock,
        feedback,
        feedback.getByRole("button", { name: "Retry insertion" }),
        dismiss,
        ...(await page.locator("header.blanco-header :is(button,a):visible").all()),
      ];
      await expect
        .poll(async () => {
          const bar = await lane.boundingBox();
          const rects = await Promise.all(walls.map((wall) => wall.boundingBox()));
          return (
            bar &&
            bar.y >= 0 &&
            bar.y + bar.height <= 844 &&
            rects.every(
              (r) =>
                r &&
                (bar.x + bar.width <= r.x ||
                  r.x + r.width <= bar.x ||
                  bar.y + bar.height <= r.y ||
                  r.y + r.height <= bar.y),
            )
          );
        })
        .toBe(true);
      const pill = lane.locator(".blanco-notification").filter({ has: page.getByRole("alert") });
      await expect(pill).toHaveCSS("pointer-events", "none");
      await expect(toast).toHaveCSS("pointer-events", "auto");
      await page.screenshot({ path: info.outputPath("board-feedback-" + String(width) + ".png") });
      await expect(toast).toBeVisible();
      expect((await page.locator(".blanco-root").boundingBox())!.height).toBe(844);
    }
    await peer.close();
    const captureMessage = async (state: string) => {
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
        await expect
          .poll(() =>
            page
              .locator("[data-blanco-board]")
              .first()
              .evaluate((el) => el.hasAttribute("data-blanco-phone")),
          )
          .toBe(width === 390);
        await page.screenshot({ path: info.outputPath(`dismiss-${state}-${String(width)}.png`) });
      }
    };
    await captureMessage("before");
    await dismiss.click();
    await expect(feedback).toHaveCount(0);
    await expect(page.locator("[data-blanco-assertive-notice]")).toHaveCount(0);
    await captureMessage("after");
    await page.getByRole("button", { name: "Board actions", exact: true }).click();
    await Promise.all([
      page.waitForEvent("load"),
      page.getByRole("menuitem", { name: "Update available", exact: true }).click(),
    ]);
    await expect(page.getByRole("heading", { name: "Image feedback" })).toBeVisible();
  },
);

sharedTest(
  "R7-C: waiting image row and reload deadline name the insertion awaiting acknowledgement",
  async ({ page, service }, info) => {
    let imageTxn: string | undefined;
    let release: (() => void) | undefined;
    await page.routeWebSocket("**/ws", (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((data) => {
        const f = JSON.parse(String(data)) as ClientFrame;
        if (f.t === "submit" && f.txn.ops.some((op) => op.op === "asset.attach"))
          imageTxn = f.txn.id;
        server.send(data);
      });
      server.onMessage((data) => {
        const f = JSON.parse(String(data)) as ServerFrame;
        if (f.t === "ack" && f.txnId === imageTxn)
          release = () => {
            ws.send(data);
          };
        else ws.send(data);
      });
    });
    await imageBoardWithUpdate(page, service);
    await pickPixel(page);
    await expect.poll(() => Boolean(release)).toBe(true);
    const row = page.getByText("pixel.png · Waiting for image insertion");
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await expect
        .poll(() =>
          page
            .locator("[data-blanco-board]")
            .first()
            .getAttribute("data-blanco-phone")
            .then((v) => v !== null),
        )
        .toBe(width === 390);
      await page.screenshot({ path: info.outputPath("waiting-" + String(width) + ".png") });
    }
    await expect
      .soft(page.getByText("pixel.png · Waiting for image insertion", { exact: true }))
      .toBeVisible();
    await page.clock.install();
    const menu = page.getByRole("button", { name: "Board actions", exact: true });
    const update = page.getByRole("menuitem", { name: "Update available", exact: true });
    await menu.click();
    await update.click();
    await expect(page.locator(".blanco-root")).toHaveAttribute("inert", "");
    await page.clock.fastForward(15001);
    await expect(page.locator(".blanco-root")).not.toHaveAttribute("inert", "");
    await expect
      .soft(page.locator("[data-blanco-assertive-notice]"))
      .toContainText("Waiting for the board to confirm insertion of pixel.png.");
    if (!release) throw new Error("No acknowledgement to release");
    release();
    await expect(page.getByLabel("Save state", { exact: true })).toHaveText("Synced");
    await expect(row).toHaveCount(0);
    await menu.click();
    await Promise.all([page.waitForEvent("load"), update.click()]);
  },
);

sharedTest(
  "R8-C: a timed-out Update follows two real image insertions to completion",
  async ({ page, service }) => {
    const inserts = new Set<string>();
    const acknowledgements: (() => void)[] = [];
    await page.routeWebSocket("**/ws", (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((data) => {
        const frame = JSON.parse(String(data)) as ClientFrame;
        if (frame.t === "submit" && frame.txn.ops.some((op) => op.op === "asset.attach"))
          inserts.add(frame.txn.id);
        server.send(data);
      });
      server.onMessage((data) => {
        const frame = JSON.parse(String(data)) as ServerFrame;
        if (frame.t === "ack" && inserts.has(frame.txnId))
          acknowledgements.push(() => {
            ws.send(data);
          });
        else ws.send(data);
      });
    });
    await imageBoardWithUpdate(page, service);
    await pickPixel(page, "first.png");
    await expect(page.getByText("first.png · Waiting for image insertion")).toBeVisible();
    await pickPixel(page, "second.png");
    await expect(page.getByText("second.png · Waiting for image insertion")).toBeVisible();
    await page.clock.install();
    await page.getByRole("button", { name: "Board actions", exact: true }).click();
    await page.getByRole("menuitem", { name: "Update available", exact: true }).click();
    const message = page.locator("[data-blanco-assertive-notice]");
    await expect(message).toContainText("insertion of first.png");
    await page.clock.fastForward(15001);
    await expect(page.locator(".blanco-root")).not.toHaveAttribute("inert", "");
    await expect.poll(() => acknowledgements.length).toBeGreaterThan(0);
    acknowledgements[0]!();
    await expect(message).toContainText("insertion of second.png");
    await expect.poll(() => acknowledgements.length).toBe(2);
    acknowledgements[1]!();
    await expect(message).toHaveText("second.png was added. Try again.");
  },
);

sharedTest(
  "R8-D: an insertion stays unconfirmed across a socket disconnect and reconnect",
  async ({ page, service }, info) => {
    let reconnect!: () => void;
    const reconnectAllowed = new Promise<void>((resolve) => {
      reconnect = resolve;
    });
    let connections = 0;
    let drop!: () => Promise<void>;
    let submit: (() => void) | undefined;
    await page.routeWebSocket("**/ws", (ws) => {
      const first = ++connections === 1;
      const server = ws.connectToServer();
      if (first)
        drop = async () => {
          await ws.close({ code: 1012 });
          await server.close();
        };
      ws.onMessage(async (data) => {
        if (!first) await reconnectAllowed;
        const frame = JSON.parse(String(data)) as ClientFrame;
        if (frame.t === "submit" && frame.txn.ops.some((op) => op.op === "asset.attach")) {
          submit = () => {
            server.send(data);
          };
        } else server.send(data);
      });
    });
    await imageBoardWithUpdate(page, service);
    await pickPixel(page);
    const row = page.getByText("pixel.png · Waiting for image insertion", { exact: true });
    await expect(row).toBeVisible();
    await expect.poll(() => Boolean(submit)).toBe(true);
    await page.clock.install();
    await page.getByRole("button", { name: "Board actions", exact: true }).click();
    await page.getByRole("menuitem", { name: "Update available", exact: true }).click();
    await page.clock.fastForward(15001);
    await expect(page.locator(".blanco-root")).not.toHaveAttribute("inert", "");
    const message = page.locator("[data-blanco-assertive-notice]");
    await expect(message).toContainText("confirm insertion of pixel.png");
    submit = undefined;
    await drop();
    await expect(row).toBeHidden();
    await expect(message).toContainText("confirm insertion of pixel.png");
    reconnect();
    await expect(row).toBeVisible();
    await expect(message).toContainText("confirm insertion of pixel.png");
    await expect.poll(() => Boolean(submit)).toBe(true);
    const release = submit as (() => void) | undefined;
    if (!release) throw new Error("No reconnected submission");
    release();
    await expect(message).toHaveText("pixel.png was added. Try again.");
    for (const [width, height] of [
      [390, 844],
      [1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect
        .poll(() =>
          page
            .locator("[data-blanco-board]")
            .first()
            .evaluate((el) => el.hasAttribute("data-blanco-phone")),
        )
        .toBe(width === 390);
      await expect(message).toBeVisible();
      await page.screenshot({ path: info.outputPath("added-" + String(width) + ".png") });
    }
  },
);

test("R8-N: Update refuses a changed board title after the blur write fails", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await offerImageBoardUpdate(page);
  await page.getByRole("button", { name: "Untitled board", exact: true }).click();
  const field = page.getByRole("textbox", { name: "Board title" });
  await expect(field).toBeFocused();
  await page.keyboard.type("Trip");
  await page.evaluate(() => {
    const descriptor = Object.getOwnPropertyDescriptor(IDBObjectStore.prototype, "put");
    if (!descriptor) throw new Error("Missing board write method");
    const put = descriptor.value as typeof IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      const request = put.apply(this, args);
      if (this.name === "boards") {
        IDBObjectStore.prototype.put = put;
        this.transaction.abort();
      }
      return request;
    };
  });
  await page.getByRole("button", { name: "Board actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Update available", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Finish editing your text" }),
  ).toBeVisible();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toHaveAttribute("data-blanco-pending-text", "true");
  await expect(field).toHaveValue("Trip");
  await expect(page.locator(".blanco-root")).not.toHaveAttribute("inert", "");
  await field.press("Enter");
  await expect(page.getByRole("button", { name: "Trip", exact: true })).toBeFocused();
});
