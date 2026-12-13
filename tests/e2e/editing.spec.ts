import { GENERIC, GMAIL, SLACK } from "./fixtures";
import { expect, test } from "./harness";

const badge = (page: import("@playwright/test").Page) =>
  page.getByRole("button", { name: /^ClearWrite:/ });
const panel = (page: import("@playwright/test").Page) =>
  page.getByRole("dialog", { name: "ClearWrite writing assistant" });

test("textarea: local suggestion, apply, and native undo", async ({
  extension,
}) => {
  const page = await extension.open(`${GENERIC}/generic`);
  await page.locator("#area").pressSequentially("Please send teh file.");
  await expect(badge(page)).toHaveText("1");
  await expect(page.locator("clearwrite-overlay .mark")).toHaveCount(1);
  await badge(page).click();
  await panel(page).getByRole("button", { name: "the", exact: true }).click();
  await expect(page.locator("#area")).toHaveValue("Please send the file.");
  await page.locator("#area").focus();
  await page.keyboard.press("Control+z");
  await expect(page.locator("#area")).toHaveValue("Please send teh file.");
});

test("rich text: fixes a bold word and keeps formatting and links", async ({
  extension,
}) => {
  const page = await extension.open(`${GENERIC}/generic`);
  await page.locator("#rich").click();
  await expect(badge(page)).toHaveText("1");
  await badge(page).click();
  await panel(page).getByRole("button", { name: "world" }).click();
  await expect(page.locator("#rich b")).toHaveText("world");
  await expect(page.locator("#rich a")).toHaveText("our site");
  await expect(page.locator("#rich p")).toHaveCount(2);
  await panel(page).getByRole("button", { name: "Undo" }).click();
  await expect(page.locator("#rich b")).toHaveText("wrold");
});

test("sensitive and read-only fields are left alone", async ({ extension }) => {
  const page = await extension.open(`${GENERIC}/generic`);
  for (const selector of ["#password", "#card", "#locked", "#static"]) {
    await page.locator(selector).click();
    if (selector === "#card") await page.keyboard.type("teh ");
    await page.waitForTimeout(600);
    await expect(badge(page)).toBeHidden();
  }
});

test("Quill composer (Slack-like): mention, bold and model stay intact", async ({
  extension,
}) => {
  const page = await extension.open(`${SLACK}/client/fixture`);
  const editor = page.locator("#channel .ql-editor");
  await editor.click();
  await badge(page).click();
  await panel(page)
    .getByRole("button", { name: "question", exact: true })
    .click();
  await expect(editor.locator("strong")).toHaveText("question");
  await panel(page).getByRole("button", { name: "the", exact: true }).click();
  await expect(editor).toContainText("about the release.");
  await expect(editor.locator("ts-mention")).toHaveText("@sam");
  // Quill's own document must agree with what is on screen.
  const ops = await page.evaluate(
    () =>
      (
        window as unknown as {
          composers: {
            channel: { getContents(): { ops: Record<string, unknown>[] } };
          };
        }
      ).composers.channel.getContents().ops,
  );
  expect(ops).toContainEqual({
    insert: "question",
    attributes: { bold: true },
  });
  expect(ops.some((op) => JSON.stringify(op).includes("mention"))).toBe(true);
  expect(ops.at(-1)).toEqual({ insert: " about the release.\n" });
  await editor.click();
  await page.keyboard.press("Control+z");
  await expect(editor).toContainText("teh release");
  expect(
    await page.evaluate(() => (window as unknown as { sends: number }).sends),
  ).toBe(0);
});

test("Quill composer: a second composer is handled separately", async ({
  extension,
}) => {
  const page = await extension.open(`${SLACK}/client/fixture`);
  const thread = page.locator("#thread .ql-editor");
  await thread.click();
  await page.keyboard.type("This is teh thread.");
  await expect(badge(page)).toHaveText("1");
  await badge(page).click();
  await panel(page).getByRole("button", { name: "the", exact: true }).click();
  await expect(thread).toHaveText("This is the thread.");
  await expect(page.locator("#channel .ql-editor")).toContainText("teh");
});

test("Gmail-like draft: signature and quoted mail are excluded", async ({
  extension,
}) => {
  const page = await extension.open(`${GMAIL}/mail/fixture`);
  await page.locator("#own").click();
  await expect(badge(page)).toHaveText("1");
  await badge(page).click();
  await panel(page).getByRole("button", { name: "Fix all" }).isHidden();
  await panel(page).getByRole("button", { name: "the", exact: true }).click();
  await expect(page.locator("#own")).toHaveText("Please see the report.");
  await expect(page.locator(".gmail_signature")).toHaveText(
    "Regards, teh Teem",
  );
  await expect(page.locator(".gmail_quote blockquote")).toHaveText(
    "Here is teh old mesage.",
  );
  await page.locator("#draft2").click();
  await expect(badge(page)).toHaveText("1");
  await page.locator("#subject").click();
  await page.keyboard.type("Status of teh launch");
  await expect(badge(page)).toHaveText("1");
  await page.locator('[aria-label="To recipients"]').click();
  await expect(badge(page)).toBeHidden();
  expect(
    await page.evaluate(() => (window as unknown as { sends: number }).sends),
  ).toBe(0);
});

test("fix all and ignore word", async ({ extension }) => {
  const page = await extension.open(`${GENERIC}/generic`);
  await page.locator("#area").pressSequentially("teh cat adn teh dog");
  await badge(page).click();
  await panel(page).getByRole("button", { name: "Fix all" }).click();
  await expect(page.locator("#area")).toHaveValue("The cat and the dog");
  await page.locator("#area").fill("A zzyzx appears.");
  await panel(page).getByRole("button", { name: "Ignore word" }).click();
  await expect(panel(page)).toContainText("No suggestions.");
});
