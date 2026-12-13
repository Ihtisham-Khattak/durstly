import { diffText } from "@clearwrite/core/diff";
import { fieldRects } from "./geometry";
import { profileFor, type SiteProfile } from "./sites";
import { buildTextMap, domRange, isPlainRun, offsetOf } from "./text-map";
import type { ApplyResult, EditorAdapter, TextEdit, TextRange } from "./types";

type Field = HTMLInputElement | HTMLTextAreaElement;
const EDITABLE = "[contenteditable]";
const CODE_EDITORS = ".CodeMirror,.cm-editor,.monaco-editor,.ace_editor";
const sensitiveWords =
  /\b(?:password|passwd|passcode|pin|otp|mfa|2fa|auth|authentication|secret|token|ssn|cvv|cvc|iban|credit ?card|card ?number|social security|bank account|account number|routing number|sort code|security code|verification code|one time code|api ?key)\b/;

function isSensitive(element: HTMLElement): boolean {
  if (
    /\b(?:cc-|one-time-code|current-password|new-password)/.test(
      element.getAttribute("autocomplete") ?? "",
    )
  )
    return true;
  const labels =
    "labels" in element
      ? Array.from((element as Field).labels ?? [], (l) => l.textContent)
      : [];
  // A wrapper often carries the label for a bare field.
  const named = [element, element.parentElement].flatMap((node) =>
    node
      ? [
          node.getAttribute("name"),
          node.id,
          node.getAttribute("aria-label"),
          node.getAttribute("placeholder"),
        ]
      : [],
  );
  return [...named, ...labels].some((value) =>
    sensitiveWords.test(
      // "cardNumber" and "card_number" both read as "card number".
      (value ?? "")
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " "),
    ),
  );
}

const isField = (element: Element): element is Field =>
  element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement;
const editableValue = (element: Element) =>
  element.getAttribute("contenteditable")?.toLowerCase() !== "false";

/** The field or outermost editable region that owns an event target. */
export function findEditingHost(target: unknown): HTMLElement | null {
  const element =
    target instanceof Node && !(target instanceof Element)
      ? target.parentElement
      : target;
  if (!(element instanceof HTMLElement)) return null;
  if (isField(element)) return element;
  let host = element.closest<HTMLElement>(EDITABLE);
  if (!host || !editableValue(host)) return null;
  for (;;) {
    const outer: HTMLElement | null =
      host.parentElement?.closest<HTMLElement>(EDITABLE) ?? null;
    if (!outer || !editableValue(outer)) return host;
    host = outer;
  }
}

export function isSupportedEditor(element: HTMLElement): boolean {
  if (element instanceof HTMLInputElement) {
    if (element.type !== "text") return false;
  } else if (!(element instanceof HTMLTextAreaElement)) {
    if (!element.matches(EDITABLE) || !editableValue(element)) return false;
  }
  if (isField(element) && (element.disabled || element.readOnly)) return false;
  if (
    element.getAttribute("aria-readonly") === "true" ||
    element.getAttribute("role") === "combobox" ||
    element.getAttribute("spellcheck") === "false" ||
    element.closest(
      `[hidden],[inert],[aria-hidden=true],[data-clearwrite=off],pre,code,${CODE_EDITORS}`,
    )
  )
    return false;
  return !isSensitive(element);
}

function applyToText(text: string, edits: readonly TextEdit[]): string {
  return [...edits]
    .sort((a, b) => b.start - a.start)
    .reduce(
      (t, e) => t.slice(0, e.start) + e.replacement + t.slice(e.end),
      text,
    );
}
/** Edits that would put the original text back. */
function invert(edits: readonly TextEdit[]): TextEdit[] {
  let shift = 0;
  return [...edits]
    .sort((a, b) => a.start - b.start)
    .map((edit) => {
      const start = edit.start + shift;
      shift += edit.replacement.length - edit.original.length;
      return {
        start,
        end: start + edit.replacement.length,
        original: edit.replacement,
        replacement: edit.original,
      };
    });
}
function moveOffset(offset: number, edits: readonly TextEdit[]): number {
  let shift = 0;
  for (const edit of edits)
    if (edit.end <= offset)
      shift += edit.replacement.length - edit.original.length;
    else if (edit.start < offset)
      return edit.start + edit.replacement.length + shift;
  return offset + shift;
}

/** Edits through the browser's editing commands, which keeps native undo. */
function command(doc: Document, replacement: string): boolean {
  return (
    typeof doc.execCommand === "function" &&
    (replacement
      ? doc.execCommand("insertText", false, replacement)
      : doc.execCommand("delete"))
  );
}

function setFieldValue(field: Field, value: string, data: string): void {
  // The prototype setter lets frameworks that wrap `value` notice the change.
  const prototype =
    field instanceof HTMLInputElement
      ? HTMLInputElement.prototype
      : HTMLTextAreaElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(field, value);
  field.dispatchEvent(
    new InputEvent("input", {
      bubbles: true,
      inputType: "insertReplacementText",
      data,
    }),
  );
}

export function createEditorAdapter(
  element: HTMLElement,
  profile: SiteProfile = profileFor(element.ownerDocument.location.hostname),
): EditorAdapter | null {
  if (!isSupportedEditor(element)) return null;
  const doc = element.ownerDocument;
  const kind =
    element instanceof HTMLInputElement
      ? "input"
      : element instanceof HTMLTextAreaElement
        ? "textarea"
        : "contenteditable";
  const map = () => buildTextMap(element, profile);
  const getText = () => (isField(element) ? element.value : map().text);
  const history: { after: string; inverse: TextEdit[] }[] = [];

  const getSelection = (): TextRange => {
    if (isField(element))
      return {
        start: element.selectionStart ?? 0,
        end: element.selectionEnd ?? 0,
      };
    const selection = doc.getSelection();
    const { anchorNode, focusNode } = selection ?? {};
    if (
      !selection ||
      !anchorNode ||
      !focusNode ||
      !element.contains(anchorNode) ||
      !element.contains(focusNode)
    )
      return { start: 0, end: 0 };
    const current = map();
    const a = offsetOf(current, anchorNode, selection.anchorOffset);
    const b = offsetOf(current, focusNode, selection.focusOffset);
    return { start: Math.min(a, b), end: Math.max(a, b) };
  };
  const select = (range: TextRange) => {
    element.focus({ preventScroll: true });
    if (isField(element)) {
      element.setSelectionRange(range.start, range.end);
      return;
    }
    const target = domRange(map(), range);
    const selection = doc.getSelection();
    if (!target || !selection) return;
    selection.removeAllRanges();
    selection.addRange(target);
  };

  const canApplyEach = (groups: readonly (readonly TextEdit[])[]) => {
    if (isField(element))
      // A single-line input cannot hold a newline.
      return groups.map(
        (edits) =>
          kind === "textarea" ||
          !edits.some((e) => e.replacement.includes("\n")),
      );
    if (!groups.length) return [];
    const current = map();
    return groups.map((edits) =>
      edits.every(
        (e) =>
          !/[\n\uFFFC]/.test(e.original + e.replacement) &&
          isPlainRun(current, e),
      ),
    );
  };
  const canApply = (edits: readonly TextEdit[]) => canApplyEach([edits])[0]!;

  const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));

  const applyOne = async (edit: TextEdit) => {
    select(edit);
    // Editors with their own model (Lexical, for one) learn about a new
    // selection asynchronously; typing before they do would not replace it.
    if (!isField(element)) await nextTask();
    if (isField(element)) {
      const expected = applyToText(element.value, [edit]);
      command(doc, edit.replacement);
      if (element.value !== expected)
        setFieldValue(element, expected, edit.replacement);
      return;
    }
    if (command(doc, edit.replacement)) return;
    // Only reached where editing commands do not exist (tests, old engines).
    if (typeof doc.execCommand === "function") return;
    const target = domRange(map(), edit);
    if (!target) return;
    target.deleteContents();
    target.insertNode(doc.createTextNode(edit.replacement));
    element.dispatchEvent(new InputEvent("input", { bubbles: true }));
  };

  async function run(edits: readonly TextEdit[]): Promise<ApplyResult> {
    const before = getText();
    if (
      !edits.length ||
      edits.some((e) => before.slice(e.start, e.end) !== e.original)
    )
      return "stale";
    if (!canApply(edits)) return "unsafe";
    const expected = applyToText(before, edits);
    const caret = getSelection();
    // Last first, so earlier offsets stay valid.
    for (const edit of [...edits].sort((a, b) => b.start - a.start))
      await applyOne(edit);
    // Editors with their own document model may render a tick later.
    if (getText() !== expected) await nextTask();
    if (getText() !== expected) {
      for (let i = 0; i < edits.length && getText() !== before; i++)
        doc.execCommand?.("undo");
      return "failed";
    }
    select({
      start: moveOffset(caret.start, edits),
      end: moveOffset(caret.end, edits),
    });
    return "applied";
  }

  return {
    element,
    kind,
    getText,
    getSelection,
    select,
    canApply,
    canApplyEach,
    getRects(ranges, scratch) {
      if (!ranges.length) return [];
      if (isField(element)) return fieldRects(element, ranges, scratch);
      const current = map();
      return ranges.map((range) => {
        const target = domRange(current, range);
        return target?.getClientRects
          ? Array.from(target.getClientRects())
          : [];
      });
    },
    async apply(edits) {
      const result = await run(edits);
      if (result === "applied")
        history.push({ after: getText(), inverse: invert(edits) });
      return result;
    },
    canUndo: () => history.at(-1)?.after === getText(),
    async undo() {
      const entry = history.at(-1);
      if (!entry || getText() !== entry.after) return "stale";
      const result = await run(entry.inverse);
      if (result === "applied") history.pop();
      return result;
    },
  };
}

/** The smallest edits that turn `original` at `start` into `replacement`. */
export function editsFor(
  start: number,
  original: string,
  replacement: string,
): TextEdit[] {
  return diffText(original, replacement).map((edit) => ({
    ...edit,
    start: edit.start + start,
    end: edit.end + start,
  }));
}
