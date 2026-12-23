import { expect, test, type Page } from "@playwright/test";
import { projectNode } from "./camera-projection.config";
import { saveState } from "./demo-example.config";

test.use({ viewport: { width: 1440, height: 900 } });
async function seed(page: Page, positions = [300, 540, 800]) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
  return page.evaluate((positions) => {
    const t = window.__blancoTest!;
    const ids = positions.map((x) => {
      t.execute("core.node.create", {
        type: "core.sticky",
        exact: true,
        pose: { x, y: 330, w: 130, h: 100, r: 0 },
      });
      return t.selection()[0]!;
    });
    t.execute("core.select.set", { ids: [] });
    return ids;
  }, positions);
}
const selection = (p: Page) => p.evaluate(() => [...window.__blancoTest!.selection()].sort());
const groups = (p: Page) =>
  p.evaluate(() => window.__blancoTest!.snapshot().nodes.filter((n) => n.type === "core.group"));
async function at(p: Page, id: string) {
  const b = await projectNode(p, id);
  return { x: b.x + b.width / 3, y: b.y + b.height / 3 };
}
async function selectPair(p: Page, ids: string[]) {
  const a = await at(p, ids[0]!),
    b = await at(p, ids[1]!);
  await p.mouse.click(a.x, a.y);
  await p.keyboard.down("Shift");
  await p.mouse.click(b.x, b.y);
  await p.keyboard.up("Shift");
  await expect.poll(() => selection(p)).toEqual(ids.slice(0, 2).sort());
}
const stage = (p: Page) => p.locator("[data-blanco-stage]");
for (const surface of ["Selection actions", "Canvas actions", "Command palette"]) {
  test(`B06 E-02: group and ungroup through ${surface}`, async ({ page }, info) => {
    const ids = await seed(page);
    await selectPair(page, ids);
    for (const label of ["Group", "Ungroup"]) {
      if (surface === "Command palette") {
        await stage(page).press("Control+k");
        const input = page.getByRole("combobox", { name: surface });
        await input.fill(label);
        await page
          .getByRole("option", { name: new RegExp("^" + label + "(?:$|\\s|Ctrl)") })
          .first()
          .click();
      } else {
        if (surface === "Selection actions")
          await page.getByRole("button", { name: surface, exact: true }).click();
        else {
          const pt = await at(page, ids[0]!);
          await page.mouse.click(pt.x, pt.y, { button: "right" });
        }
        if (label === "Group") await page.screenshot({ path: info.outputPath(surface + ".png") });
        await page
          .getByRole("menuitem", { name: new RegExp("^" + label + "(?:$|\\s|Ctrl)") })
          .click();
      }
      await expect.poll(async () => (await groups(page)).length).toBe(label === "Group" ? 1 : 0);
    }
    await expect.poll(() => selection(page)).toEqual(ids.slice(0, 2).sort());
  });
}
test("B06 E-02: shortcuts group atomically, preserve selection through undo and redo, and yield to text inputs", async ({
  page,
}) => {
  const ids = await seed(page);
  await selectPair(page, ids);
  const key = async (chord: string) => stage(page).press(chord);
  await key("Control+g");
  await expect.poll(async () => (await groups(page)).length).toBe(1);
  const id = (await groups(page))[0]!.id;
  await expect.poll(() => selection(page)).toEqual([id]);
  await key("Control+z");
  await expect.poll(() => selection(page)).toEqual(ids.slice(0, 2).sort());
  await expect.poll(async () => (await groups(page)).length).toBe(0);
  await key("Control+Shift+z");
  await expect.poll(() => selection(page)).toEqual([id]);
  await key("Meta+Shift+g");
  await expect.poll(() => selection(page)).toEqual(ids.slice(0, 2).sort());
  await key("Control+z");
  await expect.poll(() => selection(page)).toEqual([id]);
  await key("Control+Shift+z");
  await expect.poll(() => selection(page)).toEqual(ids.slice(0, 2).sort());
  // Focus a text input outside any dialog while two stickies remain selected so only isTextInput blocks Ctrl+G.
  await page.locator(".blanco-header-title button").click();
  const titleInput = page.getByRole("textbox", { name: "Board title" });
  await expect(titleInput).toBeFocused();
  await titleInput.press("Control+g");
  await expect(titleInput).toBeFocused();
  await expect.poll(async () => (await groups(page)).length).toBe(0);
  await titleInput.press("Escape");

  await key("Control+k");
  const box = page.getByRole("combobox", { name: "Command palette" });
  await box.press("Control+g");
  await expect(box).toBeFocused();
  await expect.poll(async () => (await groups(page)).length).toBe(0);
});
test("B06 E-02: click selects the group, each double-click enters one level, then the sticky edits", async ({
  page,
}, info) => {
  const ids = await seed(page);
  const [inner, outer] = await page.evaluate((ids) => {
    const t = window.__blancoTest!;
    t.execute("core.group.create", { ids: ids.slice(0, 2) });
    const inner = t.selection()[0]!;
    t.execute("core.group.create", { ids: [inner, ids[2]!] });
    const outer = t.selection()[0]!;
    return [inner, outer] as const;
  }, ids);
  await page.screenshot({ path: info.outputPath("selected-group.png") });
  const pt = await at(page, ids[0]!);
  await page.mouse.click(pt.x, pt.y);
  await expect.poll(() => selection(page)).toEqual([outer]);
  await page.mouse.dblclick(pt.x, pt.y);
  await expect.poll(() => selection(page)).toEqual([inner]);
  await page.mouse.dblclick(pt.x, pt.y);
  await expect.poll(() => selection(page)).toEqual([ids[0]]);
  await expect(page.getByRole("textbox", { name: "Edit text" })).toHaveCount(0);
  await stage(page).press("Control+Shift+ArrowUp");
  await expect.poll(() => selection(page)).toEqual([inner]);
  await page.mouse.dblclick(pt.x, pt.y);
  await page.mouse.dblclick(pt.x, pt.y);
  const edit = page.getByRole("textbox", { name: "Edit text" });
  await expect(edit).toBeFocused();
  await edit.fill("Inside");
  await edit.press("Control+g");
  await expect(edit).toBeFocused();
  await edit.press("Escape");
  await expect.poll(async () => (await groups(page)).length).toBe(2);
});

test("B06 E-02: shortcuts sheet, defaultPrevented, locked object, and phone Arrange Group", async ({
  page,
  browser,
}) => {
  const ids = await seed(page);
  await stage(page).press("?");
  const shortcuts = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(shortcuts).toBeVisible();
  await expect(shortcuts.getByText("Group", { exact: true })).toBeVisible();
  await expect(shortcuts.getByText("Ungroup", { exact: true })).toBeVisible();
  await expect(shortcuts.getByText("Ctrl/Cmd+G", { exact: true })).toBeVisible();
  await expect(shortcuts.getByText("Ctrl/Cmd+Shift+G", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(shortcuts).toHaveCount(0);

  await selectPair(page, ids);
  const groupDefaultPrevented = await page.evaluate(() => {
    const stageEl = document.querySelector<HTMLElement>("[data-blanco-stage]")!;
    stageEl.focus();
    const ev = new KeyboardEvent("keydown", {
      key: "g",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    stageEl.dispatchEvent(ev);
    return ev.defaultPrevented;
  });
  expect(groupDefaultPrevented).toBe(true);
  await expect.poll(async () => (await groups(page)).length).toBe(1);

  const ungroupDefaultPrevented = await page.evaluate(() => {
    const stageEl = document.querySelector<HTMLElement>("[data-blanco-stage]")!;
    stageEl.focus();
    const ev = new KeyboardEvent("keydown", {
      key: "G",
      ctrlKey: true,
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    stageEl.dispatchEvent(ev);
    return ev.defaultPrevented;
  });
  expect(ungroupDefaultPrevented).toBe(true);
  await expect.poll(async () => (await groups(page)).length).toBe(0);

  // Locking a selected sticky leaves Ctrl+G unhandled.
  await page.evaluate((id) => {
    window.__blancoTest!.execute("core.lock.set", { ids: [id], locked: true });
  }, ids[0]!);
  await expect
    .poll(() =>
      page.evaluate(
        (id) => window.__blancoTest!.snapshot().nodes.find((n) => n.id === id)?.locked,
        ids[0]!,
      ),
    )
    .toBe(true);
  const lockedDefaultPrevented = await page.evaluate(() => {
    const stageEl = document.querySelector<HTMLElement>("[data-blanco-stage]")!;
    stageEl.focus();
    const ev = new KeyboardEvent("keydown", {
      key: "g",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    stageEl.dispatchEvent(ev);
    return ev.defaultPrevented;
  });
  expect(lockedDefaultPrevented).toBe(false);
  await expect.poll(async () => (await groups(page)).length).toBe(0);

  // Phone 390x844: Select multiple -> Arrange -> Group creates one group.
  const phoneContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const phone = await phoneContext.newPage();
    const pIds = await seed(phone, [20, 210]);
    await phone
      .getByRole("toolbar", { name: "Phone tools" })
      .getByRole("button", { name: "More" })
      .tap();
    await phone
      .getByRole("dialog", { name: "More tools" })
      .getByRole("button", { name: "Select multiple", exact: true })
      .tap();
    const p0 = await at(phone, pIds[0]!);
    const p1 = await at(phone, pIds[1]!);
    const bounds = await stage(phone).boundingBox();
    expect(bounds).toBeTruthy();
    for (const point of [p0, p1]) {
      expect(point.x).toBeGreaterThanOrEqual(bounds!.x);
      expect(point.x).toBeLessThan(bounds!.x + bounds!.width);
      expect(point.y).toBeGreaterThanOrEqual(bounds!.y);
      expect(point.y).toBeLessThan(bounds!.y + bounds!.height);
    }
    await phone.touchscreen.tap(p0.x, p0.y);
    await phone.touchscreen.tap(p1.x, p1.y);
    await expect.poll(() => selection(phone)).toEqual(pIds.slice(0, 2).sort());
    await phone
      .getByRole("toolbar", { name: "Selection tools" })
      .getByRole("button", { name: "Arrange" })
      .tap();
    await phone
      .getByRole("dialog", { name: "Arrange" })
      .getByRole("button", { name: "Group", exact: true })
      .tap();
    await expect.poll(async () => (await groups(phone)).length).toBe(1);
  } finally {
    await phoneContext.close();
  }
});

test("TASK-178: clicking empty canvas leaves an entered group so a sibling click selects the sibling", async ({
  page,
}) => {
  const ids = await seed(page);
  const outer = await page.evaluate((ids) => {
    const t = window.__blancoTest!;
    t.execute("core.group.create", { ids: ids.slice(0, 2) });
    return t.selection()[0]!;
  }, ids);

  const memberPt = await at(page, ids[0]!);
  await page.mouse.dblclick(memberPt.x, memberPt.y);
  await expect.poll(() => selection(page)).toEqual([ids[0]!]);

  // Click empty canvas to exit the entered group.
  await page.mouse.click(120, 120);
  await expect.poll(() => selection(page)).toEqual([]);

  // Click a sibling outside the group and confirm it is selected.
  const outsidePt = await at(page, ids[2]!);
  await page.mouse.click(outsidePt.x, outsidePt.y);
  await expect.poll(() => selection(page)).toEqual([ids[2]!]);

  // Clicking the member again selects the closed outer group (proving root groupPath).
  await page.mouse.click(memberPt.x, memberPt.y);
  await expect.poll(() => selection(page)).toEqual([outer]);
});

test("TASK-178: one Escape leaves a group inside a section", async ({ page }) => {
  const ids = await seed(page);
  const [sec, grp] = await page.evaluate((ids) => {
    const t = window.__blancoTest!;
    t.execute("core.node.create", {
      type: "core.section",
      exact: true,
      pose: { x: 240, y: 260, w: 480, h: 240, r: 0 },
    });
    const sec = t.selection()[0]!;
    t.execute("core.node.reparent", { id: ids[0]!, parent: sec });
    t.execute("core.node.reparent", { id: ids[1]!, parent: sec });
    t.execute("core.group.create", { ids: ids.slice(0, 2) });
    const grp = t.selection()[0]!;
    t.execute("core.select.set", { ids: [] });
    return [sec, grp] as const;
  }, ids);

  await expect
    .poll(() =>
      page.evaluate(
        ([group, member]) => {
          const nodes = window.__blancoTest!.snapshot().nodes;
          return [
            nodes.find((n) => n.id === group)?.parentId,
            nodes.find((n) => n.id === member)?.parentId,
          ];
        },
        [grp, ids[0]!],
      ),
    )
    .toEqual([sec, grp]);

  const memberPt = await at(page, ids[0]!);
  await page.mouse.dblclick(memberPt.x, memberPt.y);
  await expect.poll(() => selection(page)).toEqual([ids[0]!]);

  // One Escape leaves both the group and its enclosing section.
  await stage(page).press("Escape");
  await expect.poll(() => selection(page)).toEqual([]);
  expect(await insertAndReadParent(page)).toBeNull();
  await page.mouse.click(memberPt.x, memberPt.y);
  await expect.poll(() => selection(page)).toEqual([grp]);
});

async function insertAndReadParent(page: Page) {
  return page.evaluate(() => {
    const t = window.__blancoTest!;
    t.execute("core.node.create", {
      type: "core.sticky",
      exact: true,
      pose: { x: 1000, y: 650, w: 80, h: 80, r: 0 },
    });
    return t.snapshot().nodes.find((n) => n.id === t.selection()[0])?.parentId;
  });
}

test("X-05: keyboard exit from explicitly entered sections returns to the outer section", async ({
  page,
}) => {
  await seed(page);
  const [outer, inner] = await page.evaluate(() => {
    const t = window.__blancoTest!;
    const create = (type: string, x: number, y: number, w: number, h: number) => {
      t.execute("core.node.create", { type, exact: true, pose: { x, y, w, h, r: 0 } });
      return t.selection()[0]!;
    };
    const outer = create("core.section", 210, 170, 550, 360);
    t.execute("core.group.enter", { id: outer });
    const inner = create("core.section", 30, 40, 280, 180);
    t.execute("core.group.enter", { id: inner });
    create("core.sticky", 30, 30, 80, 80);
    return [outer, inner] as const;
  });
  await stage(page).press("Control+Shift+ArrowUp");
  await expect.poll(() => selection(page)).toEqual([inner]);
  expect(await insertAndReadParent(page)).toBe(outer);
});

test("R7-B: clicking a connector between entered group members keeps the group open", async ({
  page,
}, info) => {
  const ids = await seed(page);
  const edgeId = await page.evaluate(([a, b]) => {
    const api = window.__blancoTest!;
    api.execute("core.edge.connect", {
      a: { kind: "bound", target: a!, portId: "e", fallback: { x: 430, y: 380 } },
      b: { kind: "bound", target: b!, portId: "w", fallback: { x: 540, y: 380 } },
    });
    api.execute("core.group.create", { ids: [a!, b!] });
    return api.snapshot().edges[0]!.id;
  }, ids);
  const first = await at(page, ids[0]!);
  await page.mouse.dblclick(first.x, first.y);
  await expect.poll(() => selection(page)).toEqual([ids[0]]);
  const left = await projectNode(page, ids[0]!);
  const right = await projectNode(page, ids[1]!);
  await page.mouse.click((left.x + left.width + right.x) / 2, left.y + left.height / 2);
  await expect.poll(() => selection(page)).toEqual([edgeId]);
  await page.screenshot({ path: info.outputPath("internal-connector.png") });
  await page.mouse.click(first.x, first.y);
  await expect.poll(() => selection(page)).toEqual([ids[0]]);
});
