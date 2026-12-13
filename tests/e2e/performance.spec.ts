import { chromium, type Page } from "@playwright/test";
import { GENERIC, pages } from "./fixtures";
import { expect, test } from "./harness";

// Measurement, not pass/fail: run with `PERF=1 pnpm exec playwright test performance --workers=1`.
test.skip(!process.env.PERF, "set PERF=1 to measure");

const sentence =
  "The quick team reviews every draft before teh deadline arrives. ";

async function fill(page: Page, selector: string): Promise<void> {
  await page.evaluate(
    ([target, line]) => {
      const node = document.querySelector<HTMLElement>(target!)!;
      const paragraphs = Array.from({ length: 200 }, () => line!.repeat(2));
      if (node instanceof HTMLTextAreaElement)
        node.value = paragraphs.join("\n");
      else node.innerHTML = paragraphs.map((p) => `<p>${p}</p>`).join("");
    },
    [selector, sentence],
  );
}

/** Keystroke-to-next-frame time, plus main-thread tasks over 50 ms. */
async function typingCost(page: Page, selector: string) {
  await fill(page, selector);
  await page.locator(selector).click();
  await page.keyboard.press("Control+End");
  await page.waitForTimeout(2_500);
  await page.evaluate(() => {
    const scope = window as unknown as { keys: number[]; long: number[] };
    scope.keys = [];
    scope.long = [];
    new PerformanceObserver((list) =>
      list.getEntries().forEach((e) => scope.long.push(e.duration)),
    ).observe({ type: "longtask" });
    addEventListener(
      "keydown",
      () => {
        const start = performance.now();
        requestAnimationFrame(() =>
          setTimeout(() => scope.keys.push(performance.now() - start)),
        );
      },
      true,
    );
  });
  await page.keyboard.type("typing more words into this long draft now", {
    delay: 60,
  });
  await page.waitForTimeout(2_000);
  const session = await page.context().newCDPSession(page);
  await session.send("HeapProfiler.collectGarbage");
  await session.send("Performance.enable");
  const { metrics } = await session.send("Performance.getMetrics");
  const result = await page.evaluate(() => {
    const scope = window as unknown as { keys: number[]; long: number[] };
    const sorted = [...scope.keys].sort((a, b) => a - b);
    return {
      keys: sorted.length,
      medianMs: +sorted[Math.floor(sorted.length / 2)]!.toFixed(1),
      p95Ms: +sorted[Math.floor(sorted.length * 0.95)]!.toFixed(1),
      longTasks: scope.long.length,
      longestMs: Math.round(Math.max(0, ...scope.long)),
    };
  });
  return {
    ...result,
    heapMB: +(
      metrics.find((m) => m.name === "JSHeapUsedSize")!.value / 1e6
    ).toFixed(1),
  };
}

test("measure typing, analysis and dictionary loading", async ({
  extension,
}) => {
  test.setTimeout(180_000);
  const report: Record<string, unknown> = {};

  const tool = await extension.extensionPage("options.html");
  report.analysis = await tool.evaluate(async (line) => {
    const run = async (text: string) => {
      const start = performance.now();
      await chrome.runtime.sendMessage({
        type: "local:analyze",
        text,
        editorId: "p",
        revision: 1,
      });
      return Math.round(performance.now() - start);
    };
    return {
      coldFirstWordMs: await run("teh"),
      warm12kCharsMs: await run(line.repeat(190)),
      warm48kCharsMs: await run(line.repeat(750)),
    };
  }, sentence);

  const bare = await chromium.launch({ channel: "chromium" });
  const plain = await bare.newPage();
  await plain.route(`${GENERIC}/generic`, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: pages[`${GENERIC}/generic`]!(),
    }),
  );
  for (const [name, selector] of [
    ["textarea", "#area"],
    ["richText", "#rich"],
  ] as const) {
    await plain.goto(`${GENERIC}/generic`);
    const without = await typingCost(plain, selector);
    const page = await extension.open(`${GENERIC}/generic`);
    const withIt = await typingCost(page, selector);
    await expect(
      page.getByRole("button", { name: /^ClearWrite:/ }),
    ).toBeVisible();
    report[name] = { without, with: withIt };
    await page.close();
  }
  await bare.close();
  console.log(JSON.stringify(report, null, 1));
});
