import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("extension foundation", () => {
  it("declares MV3 with per-site optional page access", () => {
    const config = readFileSync("apps/extension/wxt.config.ts", "utf8");
    expect(config).toMatch(/modules:\s*\["@wxt-dev\/module-react"\]/);
    expect(config).toMatch(
      /permissions:\s*\["storage", "activeTab", "scripting"\]/,
    );
    expect(config).toContain(
      'optional_host_permissions: ["http://*/*", "https://*/*"]',
    );
    expect(config).not.toMatch(/^\s+host_permissions:/m);
  });
});
