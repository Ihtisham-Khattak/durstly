import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./harness";

const views = [
  "overview",
  "providers",
  "writing",
  "dictionary",
  "websites",
  "shortcuts",
  "appearance",
  "privacy",
  "about",
];

for (const scheme of ["light", "dark"] as const)
  test(`settings and popup are accessible in ${scheme} mode`, async ({
    extension,
  }) => {
    test.setTimeout(90_000);
    await extension.setUpAi();
    const page = await extension.extensionPage("options.html");
    await page.emulateMedia({ colorScheme: scheme });
    const failures: string[] = [];
    const audit = async (name: string) => {
      const { violations } = await new AxeBuilder({ page }).analyze();
      for (const v of violations)
        failures.push(
          `${name}: ${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
        );
    };
    for (const view of views) {
      await page.goto(
        `chrome-extension://${extension.id}/options.html#${view}`,
      );
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.screenshot({
        path: test.info().outputPath(`${view}-${scheme}.png`),
        fullPage: true,
      });
      await audit(view);
    }
    await page.setViewportSize({ width: 380, height: 600 });
    await page.goto(`chrome-extension://${extension.id}/popup.html`);
    await expect(page.getByText("Local checks")).toBeVisible();
    await page.screenshot({
      path: test.info().outputPath(`popup-${scheme}.png`),
      fullPage: true,
    });
    await audit("popup");
    expect(failures).toEqual([]);
  });

test("dictionary, theme and delete-all data controls work", async ({
  extension,
}) => {
  await extension.setUpAi();
  const page = await extension.extensionPage("options.html#dictionary");
  await page.getByLabel("New word for Personal dictionary").fill("Kubernetes");
  await page.getByRole("button", { name: "Add" }).first().click();
  await expect(
    page.getByRole("button", { name: "Remove Kubernetes" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Appearance" }).click();
  await page.getByLabel("Theme").selectOption("dark");
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByRole("link", { name: "Privacy" }).click();
  await page.getByRole("button", { name: "Delete all data" }).click();
  await page.getByRole("button", { name: "Yes, delete everything" }).click();
  await expect(
    page.getByText("All ClearWrite data was deleted."),
  ).toBeVisible();
  expect(
    await extension.worker.evaluate(() => chrome.storage.local.get(null)),
  ).toEqual({});
});
