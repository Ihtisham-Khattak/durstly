import { defineUnlistedScript } from "wxt/utils/define-unlisted-script";
import { EditorManager } from "../platform/editor-manager";

export default defineUnlistedScript(() => {
  // Enabling a site injects into the open tab, which may already have a copy.
  const scope = window as Window & { clearwriteEditor?: EditorManager };
  if (scope.clearwriteEditor) return;
  scope.clearwriteEditor = new EditorManager();
  scope.clearwriteEditor.start();
});
