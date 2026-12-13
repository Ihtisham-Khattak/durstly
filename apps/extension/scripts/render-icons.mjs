// Renders the toolbar and store icons from the original SVG mark.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = new URL("../public/", import.meta.url);
const svg = await readFile(new URL("favicon.svg", root), "base64");
const browser = await chromium.launch();
const page = await browser.newPage();
for (const size of [16, 32, 48, 128]) {
  // The store asks for artwork of about 96px inside the 128px icon.
  const art = size === 128 ? 96 : size;
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>body{margin:0;display:grid;place-items:center;height:${size}px}</style><img width="${art}" height="${art}" src="data:image/svg+xml;base64,${svg}">`,
  );
  await page.screenshot({
    path: fileURLToPath(new URL(`icons/${size}.png`, root)),
    omitBackground: true,
  });
}
await browser.close();
