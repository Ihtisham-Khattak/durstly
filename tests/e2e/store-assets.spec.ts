import { GENERIC } from "./fixtures";
import { expect, test } from "./harness";

// Regenerate with `STORE=1 pnpm exec playwright test store-assets`.
test.skip(!process.env.STORE, "set STORE=1 to capture listing images");

const out = (name: string) => `docs/release/store-assets/${name}.png`;

test("capture 1280x800 listing screenshots", async ({ extension }) => {
  await extension.setUpAi();
  await extension.reply("Please send the question today. Thank you.");
  const page = await extension.open(`${GENERIC}/generic`);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.locator("#area").fill("please send teh qustion today , thanks");
  await expect(page.locator("clearwrite-overlay .mark").first()).toBeVisible();
  await page.getByRole("button", { name: /^ClearWrite:/ }).click();
  await page.screenshot({ path: out("1-suggestions") });
  await page.getByRole("button", { name: "Professional" }).click();
  await expect(page.getByRole("button", { name: "Apply" })).toBeVisible();
  await page.screenshot({ path: out("2-rewrite-preview") });

  const options = await extension.extensionPage("options.html#providers");
  await options.setViewportSize({ width: 1280, height: 800 });
  await expect(options.getByText("Saved key")).toBeVisible();
  await options.screenshot({ path: out("3-your-own-key") });
  await options.goto(`chrome-extension://${extension.id}/options.html#privacy`);
  await options.screenshot({ path: out("4-privacy") });
});
