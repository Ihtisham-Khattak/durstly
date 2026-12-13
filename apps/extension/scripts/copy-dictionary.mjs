import { cp, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Dictionaries ship as packaged files that only the service worker reads.
const target = new URL("../public/dictionaries/", import.meta.url);
await mkdir(target, { recursive: true });
for (const [variety, name] of [
  ["en-US", "dictionary-en"],
  ["en-GB", "dictionary-en-gb"],
]) {
  const root = dirname(fileURLToPath(import.meta.resolve(name)));
  for (const [from, to] of [
    ["index.aff", `${variety}.aff`],
    ["index.dic", `${variety}.dic`],
    ["license", `${variety}.LICENSE.txt`],
  ])
    await cp(join(root, from), new URL(to, target));
}
