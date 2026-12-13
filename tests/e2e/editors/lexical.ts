// A real Lexical editor, the framework behind WhatsApp Web's composer.
import { createEmptyHistoryState, registerHistory } from "@lexical/history";
import { registerRichText } from "@lexical/rich-text";
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  createEditor,
} from "lexical";

const editor = createEditor({
  namespace: "fixture",
  onError: (error) => {
    throw error;
  },
});
editor.setRootElement(document.getElementById("editor"));
registerRichText(editor);
registerHistory(editor, createEmptyHistoryState(), 0);
editor.update(
  () => {
    const paragraph = $createParagraphNode();
    paragraph.append(
      $createTextNode("Please review teh "),
      $createTextNode("qustion").toggleFormat("bold"),
      $createTextNode(" today."),
    );
    $getRoot().clear().append(paragraph);
  },
  { discrete: true },
);
Object.assign(window, {
  modelText: () => editor.read(() => $getRoot().getTextContent()),
});
