import { expect, test } from "@playwright/test";
import { LOCAL_DB_NAME, LOCAL_STORES } from "@blanco/local";
import type {} from "../src/index";

const versionOneStores = Object.entries(LOCAL_STORES).filter(([name]) => name !== "txnDrafts");

test("TASK-46: version 1 tab switches to View only on versionchange and version 2 tab opens writable with its board", async ({
  context,
}) => {
  const page1 = await context.newPage();
  await page1.goto("/e2e/idb-upgrade.html");
  const legacy = await page1.evaluate(
    ({ name, stores }) =>
      new Promise<{ version: number; names: string[] }>((resolve, reject) => {
        const open = indexedDB.open(name, 1);
        open.onupgradeneeded = () => {
          for (const [storeName, definition] of stores) {
            const store = open.result.createObjectStore(storeName, {
              keyPath: [...definition.keyPath],
            });
            for (const [index, keys] of Object.entries<readonly string[]>(definition.indexes)) {
              store.createIndex(index, [...keys]);
            }
          }
        };
        open.onsuccess = () => {
          const db = open.result;
          const { version, objectStoreNames } = db;
          db.close();
          resolve({ version, names: Array.from(objectStoreNames) });
        };
        open.onerror = () => {
          reject(open.error ?? new Error("Could not create the v1 database"));
        };
      }),
    { name: LOCAL_DB_NAME, stores: versionOneStores },
  );
  expect(legacy.version).toBe(1);
  expect(legacy.names).not.toContain("txnDrafts");

  await page1.addInitScript((dbName) => {
    const origOpen = IDBFactory.prototype.open.bind(indexedDB);
    IDBFactory.prototype.open = function (name: string, version?: number) {
      if (name === dbName && version === 2) {
        return origOpen(name, 1);
      }
      return version === undefined ? origOpen(name) : origOpen(name, version);
    };
  }, LOCAL_DB_NAME);

  await page1.goto("/");
  await page1.getByRole("button", { name: "Blank board" }).click();
  await expect(page1.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");

  await page1.getByRole("button", { name: "Sticky note", exact: true }).click();
  await page1.keyboard.press("Enter");
  await expect
    .poll(() => page1.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(1);
  await expect(page1.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  const oldSnapshot = await page1.evaluate(() => window.__blancoTest?.snapshot());
  const boardUrl = page1.url();

  const page2 = await context.newPage();
  await page2.goto(boardUrl);

  await expect(page1.getByRole("status", { name: "Save state" })).toHaveText("View only");

  await expect(page2.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  expect(await page2.evaluate(() => window.__blancoTest?.snapshot())).toEqual(oldSnapshot);
  await expect(page1.getByRole("button", { name: "Sticky note", exact: true })).toHaveCount(0);
  await page2.getByRole("button", { name: "Sticky note", exact: true }).click();
  await page2.keyboard.press("Enter");
  await expect
    .poll(() => page2.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(2);
  await expect(page2.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  const upgraded = await page2.evaluate(
    (name) =>
      new Promise<{ version: number; names: string[] }>((resolve, reject) => {
        const open = indexedDB.open(name);
        open.onsuccess = () => {
          const db = open.result;
          const { version, objectStoreNames } = db;
          db.close();
          resolve({ version, names: Array.from(objectStoreNames) });
        };
        open.onerror = () => {
          reject(open.error ?? new Error("Could not inspect the upgraded database"));
        };
      }),
    LOCAL_DB_NAME,
  );
  expect(upgraded).toEqual({ version: 2, names: [...legacy.names, "txnDrafts"].sort() });
  await page2.reload();
  await expect(page2.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  expect(await page2.evaluate(() => window.__blancoTest?.snapshot().nodes)).toHaveLength(2);
});
