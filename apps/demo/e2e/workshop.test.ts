import { expect, test } from "@playwright/test";
import type {} from "./workshop-page";

const vote = "+1, vote for Offline checklist";

test("U-02, hard rules 6 and 12: local practice round voting, remaining points, and theme drag", async ({
  page,
}) => {
  await page.goto("/e2e/workshop.html");
  await expect(page.getByText("Local practice round")).toBeVisible();
  await expect(page.getByLabel("Points remaining")).toHaveText("Points remaining: 3");

  const seq = await page.evaluate(() => window.__workshop?.scene().seq);
  if (seq === undefined) throw new Error("Missing initial seq");

  // Vote once on Offline checklist -> remaining points drops to 2 and 1 transaction submitted
  await page.getByRole("button", { name: vote, exact: true }).click();
  await expect(page.getByLabel("Points remaining")).toHaveText("Points remaining: 2");
  await expect(page.getByLabel("Votes for Offline checklist")).toHaveText("1 vote");
  await expect.poll(() => page.evaluate(() => window.__workshop?.scene().seq)).toBe(seq + 1);
  expect(await page.evaluate(() => window.__workshop?.submitted()[0])).toEqual([
    {
      op: "domain.run",
      command: "blanco.workshop.vote",
      input: { roundId: "round-1", ideaId: "idea-1", delta: 1 },
    },
  ]);

  await page.screenshot({ path: "../../.claude/evidence/TASK-34-workshop/workshop-board.png" });

  // Retract vote -> remaining points returns to 3
  await page
    .getByRole("button", { name: "-1, retract vote for Offline checklist", exact: true })
    .click();
  await expect(page.getByLabel("Points remaining")).toHaveText("Points remaining: 3");
  await expect(page.getByLabel("Votes for Offline checklist")).toHaveText("0 votes");

  // Drag Offline checklist to On the street theme (1 transaction on release)
  const ideaBtn = page.locator('[data-workshop-sticky="idea-1"]');
  const streetTheme = page.locator('[data-workshop-theme="theme-street"]');
  const a = await ideaBtn.boundingBox();
  const b = await streetTheme.boundingBox();
  if (!a || !b) throw new Error("Missing workshop bounds");

  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 6 });
  await expect(streetTheme).toHaveAttribute("data-workshop-drop-target", "true");
  await page.mouse.up();

  await expect.poll(() => page.evaluate(() => window.__workshop?.scene().seq)).toBe(seq + 3);
  const movedIdea = await page.evaluate(() =>
    window.__workshop?.scene().scene.nodes.find((n) => n.id === "idea-1"),
  );
  expect(movedIdea?.props["themeId"]).toBe("theme-street");

  // End round blocks further voting
  await page.getByRole("button", { name: "End round" }).click();
  await expect(page.getByRole("button", { name: "Round closed" })).toBeDisabled();
  await expect(page.getByRole("button", { name: vote, exact: true })).toBeDisabled();
});

const idea = '[data-workshop-sticky="idea-1"]';
const other = '[data-workshop-sticky="idea-2"]';

test("RV34-WORKSHOP-01: phone stages a vote and retraction until explicit submit", async ({
  browser,
}) => {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    await page.goto("/e2e/workshop.html");
    await page.locator(idea).tap();
    const sheet = page.getByRole("dialog");
    await sheet.getByRole("button", { name: "Expand sheet" }).tap();
    await expect(sheet.getByLabel("Points remaining")).toHaveText("Points remaining: 3");
    await sheet.getByRole("button", { name: "+1 vote" }).tap();
    await expect(sheet.getByLabel("Points remaining")).toHaveText("Points remaining: 2");
    expect(await page.evaluate(() => window.__workshop?.submitted())).toEqual([]);
    await sheet.getByRole("button", { name: "Cancel vote change", exact: true }).tap();
    await expect(sheet.getByLabel("Points remaining")).toHaveText("Points remaining: 3");
    expect(await page.evaluate(() => window.__workshop?.submitted())).toEqual([]);
    await sheet.getByRole("button", { name: "+1 vote" }).tap();
    await sheet.getByRole("button", { name: "Submit", exact: true }).tap();
    const expected = (delta: number) => [
      {
        op: "domain.run",
        command: "blanco.workshop.vote",
        input: { roundId: "round-1", ideaId: "idea-1", delta },
      },
    ];
    expect(await page.evaluate(() => window.__workshop?.submitted())).toEqual([expected(1)]);
    await sheet.getByRole("button", { name: "Retract vote", exact: true }).tap();
    expect(await page.evaluate(() => window.__workshop?.submitted())).toEqual([expected(1)]);
    await sheet.getByRole("button", { name: "Submit", exact: true }).tap();
    expect(await page.evaluate(() => window.__workshop?.submitted())).toEqual([
      expected(1),
      expected(-1),
    ]);
    await expect(sheet.getByLabel("Points remaining")).toHaveText("Points remaining: 3");
  } finally {
    await page.close();
  }
});

test("RV34-WORKSHOP-02: offline shared capability does not submit votes", async ({ page }) => {
  await page.goto("/e2e/workshop.html?shared=offline");
  const action = page.getByRole("button", { name: vote, exact: true });
  await expect(action).toBeVisible();
  if (await action.isEnabled()) await action.click();
  expect(await page.evaluate(() => window.__workshop?.submitted())).toEqual([]);
});

test("RV34-WORKSHOP-05: an active second round is reachable with the first round closed", async ({
  page,
}) => {
  await page.goto("/e2e/workshop.html?twoRounds");
  await page.locator(idea).click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  const action = inspector.getByRole("button", { name: "+1 vote" });
  await expect(action).toBeEnabled({ timeout: 1200 });
  await action.click();
  expect(await page.evaluate(() => window.__workshop?.submitted()[0])).toMatchObject([
    { input: { roundId: "round-2" } },
  ]);
});

test("RV34-WORKSHOP-06: Workshop deadline countdown changes without a scene edit", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-11-29T00:00:00Z") });
  await page.goto("/e2e/workshop.html?timed");
  const clock = page.getByText(/points per member · .* ideas · /);
  await expect(clock).toBeVisible();
  await expect(clock).toHaveText(/ · 00:1[12]$/);
  await page.clock.fastForward(15000);
  await expect(clock).toContainText("00:00", { timeout: 1200 });
});

test("RV34-WORKSHOP-03: changing idea selection cannot commit another idea's IME draft", async ({
  page,
}) => {
  await page.goto("/e2e/workshop.html");
  await page.locator(idea).click();
  const body = page.getByRole("textbox", { name: "Idea", exact: true });
  await body.dispatchEvent("compositionstart");
  await body.fill("雨天の案");
  await page.locator(other).click();
  await body.dispatchEvent("compositionend");
  const result = await page.evaluate(
    () => window.__workshop?.scene().scene.nodes.find((n) => n.id === "idea-2")?.texts["body"],
  );
  expect(result).not.toBe("雨天の案");
});

test("RV34-WORKSHOP-04: the shipped facilitator can open candidate and budget controls", async ({
  page,
}) => {
  await page.goto("/e2e/workshop.html");
  await page.getByText("Which idea to test?", { exact: true }).click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  const budget = inspector.getByRole("spinbutton", { name: "Points per member" });
  await expect(budget).toBeVisible({ timeout: 1200 });
  await budget.fill("2");
  await inspector.getByRole("checkbox", { name: "Walking time" }).uncheck();
  await inspector.getByRole("button", { name: "End round" }).click();
  expect(await page.evaluate(() => window.__workshop?.submitted())).toEqual([
    [{ op: "field.set", target: "node", id: "round-1", path: ["budgetPerMember"], value: 2 }],
    [{ op: "node.remove", id: "cand-2" }],
    [{ op: "field.set", target: "node", id: "round-1", path: ["closed"], value: true }],
  ]);
});
