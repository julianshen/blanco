import { color } from "@blanco/theme";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { canvas, loadBoard } from "./frames-panels-fixture.config";

async function capture(page: Page, info: TestInfo, surface: string): Promise<void> {
  await page.screenshot({ path: info.outputPath(surface + ".png") });
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test.describe(`TASK-132 output at ${String(viewport.width)}`, () => {
    test.use({ viewport });
    test("D-02: export preview reflects the grid and selected scope before downloading SVG", async ({
      page,
    }, info) => {
      await loadBoard(page, true);
      await page.getByRole("button", { name: "Export", exact: true }).click();
      await capture(page, info, "export");
      const dialog = page.getByRole("dialog", { name: "Export", exact: true });
      const preview = dialog.getByRole("img", { name: "Export preview" });
      await expect(preview).toBeVisible();
      expect(await preview.boundingBox()).toMatchObject({ width: 280, height: 200 });
      await expect(dialog.getByRole("switch", { name: "Include discussions" })).toHaveCount(0);
      await dialog.getByRole("button", { name: "Section", exact: true }).click();
      await dialog.getByRole("button", { name: "SVG", exact: true }).click();
      await expect(preview).toHaveAttribute("src", /.+/);
      const original = await preview.getAttribute("src");
      await dialog.getByRole("switch", { name: "Include grid" }).click();
      await expect(preview).not.toHaveAttribute("src", original!);
      const backgroundSwitch = dialog.getByRole("switch", { name: "Transparent background" });
      await backgroundSwitch.press("Space");
      await expect(backgroundSwitch).toBeChecked();
      await backgroundSwitch.press("Space");
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        dialog.getByRole("button", { name: "Download", exact: true }).click(),
      ]);
      expect(download.suggestedFilename()).toMatch(/\.svg$/u);
      const stream = await download.createReadStream();
      const bytes: Buffer[] = [];
      for await (const chunk of stream) bytes.push(Buffer.from(chunk as Uint8Array));
      const svg = Buffer.concat(bytes).toString();
      expect(svg).toContain("Planning");
      expect(svg).not.toContain("Second note");
      expect(svg).toContain("<pattern");
      const background = await page.evaluate((xml) => {
        const root = new DOMParser().parseFromString(xml, "image/svg+xml").documentElement;
        return [root.firstElementChild?.localName, root.firstElementChild?.getAttribute("fill")];
      }, svg);
      expect(background).toEqual(["rect", color["surface.panel"]]);
      await expect(dialog).toHaveCount(0);
    });
    test("D-02: Copy writes the PNG at the chosen scale and excludes the grid by default", async ({
      page,
      context,
    }) => {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await loadBoard(page, true);
      await page.getByRole("button", { name: "Export", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: "Export", exact: true });
      await dialog.getByRole("button", { name: "Section", exact: true }).click();
      await dialog.getByRole("button", { name: "0.5×", exact: true }).press("Enter");
      await expect(dialog.getByRole("switch", { name: "Include grid" })).not.toBeChecked();
      await dialog.getByRole("button", { name: "Copy", exact: true }).click();
      await expect(dialog).toHaveCount(0);
      const size = await page.evaluate(async () => {
        const [item] = await navigator.clipboard.read();
        const data = await item?.getType("image/png");
        if (!data) throw new Error("PNG was not copied");
        const image = await createImageBitmap(data);
        const result = { width: image.width, height: image.height };
        image.close();
        return result;
      });
      expect(size).toEqual({ width: 196, height: 183 });
    });
    test("D-01: importing the same file twice gives the second board a distinct persistent title", async ({
      page,
    }, info) => {
      await loadBoard(page);
      const firstUrl = page.url();
      await loadBoard(page);
      const secondUrl = page.url();
      expect(secondUrl).not.toBe(firstUrl);
      await capture(page, info, "import-copy");
      await expect(
        page.getByRole("heading", { name: "Panel fixture (copy)", exact: true }),
      ).toBeVisible();
      await page.reload();
      await expect(
        page.getByRole("heading", { name: "Panel fixture (copy)", exact: true }),
      ).toBeVisible();
      await page.goto(firstUrl);
      await expect(page.getByRole("heading", { name: "Panel fixture", exact: true })).toBeVisible();
    });
    test("Q-04: shortcut sheet uses inverse keycaps and typing a question mark preserves the title draft", async ({
      page,
    }, info) => {
      await loadBoard(page);
      await page.getByRole("button", { name: "Board actions", exact: true }).click();
      await page.getByRole("menuitem", { name: "Keyboard shortcuts" }).click();
      const help = page.getByRole("dialog", { name: "Keyboard shortcuts" });
      await expect(help).toBeVisible();
      await capture(page, info, "shortcuts");
      await expect(help.locator("kbd").first()).toHaveCSS("background-color", "rgb(41, 39, 53)");
      await page.keyboard.press("Escape");
      await expect(help).toHaveCount(0);
      await page.getByRole("button", { name: "Panel fixture", exact: true }).click();
      const title = page.getByRole("textbox", { name: "Board title" });
      await title.press("End");
      await title.press("?");
      await expect(title).toHaveValue("Panel fixture?");
      await expect(help).toHaveCount(0);
      await title.press("Escape");
      await canvas(page).press("?");
      await expect(help).toBeVisible();
    });
  });
}
