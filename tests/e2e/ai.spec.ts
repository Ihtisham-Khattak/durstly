import { GENERIC, GMAIL, SLACK } from "./fixtures";
import { expect, test } from "./harness";

type Page = import("@playwright/test").Page;
const badge = (page: Page) =>
  page.getByRole("button", { name: /^ClearWrite:/ });
const panel = (page: Page) =>
  page.getByRole("dialog", { name: "ClearWrite writing assistant" });
const select = (page: Page, selector: string) =>
  page.locator(selector).selectText();

test("without a key, AI is offered but nothing is sent", async ({
  extension,
}) => {
  const page = await extension.open(`${GENERIC}/generic`);
  await page.locator("#area").fill("Me and him was going.");
  await badge(page).click();
  await expect(
    panel(page).getByRole("button", { name: "Set up AI" }),
  ).toBeVisible();
  expect(await extension.completions()).toHaveLength(0);
});

test("settings: save a key, test it and pick the free router", async ({
  extension,
}) => {
  const options = await extension.extensionPage("options.html#providers");
  await options.getByLabel("API key").fill("sk-or-v1-abcdefghij1234");
  await options.getByRole("button", { name: "Save and test" }).click();
  await expect(options.getByText("Connected", { exact: true })).toBeVisible();
  await expect(options.getByText("Saved key ••••••••1234")).toBeVisible();
  await expect(options.getByText("Selected: Free Models Router")).toBeVisible();
  await expect(options.getByLabel(/Choose a model/)).toContainText("free");
  await expect(options.getByLabel(/Choose a model/)).not.toContainText(
    "Paid model",
  );
  expect(await options.content()).not.toContain("abcdefghij");
  await options.getByRole("button", { name: "Remove key" }).click();
  await expect(options.getByText("No key saved.")).toBeVisible();
});

test("grammar check shows validated AI suggestions and applies one", async ({
  extension,
}) => {
  await extension.setUpAi();
  await extension.reply(
    JSON.stringify({
      issues: [
        {
          original: "She go",
          replacement: "She goes",
          category: "grammar",
          explanation: "Subject-verb agreement.",
        },
        {
          original: "not in the text",
          replacement: "x",
          category: "grammar",
          explanation: "Invented span.",
        },
      ],
    }),
  );
  const page = await extension.open(`${GENERIC}/generic`);
  await page.locator("#area").fill("She go to school every day.");
  await badge(page).click();
  await panel(page).getByRole("button", { name: "Check with AI" }).click();
  await expect(panel(page)).toContainText("AI found 1 suggestion.");
  await panel(page)
    .getByRole("button", { name: "She goes", exact: true })
    .click();
  await expect(page.locator("#area")).toHaveValue(
    "She goes to school every day.",
  );
});

test("rewrite: only the selection is sent, then previewed and applied", async ({
  extension,
}) => {
  await extension.setUpAi();
  await extension.reply('"Could you please send the report?"');
  const page = await extension.open(`${GENERIC}/generic`);
  await page.locator("#area").fill("Hello team.\nsend me report");
  await page.locator("#area").evaluate((node: HTMLTextAreaElement) => {
    node.focus();
    node.setSelectionRange(12, node.value.length);
  });
  await badge(page).click();
  await panel(page).getByRole("button", { name: "Professional" }).click();
  await expect(panel(page)).toContainText("Rewrite preview");
  expect((await extension.completions()).map((c) => c.text)).toEqual([
    "send me report",
  ]);
  await panel(page).getByRole("button", { name: "Apply" }).click();
  await expect(page.locator("#area")).toHaveValue(
    "Hello team.\nCould you please send the report?",
  );
});

test("custom instruction typed in the panel does not leak keys to the page", async ({
  extension,
}) => {
  await extension.setUpAi();
  await extension.reply("Hi all!");
  const page = await extension.open(`${GENERIC}/generic`);
  await page.locator("#title").fill("Hello everyone");
  await badge(page).click();
  await page.evaluate(() => {
    const scope = window as unknown as { keys: number };
    scope.keys = 0;
    document.addEventListener("keydown", () => scope.keys++);
  });
  await panel(page)
    .getByLabel("Custom rewriting instruction")
    .pressSequentially("make it shorter");
  await panel(page).getByLabel("Custom rewriting instruction").press("Enter");
  await expect(panel(page)).toContainText("Rewrite preview");
  expect(
    await page.evaluate(() => (window as unknown as { keys: number }).keys),
  ).toBe(0);
});

test("a rewrite that would destroy a mention can only be copied", async ({
  extension,
}) => {
  await extension.setUpAi();
  await extension.reply("Hello there, I have a question.");
  const page = await extension.open(`${SLACK}/client/fixture`);
  const editor = page.locator("#channel .ql-editor");
  await editor.click();
  await badge(page).click();
  await panel(page).getByRole("button", { name: "Rephrase" }).click();
  await expect(panel(page)).toContainText("disturb formatting or mentions");
  await expect(panel(page).getByRole("button", { name: "Apply" })).toBeHidden();
  await expect(panel(page).getByRole("button", { name: "Copy" })).toBeVisible();
  await expect(editor.locator("ts-mention")).toHaveText("@sam");
});

test("quoted mail and signature are never sent", async ({ extension }) => {
  await extension.setUpAi();
  await extension.reply('{"issues":[]}');
  const page = await extension.open(`${GMAIL}/mail/fixture`);
  await page.locator("#own").click();
  await badge(page).click();
  await panel(page).getByRole("button", { name: "Check with AI" }).click();
  await expect(panel(page)).toContainText("AI found nothing to change.");
  const [sent] = await extension.completions();
  expect(sent?.text.trim()).toBe("Please see teh report.");
});

test("automatic checking sends only the edited paragraph, never on focus", async ({
  extension,
}) => {
  await extension.setUpAi({
    automaticChecking: true,
    autoCheckDebounceMs: 1000,
    minimumParagraphLength: 40,
  });
  await extension.reply('{"issues":[]}');
  const page = await extension.open(`${GENERIC}/generic`);
  const area = page.locator("#area");
  await area.evaluate((node: HTMLTextAreaElement) => {
    node.value =
      "An older paragraph that was already in the draft before today.\n";
  });
  await area.click();
  await page.waitForTimeout(1800);
  expect(await extension.completions()).toHaveLength(0);
  await area.press("Control+End");
  await area.pressSequentially(
    "This new paragraph is long enough to be checked by AI.",
  );
  await expect
    .poll(async () => (await extension.completions()).map((c) => c.text))
    .toEqual(["This new paragraph is long enough to be checked by AI."]);
});

test("a paid model is blocked while free-only mode is on", async ({
  extension,
}) => {
  await extension.setUpAi({ modelId: "vendor/paid" });
  const page = await extension.open(`${GENERIC}/generic`);
  await page.locator("#area").fill("Some words here.");
  await select(page, "#area");
  await badge(page).click();
  await panel(page).getByRole("button", { name: "Rephrase" }).click();
  await expect(panel(page)).toContainText("Free-only mode blocked");
  expect(await extension.completions()).toHaveLength(0);
});

test("turning the extension off removes the UI, and on restores it", async ({
  extension,
}) => {
  const page = await extension.open(`${GENERIC}/generic`);
  await page.locator("#area").fill("teh");
  await expect(badge(page)).toBeVisible();
  const set = (enabled: boolean) =>
    extension.worker.evaluate(async (value) => {
      const key = "clearwrite.settings";
      const current = (await chrome.storage.local.get(key))[key] as object;
      await chrome.storage.local.set({
        [key]: { ...current, enabled: value },
      });
    }, enabled);
  await set(false);
  await expect(page.locator("clearwrite-overlay")).toHaveCount(0);
  await set(true);
  await page.locator("#title").click();
  await page.locator("#area").click();
  await expect(badge(page)).toBeVisible();
});

test("shortcut commands reach the focused editor", async ({ extension }) => {
  await extension.setUpAi();
  await extension.reply("Fixed text.");
  const page = await extension.open(`${GENERIC}/generic`);
  await page.locator("#area").fill("fix teh text");
  await expect(badge(page)).toBeVisible();
  // Chrome's shortcut keys cannot be synthesised; this is what they trigger.
  const send = (command: string) =>
    extension.worker.evaluate(async (name) => {
      const [tab] = await chrome.tabs.query({
        url: "https://fixtures.clearwrite.test/*",
      });
      await chrome.tabs.sendMessage(tab!.id!, {
        type: "command",
        command: name,
      });
    }, command);
  await send("open-assistant");
  await expect(panel(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel(page)).toBeHidden();
  await send("fix-grammar");
  await expect(panel(page)).toContainText("Rewrite preview");
});

test("a rewrite appears as it streams, then shows who answered", async ({
  extension,
}) => {
  await extension.setUpAi();
  await extension.stream(["Please send ", "the report."]);
  const page = await extension.open(`${GENERIC}/generic`);
  await page.locator("#area").fill("send me report");
  await badge(page).click();
  await panel(page).getByRole("button", { name: "Professional" }).click();
  await expect(panel(page)).toContainText("Please send");
  await expect(panel(page)).toContainText("Waiting for the model");
  await expect(panel(page)).toContainText("Rewrite preview");
  await expect(panel(page)).toContainText(/Answered by test\/stream in \d/);
  await panel(page).getByRole("button", { name: "Apply" }).click();
  await expect(page.locator("#area")).toHaveValue("Please send the report.");
});

test("settings: the speed test sends only its own sample", async ({
  extension,
}) => {
  await extension.setUpAi();
  await extension.reply("Hi team, I have finished the report.");
  const options = await extension.extensionPage("options.html#providers");
  await options.getByRole("button", { name: "Test speed" }).click();
  await expect(options.getByText(/Answered by .+ in \d/)).toBeVisible();
  const sent = await extension.completions();
  expect(sent).toHaveLength(1);
  expect(sent[0]!.text).toContain("i has finished the report");
});
