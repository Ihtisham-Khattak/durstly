import AxeBuilder from "@axe-core/playwright";
import { GENERIC } from "./fixtures";
import { expect, test } from "./harness";

type Page = import("@playwright/test").Page;
const badge = (page: Page) =>
  page.getByRole("button", { name: /^ClearWrite:/ });
const panel = (page: Page) =>
  page.getByRole("dialog", { name: "ClearWrite writing assistant" });
const model = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { modelText(): string }).modelText(),
  );

for (const name of ["lexical", "prosemirror"])
  test(`${name}: replacement reaches the editor's own model and undoes`, async ({
    extension,
  }) => {
    const page = await extension.open(`${GENERIC}/${name}`);
    const editor = page.locator("[contenteditable=true]");
    await editor.click();
    await badge(page).click();
    await panel(page)
      .getByRole("button", { name: "question", exact: true })
      .click();
    await expect
      .poll(() => model(page))
      .toBe("Please review teh question today.");
    await expect(editor.locator("strong, b").first()).toHaveText("question");
    await panel(page).getByRole("button", { name: "Undo" }).click();
    await expect
      .poll(() => model(page))
      .toBe("Please review teh qustion today.");
    // Typing afterwards must continue from a consistent document.
    await editor.press("End");
    await page.keyboard.type(" Thanks.");
    await expect
      .poll(() => model(page))
      .toBe("Please review teh qustion today. Thanks.");
  });

test("composers created and removed by single-page navigation", async ({
  extension,
}) => {
  const page = await extension.open(`${GENERIC}/spa`);
  for (let round = 0; round < 2; round++) {
    await page.locator("#open").click();
    await expect(badge(page)).toHaveText("1");
    await badge(page).click();
    await panel(page).getByRole("button", { name: "the", exact: true }).click();
    await expect(page.locator(".composer li").first()).toHaveText(
      "the first 🎉",
    );
    await expect(page.locator(".composer li")).toHaveCount(2);
    await page.locator("#close").click();
    await expect(badge(page)).toBeHidden();
  }
  await expect(page.locator("clearwrite-overlay")).toHaveCount(1);
});

test("screenshots of the in-page assistant", async ({ extension }) => {
  await extension.setUpAi();
  await extension.reply("Could you please send the question today?");
  const page = await extension.open(`${GENERIC}/generic`);
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.locator("#area").fill("please send teh qustion today , thanks");
    await expect(
      page.locator("clearwrite-overlay .mark").first(),
    ).toBeVisible();
    if (!(await panel(page).isVisible())) await badge(page).click();
    await page.screenshot({
      path: test.info().outputPath(`overlay-${scheme}.png`),
    });
    await panel(page).getByRole("button", { name: "Professional" }).click();
    await expect(
      panel(page).getByRole("button", { name: "Apply" }),
    ).toBeInViewport();
    await page.screenshot({
      path: test.info().outputPath(`overlay-preview-${scheme}.png`),
    });
    const { violations } = await new AxeBuilder({ page })
      .include("clearwrite-overlay")
      .analyze();
    expect(
      violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(" ")}`),
    ).toEqual([]);
    await panel(page).getByRole("button", { name: "Discard" }).click();
  }
});

test("custom instruction keeps the rich-text selection", async ({
  extension,
}) => {
  await extension.setUpAi();
  await extension.reply("globe");
  const page = await extension.open(`${GENERIC}/generic`);
  await page.locator("#rich").click();
  await page.locator("#rich b").selectText();
  await badge(page).click();
  const input = panel(page).getByLabel("Custom rewriting instruction");
  await input.click();
  await input.pressSequentially("use a synonym");
  await expect(panel(page)).toContainText("selected text (5 characters)");
  await input.press("Enter");
  await expect(panel(page)).toContainText("Rewrite preview");
  expect((await extension.completions()).map((c) => c.text)).toEqual(["wrold"]);
  await panel(page).getByRole("button", { name: "Apply" }).click();
  await expect(page.locator("#rich b")).toHaveText("globe");
});

test("a hidden editor takes its badge with it", async ({ extension }) => {
  const page = await extension.open(`${GENERIC}/generic`);
  await page.locator("#area").fill("teh");
  await expect(badge(page)).toBeVisible();
  await page
    .locator("#area")
    .evaluate((node: HTMLElement) => (node.style.display = "none"));
  await expect(badge(page)).toBeHidden();
});
