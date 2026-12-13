import { defineConfig } from "wxt";

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  // Explicit imports only: auto-imports pulled UI code into the page script.
  imports: false,
  manifest: {
    name: "ClearWrite",
    description:
      "A privacy-conscious writing assistant, built around your own AI key.",
    version: "1.0.0",
    minimum_chrome_version: "120",
    permissions: ["storage", "activeTab", "scripting"],
    optional_host_permissions: ["http://*/*", "https://*/*"],
    action: { default_title: "Open ClearWrite" },
    icons: {
      16: "icons/16.png",
      32: "icons/32.png",
      48: "icons/48.png",
      128: "icons/128.png",
    },
    // Chrome allows at most four suggested keys. Users can rebind all five at
    // chrome://extensions/shortcuts.
    commands: {
      "open-assistant": {
        suggested_key: { default: "Alt+Shift+W" },
        description: "Open the writing assistant",
      },
      "fix-grammar": {
        suggested_key: { default: "Alt+Shift+G" },
        description: "Fix grammar with AI",
      },
      "rephrase-selection": {
        suggested_key: { default: "Alt+Shift+R" },
        description: "Rephrase the selected text with AI",
      },
      "toggle-extension": {
        suggested_key: { default: "Alt+Shift+O" },
        description: "Turn ClearWrite on or off",
      },
      "dismiss-suggestion": {
        description: "Dismiss the active suggestion",
      },
    },
    content_security_policy: {
      extension_pages:
        "script-src 'self'; object-src 'self'; base-uri 'none'; form-action 'none'; connect-src 'self' https://openrouter.ai",
    },
  },
});
