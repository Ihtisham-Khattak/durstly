import type { TextEdit } from "@clearwrite/core/diff";

export type { TextEdit };
export interface TextRange {
  start: number;
  end: number;
}
/**
 * "stale" and "unsafe" leave the text untouched. "failed" means the editor did
 * not end up as expected, so the user has to check it.
 */
export type ApplyResult = "applied" | "stale" | "unsafe" | "failed";

export interface EditorAdapter {
  readonly element: HTMLElement;
  readonly kind: "input" | "textarea" | "contenteditable";
  getText(): string;
  getSelection(): TextRange;
  select(range: TextRange): void;
  /** Viewport rectangles for each range, measured in one pass. */
  getRects(ranges: readonly TextRange[], scratch: Node): DOMRect[][];
  /** Whether the edits can be made without disturbing markup. */
  canApply(edits: readonly TextEdit[]): boolean;
  /** `canApply` for many groups, reading the document only once. */
  canApplyEach(groups: readonly (readonly TextEdit[])[]): boolean[];
  apply(edits: readonly TextEdit[]): Promise<ApplyResult>;
  canUndo(): boolean;
  undo(): Promise<ApplyResult>;
}
