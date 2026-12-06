import { expect, test, type Page } from "@playwright/test";
import type {} from "./rack-page";
import type {} from "./fab-page";
import type { Op } from "@blanco/model";

type Kind = "rack" | "fab";
const panel = (page: Page) => page.getByRole("complementary", { name: "Inspector" });
const submissions = (page: Page, kind: Kind) =>
  page.evaluate((kind) => (kind === "rack" ? window.__rack : window.__fab)?.submitted(), kind);
const record = (page: Page, kind: Kind, id: string) =>
  page.evaluate(
    ({ kind, id }) =>
      (kind === "rack" ? window.__rack : window.__fab)
        ?.scene()
        .scene.nodes.find((n) => n.id === id),
    { kind, id },
  );
async function select(page: Page, kind: Kind, id: string) {
  await page.locator("canvas").first().waitFor();
  await page.evaluate(
    ({ kind, id }) => (kind === "rack" ? window.__rack : window.__fab)?.select(id),
    { kind, id },
  );
}
async function open(page: Page, kind: Kind, id: string) {
  await page.goto(`/e2e/${kind}.html`);
  await select(page, kind, id);
}
const update = (page: Page, kind: Kind, ops: readonly Op[]) =>
  page.evaluate(
    ({ kind, encoded }) => {
      const transaction = JSON.parse(encoded) as Op[];
      return (kind === "rack" ? window.__rack : window.__fab)?.update(transaction);
    },
    { kind, encoded: JSON.stringify(ops) },
  );
const rename = (page: Page, kind: Kind, id: string, value: string) =>
  page.evaluate(
    ({ kind, id, value }) => (kind === "rack" ? window.__rack : window.__fab)?.rename(id, value),
    { kind, id, value },
  );
const set = (id: string, key: string, value: string | number | null): Op => ({
  op: "field.set",
  target: "node",
  id,
  path: [key],
  value,
});

for (const [kind, id, input, key] of [
  ["rack", "rack-r02", "Rack", "title"],
  ["fab", "eq-l07-b", "Asset", "name"],
] as const) {
  test(`${kind} keyed IME remote conflict and no submission`, async ({ page }) => {
    await open(page, kind, id);
    const box = panel(page).getByRole("textbox", { name: input, exact: true });
    await box.focus();
    await box.evaluate((el) =>
      el.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true })),
    );
    await box.fill("編集中");
    await rename(page, kind, id, "Remote");
    await expect(box).toHaveValue("編集中");
    await box.evaluate((el) =>
      el.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "編集中" })),
    );
    await expect(box).toHaveValue("Remote");
    await expect(panel(page).getByRole("alert")).toBeVisible();
    expect((await record(page, kind, id))?.texts[key]).toBe("Remote");
  });
}

test("rack capacity untouched and dirty blur protect newer values", async ({ page }) => {
  await open(page, "rack", "rack-r02");
  const box = panel(page).getByLabel("Capacity (U)");
  await box.focus();
  await update(page, "rack", [set("rack-r02", "capacityU", 44)]);
  await box.blur();
  expect(await submissions(page, "rack")).toEqual([]);
  await expect(box).toHaveValue("44");
  await box.fill("46");
  await update(page, "rack", [set("rack-r02", "capacityU", 48)]);
  await box.blur();
  await expect(box).toHaveValue("48");
  expect(await submissions(page, "rack")).toEqual([]);
});

test("rack unmount invalidation even after selection round trip", async ({ page }) => {
  await open(page, "rack", "eq-switch");
  await panel(page).getByRole("button", { name: "Unmount", exact: true }).click();
  await rename(page, "rack", "eq-switch", "Updated switch");
  await expect(panel(page).getByRole("group", { name: "Confirm unmount" })).toHaveCount(0);
  await panel(page).getByRole("button", { name: "Unmount", exact: true }).click();
  await select(page, "rack", "eq-power");
  await expect(panel(page).getByRole("textbox", { name: "Equipment", exact: true })).toHaveValue(
    "Power Shelf",
  );
  await select(page, "rack", "eq-switch");
  await expect(panel(page).getByRole("textbox", { name: "Equipment", exact: true })).toHaveValue(
    "Updated switch",
  );
  await expect(panel(page).getByRole("group", { name: "Confirm unmount" })).toHaveCount(0);
  expect(await submissions(page, "rack")).toEqual([]);
});

test("rack selected equipment disappears and must not substitute", async ({ page }) => {
  await open(page, "rack", "rack-r02");
  const p = panel(page);
  await p.getByRole("combobox", { name: "Equipment", exact: true }).selectOption("eq-switch");
  await p.getByRole("button", { name: /Available · U32/ }).click();
  await update(page, "rack", [{ op: "node.remove", id: "eq-switch" }]);
  await expect(p.getByRole("button", { name: "Mount equipment" })).toBeDisabled();
  await expect(p.getByRole("alert")).toContainText("Choose equipment again");
  expect(await submissions(page, "rack")).toEqual([]);
});

test("rack two notes at same millisecond preserve identities", async ({ page }) => {
  await open(page, "rack", "rack-r02");
  await page.evaluate(() => {
    Date.now = () => 12345;
  });
  for (const note of ["First", "Second"]) {
    await panel(page).getByLabel("New annotation").fill(note);
    await panel(page).getByRole("button", { name: "Add note" }).click();
  }
  const notes = (await record(page, "rack", "rack-r02"))?.props["annotations"];
  expect(Object.keys(notes ?? {})).toHaveLength(2);
});

test("rack shows phone sheet with slots at actual narrow breakpoint", async ({ browser }) => {
  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const page = await phone.newPage();
    await open(page, "rack", "rack-r02");
    await page.getByRole("dialog").getByRole("button", { name: "Expand sheet" }).tap();
    const slot = page.getByRole("button", { name: /Available · U3–U14/ }).filter({ visible: true });
    await slot.tap();
    await page.getByRole("button", { name: "Mount equipment" }).filter({ visible: true }).tap();
    expect((await record(page, "rack", "eq-server"))?.props["startU"]).toBe(3);
  } finally {
    await phone.close();
  }
});

const placement = (x: number, y: number, rotation: number): Op => ({
  op: "domain.run",
  command: "blanco.fab.placeEquipment",
  input: { planId: "plan-b", equipmentId: "eq-l07-b", x, y, rotation, unit: "mm" },
});

test("fab same-object unedited placement does not overwrite newer pose", async ({ page }) => {
  await open(page, "fab", "eq-l07-b");
  const p = panel(page);
  await expect(p.getByLabel("X (mm)")).toHaveValue("380");
  await update(page, "fab", [placement(510, 105, 17)]);
  await p.getByRole("button", { name: "Apply placement" }).click();
  await expect(p.getByLabel("X (mm)")).toHaveValue("510");
  await expect(p.getByRole("button", { name: "Confirm placement" })).toHaveCount(0);
  expect(await submissions(page, "fab")).toEqual([]);
  expect((await record(page, "fab", "eq-l07-b"))?.pose.x).toBe(510);
});

test("fab rotate review must submit only the reviewed pose", async ({ page }) => {
  await open(page, "fab", "eq-l07-b");
  const p = panel(page);
  await p.getByLabel("X (mm)").fill("580");
  await p.getByRole("button", { name: "Rotate 90°" }).click();
  await expect(p.getByRole("group", { name: "Confirm clearance review" })).toBeVisible();
  await p.getByRole("button", { name: "Confirm placement" }).click();
  expect((await record(page, "fab", "eq-l07-b"))?.pose.x).toBe(380);
});

test("fab review invalidates on equipment change and preserves Plan A", async ({ page }) => {
  await open(page, "fab", "eq-l07-b");
  const a = await record(page, "fab", "eq-l07-a");
  const p = panel(page);
  await p.getByRole("button", { name: "Rotate 90°" }).click();
  await rename(page, "fab", "eq-l07-b", "Remote");
  await expect(p.getByRole("group", { name: "Confirm clearance review" })).toHaveCount(0);
  await expect(p.getByRole("alert")).toBeVisible();
  expect(await submissions(page, "fab")).toEqual([]);
  expect(await record(page, "fab", "eq-l07-a")).toEqual(a);
});

test("fab rejects blank coordinates without offering confirmation", async ({ page }) => {
  await open(page, "fab", "eq-l07-b");
  const p = panel(page);
  await p.getByLabel("X (mm)").fill("");
  await p.getByRole("button", { name: "Apply placement" }).click();
  await expect(p.getByRole("button", { name: "Confirm placement" })).toHaveCount(0);
  await expect(p.getByRole("alert")).toContainText("finite numbers");
  expect(await submissions(page, "fab")).toEqual([]);
});

test("fab canvas drag submits domain operation", async ({ page }) => {
  await open(page, "fab", "eq-l07-b");
  const b = await page.locator("canvas").first().boundingBox();
  if (!b) throw Error("canvas");
  await page.mouse.move(b.x + 440, b.y + 155);
  await page.mouse.down();
  await page.mouse.move(b.x + 507, b.y + 155, { steps: 6 });
  expect(await submissions(page, "fab")).toEqual([]);
  await page.mouse.up();
  const confirm = panel(page).getByRole("button", { name: "Confirm placement" });
  await expect(confirm).toBeVisible();
  expect(await submissions(page, "fab")).toEqual([]);
  await confirm.click();
  expect(await submissions(page, "fab")).toMatchObject([
    [
      {
        op: "domain.run",
        command: "blanco.fab.placeEquipment",
        input: { equipmentId: "eq-l07-b", planId: "plan-b", x: 450 },
      },
    ],
  ]);
});

test("fab layer controls change painted bitmap", async ({ page }) => {
  await open(page, "fab", "plan-b");
  const canvas = page.locator("canvas").first();
  const pixels = () => canvas.evaluate((c) => (c as HTMLCanvasElement).toDataURL());
  await expect(panel(page).getByRole("checkbox", { name: "Material routes" })).toBeChecked();
  const before = await pixels();
  await panel(page).getByRole("checkbox", { name: "Material routes" }).uncheck();
  await expect.poll(async () => (await pixels()) === before).toBe(false);
  const withoutRoutes = await pixels();
  await panel(page).getByRole("checkbox", { name: "Maintenance clearance" }).uncheck();
  await expect.poll(async () => (await pixels()) === withoutRoutes).toBe(false);
  expect(await submissions(page, "fab")).toEqual([]);
});

test("fab two comments at same millisecond preserve identity", async ({ page }) => {
  await open(page, "fab", "eq-l07-b");
  await page.evaluate(() => {
    Date.now = () => 12345;
  });
  for (const text of ["First", "Second"]) {
    await panel(page).getByLabel("Location comment").fill(text);
    await panel(page).getByRole("button", { name: "Leave comment" }).click();
  }
  const notes = (await record(page, "fab", "eq-l07-b"))?.props["comments"];
  expect(Object.keys(notes ?? {})).toHaveLength(2);
});

for (const [kind, id, label] of [
  ["rack", "rack-r02", "Photo file"],
  ["fab", "eq-l07-b", "Site photo file"],
] as const) {
  test(`${kind} attaching a real photo writes actual asset relation`, async ({ page }) => {
    await open(page, kind, id);
    const png = await page.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 2;
      c.height = 2;
      return c.toDataURL().split(",")[1];
    });
    await panel(page)
      .getByLabel(label)
      .setInputFiles({
        name: "site.png",
        mimeType: "image/png",
        buffer: Buffer.from(png ?? "", "base64"),
      });
    await expect(panel(page)).toContainText("(ready)");
    const n = await record(page, kind, id);
    const assets = await page.evaluate(
      (kind) => (kind === "rack" ? window.__rack : window.__fab)?.scene().scene.assets,
      kind,
    );
    expect(n?.assetIds).toHaveLength(1);
    expect(assets).toHaveLength(1);
    const assetId = n?.assetIds[0];
    if (!assetId || !png) throw new Error("Missing asset ID or PNG fixture");
    const bytes = await page.evaluate(
      ({ kind, assetId }) => (kind === "rack" ? window.__rack : window.__fab)?.reopenPhoto(assetId),
      { kind, assetId },
    );
    expect(bytes).toEqual(Array.from(Buffer.from(png, "base64")));
  });
}

async function startDrag(
  page: Page,
  from: ReturnType<Page["locator"]>,
  to: { x: number; y: number },
) {
  const box = await from.boundingBox();
  if (!box) throw Error("missing drag handle");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
}

test("rack actual drag checks preview and lost capture then submits one mount", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1180, height: 1440 });
  await open(page, "rack", "rack-r02");
  const p = panel(page),
    handle = p.getByRole("button", { name: "App Server (1U)", exact: true });
  const slot = p.getByRole("button", { name: /U3–U14/ });
  const b = await slot.boundingBox();
  if (!b) throw Error("slot missing");
  const to = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  await startDrag(page, handle, to);
  await expect(slot).toContainText("Drop to mount");
  expect(await submissions(page, "rack")).toEqual([]);
  await handle.dispatchEvent("lostpointercapture", { pointerId: 1 });
  await expect(slot).toContainText("Available");
  await page.mouse.up();
  expect(await submissions(page, "rack")).toEqual([]);
  await startDrag(page, handle, to);
  await expect(slot).toContainText("Drop to mount");
  await page.mouse.up();
  expect((await submissions(page, "rack"))?.[0]?.[0]).toMatchObject({
    op: "domain.run",
    command: "blanco.rack.mount",
  });
  expect(await submissions(page, "rack")).toHaveLength(1);
});

test("fab inspector drag cancels on lost capture and release reads latest placement", async ({
  page,
}) => {
  await open(page, "fab", "eq-l07-b");
  const p = panel(page),
    handle = p.getByRole("button", { name: /Drag to shift X|Release to place/ });
  await handle.scrollIntoViewIfNeeded();
  const b = await handle.boundingBox();
  if (!b) throw Error("handle missing");
  const to = { x: b.x + b.width / 2 + 35, y: b.y + b.height / 2 };
  await startDrag(page, handle, to);
  await expect(handle).toHaveText("Release to place...");
  await handle.dispatchEvent("lostpointercapture", { pointerId: 1 });
  await expect(handle).toHaveText("Drag to shift X");
  await page.mouse.up();
  expect(await submissions(page, "fab")).toEqual([]);
  await startDrag(page, handle, to);
  await update(page, "fab", [placement(500, 105, 17)]);
  expect(await submissions(page, "fab")).toEqual([]);
  await page.mouse.up();
  const confirm = p.getByRole("button", { name: "Confirm placement" });
  await expect(confirm).toBeVisible();
  expect(await submissions(page, "fab")).toEqual([]);
  await confirm.click();
  expect((await submissions(page, "fab"))?.[0]?.[0]).toMatchObject({
    op: "domain.run",
    input: { x: 540, y: 105 },
  });
  expect(await submissions(page, "fab")).toHaveLength(1);
  expect((await record(page, "fab", "eq-l07-b"))?.pose.r).toBeCloseTo((17 * Math.PI) / 180);
});

test("fab distinguishes known hard overlap before offering confirm", async ({ page }) => {
  await open(page, "fab", "eq-l07-b");
  const p = panel(page);
  await p.getByLabel("X (mm)").fill("60");
  await p.getByRole("button", { name: "Apply placement" }).click();
  await expect(p.getByRole("button", { name: "Confirm placement" })).toHaveCount(0);
  await expect(p.getByRole("alert")).toContainText("Hard overlap");
  expect(await submissions(page, "fab")).toEqual([]);
  expect((await record(page, "fab", "eq-l07-b"))?.pose.x).toBe(380);
});

test("fab compares only source-linked equipment, not an unrelated namesake", async ({ page }) => {
  await open(page, "fab", "eq-l07-b");
  const existing = await record(page, "fab", "eq-l07-a");
  if (!existing) throw Error("missing fixture node");
  await update(page, "fab", [
    { op: "node.remove", id: existing.id },
    { op: "node.add", node: { ...existing, id: "unrelated", pose: { ...existing.pose, x: 200 } } },
  ]);
  await expect(panel(page).getByRole("group", { name: "Compare with plan" })).toContainText(
    "No matching source object",
  );
});

test("fab unbound comment transfers between different scene records", async ({ page }) => {
  await open(page, "fab", "area-a");
  await panel(page).getByLabel("Location comment").fill("Intended for Area A");
  await select(page, "fab", "area-b");
  await expect(panel(page).getByLabel("Location comment")).toHaveValue("");
});

test("fab approved SVG export includes plan name, units and legend", async ({ page }) => {
  await open(page, "fab", "plan-b");
  const result = await page.evaluate(() => window.__fab?.checkExport());
  expect(result?.ok).toBe(true);
  if (!result?.ok) throw Error("export failed");
  expect(result.value.missing).toEqual([]);
  expect(result.value.svg).toContain("Plan B");
  expect(result.value.svg).toContain("Units: mm");
  expect(result.value.svg).toContain("Maintenance clearance (dashed)");
  expect(result.value.svg).toContain("<polyline");
});

test("rack acceptance two claims on the final 2U preserve the winning mount", async ({ page }) => {
  await open(page, "rack", "rack-r02");
  const p = panel(page);
  await p.getByRole("button", { name: "Add equipment" }).click();
  await select(page, "rack", "rack-r02");
  await expect(p.getByRole("combobox", { name: "Equipment", exact: true })).toBeVisible();
  const contenders = await p
    .getByRole("combobox", { name: "Equipment", exact: true })
    .locator("option")
    .allTextContents();
  const contender = contenders.find((s) => s.includes("Server 4"));
  if (!contender) throw Error(JSON.stringify(contenders));
  await p
    .getByRole("combobox", { name: "Equipment", exact: true })
    .selectOption({ label: contender });
  await p.getByLabel("Start U").fill("41");
  await p.getByLabel("Height (U)").fill("2");
  await p.getByRole("button", { name: "Mount equipment" }).click();
  await p.getByRole("combobox", { name: "Equipment", exact: true }).selectOption("eq-server");
  await p.getByLabel("Start U").fill("41");
  await p.getByLabel("Height (U)").fill("2");
  await p.getByRole("button", { name: "Mount equipment" }).click();
  await expect(p.getByRole("alert")).toContainText("conflict");
  expect((await record(page, "rack", "eq-server"))?.props["rackId"]).toBeNull();
  const winnerId = await page.evaluate(
    () => window.__rack?.scene().scene.nodes.find((n) => n.texts["title"] === "Server 4")?.id,
  );
  if (!winnerId) throw Error("No winner");
  expect((await record(page, "rack", winnerId))?.props["startU"]).toBe(41);
});

test("fab phone sheet allows equipment search at actual narrow breakpoint", async ({ browser }) => {
  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const page = await phone.newPage();
    await open(page, "fab", "plan-b");
    await page.getByRole("dialog").getByRole("button", { name: "Expand sheet" }).tap();
    await page.getByLabel("Find equipment", { exact: true }).filter({ visible: true }).fill("L07");
    await page
      .getByRole("button", { name: /EQ-L07.*mm/ })
      .filter({ visible: true })
      .tap();
    await page.getByRole("dialog").getByRole("button", { name: "Expand sheet" }).tap();
    await expect(page.getByLabel("X (mm)").filter({ visible: true })).toHaveValue("380");
  } finally {
    await phone.close();
  }
});

test("RV34-RACK-04: move a rack without a pointer and keep the mounted slots", async ({ page }) => {
  await open(page, "rack", "rack-r02");
  const position = panel(page).getByRole("group", { name: "Rack position" });
  await expect(position).toBeVisible({ timeout: 1300 });
  const current = await record(page, "rack", "eq-switch");
  await position.getByLabel("X", { exact: true }).fill("75");
  await position.getByRole("button", { name: "Apply position" }).click();
  expect((await record(page, "rack", "rack-r02"))?.pose.x).toBe(75);
  expect(await record(page, "rack", "eq-switch")).toEqual(current);
  expect(await submissions(page, "rack")).toEqual([
    [
      {
        op: "domain.run",
        command: "blanco.rack.move",
        input: { rackId: "rack-r02", x: 75, y: 80 },
      },
    ],
  ]);
});

test("RV34-FAB-01: a dirty pose conflicts rather than overwriting an intervening placement", async ({
  page,
}) => {
  await open(page, "fab", "eq-l07-b");
  const p = panel(page);
  await p.getByLabel("Y (mm)").fill("150");
  await update(page, "fab", [placement(510, 105, 17)]);
  await p.getByRole("button", { name: "Apply placement" }).click();
  await expect(p.getByRole("alert")).toContainText("changed while you were editing");
  await expect(p.getByLabel("Y (mm)")).toHaveValue("105");
  expect(await submissions(page, "fab")).toEqual([]);
});

test("RV34-FAB-02: editing the draft invalidates the opened placement review", async ({ page }) => {
  await open(page, "fab", "eq-l07-b");
  const p = panel(page);
  await p.getByRole("button", { name: "Rotate 90°" }).click();
  const confirm = p.getByRole("button", { name: "Confirm placement" });
  await expect(confirm).toBeVisible();
  await p.getByLabel("X (mm)").fill("580");
  await expect(confirm).toHaveCount(0);
  expect(await submissions(page, "fab")).toEqual([]);
});

test("hard rule 12: Fab phone placement matches a drag and has 44px form targets", async ({
  browser,
  page,
}) => {
  const id = "eq-l07-b";
  await open(page, "fab", id);
  const initial = (await record(page, "fab", id))?.pose;
  if (!initial) throw new Error("Missing equipment");
  const canvas = await page.locator("canvas").first().boundingBox();
  if (!canvas) throw new Error("Missing canvas for baseline drag");
  const left = canvas.x + initial.x + initial.w / 2;
  const top = canvas.y + initial.y + initial.h / 2;
  await page.mouse.move(left, top);
  await page.mouse.down();
  await page.mouse.move(left + 67, top, { steps: 6 });
  await page.mouse.up();
  await panel(page).getByRole("button", { name: "Confirm placement" }).click();
  await expect.poll(async () => (await record(page, "fab", id))?.pose.x).toBe(450);
  const dragged = (await record(page, "fab", id))?.pose;

  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const mobile = await phone.newPage();
    await open(mobile, "fab", id);
    const sheet = mobile.getByRole("dialog");
    await sheet.getByRole("button", { name: "Expand sheet" }).tap();
    const x = sheet.getByLabel("X (mm)", { exact: true });
    const apply = sheet.getByRole("button", { name: "Apply placement", exact: true });
    await expect(x).toHaveValue("380");
    await x.fill("450");
    await apply.tap();

    const review = sheet.getByRole("group", { name: "Confirm clearance review" });
    const confirm = review.getByRole("button", { name: "Confirm placement" });
    const cancel = review.getByRole("button", { name: "Cancel" });
    await expect(review).toBeVisible();
    expect(await submissions(mobile, "fab")).toEqual([]);
    for (const [name, target] of [
      ["X (mm)", x],
      ["Y (mm)", sheet.getByLabel("Y (mm)", { exact: true })],
      ["Rotation (degrees)", sheet.getByLabel("Rotation (degrees)")],
      ["Snap to 10 mm grid", sheet.getByRole("checkbox", { name: "Snap to 10 mm grid" })],
      ["Rotate 90°", sheet.getByRole("button", { name: "Rotate 90°" })],
      ["Apply placement", apply],
      ["Confirm placement", confirm],
      ["Cancel", cancel],
    ] as const) {
      const bounds = await target.boundingBox();
      if (!bounds) throw new Error(`Missing phone target: ${name}`);
      expect(bounds.width, `${name} width in CSS px`).toBeGreaterThanOrEqual(44);
      expect(bounds.height, `${name} height in CSS px`).toBeGreaterThanOrEqual(44);
    }
    await confirm.tap();
    await expect.poll(async () => (await record(mobile, "fab", id))?.pose).toEqual(dragged);
    expect(await submissions(mobile, "fab")).toHaveLength(1);
  } finally {
    await phone.close();
  }
});
