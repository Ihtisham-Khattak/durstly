import { defineConfig } from "@playwright/test";

// Runs against the production build: run `pnpm build` first.
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  workers: 3,
  timeout: 45_000,
  reporter: "list",
});
