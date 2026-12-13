// Collects the licences of everything shipped in the package.
import { copyFile, readFile, readdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const extension = fileURLToPath(new URL("../", import.meta.url));
const core = join(extension, "../../packages/core/");

/** [package, the package that depends on it, when not a direct dependency] */
const shipped = [
  ["react"],
  ["react-dom"],
  ["scheduler", "react-dom"],
  ["lucide-react"],
  ["tailwindcss"],
  ["wxt"],
  ["nspell"],
  ["is-buffer", "nspell"],
  ["dictionary-en"],
  ["dictionary-en-gb"],
  ["zod", "core"],
];

async function folderOf(name, from = extension) {
  let current = dirname(
    createRequire(join(from, "x.js")).resolve.paths(name)[0],
  );
  for (;;) {
    const candidate = join(current, "node_modules", name);
    try {
      await readFile(join(candidate, "package.json"));
      return candidate;
    } catch {
      if (dirname(current) === current) throw new Error(`Missing ${name}`);
      current = dirname(current);
    }
  }
}

const sections = [];
for (const [name, parent] of shipped) {
  const from =
    parent === "core"
      ? core
      : parent
        ? // pnpm keeps a dependency beside its parent in the store.
          dirname(
            await (
              await import("node:fs/promises")
            ).realpath(await folderOf(parent)),
          )
        : extension;
  const folder = await folderOf(name, from);
  const { version, license } = JSON.parse(
    await readFile(join(folder, "package.json"), "utf8"),
  );
  const file = (await readdir(folder)).find((f) => /^licen[cs]e/i.test(f));
  const text = file
    ? await readFile(join(folder, file), "utf8")
    : `No licence file is included in this package. Declared licence: ${license}.`;
  sections.push(`${name} ${version} — ${license}\n\n${text.trim()}\n`);
}
const notices = `Third-party software and data distributed with ClearWrite.\n\n${sections.join(`\n${"=".repeat(72)}\n\n`)}`;
await writeFile(join(extension, "public/THIRD_PARTY_NOTICES.txt"), notices);
await copyFile(
  join(extension, "../../LICENSE"),
  join(extension, "public/LICENSE.txt"),
);
