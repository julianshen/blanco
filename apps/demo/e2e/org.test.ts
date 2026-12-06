import { expect, test, type Page } from "@playwright/test";
import type {} from "./org-page";

test("U-01, hard rules 6 and 12: drag subtree preview commits one reparent, and manager search confirms cross-dept move", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto("/e2e/org.html?surface=dom");
  const engBtn = page.locator('[data-org-position="pos-eng"]');
  const prodBtn = page.locator('[data-org-position="pos-pm"]');
  const opsBtn = page.locator('[data-org-position="pos-ops"]');
  await expect(engBtn).toBeVisible();
  await expect(prodBtn).toBeVisible();

  const a = await engBtn.boundingBox();
  const b = await prodBtn.boundingBox();
  if (!a || !b) throw new Error("Missing org position bounds");

  const seq = await page.evaluate(() => window.__org?.scene().seq);
  if (seq === undefined) throw new Error("Missing initial seq");

  // Desktop drag with subtree preview and zero commits until release
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  await expect(page.locator("[data-org-preview-banner]")).toContainText("3 positions");
  await expect(page.locator('[data-org-position="pos-platform"]')).toHaveAttribute(
    "data-org-subtree-preview",
    "true",
  );
  await expect(page.locator('[data-org-position="pos-apps"]')).toHaveAttribute(
    "data-org-subtree-preview",
    "true",
  );
  expect(await page.evaluate(() => window.__org?.submitted())).toEqual([]);

  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.__org?.scene().seq)).toBe(seq + 1);
  expect(await page.evaluate(() => window.__org?.submitted())).toEqual([
    [
      {
        op: "domain.run",
        command: "blanco.org.reparent",
        input: { positionId: "pos-eng", managerId: "pos-pm" },
      },
    ],
  ]);

  // Both subordinate teams stay under Engineering director
  const eng = await page.evaluate(() =>
    window.__org?.scene().scene.nodes.find((n) => n.id === "pos-eng"),
  );
  const platform = await page.evaluate(() =>
    window.__org?.scene().scene.nodes.find((n) => n.id === "pos-platform"),
  );
  const apps = await page.evaluate(() =>
    window.__org?.scene().scene.nodes.find((n) => n.id === "pos-apps"),
  );
  expect(eng?.props["managerId"]).toBe("pos-pm");
  expect(platform?.props["managerId"]).toBe("pos-eng");
  expect(apps?.props["managerId"]).toBe("pos-eng");

  await page.screenshot({ path: "../../.claude/evidence/TASK-34-org/org-chart.png" });

  // Non-drag Change manager in inspector with cross-department confirmation
  await engBtn.click();
  await expect(engBtn).toHaveAttribute("aria-pressed", "true");
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await inspector.getByRole("button", { name: "Change manager" }).click();
  await inspector.getByLabel("Search manager").fill("Operations");
  await inspector.getByRole("button", { name: /Operations director/ }).click();
  const confirm = inspector.getByRole("group", { name: "Confirm cross-department move" });
  await expect(confirm).toContainText("Product director");
  await expect(confirm).toContainText("Operations director");
  await confirm.getByRole("button", { name: "Confirm move" }).click();

  await expect.poll(() => page.evaluate(() => window.__org?.scene().seq)).toBe(seq + 2);
  expect(await opsBtn.isVisible()).toBe(true);
  const submitted = await page.evaluate(() => window.__org?.submitted());
  expect(submitted?.[1]).toEqual([
    {
      op: "domain.run",
      command: "blanco.org.reparent",
      input: { positionId: "pos-eng", managerId: "pos-ops" },
    },
  ]);
});

test("U-01, hard rule 6: Escape cancels subtree preview without committing", async ({ page }) => {
  await page.goto("/e2e/org.html?surface=dom");
  const engBtn = page.locator('[data-org-position="pos-eng"]');
  const prodBtn = page.locator('[data-org-position="pos-pm"]');
  const a = await engBtn.boundingBox();
  const b = await prodBtn.boundingBox();
  if (!a || !b) throw new Error("Missing org position bounds");

  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 6 });
  await expect(page.locator("[data-org-preview-banner]")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(page.locator("[data-org-preview-banner]")).toHaveCount(0);
  expect(await page.evaluate(() => window.__org?.submitted())).toEqual([]);
});

const engineering = '[data-org-position="pos-eng"]';
const product = '[data-org-position="pos-pm"]';

test("RV34-ORG-01: successor and root resolve manager deletion atomically", async ({ page }) => {
  for (const destination of ["Operations director", "Platform team", "Move reports to root"]) {
    await page.goto("/e2e/org.html?surface=dom");
    await page.locator(engineering).click();
    const inspector = page.getByRole("complementary", { name: "Inspector" });
    const seq = await page.evaluate(() => window.__org?.scene().seq);
    if (seq === undefined) throw new Error("Missing initial seq");
    await inspector.getByRole("button", { name: "Delete position" }).click();
    const resolution = inspector.getByRole("group", { name: "Resolve direct reports" });
    await resolution.getByRole("button", { name: destination, exact: true }).click();
    await resolution.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(resolution).toHaveCount(0);
    expect(await page.evaluate(() => window.__org?.submitted())).toEqual([]);
    await inspector.getByRole("button", { name: "Delete position" }).click();
    await resolution.getByRole("button", { name: destination, exact: true }).click();
    await expect(resolution).toContainText("Platform team");
    await expect(resolution).toContainText("Applications team");
    expect(await page.evaluate(() => window.__org?.submitted())).toEqual([]);
    await resolution.getByRole("button", { name: "Confirm deletion" }).click();
    await expect.poll(() => page.evaluate(() => window.__org?.scene().seq)).toBe(seq + 1);
    const result = await page.evaluate(() => ({
      submissions: window.__org?.submitted(),
      positions: window.__org
        ?.scene()
        .scene.nodes.filter((n) => ["pos-eng", "pos-platform", "pos-apps"].includes(n.id))
        .map((n) => [n.id, n.props["managerId"]]),
    }));
    const target =
      destination === "Operations director"
        ? "pos-ops"
        : destination === "Platform team"
          ? "pos-platform"
          : null;
    expect(result.positions).toEqual([
      ["pos-platform", target === "pos-platform" ? "pos-gm" : target],
      ["pos-apps", target],
    ]);
    expect(result.submissions).toHaveLength(1);
    expect(result.submissions?.[0]?.at(-1)).toEqual({ op: "node.remove", id: "pos-eng" });
  }
});

async function openMoveConfirmation(page: Page) {
  await page.goto("/e2e/org.html?surface=dom");
  await page.locator(engineering).click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await inspector.getByRole("button", { name: "Change manager" }).click();
  await inspector.getByLabel("Search manager").fill("Operations");
  await inspector.getByRole("button", { name: /Operations director/ }).click();
  return inspector.getByRole("group", { name: "Confirm cross-department move" });
}

test("RV34-ORG-02: selection changes dismiss a pending manager move", async ({ page }) => {
  const confirm = await openMoveConfirmation(page);
  await expect(confirm).toBeVisible();
  await page.locator(product).click();
  await expect(confirm).toHaveCount(0);
  expect(await page.evaluate(() => window.__org?.submitted())).toEqual([]);
});

test("RV34-ORG-02: a changed manager requires reconfirmation", async ({ page }) => {
  const confirm = await openMoveConfirmation(page);
  await expect(confirm).toBeVisible();
  await page.evaluate(() => window.__org?.reparentFromHost("pos-eng", "pos-pm"));
  await expect(confirm).toHaveCount(0);
  expect(await page.evaluate(() => window.__org?.submitted())).toEqual([]);
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await inspector.getByRole("button", { name: /Operations director/ }).click();
  await expect(confirm).toContainText("Product director");
  await confirm.getByRole("button", { name: "Confirm move" }).click();
  expect(await page.evaluate(() => window.__org?.submitted())).toHaveLength(1);
});

test("RV34-ORG-03: a composition cannot edit the next selected position", async ({ page }) => {
  await page.goto("/e2e/org.html?surface=dom");
  await page.locator(engineering).click();
  const title = page.getByRole("textbox", { name: "Position", exact: true });
  await title.dispatchEvent("compositionstart");
  await title.fill("編集中");
  await page.evaluate(() => window.__org?.selectFromHost("pos-pm"));
  await title.dispatchEvent("compositionend");
  await expect(title).toHaveValue("Product director");
  const titles = await page.evaluate(() =>
    window.__org
      ?.scene()
      .scene.nodes.filter((n) => ["pos-eng", "pos-pm"].includes(n.id))
      .map((n) => n.texts["title"]),
  );
  expect(titles).toEqual(["Product director", "Engineering director"]);
});

test("RV34-ORG-04: phone sheet confirms a manager change in one transaction", async ({
  browser,
}) => {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    await page.goto("/e2e/org.html?surface=dom");
    await page.locator(engineering).tap();
    const sheet = page.getByRole("dialog");
    await sheet.getByRole("button", { name: "Expand sheet" }).tap();
    await sheet.getByRole("button", { name: "Change manager" }).tap();
    await sheet.getByLabel("Search manager").fill("oPeRaTiOnS");
    await sheet.getByRole("button", { name: /Operations director/ }).tap();
    const confirm = sheet.getByRole("group", { name: "Confirm cross-department move" });
    await expect(confirm).toContainText("General manager");
    await expect(confirm).toContainText("Operations director");
    expect(await page.evaluate(() => window.__org?.submitted())).toEqual([]);
    await confirm.getByRole("button", { name: "Confirm move" }).tap();
    expect(await page.evaluate(() => window.__org?.submitted())).toEqual([
      [
        {
          op: "domain.run",
          command: "blanco.org.reparent",
          input: { positionId: "pos-eng", managerId: "pos-ops" },
        },
      ],
    ]);
    expect(
      await page.evaluate(() =>
        window.__org
          ?.scene()
          .scene.nodes.filter((n) => ["pos-platform", "pos-apps"].includes(n.id))
          .map((n) => n.props["managerId"]),
      ),
    ).toEqual(["pos-eng", "pos-eng"]);
  } finally {
    await page.close();
  }
});

test("RV34-ORG-06: losing pointer capture cancels a tree drag", async ({ page }) => {
  await page.goto("/e2e/org.html?surface=dom");
  const source = page.locator(engineering);
  const a = await source.boundingBox();
  const b = await page.locator(product).boundingBox();
  if (!a || !b) throw new Error("Missing org position bounds");
  await source.evaluate((element) => {
    element.addEventListener("gotpointercapture", (event) => {
      if (event instanceof PointerEvent) {
        element.setAttribute("data-captured-pointer", String(event.pointerId));
      }
    });
  });
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  await expect(page.locator("[data-org-preview-banner]")).toBeVisible();
  await source.evaluate((element) => {
    element.releasePointerCapture(Number(element.getAttribute("data-captured-pointer")));
  });
  await page.mouse.move(0, 0);
  await page.mouse.up();
  await expect(page.locator("[data-org-preview-banner]")).toHaveCount(0);
  expect(await page.evaluate(() => window.__org?.submitted())).toEqual([]);
});

test("RV35-02: Org paints the hierarchy and its reporting lines", async ({ page }) => {
  await page.addInitScript(() => {
    const prototype = CanvasRenderingContext2D.prototype;
    const fill: unknown = Reflect.get(prototype, "fillText");
    if (typeof fill !== "function") throw new Error("Missing Canvas fillText");
    prototype.fillText = function (label, x, y, maxWidth) {
      const point = this.getTransform().transformPoint({ x, y });
      performance.mark(`paint|${String(point.x)}|${String(point.y)}|${label}`);
      Reflect.apply(fill, this, maxWidth === undefined ? [label, x, y] : [label, x, y, maxWidth]);
    };
  });
  const draws = () =>
    page.evaluate(() =>
      performance.getEntriesByType("mark").flatMap(({ name }) => {
        const [marker, x, y, label] = name.split("|");
        return marker === "paint" && label
          ? [[label, { x: Number(x), y: Number(y) }] as const]
          : [];
      }),
    );
  await page.goto("/e2e/org.html");
  await expect
    .poll(async () => (await draws()).map(([label]) => label))
    .toEqual(
      expect.arrayContaining([
        "General manager",
        "Engineering director",
        "Operations director",
        "Product director",
        "Platform team",
        "Applications team",
      ]),
    );
  const drawn = new Map(await draws());
  const x = (label: string): number => drawn.get(label)?.x ?? 0;
  const y = (label: string): number => drawn.get(label)?.y ?? 0;
  expect(x("Engineering director") - x("Product director")).toBeGreaterThan(150);
  expect(y("Engineering director") - y("General manager")).toBeGreaterThan(90);
  expect(y("Applications team") - y("Engineering director")).toBeGreaterThan(90);
  await expect
    .poll(() =>
      page
        .locator("canvas")
        .first()
        .evaluate((el) => {
          if (!(el instanceof HTMLCanvasElement)) return 0;
          return el.getContext("2d")?.getImageData(350, 120, 1, 1).data[3] ?? 0;
        }),
    )
    .toBeGreaterThan(0);
  await page.screenshot({ path: "../../.claude/evidence/TASK-35/org-canvas.png" });
});
