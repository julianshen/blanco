import AxeBuilder from "@axe-core/playwright";
import { canonicalJson, compareOrder } from "@blanco/model";
import { expect, test, type Page } from "@playwright/test";

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

interface ViolationRecord {
  readonly state: string;
  readonly id: string;
  readonly impact: string | null | undefined;
  readonly description: string;
  readonly targets: readonly string[];
}

async function scanAxe(page: Page, state: string, out: ViolationRecord[]): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  for (const v of results.violations) {
    out.push({
      state,
      id: v.id,
      impact: v.impact,
      description: v.help,
      targets: v.nodes.map((n) => n.target.join(" ")),
    });
  }
}

test("TASK-38 Q-01..Q-06: axe WCAG 2.1 AA across start, blank, 9 examples, inspector, dialogs, phone", async ({
  page,
}) => {
  const violations: ViolationRecord[] = [];

  // 1. Start page
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Examples" })).toBeVisible();
  await scanAxe(page, "start-page", violations);

  // 2. All 9 example boards
  const exampleCount = await page
    .getByRole("region", { name: "Examples" })
    .getByRole("button")
    .count();
  expect(exampleCount).toBe(9);
  for (let i = 0; i < exampleCount; i++) {
    await page.goto("/");
    const btn = page.getByRole("region", { name: "Examples" }).getByRole("button").nth(i);
    const label = (await btn.innerText()).split("\n")[0] ?? `example-${String(i)}`;
    await btn.click();
    await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
    await scanAxe(page, `example:${label}`, violations);
  }

  // 3. Inspector with selection (Kanban card properties)
  await page.goto("/");
  await page.getByRole("button", { name: /Kanban task board/ }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await page.getByRole("button", { name: "TR-46 Walking time" }).click();
  await expect(page.getByRole("complementary", { name: "Inspector" })).toBeVisible();
  await scanAxe(page, "inspector-selected", violations);

  // 4. Blank board + Export dialog
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await scanAxe(page, "blank-board", violations);

  await page.getByRole("button", { name: "Export", exact: true }).click();
  await expect(page.getByRole("group", { name: "Export format" })).toBeVisible();
  const dialog = page.getByRole("dialog", { name: "Export", exact: true });
  // A blank board finishes preview preparation with an empty-scope message.
  await expect(dialog.getByRole("alert")).toHaveText("Export scope is empty");
  await expect(dialog.getByRole("button", { name: "Download" })).toBeVisible();
  await expect
    .poll(() => dialog.evaluate((el) => el.getAnimations({ subtree: true }).length))
    .toBe(0);
  await scanAxe(page, "export-dialog", violations);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("group", { name: "Export format" })).toBeHidden();

  // 5. Clear dialog on start page
  await page.goto("/");
  const clearBtn = page.getByRole("button", { name: "Delete board…", exact: true }).first();
  await clearBtn.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await scanAxe(page, "clear-dialog", violations);
  await page.keyboard.press("Escape");

  // 6. Phone layout (390x844) with sheet open
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  await page.getByRole("button", { name: "More" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await scanAxe(page, "phone-sheet-open", violations);

  expect(violations, JSON.stringify(violations, null, 2)).toEqual([]);
});

async function assertVisibleFocusRing(page: Page): Promise<void> {
  const focus = await page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return { tag: "BODY", visible: false };
    const style = getComputedStyle(el);
    const hasOutline = style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0;
    const hasShadow = style.boxShadow !== "none" && style.boxShadow !== "";
    return { tag: el.tagName, visible: hasOutline || hasShadow };
  });
  expect(focus.tag).not.toBe("BODY");
  expect(focus.visible, `Expected visible focus ring on ${focus.tag}`).toBe(true);
}

async function tabTo(
  page: Page,
  locator: ReturnType<Page["locator"]>,
  key: "Tab" | "Shift+Tab" = "Tab",
  maxTabs = 40,
): Promise<void> {
  for (let i = 0; i < maxTabs; i++) {
    await page.keyboard.press(key);
    await assertVisibleFocusRing(page);
    const matched = await locator
      .evaluate((el) => el === document.activeElement)
      .catch(() => false);
    if (matched) return;
  }
  throw new Error(`Could not reach target via ${key}`);
}

test("TASK-38 Q-04, Q-06, RV38-03: keyboard-only walk via real Tab with visible focus and settled Undo", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Blank board" })).toBeVisible();
  await tabTo(page, page.getByRole("button", { name: "Blank board" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");

  // Real Tab sequence across header and toolbar tools to Sticky note
  await tabTo(page, page.getByRole("button", { name: "Sticky note", exact: true }));
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes.length))
    .toBe(1);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("region", { name: "Whiteboard" })).toBeFocused();
  await page.keyboard.press("Enter");
  const editorBox = page.getByRole("textbox", { name: "Edit text", exact: true });
  await expect(editorBox).toBeFocused();
  await editorBox.fill("First");
  await page.keyboard.press("Escape");
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes[0]?.texts["body"]))
    .toBe("First");
  const beforeEdit = await page.evaluate(() => window.__blancoTest!.snapshot());

  await page.keyboard.press("Enter");
  await expect(editorBox).toBeFocused();
  await editorBox.fill("Keyboard sticky");
  await page.keyboard.press("Escape");
  await expect
    .poll(() => page.evaluate(() => window.__blancoTest?.snapshot().nodes[0]?.texts["body"]))
    .toBe("Keyboard sticky");

  // Real Shift+Tab back to Undo and verify settled scene matches exact prior scene (sticky kept, text reverted)
  await tabTo(page, page.getByRole("button", { name: "Undo", exact: true }), "Shift+Tab");
  await page.keyboard.press("Enter");
  await expect
    .poll(async () => canonicalJson(await page.evaluate(() => window.__blancoTest!.snapshot())))
    .toBe(canonicalJson(beforeEdit));

  // Open and close Export via keyboard Shift+Tab + Enter
  await tabTo(page, page.getByRole("button", { name: "Export", exact: true }), "Shift+Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("group", { name: "Export format" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("group", { name: "Export format" })).toBeHidden();
});

test("RV38-01: card with blank taskId and whitespace title has non-empty accessible name", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Kanban task board/ }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");

  await page.locator('[data-kanban-card="TR-46"] button').click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  const titleInput = inspector.getByRole("textbox", { name: "Title", exact: true });
  await titleInput.fill("   ");
  await titleInput.press("Tab");
  await page.evaluate(() => {
    window.__blancoTest!.execute(
      "core.field.set",
      { target: "node", id: "TR-46", path: ["taskId"], value: "" },
      "toolbar",
    );
  });

  const btn = page.locator('[data-kanban-card="TR-46"] button');
  await expect(btn).toHaveAccessibleName("Untitled card");
});

test("RV38-02: Move to confirm focuses moved card and Cancel returns focus to Move to trigger", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Kanban task board/ }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");

  // Tab to TR-46 and select it
  const cardBtn = page.locator('[data-kanban-card="TR-46"] button');
  await tabTo(page, cardBtn);
  await page.keyboard.press("Enter");

  // Tab to Move to trigger, open, then Cancel -> focus returns to Move to trigger
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  const moveToTrigger = inspector.getByRole("button", { name: "Move to" });
  await tabTo(page, moveToTrigger);
  await page.keyboard.press("Enter");
  await tabTo(page, inspector.getByRole("button", { name: "Cancel" }));
  await page.keyboard.press("Enter");
  await expect(moveToTrigger).toBeFocused();

  // Open Move to again, choose In Progress with keys only, Tab to Last, press Enter -> focus moves to moved card in new column
  await page.keyboard.press("Enter");
  const columnSelect = inspector.getByLabel("Column");
  await tabTo(page, columnSelect);
  await page.keyboard.press("i");
  await expect(columnSelect).toHaveValue("progress");
  await tabTo(page, inspector.getByRole("button", { name: "Last" }));
  await page.keyboard.press("Enter");

  const progressCol = page.getByRole("region", { name: "In Progress" });
  await expect(progressCol.locator('[data-kanban-card="TR-46"] button')).toBeFocused();

  const placement = await page.evaluate(() => {
    const snap = window.__blancoTest!.snapshot();
    const card = snap.nodes.find((node) => node.id === "TR-46");
    const peers = snap.nodes.filter(
      (node) => node.type === "blanco.kanban.card" && node.parentId === "progress",
    );
    return {
      parentId: card?.parentId,
      orders: peers.map((node) => ({ id: node.id, order: node.order })),
    };
  });
  expect(placement.parentId).toBe("progress");
  const sorted = [...placement.orders].sort((a, b) => compareOrder(a, b));
  expect(sorted.at(-1)?.id).toBe("TR-46");
});

test("RV38-04: phone sheet Move to keeps focus inside sheet on Move to trigger", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: /Kanban task board/ }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");

  await page.locator('[data-kanban-card="TR-46"] button').click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Expand sheet" }).click();
  const moveToTrigger = sheet.getByRole("button", { name: "Move to" });
  await expect(moveToTrigger).toBeVisible();
  await moveToTrigger.click();
  await sheet.getByLabel("Column").selectOption("progress");
  await sheet.getByRole("button", { name: "Last" }).click();

  await expect(sheet).toBeVisible();
  await expect(moveToTrigger).toBeFocused();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      }),
  );
  await expect(moveToTrigger).toBeFocused();
});

test("TASK-38 Q-02, Q-06: every interactive element at 390x844 phone width is >= 44x44 CSS px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });

  const collectSmall = async (label: string) => {
    const small = await page.evaluate(() => {
      const bad: { tag: string; text: string; w: number; h: number }[] = [];
      const els = document.querySelectorAll<HTMLElement>(
        'button, a, input, select, textarea, [role="button"]',
      );
      for (const el of els) {
        if (el.offsetParent === null) continue;
        const style = getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden") continue;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        if (rect.width < 44 || rect.height < 44) {
          bad.push({
            tag: el.tagName,
            text: (el.getAttribute("aria-label") ?? el.innerText).trim().slice(0, 40),
            w: Math.round(rect.width),
            h: Math.round(rect.height),
          });
        }
      }
      return bad;
    });
    return { label, small };
  };

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Examples" })).toBeVisible();
  const r1 = await collectSmall("start-page");

  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  const r2 = await collectSmall("phone-board");

  await page.getByRole("button", { name: "More" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  const r3 = await collectSmall("phone-more-sheet");

  expect([r1, r2, r3].filter((r) => r.small.length > 0)).toEqual([]);
});
