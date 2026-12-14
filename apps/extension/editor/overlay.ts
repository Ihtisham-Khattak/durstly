import { diffText } from "@clearwrite/core/diff";
import type {
  BadgePosition,
  Suggestion,
  Theme,
  WritingAction,
} from "@clearwrite/core";
import { overlayStyles } from "./overlay-styles";

export interface Preview {
  original: string;
  text: string;
  warnings: string[];
  canApply: boolean;
  /** Which model answered and how long it took. */
  answer: string;
}
export interface PanelView {
  suggestions: Suggestion[];
  /** Suggestions whose text cannot be replaced without disturbing markup. */
  copyOnly: string[];
  activeId: string;
  preview: Preview | undefined;
  status: string;
  busy: boolean;
  aiAvailable: boolean;
  selectionLength: number;
  canUndo: boolean;
  /** The bubble was dragged away from the field. */
  moved: boolean;
  defaultTone: WritingAction;
  savedInstruction: string;
}
export interface OverlayActions {
  open(activeId?: string): void;
  close(): void;
  accept(id: string, replacement: string): void;
  dismiss(id: string): void;
  ignoreWord(id: string): void;
  addWord(id: string): void;
  disableRule(id: string): void;
  show(id: string): void;
  fixAll(): void;
  copy(text: string): void;
  undo(): void;
  runAi(action: WritingAction, custom?: string): void;
  cancel(): void;
  applyPreview(): void;
  copyPreview(): void;
  discardPreview(): void;
  openSettings(): void;
  /** null returns the bubble to the corner of the text field. */
  moveBadge(position: BadgePosition | null): void;
}
export interface Mark {
  rect: DOMRect;
  id: string;
  category: Suggestion["category"];
  label: string;
}

const tools: [string, WritingAction][] = [
  ["Fix grammar", "fix"],
  ["Rephrase", "rephrase"],
  ["Clarity", "clarity"],
  ["Professional", "professional"],
  ["Formal", "formal"],
  ["Friendly", "friendly"],
  ["Concise", "concise"],
  ["Simplify", "simplify"],
  ["Shorten", "shorten"],
  ["Expand", "expand"],
];
const PAGE_SIZE = 20;
const BADGE = 30;
const EDGE = 8;
/** Pointer travel that turns a click into a drag. */
const DRAG_THRESHOLD = 4;
const KEY_STEP = 16;

const clamp = (value: number, size: number, limit: number) =>
  Math.max(EDGE, Math.min(value, limit - size - EDGE));
/** Room the bubble can travel in; never zero, to keep divisions finite. */
const span = (limit: number) => Math.max(1, limit - BADGE - 2 * EDGE);

type Attributes = Record<string, string>;
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Attributes = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes))
    node.setAttribute(name, value);
  node.append(...children);
  return node;
}

/** All in-page UI, inside one closed shadow root. Page text is never parsed. */
export class Overlay {
  readonly host = el("clearwrite-overlay" as "div");
  private readonly shadow: ShadowRoot;
  private readonly root = el("div", { class: "root" });
  private readonly marks = el("div");
  private readonly badge = el("button", { class: "badge", type: "button" });
  private readonly panel = el("section", {
    class: "panel hidden",
    role: "dialog",
    "aria-label": "ClearWrite writing assistant",
  });
  private custom = "";
  private announced = "";
  private signature = "";
  private anchor: DOMRect | undefined;
  private badgePosition: BadgePosition | null = null;
  /** A rewrite as it streams in; updated in place so buttons stay clickable. */
  private readonly partial = el("div", { class: "preview" });
  private drag:
    | {
        pointer: number;
        startX: number;
        startY: number;
        left: number;
        top: number;
        moved: boolean;
      }
    | undefined;
  /** A drag ends with a click event that must not toggle the panel. */
  private dragged = false;

  constructor(private readonly actions: OverlayActions) {
    this.host.style.cssText =
      "all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647";
    this.shadow = this.host.attachShadow({ mode: "closed" });
    this.shadow.append(el("style", {}, overlayStyles), this.root);
    this.root.append(this.marks, this.badge, this.panel);
    this.badge.addEventListener("click", () => {
      if (this.dragged) this.dragged = false;
      else if (this.isOpen) actions.close();
      else actions.open();
    });
    this.makeDraggable();
    // Clicking our controls must not move focus or selection off the editor.
    this.root.addEventListener("mousedown", (event) => {
      if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
    });
    // Keys typed here must not trigger the page's own shortcuts.
    for (const type of ["keydown", "keypress", "keyup"] as const)
      this.root.addEventListener(type, (event) => {
        event.stopPropagation();
        if (type === "keydown" && event.key === "Escape") actions.close();
      });
    document.documentElement.append(this.host);
  }

  private makeDraggable(): void {
    const badge = this.badge;
    badge.title = "Drag to move. Shift and arrow keys also move it.";
    badge.addEventListener("pointerdown", (event) => {
      this.dragged = false;
      if (event.button !== 0) return;
      const box = badge.getBoundingClientRect();
      this.drag = {
        pointer: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        left: box.left,
        top: box.top,
        moved: false,
      };
      badge.setPointerCapture(event.pointerId);
    });
    badge.addEventListener("pointermove", (event) => {
      const drag = this.drag;
      if (!drag || event.pointerId !== drag.pointer) return;
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      drag.moved = true;
      badge.dataset.dragging = "true";
      this.badgePosition = this.toPosition(drag.left + dx, drag.top + dy);
      this.place();
    });
    const end = (event: PointerEvent) => {
      const drag = this.drag;
      if (!drag || event.pointerId !== drag.pointer) return;
      this.drag = undefined;
      delete badge.dataset.dragging;
      if (!drag.moved) return;
      this.dragged = true;
      this.actions.moveBadge(this.badgePosition);
    };
    badge.addEventListener("pointerup", end);
    badge.addEventListener("pointercancel", end);
    badge.addEventListener("keydown", (event) => {
      const [dx, dy] =
        {
          ArrowLeft: [-1, 0],
          ArrowRight: [1, 0],
          ArrowUp: [0, -1],
          ArrowDown: [0, 1],
        }[event.key] ?? [];
      if (dx === undefined || dy === undefined || !event.shiftKey) return;
      event.preventDefault();
      const box = badge.getBoundingClientRect();
      this.badgePosition = this.toPosition(
        box.left + dx * KEY_STEP,
        box.top + dy * KEY_STEP,
      );
      this.place();
      this.actions.moveBadge(this.badgePosition);
    });
  }

  private toPosition(left: number, top: number): BadgePosition {
    const fraction = (value: number, limit: number) =>
      Math.max(0, Math.min(1, (value - EDGE) / span(limit)));
    return { x: fraction(left, innerWidth), y: fraction(top, innerHeight) };
  }

  setPartial(text: string): void {
    this.partial.textContent = text;
    this.place();
  }

  setBadgePosition(position: BadgePosition | null): void {
    // A state update must not pull the bubble out from under the pointer.
    if (this.drag) return;
    this.badgePosition = position;
    this.place();
  }

  get isOpen(): boolean {
    return !this.panel.classList.contains("hidden");
  }
  /** Where hidden measuring copies may be placed. */
  get scratch(): Node {
    return this.shadow;
  }
  setTheme(theme: Theme): void {
    this.root.dataset.theme = theme;
  }
  setOpen(open: boolean): void {
    this.panel.classList.toggle("hidden", !open);
    this.badge.setAttribute("aria-expanded", String(open));
    this.place();
  }
  focus(): void {
    this.panel.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
  }
  owns(target: unknown): boolean {
    return target === this.host;
  }
  destroy(): void {
    this.host.remove();
  }
  show(visible: boolean): void {
    this.host.style.display = visible ? "" : "none";
  }

  clearMarks(): void {
    this.marks.replaceChildren();
  }

  position(anchor: DOMRect, marks: Mark[]): void {
    this.anchor = anchor;
    this.marks.replaceChildren(
      ...marks.map(({ rect, id, category, label }) => {
        const mark = el("button", {
          class: "mark",
          type: "button",
          tabindex: "-1",
          "aria-label": label,
          "data-category": category,
        });
        mark.style.cssText = `left:${rect.left}px;top:${rect.bottom - 4}px;width:${Math.max(rect.width, 6)}px`;
        mark.addEventListener("click", () => this.actions.open(id));
        return mark;
      }),
    );
    this.place();
  }

  private place(): void {
    const anchor = this.anchor;
    const chosen = this.badgePosition;
    if (!anchor) return;
    const left = chosen
      ? EDGE + chosen.x * span(innerWidth)
      : clamp(anchor.right - 34, BADGE, innerWidth);
    const top = chosen
      ? EDGE + chosen.y * span(innerHeight)
      : clamp(anchor.bottom - 34, BADGE, innerHeight);
    this.badge.style.left = `${left}px`;
    this.badge.style.top = `${top}px`;
    if (!this.isOpen) return;
    const width = this.panel.offsetWidth;
    const height = this.panel.offsetHeight;
    // The panel follows a moved bubble; otherwise it sits by the field.
    const near = chosen
      ? { top, bottom: top + BADGE, right: left + BADGE }
      : anchor;
    const below = near.bottom + 8;
    const above = near.top - height - 8;
    const y = below + height <= innerHeight - EDGE ? below : above;
    this.panel.style.left = `${clamp(near.right - width, width, innerWidth)}px`;
    this.panel.style.top = `${clamp(y, height, innerHeight)}px`;
  }

  render(view: PanelView): void {
    const count = view.suggestions.length;
    this.badge.textContent = count ? String(Math.min(count, 99)) : "✓";
    this.badge.setAttribute(
      "aria-label",
      `ClearWrite: ${count} suggestion${count === 1 ? "" : "s"}. ${this.isOpen ? "Close" : "Open"} assistant`,
    );
    const signature = JSON.stringify([view, view.suggestions.map((s) => s.id)]);
    // Rebuilding for nothing would steal focus from a control being used.
    if (signature === this.signature) return;
    this.signature = signature;
    const focused = this.shadow.activeElement;
    const focusKey = focused?.getAttribute("data-key");

    const button = (
      label: string,
      key: string,
      onClick: () => void,
      extra: Attributes = {},
    ) => {
      const node = el(
        "button",
        { type: "button", "data-key": key, ...extra },
        label,
      );
      node.addEventListener("click", onClick);
      return node;
    };
    const head = el(
      "div",
      { class: "head" },
      el("h2", {}, `ClearWrite · ${count} suggestion${count === 1 ? "" : "s"}`),
      button("×", "close", () => this.actions.close(), {
        "aria-label": "Close assistant",
      }),
    );

    const scope = view.selectionLength
      ? `selected text (${view.selectionLength} characters)`
      : "this whole field";
    const ai = el("div", { class: "section" }, el("h3", {}, "AI writing"));
    if (view.aiAvailable) {
      const run = (label: string, action: WritingAction, extra = {}) =>
        button(label, `ai-${action}`, () => this.actions.runAi(action), {
          ...(view.busy ? { disabled: "" } : {}),
          ...extra,
        });
      const input = el("input", {
        type: "text",
        maxlength: "1000",
        placeholder: "Custom instruction…",
        "aria-label": "Custom rewriting instruction",
        "data-key": "custom",
      });
      input.value = this.custom;
      input.addEventListener("input", () => (this.custom = input.value));
      const submit = () => {
        const instruction = input.value.trim();
        if (instruction && !view.busy)
          this.actions.runAi("custom", instruction);
      };
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          submit();
        }
      });
      ai.append(
        el(
          "p",
          { class: "muted" },
          `Sends ${scope} to OpenRouter when you choose an action.`,
        ),
        el(
          "div",
          { class: "row" },
          run("Check with AI", "grammar", { class: "primary" }),
          run("My default tone", view.defaultTone, {
            "data-key": "ai-default",
          }),
          ...(view.savedInstruction
            ? [
                button(
                  "My instruction",
                  "ai-saved",
                  () => this.actions.runAi("custom", view.savedInstruction),
                  view.busy ? { disabled: "" } : {},
                ),
              ]
            : []),
          ...tools.map(([label, action]) => run(label, action)),
        ),
        el(
          "div",
          { class: "row" },
          input,
          button("Rewrite", "custom-run", submit),
        ),
      );
    } else
      ai.append(
        el(
          "p",
          { class: "muted" },
          "Optional. Add your own OpenRouter key to use AI. Local checks work without it.",
        ),
        button("Set up AI", "settings", () => this.actions.openSettings()),
      );

    const status = el("div", { role: "status", "aria-live": "polite" });
    if (view.busy || view.status) {
      status.className = "status";
      status.append(view.busy ? "Waiting for the model…" : view.status);
      if (view.busy)
        status.append(
          " ",
          button("Cancel", "cancel", () => this.actions.cancel()),
        );
    }

    const body: Node[] = [head, status];
    if (!view.busy) this.partial.textContent = "";
    else body.push(this.partial);
    if (view.preview) body.push(this.preview(view.preview, button));
    const list = el("div");
    if (!count) list.append(el("p", { class: "muted" }, "No suggestions."));
    const ordered = [...view.suggestions].sort(
      (a, b) => Number(b.id === view.activeId) - Number(a.id === view.activeId),
    );
    for (const item of ordered.slice(0, PAGE_SIZE)) {
      const actions = el("div", { class: "row" });
      for (const [index, replacement] of item.replacements
        .slice(0, 3)
        .entries())
        actions.append(
          view.copyOnly.includes(item.id)
            ? button(
                `Copy “${replacement.text}”`,
                `copy-${item.id}-${index}`,
                () => this.actions.copy(replacement.text),
              )
            : button(
                replacement.label.trim() ? replacement.label : "Add space",
                `accept-${item.id}-${index}`,
                () => this.actions.accept(item.id, replacement.text),
                index === 0 ? { class: "primary" } : {},
              ),
        );
      actions.append(
        button("Show", `show-${item.id}`, () => this.actions.show(item.id)),
        button("Dismiss", `dismiss-${item.id}`, () =>
          this.actions.dismiss(item.id),
        ),
      );
      if (item.category === "spelling" && item.source !== "ai")
        actions.append(
          button("Ignore word", `ignore-${item.id}`, () =>
            this.actions.ignoreWord(item.id),
          ),
          button("Add to dictionary", `add-${item.id}`, () =>
            this.actions.addWord(item.id),
          ),
        );
      else if (item.source === "rule")
        actions.append(
          button("Turn off rule", `rule-${item.id}`, () =>
            this.actions.disableRule(item.id),
          ),
        );
      list.append(
        el(
          "div",
          {
            class: "item section",
            "data-active": String(item.id === view.activeId),
          },
          el(
            "p",
            {},
            el("strong", {}, item.original.trim() || "Spacing"),
            ` — ${item.explanation}`,
          ),
          actions,
        ),
      );
    }
    if (count > PAGE_SIZE)
      list.append(
        el("p", { class: "muted" }, `${count - PAGE_SIZE} more after these.`),
      );
    const footer = el("div", { class: "row" });
    if (count > 1)
      footer.append(button("Fix all", "fix-all", () => this.actions.fixAll()));
    if (view.canUndo)
      footer.append(button("Undo", "undo", () => this.actions.undo()));
    if (view.moved)
      footer.append(
        button("Reset bubble position", "reset-position", () =>
          this.actions.moveBadge(null),
        ),
      );
    list.append(footer);
    body.push(list, ai);
    this.panel.replaceChildren(...body);
    // A new result or message appears at the top: bring it into view.
    const announced = JSON.stringify([
      view.busy,
      view.status,
      view.preview?.text,
      view.activeId,
    ]);
    const moved = announced !== this.announced;
    this.announced = announced;
    if (focusKey)
      this.panel
        .querySelector<HTMLElement>(`[data-key="${CSS.escape(focusKey)}"]`)
        ?.focus({ preventScroll: moved });
    if (moved) this.panel.scrollTop = 0;
    this.place();
  }

  private preview(
    preview: Preview,
    button: (
      label: string,
      key: string,
      onClick: () => void,
      extra?: Attributes,
    ) => HTMLButtonElement,
  ): HTMLElement {
    const text = el("div", { class: "preview" });
    let position = 0;
    for (const edit of diffText(preview.original, preview.text)) {
      text.append(preview.original.slice(position, edit.start));
      if (edit.original) text.append(el("del", {}, edit.original));
      if (edit.replacement) text.append(el("ins", {}, edit.replacement));
      position = edit.end;
    }
    text.append(preview.original.slice(position));
    const section = el(
      "div",
      { class: "section" },
      el("h3", {}, "Rewrite preview"),
      text,
    );
    if (preview.answer)
      section.append(el("p", { class: "muted" }, preview.answer));
    for (const warning of preview.warnings)
      section.append(el("p", { class: "status" }, warning));
    if (!preview.canApply)
      section.append(
        el(
          "p",
          { class: "muted" },
          "Replacing this would disturb formatting or mentions. Copy it instead.",
        ),
      );
    section.append(
      el(
        "div",
        { class: "row" },
        ...(preview.canApply
          ? [
              button("Apply", "apply", () => this.actions.applyPreview(), {
                class: "primary",
              }),
            ]
          : []),
        button("Copy", "copy", () => this.actions.copyPreview()),
        button("Discard", "discard", () => this.actions.discardPreview()),
      ),
    );
    return section;
  }
}
