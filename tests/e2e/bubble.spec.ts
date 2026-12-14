import { GENERIC } from "./fixtures";
import { expect, test } from "./harness";

type Page = import("@playwright/test").Page;
const badge = (page: Page) =>
  page.getByRole("button", { name: /^ClearWrite:/ });
const panel = (page: Page) =>
  page.getByRole("dialog", { name: "ClearWrite writing assistant" });
const box = async (page: Page) => (await badge(page).boundingBox())!;

async function start(page: Page): Promise<void> {
  await page.locator("#area").fill("teh");
  await expect(badge(page)).toHaveText("1");
}
async function drag(page: Page, x: number, y: number): Promise<void> {
  const from = await box(page);
  await page.mouse.move(from.x + 15, from.y + 15);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 8 });
  await page.mouse.up();
}

test("the bubble drags, keeps its place and still opens on click", async ({
  extension,
}) => {
  const page = await extension.open(`${GENERIC}/generic`);
  await start(page);
  const home = await box(page);
  await drag(page, 200, 600);
  await expect.poll(async () => Math.round((await box(page)).x)).toBe(185);
  expect(Math.round((await box(page)).y)).toBe(585);
  // Dragging is not a click, and the field keeps focus.
  await expect(panel(page)).toBeHidden();
  await expect(page.locator("#area")).toBeFocused();

  await badge(page).click();
  await expect(panel(page)).toBeVisible();
  // The panel opens beside the bubble, fully on screen.
  const open = (await panel(page).boundingBox())!;
  const bubble = await box(page);
  expect(open.x).toBeGreaterThanOrEqual(0);
  expect(open.y + open.height).toBeLessThanOrEqual(800);
  expect(open.y + open.height).toBeLessThanOrEqual(bubble.y);
  await badge(page).click();
  await expect(panel(page)).toBeHidden();

  await page.reload();
  await start(page);
  expect(Math.round((await box(page)).x)).toBe(185);

  await badge(page).click();
  await panel(page)
    .getByRole("button", { name: "Reset bubble position" })
    .click();
  await expect.poll(async () => (await box(page)).x).toBe(home.x);
});

test("the bubble stays inside the window and moves by keyboard", async ({
  extension,
}) => {
  const page = await extension.open(`${GENERIC}/generic`);
  await start(page);
  await drag(page, 4000, 4000);
  await expect.poll(async () => (await box(page)).x).toBe(1100 - 38);
  await page.setViewportSize({ width: 500, height: 400 });
  await expect.poll(async () => (await box(page)).x).toBe(500 - 38);
  expect((await box(page)).y).toBe(400 - 38);

  await badge(page).focus();
  await page.keyboard.press("Shift+ArrowLeft");
  await expect.poll(async () => (await box(page)).x).toBe(500 - 38 - 16);
});
