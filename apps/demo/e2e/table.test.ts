import { expect, test, type Locator, type Page } from "@playwright/test";
import { exportSvg, readNativeFile, writeNativeFile } from "@blanco/export";
import { canonicalJson, type Scene } from "@blanco/model";
import { fieldPortId, tableEntity, tableFields } from "@blanco/plugin-table/rules";
import { readFileSync } from "node:fs";
import type {} from "./table-page";
import type {} from "../src/index";

type Side = "local" | "shared";

function pane(page: Page, side: Side = "local") {
  return page.getByRole("region", {
    name: side === "local" ? "Local table editor" : "Shared table editor",
  });
}
async function open(page: Page, query = ""): Promise<void> {
  await page.goto(`/e2e/table.html${query}`);
  await expect(pane(page).getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
}
async function select(page: Page, id: string, side: Side = "local"): Promise<void> {
  await page.evaluate(
    ({ id, side }) => {
      window.__tableTest?.select(id, side);
    },
    { id, side },
  );
}
async function snapshot(page: Page, side: Side = "local"): Promise<Scene> {
  return page.evaluate((side) => {
    if (!window.__tableTest) throw new Error("Missing table test fixture");
    return window.__tableTest.snapshot(side);
  }, side);
}
function entityData(scene: Scene, id: string) {
  const node = scene.nodes.find((n) => n.id === id);
  if (!node) throw new Error(`Missing table ${id}`);
  return node;
}
async function addField(panel: Locator, name: string, type = "text", key = false): Promise<void> {
  const form = panel.getByRole("form", { name: "Add field" });
  await form.getByLabel("Field name").fill(name);
  await form.getByLabel("Field type").fill(type);
  if (key) await form.getByRole("checkbox", { name: "Primary key" }).check();
  await form.getByRole("button", { name: "Add field" }).click();
  await expect(panel.getByRole("group", { name, exact: true })).toBeVisible();
}
function nativeFixture(): Scene {
  const file = readNativeFile(readFileSync(new URL("./fixtures/table.blanco", import.meta.url)));
  if (!file.ok) throw new Error(file.problem.message);
  return file.value.scene;
}

test("P-01, arch p10: the demo catalog opens the native table fixture", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /ER tables/ }).click();
  await expect(page.getByRole("heading", { name: "Order relationships" })).toBeVisible();
  const scene = await page.evaluate(() => window.__blancoTest?.snapshot());
  const native = nativeFixture();
  expect(scene?.nodes).toEqual(native.nodes);
  expect(scene?.edges).toEqual(native.edges);
  const vector = exportSvg({
    scene: native,
    shape: (type) => (type === tableEntity.type ? tableEntity : undefined),
    scope: { kind: "board" },
    fallback: "placeholder",
  });
  if (!vector.ok) throw new Error(vector.problem.message);
  expect(vector.value.missing).toEqual(
    native.nodes.map(({ id, type }) => ({ id, type, reason: "no-exporter" })),
  );
  expect(vector.value.svg).toContain("stroke-dasharray");
  const bytes = writeNativeFile(native, new Map());
  if (!bytes.ok) throw new Error(bytes.problem.message);
  expect(Buffer.from(bytes.value)).toEqual(
    readFileSync(new URL("./fixtures/table.blanco", import.meta.url)),
  );
});

test("arch p10: add two fields, bind relationships, rename and reorder without changing the endpoints", async ({
  page,
}) => {
  await open(page);
  await select(page, "orders");
  const inspector = pane(page).getByRole("complementary", { name: "Inspector" });
  await addField(inspector, "amount", "integer");
  await addField(inspector, "reference", "uuid", true);
  const fields = tableFields(entityData(await snapshot(page), "orders"));
  const amount = fields.find(({ name }) => name === "amount");
  const reference = fields.find(({ name }) => name === "reference");
  if (!amount || !reference) throw new Error("Expected two new fields");
  expect(amount).toMatchObject({ type: "integer", key: false });
  expect(reference).toMatchObject({ type: "uuid", key: true });

  const connection = (from: string, to: string, source: string, target: string) =>
    page.evaluate(
      ({ from, to, source, target }) =>
        window.__tableTest?.execute("core.edge.connect", {
          a: { kind: "bound", target: source, portId: from, fallback: { x: 0, y: 0 } },
          b: { kind: "bound", target, portId: to, fallback: { x: 0, y: 0 } },
        }),
      { from, to, source, target },
    );
  expect(
    await connection(
      fieldPortId(amount.partId, "right"),
      fieldPortId("item-id", "left"),
      "orders",
      "items",
    ),
  ).toMatchObject({ ok: true });
  expect(
    await connection(
      fieldPortId("customer-email", "right"),
      fieldPortId(reference.partId, "left"),
      "customers",
      "orders",
    ),
  ).toMatchObject({ ok: true });
  await expect.poll(async () => (await snapshot(page)).edges.length).toBe(4);
  const edges = (await snapshot(page)).edges;

  const original = inspector.getByRole("group", { name: "reference" });
  await original.getByLabel("Field name").fill("invoice_ref");
  await original.getByRole("button", { name: "Rename field" }).click();
  const renamed = inspector.getByRole("group", { name: "invoice_ref" });
  await renamed.getByRole("button", { name: "Move up" }).click();
  await expect
    .poll(async () =>
      tableFields(entityData(await snapshot(page), "orders"))
        .slice(-2)
        .map(({ partId }) => partId),
    )
    .toEqual([reference.partId, amount.partId]);
  expect((await snapshot(page)).edges).toEqual(edges);
  await renamed.getByRole("button", { name: "Remove field" }).click();
  await expect(inspector.getByRole("alert")).toHaveText("Remove the connected relationships first");

  expect(
    await page.evaluate(() =>
      window.__tableTest?.execute("core.node.duplicate", { ids: ["customers", "orders"] }),
    ),
  ).toMatchObject({ ok: true });
  await expect.poll(async () => (await snapshot(page)).nodes.length).toBe(5);
  const copied = (await snapshot(page)).nodes.filter(
    ({ id }) => !["customers", "orders", "items"].includes(id),
  );
  const copiedOrders = copied.find((node) => node.texts["title"] === "Orders");
  expect(
    copiedOrders &&
      tableFields(copiedOrders)
        .slice(-2)
        .map(({ partId }) => partId),
  ).toEqual([reference.partId, amount.partId]);
});

test("P-04, arch p10: two phone taps connect named field ports at 390 × 844", async ({
  browser,
}) => {
  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const page = await phone.newPage();
    await open(page);
    await page.getByRole("button", { name: "More", exact: true }).tap();
    await page.getByRole("button", { name: "Connector", exact: true }).tap();
    const canvas = pane(page).getByRole("region", { name: "Whiteboard" });
    const bounds = await canvas.boundingBox();
    if (!bounds) throw new Error("Missing table canvas");
    async function tap(target: string, portId: string): Promise<void> {
      const point = await page.evaluate(
        ({ target, portId }) => window.__tableTest?.point(target, portId),
        { target, portId },
      );
      if (!point || !bounds) throw new Error("Missing port location");
      await page.touchscreen.tap(bounds.x + point.x, bounds.y + point.y);
    }
    const from = fieldPortId("customer-email", "right");
    const to = fieldPortId("order-id", "left");
    await tap("customers", from);
    await expect(page.getByRole("toolbar", { name: "Connector tools" })).toContainText(
      "Tap the target",
    );
    await tap("orders", to);
    await expect.poll(async () => (await snapshot(page)).edges.length).toBe(3);
    const connected = (await snapshot(page)).edges.find(
      (edge) => edge.a.kind === "bound" && edge.a.target === "customers" && edge.a.portId === from,
    );
    expect(connected?.b).toMatchObject({ target: "orders", portId: to });

    const orders = entityData(await snapshot(page), "orders");
    await page.touchscreen.tap(bounds.x + orders.pose.x + 40, bounds.y + orders.pose.y + 8);
    const sheet = page.getByRole("dialog", { name: "Orders" });
    await sheet.getByRole("button", { name: "Expand sheet" }).tap();
    await expect(sheet.getByRole("form", { name: "Add field" })).toBeVisible();
    const targets = await sheet.locator("input, button").evaluateAll((controls) =>
      controls.map((element) => {
        const rect = element.getBoundingClientRect();
        return Math.min(rect.width, rect.height);
      }),
    );
    expect(targets.length).toBeGreaterThan(8);
    expect(Math.min(...targets)).toBeGreaterThanOrEqual(44);
  } finally {
    await phone.close();
  }
});

test("A-06: uninstall, edit another object, save and reinstall without changing table data", async ({
  page,
}) => {
  await open(page);
  const original = nativeFixture();
  expect(
    await page.evaluate(() =>
      window.__tableTest?.execute("core.node.create", {
        type: "core.sticky",
        pose: { x: 18, y: 300 },
        texts: { body: "Shipping note" },
      }),
    ),
  ).toMatchObject({ ok: true });
  await expect(pane(page).getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  const sticky = (await snapshot(page)).nodes.find((n) => n.type === "core.sticky");
  if (!sticky) throw new Error("Missing independent note");
  await page.evaluate(() => window.__tableTest?.close());

  await open(page, "?plugin=off");
  await select(page, "customers");
  await pane(page)
    .getByRole("toolbar", { name: "Selection style" })
    .getByRole("button", { name: "Details" })
    .click();
  const inspector = pane(page).getByRole("complementary", { name: "Inspector" });
  await expect(inspector.getByText(/Unknown object type: table.entity/)).toBeVisible();
  await expect(inspector.getByLabel("Raw data")).toContainText("customer-email");
  const refusal = await page.evaluate(() =>
    window.__tableTest?.submit([
      { op: "field.set", id: "customers", target: "node", path: ["fields"], value: {} },
    ]),
  );
  expect(refusal).toMatchObject({ ok: false, problem: { message: "Missing shape table.entity" } });
  const create = await page.evaluate(() =>
    window.__tableTest?.execute("core.node.create", { type: "table.entity" }),
  );
  expect(create).toMatchObject({ ok: false });

  await select(page, sticky.id);
  const note = inspector.getByRole("textbox", { name: "body", exact: true });
  await note.fill("Shipping note revised");
  await note.press("Tab");
  await expect
    .poll(async () => entityData(await snapshot(page), sticky.id).texts["body"])
    .toBe("Shipping note revised");
  await expect(pane(page).getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  const bytes = await page.evaluate(() => window.__tableTest?.nativeBytes());
  if (!bytes) throw new Error("Missing native export");
  const exported = readNativeFile(Uint8Array.from(bytes));
  if (!exported.ok) throw new Error(exported.problem.message);
  expect(
    canonicalJson({
      ...exported.value.scene,
      nodes: exported.value.scene.nodes.filter((node) => node.type === "table.entity"),
    }),
  ).toBe(canonicalJson(original));
  await page.evaluate(() => window.__tableTest?.close());

  await open(page);
  const reopened = await snapshot(page);
  expect(canonicalJson(reopened)).toBe(canonicalJson(exported.value.scene));
  for (const node of original.nodes) {
    const restored = entityData(reopened, node.id);
    expect(restored.props).toEqual(node.props);
    expect(restored.v).toBe(node.v);
    expect(tableEntity.geometry.ports(restored)).toEqual(tableEntity.geometry.ports(node));
  }
  await select(page, "customers");
  await expect(pane(page).getByRole("form", { name: "Add field" })).toBeVisible();
});

test("A-10: an IndexedDB editor and a shared adapter use the same native data with independent views", async ({
  page,
}) => {
  await open(page, "?paired");
  const local = pane(page);
  const shared = pane(page, "shared");
  await expect(shared.getByRole("status", { name: "Save state" })).toHaveText("Synced");
  expect(canonicalJson(await snapshot(page, "shared"))).toBe(canonicalJson(await snapshot(page)));
  await select(page, "customers");
  await select(page, "orders", "shared");
  const localInspector = local.getByRole("complementary", { name: "Inspector" });
  const sharedInspector = shared.getByRole("complementary", { name: "Inspector" });
  await addField(localInspector, "local_field");
  await addField(sharedInspector, "shared_field");
  expect(await page.evaluate(() => window.__tableTest?.selection("local"))).toEqual(["customers"]);
  expect(await page.evaluate(() => window.__tableTest?.selection("shared"))).toEqual(["orders"]);
  await expect(shared.getByRole("status", { name: "Save state" })).toHaveText("Synced");
  await expect(shared.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
  await expect(local.getByRole("button", { name: "Undo", exact: true })).toBeEnabled();

  const sharedInput = sharedInspector
    .getByRole("form", { name: "Add field" })
    .getByLabel("Field name");
  await sharedInput.focus();
  const listeners = await page.evaluate(() => window.__tableTest?.listeners("shared"));
  expect(listeners).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Close local view" }).evaluate((button) => {
    if (button instanceof HTMLButtonElement) button.click();
  });
  await expect(local).toHaveCount(0);
  await expect(sharedInput).toBeFocused();
  expect(await page.evaluate(() => window.__tableTest?.listeners("local"))).toBe(0);
  expect(await page.evaluate(() => window.__tableTest?.listeners("shared"))).toBe(listeners);
  await addField(sharedInspector, "still_editable");
  await expect(shared.getByRole("status", { name: "Save state" })).toHaveText("Synced");
});
