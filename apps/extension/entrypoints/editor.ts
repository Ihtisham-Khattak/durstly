import { defineUnlistedScript } from "wxt/utils/define-unlisted-script";
import { EditorManager } from "../platform/editor-manager";

export default defineUnlistedScript(() => {
  // Enabling a site injects into the open tab, which may already have a copy.
  const scope = window as Window & { durstlyEditor?: EditorManager };
  if (scope.durstlyEditor) return;
  scope.durstlyEditor = new EditorManager();
  scope.durstlyEditor.start();
});
