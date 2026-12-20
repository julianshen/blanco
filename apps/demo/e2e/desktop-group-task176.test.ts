import { expect, test, type Page } from "@playwright/test";
import { projectNode } from "./camera-projection.config";
import { saveState } from "./demo-example.config";

test.use({ viewport: { width: 1440, height: 900 } });
async function seed(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(saveState(page)).toHaveText("Saved locally");
  return page.evaluate(() => {
    const t = window.__blancoTest!;
    const ids = [300, 540, 800].map((x) => {
      t.execute("core.node.create", {
        type: "core.sticky",
        exact: true,
        pose: { x, y: 330, w: 130, h: 100, r: 0 },
      });
      return t.selection()[0]!;
    });
    t.execute("core.select.set", { ids: [] });
    return ids;
  });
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
