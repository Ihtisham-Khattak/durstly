import { cpSync, readFileSync, writeFileSync } from "node:fs";
import {
  chromium,
  test as base,
  type BrowserContext,
  type Page,
  type Worker,
} from "@playwright/test";
import { ORIGINS, pages } from "./fixtures";

/**
 * A copy of the production build with two test-only changes: hosts are granted
 * up front (permission prompts cannot be clicked headlessly) and the overlay's
 * shadow root is opened so tests can reach it.
 */
function testBuild(directory: string): string {
  cpSync("apps/extension/.output/chrome-mv3", directory, { recursive: true });
  const manifest = JSON.parse(
    readFileSync(`${directory}/manifest.json`, "utf8"),
  ) as Record<string, unknown>;
  manifest.host_permissions = [...ORIGINS, "https://openrouter.ai"].map(
    (origin) => `${origin}/*`,
  );
  writeFileSync(`${directory}/manifest.json`, JSON.stringify(manifest));
  const script = readFileSync(`${directory}/editor.js`, "utf8");
  const opened = script.replace(/mode:(["'`])closed\1/, "mode:$1open$1");
  if (opened === script) throw new Error("Shadow root mode was not found.");
  writeFileSync(`${directory}/editor.js`, opened);
  return directory;
}

export interface Extension {
  context: BrowserContext;
  worker: Worker;
  id: string;
  open(url: string): Promise<Page>;
  extensionPage(path: string): Promise<Page>;
  /** What the mocked model returns next. */
  reply(content: string): Promise<void>;
  /** Makes the model stream its next answer in these parts. */
  stream(parts: string[]): Promise<void>;
  completions(): Promise<{ text: string; model: string }[]>;
  setUpAi(config?: Record<string, unknown>): Promise<void>;
}

function mockOpenRouter(): void {
  const scope = globalThis as unknown as {
    fetch: typeof fetch;
    __reply: string;
    __completions: { text: string; model: string }[];
    /** When set, a streamed request answers in parts with a pause between. */
    __parts: string[] | undefined;
  };
  const real = scope.fetch;
  scope.__reply = "";
  scope.__completions = [];
  scope.fetch = async function (
    this: unknown,
    input: RequestInfo | URL,
    init?: RequestInit,
  ) {
    // Behave like the browser's fetch, which rejects a foreign receiver.
    if (this !== undefined && this !== globalThis)
      throw new TypeError("Illegal invocation");
    const url = String(input);
    if (!url.startsWith("https://openrouter.ai/")) return real(input, init);
    const json = (value: unknown) =>
      new Response(JSON.stringify(value), {
        headers: { "Content-Type": "application/json" },
      });
    if (url.includes("/models"))
      return json({
        data: [
          {
            id: "openrouter/free",
            name: "Free Models Router",
            context_length: 200000,
            pricing: { prompt: "0", completion: "0" },
            supported_parameters: ["response_format"],
          },
          {
            id: "vendor/paid",
            name: "Paid model",
            pricing: { prompt: "0.000001", completion: "0.000002" },
          },
        ],
      });
    if (url.endsWith("/key"))
      return json({ data: { label: "test", limit_remaining: null } });
    const body = JSON.parse(String(init?.body)) as {
      model: string;
      messages: { content: string }[];
      stream: boolean;
    };
    scope.__completions.push({
      model: body.model,
      text: body.messages[1]!.content.split("\n\n<text>\n")[1]!.replace(
        /\n<\/text>$/,
        "",
      ),
    });
    const parts = scope.__parts;
    if (body.stream && parts) {
      const event = (choice: unknown) =>
        new TextEncoder().encode(
          `data: ${JSON.stringify({ model: "demo/free-model", choices: [choice] })}\n\n`,
        );
      const stream = new ReadableStream({
        async start(controller) {
          for (const content of parts) {
            controller.enqueue(event({ delta: { content } }));
            await new Promise((resolve) => setTimeout(resolve, 700));
          }
          controller.enqueue(event({ delta: {}, finish_reason: "stop" }));
          controller.close();
        },
      });
      return new Response(stream, {
        headers: { "Content-Type": "text/event-stream" },
      });
    }
    return json({
      choices: [{ finish_reason: "stop", message: { content: scope.__reply } }],
    });
  };
}

export const test = base.extend<{ extension: Extension }>({
  extension: async ({}, use, testInfo) => {
    const path = testBuild(testInfo.outputPath("extension"));
    const context = await chromium.launchPersistentContext(
      testInfo.outputPath("profile"),
      {
        channel: "chromium",
        headless: true,
        viewport: { width: 1100, height: 800 },
        args: [
          `--disable-extensions-except=${path}`,
          `--load-extension=${path}`,
        ],
      },
    );
    // Fixtures are served from memory; nothing reaches the real sites.
    for (const [url, html] of Object.entries(pages))
      await context.route(url, (route) =>
        route.fulfill({ contentType: "text/html", body: html() }),
      );
    const worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent("serviceworker"));
    const id = new URL(worker.url()).host;
    await worker.evaluate(mockOpenRouter);
    await worker.evaluate(async (origins) => {
      await chrome.storage.local.set({
        "clearwrite.settings": { enabledOrigins: origins },
      });
      await chrome.scripting.registerContentScripts([
        {
          id: "clearwrite-editor",
          matches: origins.map((origin) => `${origin}/*`),
          js: ["editor.js"],
          runAt: "document_idle",
        },
      ]);
    }, ORIGINS);
    const extensionPage = async (name: string) => {
      const page = await context.newPage();
      await page.goto(`chrome-extension://${id}/${name}`);
      return page;
    };
    await use({
      context,
      worker,
      id,
      extensionPage,
      async open(url) {
        const page = await context.newPage();
        await page.goto(url);
        await page.bringToFront();
        return page;
      },
      async reply(content) {
        await worker.evaluate((value) => {
          (globalThis as unknown as { __reply: string }).__reply = value;
        }, content);
      },
      async stream(parts) {
        await worker.evaluate((value) => {
          (globalThis as unknown as { __parts: string[] }).__parts = value;
        }, parts);
      },
      completions: () =>
        worker.evaluate(
          () =>
            (
              globalThis as unknown as {
                __completions: { text: string; model: string }[];
              }
            ).__completions,
        ),
      async setUpAi(config = {}) {
        await worker.evaluate(async (patch) => {
          await chrome.storage.local.set({
            "clearwrite.openrouterKey": "sk-or-v1-fixture-key",
            "clearwrite.ai": {
              provider: "openrouter",
              modelId: "openrouter/free",
              cloudConsentAt: Date.now(),
              ...patch,
            },
          });
        }, config);
      },
    });
    await context.close();
  },
});
export const expect = test.expect;
