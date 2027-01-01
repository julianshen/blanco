import { expect, test, type Page } from "@playwright/test";
import { size } from "@blanco/theme";
import { phoneViewport, saveState } from "./demo-example.config";

const original = "Untitled board";
const longer = "A much longer board name here";

async function record(page: Page, refuse: boolean) {
  return page.evaluateHandle((fail) => {
    const writes: string[] = [];
    const descriptor = Object.getOwnPropertyDescriptor(IDBObjectStore.prototype, "put");
    if (!descriptor) throw new Error("Missing board write method");
    const put = descriptor.value as typeof IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      const board = args[0] as { title?: string };
      const request = put.apply(this, args);
      if (this.name === "boards" && board.title !== undefined) {
        writes.push(board.title);
        if (fail && writes.length === 1) this.transaction.abort();
      }
      return request;
    };

    // Vite can handle an error before it reaches Playwright's pageerror.
    const errors: string[] = [];
    window.addEventListener("error", (event) => errors.push(event.message), true);
    const trigger = document.querySelector("[data-blanco-board-actions]");
    const group = trigger?.closest(".blanco-header-identity");
    if (!trigger || !group) throw new Error("Missing Board actions");
    const rect = (el: Element) => {
      const { x, y, width, height } = el.getBoundingClientRect();
      return { x, y, width, height };
    };
    const press: number[] = [];
    for (const type of ["pointerdown", "click"])
      trigger.addEventListener(type, () => press.push(rect(trigger).x), true);

    const sample = () => {
      const menu = document.querySelector('[role="menu"]');
      return {
        trigger: rect(trigger),
        bottom: group.getBoundingClientRect().bottom,
        menu:
          menu?.getClientRects().length && getComputedStyle(menu).visibility === "visible"
            ? rect(menu)
            : null,
      };
    };
    const frames: ReturnType<typeof sample>[] = [];
    const channel = new MessageChannel();
    // Post a task from each frame so layout and resize delivery have run before reading.
    let frame = 0;
    const post = () => {
      channel.port2.postMessage(null);
      frame = requestAnimationFrame(post);
    };
    frame = requestAnimationFrame(post);
    const paints = (count: number) =>
      new Promise<void>((resolve) => {
        channel.port1.onmessage = () => {
          frames.push(sample());
          if (--count === 0) resolve();
        };
      });
    const ready = paints(1);
    return {
      ready,
      paints,
      frames,
      async finish() {
        await paints(3);
        cancelAnimationFrame(frame);
        channel.port1.close();
        channel.port2.close();
        return { frames, errors, writes, press };
      },
    };
  }, refuse);
}

for (const layout of ["phone", "desktop"]) {
  test.describe(`R8-P Board actions on ${layout}`, () => {
    test.use(
      layout === "phone"
        ? { ...phoneViewport, viewport: { width: 393, height: 852 } }
        : { viewport: { width: 1280, height: 800 } },
    );
    for (const scenario of ["closed", "unchanged", "short", "long", "empty", "slow", "refused"]) {
      test(scenario, async ({ page }) => {
        const pageErrors: string[] = [];
        page.on("pageerror", (error) => pageErrors.push(error.message));
        await page.goto("/");
        await page.getByRole("button", { name: "Blank board" }).click();
        await expect(saveState(page)).toHaveText("Saved locally");
        if (scenario === "slow") {
          // Rename shares the write queue. Hold an edit ahead of it.
          await page.evaluate(() => {
            const h = window.__blancoTest!;
            h.delayWrites();
            h.execute("core.node.create", {
              type: "core.sticky",
              pose: { x: 400, y: 300, w: 160, h: 160, r: 0 },
            });
          });
          await expect(saveState(page)).toHaveText("Saving…");
          await page.keyboard.press("Escape");
        }
        const input = page.locator(".blanco-header-title input");
        const title = page.locator(".blanco-header-title button");
        const name =
          scenario === "long"
            ? longer
            : ["short", "slow", "refused"].includes(scenario)
              ? "Trip"
              : original;
        if (scenario !== "closed") {
          await title.click();
          await expect(input).toBeFocused();
          if (scenario === "empty") await page.keyboard.press("Backspace");
          if (name !== original) await page.keyboard.type(name);
        }
        const probe = await record(page, scenario === "refused");
        await probe.evaluate((p) => p.ready);
        const trigger = page.getByRole("button", { name: "Board actions", exact: true });
        const menu = page.getByRole("menu", { name: "Board actions" });
        if (layout === "phone") await trigger.tap();
        else await trigger.click();
        await expect(menu).toBeFocused();
        if (scenario === "slow") {
          await expect(input).toHaveJSProperty("readOnly", true);
          await probe.evaluate((p) => p.paints(2));
          expect(await probe.evaluate((p) => p.frames.at(-1)?.menu)).toBeTruthy();
          await page.evaluate(() => {
            window.__blancoTest!.releaseWrites();
          });
        }
        if (scenario === "refused") {
          await expect(input).toHaveAttribute("aria-invalid", "true");
          await expect(input).toHaveValue(name);
          await expect(input).toHaveAttribute("data-blanco-pending-text", "true");
        } else {
          await expect(input).toHaveCount(0);
          await expect(title).toHaveText(name);
        }
        const data = await probe.evaluate((p) => p.finish());
        await test.info().attach("Board actions frames", {
          contentType: "application/json",
          body: JSON.stringify({ layout, scenario, ...data, pageErrors }),
        });
        await expect(menu).toBeFocused();
        expect(data.press).toEqual([data.frames[0]!.trigger.x, data.frames[0]!.trigger.x]);
        expect(data.frames.at(-1)?.menu).toBeTruthy();
        expect.soft([...data.errors, ...pageErrors]).toEqual([]);
        const inset = size.space["3"];
        const width = page.viewportSize()!.width;
        for (const { menu: m, trigger: t, bottom } of data.frames) {
          if (!m) continue;
          const x = Math.max(
            inset,
            Math.min(width - inset - m.width, t.x + (t.width - m.width) / 2),
          );
          expect(Math.abs(m.x - x)).toBeLessThan(1);
          expect(Math.abs(m.y - bottom - size.space["2"])).toBeLessThan(1);
        }
        const writes =
          scenario === "slow" ? data.writes.filter((w) => w !== original) : data.writes;
        expect(writes).toEqual(name === original ? [] : [name]);
        if (name !== original && scenario !== "refused") {
          await page.reload();
          await expect(title).toHaveText(name);
        }
      });
    }
  });
}
