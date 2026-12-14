import { readFileSync } from "node:fs";
import { GENERIC, GMAIL, SLACK } from "./fixtures";
import { expect, test } from "./harness";

// Regenerate the README pictures with `pnpm screenshots`.
test.skip(!process.env.SHOTS, "set SHOTS=1 to capture README pictures");

type Page = import("@playwright/test").Page;
const out = (name: string) => `docs/screenshots/${name}.png`;
const badge = (page: Page) => page.getByRole("button", { name: /^Durstly:/ });
const panel = (page: Page) =>
  page.getByRole("dialog", { name: "Durstly writing assistant" });
const underlined = (page: Page) =>
  expect(page.locator("durstly-overlay .mark").first()).toBeVisible();

const demo = (title: string, body: string, head = "") =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<style>
body{margin:0;background:#f4f4f1;font:16px/1.55 system-ui,sans-serif;color:#1c1917}
main{margin:28px auto;width:640px;background:#fff;border:1px solid #e2e2dc;border-radius:14px;padding:24px 28px}
h1{font-size:19px;margin:0 0 4px}
p.sub{margin:0 0 16px;color:#6b6b66;font-size:14px}
textarea,input,.box{box-sizing:border-box;width:100%;font:inherit;border:1px solid #d6d6d0;border-radius:10px;padding:12px;background:#fff}
textarea{height:130px;resize:none}
input{margin-bottom:10px}
.box{min-height:120px}
blockquote{margin:6px 0;border-left:3px solid #d6d6d0;padding-left:10px;color:#6b6b66}
.gmail_signature,.gmail_quote{color:#6b6b66;margin-top:10px}
</style>${head}</head><body><main><h1>${title}</h1>${body}</main></body></html>`;

const NOTE = `${GENERIC}/demo`;
const CHAT = `${SLACK}/client/demo`;
const MAIL = `${GMAIL}/mail/demo`;
const demos: Record<string, () => string> = {
  [NOTE]: () =>
    demo(
      "Write a note",
      `<p class="sub">Demo page with made-up text</p><textarea id="area" aria-label="Note"></textarea>`,
    ),
  [CHAT]: () =>
    demo(
      "Team chat",
      `<p class="sub">Demo of a chat composer with a mention and bold text</p><div id="composer"></div>
<script>${readFileSync("node_modules/quill/dist/quill.js", "utf8")}</script><script>
const Embed = Quill.import("blots/embed");
class Mention extends Embed{static blotName="mention";static tagName="ts-mention";
static create(v){const n=super.create();n.textContent="@"+v;return n}
static value(n){return n.textContent.slice(1)}}
Quill.register(Mention);
const editor=new Quill("#composer");
editor.setContents([{insert:"Hi "},{insert:{mention:"sam"}},{insert:" I has a "},{insert:"qustion",attributes:{bold:true}},{insert:" about teh release.\\n"}]);
</script>`,
      `<style>${readFileSync("node_modules/quill/dist/quill.snow.css", "utf8")}</style>`,
    ),
  [MAIL]: () =>
    demo(
      "New message",
      `<p class="sub">Demo of an email draft: the signature and quoted mail are not checked</p>
<div role="dialog" aria-label="New message"><input name="subjectbox" aria-label="Subject" value="Release plan">
<div id="draft" class="box" contenteditable="true" role="textbox" aria-label="Message Body"><div>Please see teh report , I will definately look again tomorow.</div><div class="gmail_signature">Regards, teh Teem</div><div class="gmail_quote"><div class="gmail_attr">On Monday someone wrote:</div><blockquote>Here is teh old mesage.</blockquote></div></div></div>`,
    ),
};

test("capture README screenshots", async ({ extension }) => {
  test.setTimeout(180_000);
  for (const [url, html] of Object.entries(demos))
    await extension.context.route(url, (route) =>
      route.fulfill({ contentType: "text/html", body: html() }),
    );
  // Answers are simulated; a short pause makes the shown time believable.
  await extension.worker.evaluate(() => {
    const scope = globalThis as unknown as { fetch: typeof fetch };
    const mocked = scope.fetch;
    scope.fetch = async (input, init) => {
      if (String(input).includes("/chat/completions"))
        await new Promise((resolve) => setTimeout(resolve, 1_200));
      return mocked(input, init);
    };
  });
  const open = async (url: string) => {
    const page = await extension.open(url);
    await page.setViewportSize({ width: 960, height: 720 });
    return page;
  };
  const patchSettings = (patch: Record<string, unknown>) =>
    extension.worker.evaluate(async (change) => {
      const key = "clearwrite.settings";
      const stored = (await chrome.storage.local.get(key))[key] as object;
      await chrome.storage.local.set({ [key]: { ...stored, ...change } });
    }, patch);

  const text = "i think teh team have recieve the the report , thanks";
  const note = await open(NOTE);
  await note.locator("#area").fill(text);
  await underlined(note);
  await note.screenshot({ path: out("01-underlines") });
  await badge(note).click();
  await expect(panel(note)).toBeVisible();
  await note.screenshot({ path: out("02-suggestions") });

  await extension.setUpAi();
  await note.reload();
  await note.locator("#area").fill("send me the report today, i need it");
  await badge(note).click();
  await panel(note).evaluate((node) => (node.scrollTop = node.scrollHeight));
  await note.screenshot({ path: out("03-ai-actions") });

  await extension.stream([
    "Could you please send me ",
    "the report today? ",
    "I need it for the meeting.",
  ]);
  await panel(note).getByRole("button", { name: "Professional" }).click();
  await expect(panel(note)).toContainText("Could you please send me the");
  await note.screenshot({ path: out("04-rewrite-streaming") });
  await expect(panel(note)).toContainText("Rewrite preview");
  await note.screenshot({ path: out("05-rewrite-preview") });
  await panel(note).getByRole("button", { name: "Apply" }).click();

  await extension.reply(
    JSON.stringify({
      issues: [
        {
          original: "She go",
          replacement: "She goes",
          category: "grammar",
          explanation: "The verb should agree with the subject.",
        },
      ],
    }),
  );
  await note.reload();
  await note.locator("#area").fill("She go to the office every day.");
  await badge(note).click();
  await panel(note).getByRole("button", { name: "Check with AI" }).click();
  await expect(panel(note)).toContainText("AI found 1 suggestion.");
  await note.screenshot({ path: out("06-ai-grammar") });
  await badge(note).click();

  const chat = await open(CHAT);
  await chat.locator("#composer .ql-editor").click();
  await underlined(chat);
  await badge(chat).click();
  await chat.screenshot({ path: out("07-chat-composer") });

  const mail = await open(MAIL);
  await mail.locator("#draft").click({ position: { x: 20, y: 20 } });
  await underlined(mail);
  await mail.screenshot({ path: out("08-email-draft") });

  await note.bringToFront();
  await note.reload();
  await note.locator("#area").fill(text);
  await underlined(note);
  const from = (await badge(note).boundingBox())!;
  await note.mouse.move(from.x + 15, from.y + 15);
  await note.mouse.down();
  await note.mouse.move(880, 640, { steps: 8 });
  await note.mouse.up();
  await badge(note).click();
  await note.screenshot({ path: out("09-moved-bubble") });

  await patchSettings({ theme: "dark", badgePosition: null });
  await note.reload();
  await note.locator("#area").fill(text);
  await underlined(note);
  await badge(note).click();
  await note.screenshot({ path: out("10-dark-panel") });
  await patchSettings({
    theme: "system",
    personalDictionary: ["Durstly", "Playwright"],
    ignoredWords: ["standup"],
  });

  const popup = await extension.context.newPage();
  await popup.addInitScript((url) => {
    if (!globalThis.chrome?.tabs) return;
    chrome.tabs.query = (async () => [
      { id: 1, url },
    ]) as unknown as typeof chrome.tabs.query;
  }, NOTE);
  await popup.setViewportSize({ width: 380, height: 600 });
  await popup.goto(`chrome-extension://${extension.id}/popup.html`);
  await expect(popup.getByText("Writing assistant")).toBeVisible();
  await popup.locator("main").screenshot({ path: out("11-popup") });

  const options = await extension.extensionPage("options.html#overview");
  await options.setViewportSize({ width: 1100, height: 800 });
  const shot = async (id: string, name: string) => {
    await options.goto(`chrome-extension://${extension.id}/options.html#${id}`);
    await options.reload();
    await expect(options.getByRole("heading").first()).toBeVisible();
    await options.screenshot({ path: out(name), fullPage: true });
  };
  await shot("overview", "12-settings-overview");
  await options.goto(
    `chrome-extension://${extension.id}/options.html#providers`,
  );
  await options.getByRole("button", { name: "Load models" }).click();
  await expect(options.getByLabel(/Choose a model/)).toBeVisible();
  await options.screenshot({
    path: out("13-settings-ai"),
    fullPage: true,
  });
  await shot("writing", "14-settings-writing");
  await shot("dictionary", "15-settings-dictionary");
  await shot("websites", "16-settings-websites");
  await shot("shortcuts", "17-settings-shortcuts");
  await shot("appearance", "18-settings-appearance");
  await shot("privacy", "19-settings-privacy");
  await shot("about", "20-settings-about");
  await options.emulateMedia({ colorScheme: "dark" });
  await shot("overview", "21-settings-dark");
});
