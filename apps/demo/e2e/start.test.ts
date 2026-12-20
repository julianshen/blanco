import { expect, test } from "@playwright/test";
import { writeNativeFile } from "@blanco/export";
import type {} from "../src/index";

test("D-01, D-03: start offers nine examples, import, and a blank local board that reopens", async ({
  page,
}) => {
  const origin = new Set<string>();
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol === "http:" || url.protocol === "https:") origin.add(url.origin);
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Examples" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Examples" }).getByRole("button")).toHaveCount(9);
  await expect(page.getByLabel("Import file")).toBeVisible();
  await expect(page.getByText("Boards you create are saved in this browser.")).toBeVisible();
  await page.setViewportSize({ width: 1100, height: 840 });
  await page.screenshot({ path: "../../.claude/evidence/TASK-28/start-page.png" });

  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page).toHaveURL(/#board\//);
  await expect(page.getByRole("heading", { name: "Untitled board" })).toBeVisible();
  expect(await page.evaluate(() => window.__blancoTest?.snapshot().nodes)).toEqual([]);
  const url = page.url();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Untitled board" })).toBeVisible();
  expect(page.url()).toBe(url);
  expect([...origin]).toEqual([new URL(url).origin]);
});

test("D-04: edited examples are private copies and clearing one leaves another board", async ({
  page,
}) => {
  await page.goto("/");
  const example = page.getByRole("button", { name: /Kanban task board/ });
  await example.click();
  await expect(page.getByRole("heading", { name: "Delivery board" })).toBeVisible();
  const originalUrl = page.url();
  const walking = page.getByRole("button", { name: "TR-46 Walking time" });
  await walking.click();
  const title = page.getByRole("textbox", { name: "Title", exact: true });
  await title.fill("Walking time revised");
  await title.press("Tab");
  await expect(page.getByRole("button", { name: "TR-46 Walking time revised" })).toBeVisible();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await page.getByRole("link", { name: "Your boards" }).click();

  const edited = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name: "City Guide Launch", exact: true }) });
  await edited.getByRole("button", { name: "Rename" }).click();
  await page.getByRole("textbox", { name: "Board name" }).fill("Edited city board");
  await page.getByRole("button", { name: "Save name" }).click();

  await example.click();
  await expect(walking).toBeVisible();
  expect(page.url()).not.toBe(originalUrl);
  await page.getByRole("link", { name: "Your boards" }).click();

  const saved = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name: "Edited city board" }) });
  await saved.getByRole("button", { name: "Delete board…" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete Edited city board?" });
  await expect(dialog).toContainText(/saved content/i);
  const [backup] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Save editable file" }).click(),
  ]);
  expect(backup.suggestedFilename()).toBe("Edited city board.blanco");
  await dialog.getByRole("button", { name: "Delete board" }).click();
  await expect(saved).toHaveCount(0);
  await expect(page.getByRole("link", { name: "City Guide Launch", exact: true })).toBeVisible();
  await page.goto(originalUrl);
  await expect(page.getByRole("alert")).toHaveText(/not in this browser/i);
});

test("D-04: clear respects an active board's writer lease", async ({ context, page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await page.getByRole("button", { name: "Sticky note" }).click();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");

  const gallery = await context.newPage();
  await gallery.goto("/");
  const row = gallery
    .getByRole("listitem")
    .filter({ has: gallery.getByRole("link", { name: "Untitled board" }) });
  await row.getByRole("button", { name: "Delete board…" }).click();
  const dialog = gallery.getByRole("dialog");
  await dialog.getByRole("button", { name: "Delete board" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("This board is open in another tab");
  expect(await page.evaluate(() => window.__blancoTest?.snapshot().nodes.length)).toBe(1);

  await page.close();
  await expect
    .poll(() => gallery.evaluate(async () => (await navigator.locks.query()).held?.length ?? 0))
    .toBe(0);
  await dialog.getByRole("button", { name: "Delete board" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row).toHaveCount(0);
});

test("D-01, hard rule 8: storage refusal allows temporary boards without a durable save claim", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(IDBFactory.prototype, "open", {
      value: () => {
        throw new DOMException("Storage refused", "SecurityError");
      },
    });
  });
  await page.goto("/");
  await expect(page.getByRole("status")).toContainText("This tab only");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("This tab only");
  await page.getByRole("button", { name: "Sticky note" }).click();
  await page.keyboard.press("Enter");
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(1);
  await page.getByRole("link", { name: "Your boards" }).click();
  await expect(page.getByRole("heading", { name: "Start a board" })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("This tab only");
  await page.getByRole("link", { name: "Untitled board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("This tab only");
  expect(await page.evaluate(() => window.__blancoTest?.snapshot().nodes.length)).toBe(1);
});

test("D-03: existing native imports migrate into Your boards and keep their old links", async ({
  page,
}) => {
  const id = "legacy-import";
  const archive = writeNativeFile(
    {
      format: "blanco",
      version: 1,
      id: "original",
      title: "Earlier import",
      nodes: [],
      edges: [],
      assets: [],
    },
    new Map(),
  );
  if (!archive.ok) throw new Error(archive.problem.message);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Examples" })).toBeVisible();
  await page.evaluate(
    async ({ id, bytes }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open("blanco-demo-imports", 1);
        open.onsuccess = () => {
          resolve(open.result);
        };
        open.onerror = () => {
          reject(new Error("Could not open legacy import storage"));
        };
      });
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction("archives", "readwrite");
          tx.objectStore("archives").add(new Blob([new Uint8Array(bytes)]), id);
          tx.oncomplete = () => {
            resolve();
          };
          tx.onabort = () => {
            reject(new Error("Could not seed legacy board"));
          };
        });
      } finally {
        db.close();
      }
    },
    { id, bytes: [...archive.value] },
  );
  await page.reload();
  await expect(page.getByRole("link", { name: "Earlier import" })).toBeVisible();
  await page.goto(`/?board=${id}`);
  await expect(page).toHaveURL(new URL(`/#board/${id}`, page.url()).href);
  await expect(page.getByRole("heading", { name: "Earlier import" })).toBeVisible();
});
