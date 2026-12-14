import type { Suggestion, WritingAction } from "@clearwrite/core";
import { describeAnswer } from "./answer";
import { relocateSuggestions } from "@clearwrite/core/relocate";
import {
  createEditorAdapter,
  editsFor,
  findEditingHost,
} from "../editor/adapters";
import { Overlay, type Mark, type OverlayActions } from "../editor/overlay";
import type { ApplyResult, EditorAdapter, TextRange } from "../editor/types";
import type {
  AnalyzeData,
  BackgroundEvent,
  Command,
  PageState,
  Reply,
  Request,
  WritingData,
} from "./messages";

const LOCAL_DELAY_MS = 300;
const MAX_LOCAL = 50_000;
const MAX_AI = 20_000;
const MAX_MARKS = 60;

interface Editor {
  id: string;
  adapter: EditorAdapter;
  revision: number;
  text: string;
  local: Suggestion[];
  ai: Suggestion[];
  dismissed: Set<string>;
  /** Paragraphs that must not be sent again by automatic checking. */
  seen: Set<string>;
  preview:
    | {
        range: TextRange;
        original: string;
        text: string;
        warnings: string[];
        answer: string;
      }
    | undefined;
  requestId: string;
  autoRequestId: string;
  /** Set by real typing until the next analysis consumes it. */
  typed: boolean;
  /** Text changed and has not been re-read yet. */
  dirty: boolean;
  /** Revision whose local results are current, or -1 to check again. */
  checked: number;
  /** Last selection seen while focus was in the page. */
  selection: TextRange;
}

const dismissKey = (item: Suggestion) =>
  `${item.original}\n${item.explanation}`;
const paragraphs = (text: string) =>
  text.split("\n").map((line) => line.trim());

function paragraphAt(text: string, cursor: number) {
  const start = text.lastIndexOf("\n", Math.max(0, cursor - 1)) + 1;
  const next = text.indexOf("\n", cursor);
  const raw = text.slice(start, next < 0 ? text.length : next);
  return {
    text: raw.trim(),
    start: start + raw.length - raw.trimStart().length,
  };
}

const applyMessages: Record<Exclude<ApplyResult, "applied">, string> = {
  stale: "The text changed, so nothing was replaced.",
  unsafe:
    "Replacing this would disturb formatting or mentions. Edit it by hand.",
  failed:
    "This editor did not take the change cleanly. Check the text, and press Ctrl+Z if it looks wrong.",
};

export class EditorManager {
  private state: PageState | undefined;
  private editors = new WeakMap<HTMLElement, Editor>();
  private current: Editor | undefined;
  private overlay: Overlay | undefined;
  private observer: MutationObserver | undefined;
  private resizes: ResizeObserver | undefined;
  private listeners: AbortController | undefined;
  private analyzeTimer = 0;
  private autoTimer = 0;
  private frame = 0;
  private composing = false;
  private activeId = "";
  private status = "";
  private nextId = 0;
  private stopped = false;

  start(): void {
    chrome.runtime.onMessage.addListener(this.onEvent);
    void this.refresh();
  }

  private async send<T>(request: Request): Promise<Reply<T>> {
    try {
      return (await chrome.runtime.sendMessage(request)) as Reply<T>;
    } catch {
      // The extension was reloaded or removed: this copy can no longer work.
      if (!chrome.runtime?.id) this.stop();
      return {
        ok: false,
        error: "ClearWrite is unavailable. Reload the page.",
      };
    }
  }

  private onEvent = (
    message: unknown,
    sender: chrome.runtime.MessageSender,
  ) => {
    if (sender.id !== chrome.runtime.id) return;
    const event = message as BackgroundEvent;
    if (event.type === "state:changed") void this.refresh();
    else if (event.type === "command") this.command(event.command);
    else if (
      event.type === "ai:progress" &&
      event.requestId === this.current?.requestId
    )
      this.overlay?.setPartial(event.text);
  };

  private async refresh(): Promise<void> {
    const reply = await this.send<PageState>({ type: "state:get" });
    if (this.stopped) return;
    this.state = reply.ok ? reply.data : undefined;
    if (!this.state?.active) {
      this.deactivate();
      return;
    }
    this.activate();
    this.overlay?.setTheme(this.state.preferences.theme);
    this.overlay?.setBadgePosition(this.state.preferences.badgePosition);
    if (!this.state.ai.available) this.cancelRequests();
    // Word lists, rules or dictionary may have changed.
    if (this.current) {
      this.current.checked = -1;
      this.analyzeSoon(this.current, 0);
    }
  }

  private stop(): void {
    this.stopped = true;
    this.deactivate();
  }

  private activate(): void {
    if (this.listeners) return;
    this.listeners = new AbortController();
    const options = { capture: true, signal: this.listeners.signal };
    // Editors are picked up when used: no page-wide scanning or observing.
    document.addEventListener("focusin", this.onFocus, options);
    document.addEventListener("input", this.onInput, options);
    document.addEventListener("selectionchange", this.repaint, options);
    document.addEventListener(
      "compositionstart",
      () => (this.composing = true),
      options,
    );
    document.addEventListener(
      "compositionend",
      () => (this.composing = false),
      options,
    );
    window.addEventListener("scroll", this.repaint, {
      ...options,
      passive: true,
    });
    window.addEventListener("resize", this.repaint, options);
    this.focusElement(this.deepActiveElement());
  }

  private deactivate(): void {
    this.listeners?.abort();
    this.listeners = undefined;
    clearTimeout(this.analyzeTimer);
    clearTimeout(this.autoTimer);
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.cancelRequests();
    this.observer?.disconnect();
    this.resizes?.disconnect();
    this.overlay?.destroy();
    this.overlay = undefined;
    this.current = undefined;
    this.editors = new WeakMap();
  }

  private deepActiveElement(): Element | null {
    let element = document.activeElement;
    while (element?.shadowRoot?.activeElement)
      element = element.shadowRoot.activeElement;
    return element;
  }

  private onFocus = (event: Event) => {
    const target = event.composedPath()[0];
    if (this.overlay?.owns(event.target)) return;
    this.focusElement(target);
  };

  private focusElement(target: unknown): void {
    const host = findEditingHost(target);
    if (!host) {
      if (target instanceof HTMLElement && target !== document.body)
        this.hide();
      return;
    }
    if (host === this.current?.adapter.element) {
      this.overlay?.show(true);
      return;
    }
    let editor = this.editors.get(host);
    if (!editor) {
      const adapter = createEditorAdapter(host);
      if (!adapter) {
        this.hide();
        return;
      }
      const text = adapter.getText();
      editor = {
        id: `cw-editor-${++this.nextId}`,
        adapter,
        revision: 0,
        text,
        local: [],
        ai: [],
        dismissed: new Set(),
        // Existing draft text is never sent without the user editing it.
        seen: new Set(paragraphs(text)),
        preview: undefined,
        requestId: "",
        autoRequestId: "",
        typed: false,
        dirty: false,
        checked: -1,
        selection: { start: 0, end: 0 },
      };
      this.editors.set(host, editor);
    }
    this.cancelRequests();
    clearTimeout(this.autoTimer);
    this.current = editor;
    editor.checked = -1;
    this.status = "";
    this.activeId = "";
    this.overlay ??= this.createOverlay();
    this.overlay.setOpen(false);
    this.overlay.show(true);
    this.observe(editor);
    this.render();
    this.analyzeSoon(editor, 0);
  }

  private createOverlay(): Overlay {
    const overlay = new Overlay(this.actions);
    overlay.setTheme(this.state?.preferences.theme ?? "system");
    overlay.setBadgePosition(this.state?.preferences.badgePosition ?? null);
    return overlay;
  }

  /** Catches editors that change or vanish without an input event. */
  private observe(editor: Editor): void {
    this.observer?.disconnect();
    const element = editor.adapter.element;
    this.observer = new MutationObserver((records) => {
      if (!element.isConnected) this.hide();
      else if (records.some((record) => element.contains(record.target)))
        this.analyzeSoon(editor);
    });
    this.observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    // Also fires when the editor, or anything around it, stops being shown.
    this.resizes?.disconnect();
    this.resizes = new ResizeObserver(this.repaint);
    this.resizes.observe(element);
  }

  private hide(): void {
    this.cancelRequests();
    clearTimeout(this.autoTimer);
    this.observer?.disconnect();
    this.resizes?.disconnect();
    this.overlay?.setOpen(false);
    this.overlay?.show(false);
    this.current = undefined;
  }

  private onInput = (event: Event) => {
    if (this.overlay?.owns(event.target)) return;
    const target = event.composedPath()[0];
    const host = findEditingHost(target);
    if (!host) return;
    if (host !== this.current?.adapter.element) this.focusElement(target);
    const editor = this.current;
    if (!editor || this.composing) return;
    // Only typing by the user can lead to an automatic check.
    editor.typed ||= event.isTrusted;
    // Highlights would be in the wrong place until the text is re-read, and
    // nothing expensive should run between keystrokes.
    if (!editor.dirty) {
      editor.dirty = true;
      this.overlay?.clearMarks();
    }
    this.analyzeSoon(editor);
  };

  private analyzeSoon(editor: Editor, delay = LOCAL_DELAY_MS): void {
    clearTimeout(this.analyzeTimer);
    this.analyzeTimer = window.setTimeout(
      () => void this.analyze(editor),
      delay,
    );
  }

  /** Moves the editor to the current text. Returns true when it changed. */
  private sync(editor: Editor): boolean {
    const text = editor.adapter.getText();
    if (text === editor.text) return false;
    editor.text = text;
    editor.revision++;
    editor.ai = relocateSuggestions(editor.ai, text, editor.revision);
    editor.local = relocateSuggestions(editor.local, text, editor.revision);
    if (editor.preview) {
      editor.preview = undefined;
      this.status = "The text changed. Run the rewrite again.";
    }
    return true;
  }

  private async analyze(editor: Editor): Promise<void> {
    if (editor !== this.current || !editor.adapter.element.isConnected) return;
    this.sync(editor);
    editor.dirty = false;
    const { revision, text } = editor;
    this.render();
    if (text.length > MAX_LOCAL) {
      this.status = "This text is too long to check.";
      return this.render();
    }
    if (editor.typed) this.scheduleAutomatic(editor);
    editor.typed = false;
    if (editor.checked === revision) return;
    const reply = await this.send<AnalyzeData>({
      type: "local:analyze",
      text,
      editorId: editor.id,
      revision,
    });
    if (editor !== this.current || editor.revision !== revision) return;
    if (reply.ok) {
      editor.local = reply.data.suggestions;
      editor.checked = revision;
    } else this.status = reply.error;
    this.render();
  }

  private scheduleAutomatic(editor: Editor): void {
    clearTimeout(this.autoTimer);
    const ai = this.state?.ai;
    if (!ai?.automatic) return;
    const paragraph = paragraphAt(
      editor.text,
      editor.adapter.getSelection().end,
    );
    if (
      paragraph.text.length < ai.minimumParagraphLength ||
      paragraph.text.length > 4_000 ||
      editor.seen.has(paragraph.text)
    )
      return;
    this.cancel(editor.autoRequestId);
    this.autoTimer = window.setTimeout(() => {
      void (async () => {
        if (editor !== this.current) return;
        const requestId = crypto.getRandomValues(new Uint32Array(2)).join("-");
        editor.autoRequestId = requestId;
        const revision = editor.revision;
        const reply = await this.send<WritingData>({
          type: "ai:writing",
          action: "grammar",
          text: paragraph.text,
          editorId: editor.id,
          revision,
          requestId,
          automatic: true,
        });
        if (editor.autoRequestId !== requestId) return;
        editor.autoRequestId = "";
        if (editor !== this.current || editor.revision !== revision) return;
        if (!reply.ok) {
          if (reply.code !== "cancelled") this.status = reply.error;
          return this.render();
        }
        editor.seen.add(paragraph.text);
        this.addAi(editor, reply.data.suggestions ?? [], paragraph.start, {
          start: paragraph.start,
          end: paragraph.start + paragraph.text.length,
        });
        this.render();
      })();
    }, ai.autoCheckDebounceMs);
  }

  private addAi(
    editor: Editor,
    found: Suggestion[],
    offset: number,
    replacing: TextRange,
  ): void {
    editor.ai = [
      ...editor.ai.filter(
        (s) => s.end <= replacing.start || s.start >= replacing.end,
      ),
      ...found.map((s) => ({
        ...s,
        id: `${editor.id}:${editor.revision}:ai:${s.start + offset}`,
        start: s.start + offset,
        end: s.end + offset,
      })),
    ];
  }

  private visible(editor: Editor): Suggestion[] {
    const hidden = new Set(this.state?.preferences.hiddenCategories);
    const result: Suggestion[] = [];
    // AI findings carry more context, so they win over local ones.
    for (const item of [...editor.ai, ...editor.local])
      if (
        !hidden.has(item.category) &&
        !editor.dismissed.has(dismissKey(item)) &&
        !result.some((s) => item.start < s.end && item.end > s.start)
      )
        result.push(item);
    return result.sort((a, b) => a.start - b.start);
  }

  private repaint = () => {
    if (this.current?.dirty) return;
    this.frame ||= requestAnimationFrame(() => {
      this.frame = 0;
      this.render();
    });
  };

  private render(): void {
    const editor = this.current;
    const overlay = this.overlay;
    if (!editor || !overlay || !this.state) return;
    const { adapter } = editor;
    if (!adapter.element.isConnected) return this.hide();
    const bounds = adapter.element.getBoundingClientRect();
    overlay.show(bounds.width > 0 && bounds.height > 0);
    const suggestions = this.visible(editor);
    const marks: Mark[] = [];
    // Positions are only meaningful while they describe the current text.
    if (adapter.getText() === editor.text) {
      const shown = suggestions.slice(0, MAX_MARKS);
      const rects = adapter.getRects(
        shown.map((item) =>
          item.start === item.end
            ? { start: Math.max(0, item.start - 1), end: item.end }
            : item,
        ),
        overlay.scratch,
      );
      shown.forEach((item, index) => {
        for (const rect of rects[index] ?? [])
          if (
            rect.bottom <= bounds.bottom + 2 &&
            rect.top >= bounds.top - 2 &&
            rect.left < bounds.right &&
            rect.right > bounds.left
          )
            marks.push({
              rect,
              id: item.id,
              category: item.category,
              label: `Suggestion: ${item.explanation}`,
            });
      });
    } else this.analyzeSoon(editor);
    const selection = this.selectionOf(editor);
    const preview = editor.preview;
    overlay.position(bounds, marks);
    overlay.render({
      suggestions,
      copyOnly: this.copyOnly(adapter, suggestions),
      activeId: this.activeId,
      preview: preview && {
        original: preview.original,
        text: preview.text,
        warnings: preview.warnings,
        answer: preview.answer,
        canApply: adapter.canApply(
          editsFor(preview.range.start, preview.original, preview.text),
        ),
      },
      status: this.status,
      busy: Boolean(editor.requestId),
      aiAvailable: this.state.ai.available,
      selectionLength: selection.end - selection.start,
      canUndo: adapter.canUndo(),
      moved: this.state.preferences.badgePosition !== null,
      defaultTone: this.state.preferences.defaultTone,
      savedInstruction: this.state.preferences.customInstruction,
    });
  }

  /** Suggestions that cannot be applied without disturbing markup. */
  private copyOnly(adapter: EditorAdapter, items: Suggestion[]): string[] {
    const fixable = items.filter((s) => s.replacements[0] !== undefined);
    const safe = adapter.canApplyEach(
      fixable.map((s) =>
        editsFor(s.start, s.original, s.replacements[0]!.text),
      ),
    );
    return fixable.filter((_, index) => !safe[index]).map((s) => s.id);
  }

  /**
   * Typing in our panel moves the page's selection away from a rich editor, so
   * the one the user made beforehand is used.
   */
  private selectionOf(editor: Editor): TextRange {
    if (document.activeElement !== this.overlay?.host)
      editor.selection = editor.adapter.getSelection();
    return editor.selection;
  }

  private cancel(requestId: string): void {
    if (requestId) void this.send({ type: "ai:cancel", requestId });
  }

  private cancelRequests(): void {
    const editor = this.current;
    if (!editor) return;
    this.cancel(editor.requestId);
    this.cancel(editor.autoRequestId);
    editor.requestId = "";
    editor.autoRequestId = "";
  }

  private async runAi(action: WritingAction, custom?: string): Promise<void> {
    const editor = this.current;
    if (!editor || editor.requestId) return;
    if (!this.state?.ai.available) {
      this.status = "Set up AI in ClearWrite settings first.";
      return this.render();
    }
    this.sync(editor);
    const selection = this.selectionOf(editor);
    const range =
      selection.end > selection.start
        ? selection
        : { start: 0, end: editor.text.length };
    const original = editor.text.slice(range.start, range.end);
    this.status = "";
    editor.preview = undefined;
    if (!original.trim()) this.status = "There is no text to work on.";
    else if (original.length > MAX_AI)
      this.status = "Select a shorter passage (up to 20,000 characters).";
    if (this.status) return this.render();
    const requestId = crypto.getRandomValues(new Uint32Array(2)).join("-");
    const revision = editor.revision;
    editor.requestId = requestId;
    this.render();
    const reply = await this.send<WritingData>({
      type: "ai:writing",
      action,
      text: original,
      editorId: editor.id,
      revision,
      requestId,
      ...(custom ? { custom } : {}),
    });
    if (editor.requestId !== requestId) return;
    editor.requestId = "";
    this.sync(editor);
    const answer =
      reply.ok && reply.data.meta ? describeAnswer(reply.data.meta) : "";
    if (!reply.ok) this.status = reply.error;
    else if (editor.revision !== revision)
      this.status =
        "The text changed while waiting. Run it again on the current text.";
    else if (action === "grammar") {
      const found = reply.data.suggestions ?? [];
      this.addAi(editor, found, range.start, range);
      const result = found.length
        ? `AI found ${found.length} suggestion${found.length === 1 ? "" : "s"}.`
        : "AI found nothing to change.";
      this.status = `${result} ${answer}`.trim();
    } else if (reply.data.text === original)
      this.status = `The model suggested no changes. ${answer}`.trim();
    else if (reply.data.text !== undefined)
      editor.preview = {
        range,
        original,
        text: reply.data.text,
        warnings: reply.data.warnings ?? [],
        answer,
      };
    this.render();
  }

  private async apply(
    editor: Editor,
    edits: ReturnType<typeof editsFor>,
  ): Promise<boolean> {
    const result = await editor.adapter.apply(edits);
    this.status = result === "applied" ? "" : applyMessages[result];
    this.sync(editor);
    this.analyzeSoon(editor, 0);
    this.render();
    return result === "applied";
  }

  private find(id: string) {
    const editor = this.current;
    const item = editor && this.visible(editor).find((s) => s.id === id);
    return editor && item ? { editor, item } : undefined;
  }

  private async copy(value: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      this.status = "Copied.";
    } catch {
      this.status = "Copying was blocked. Select the preview and copy it.";
    }
    this.render();
  }

  private command(command: Command): void {
    if (!this.current) this.focusElement(this.deepActiveElement());
    const editor = this.current;
    if (!editor || !this.overlay) return;
    this.overlay.show(true);
    if (command === "open-assistant") {
      this.actions.open();
      this.overlay.focus();
    } else if (command === "dismiss-suggestion") {
      const target = this.activeId || this.visible(editor)[0]?.id;
      if (target) this.actions.dismiss(target);
    } else {
      const selection = editor.adapter.getSelection();
      this.actions.open();
      if (command === "fix-grammar") void this.runAi("fix");
      else if (selection.end > selection.start) void this.runAi("rephrase");
      else {
        this.status = "Select the text to rephrase first.";
        this.render();
      }
    }
  }

  private actions: OverlayActions = {
    open: (id) => {
      this.activeId = id ?? this.activeId;
      this.overlay?.setOpen(true);
      this.render();
    },
    close: () => {
      this.overlay?.setOpen(false);
      this.current?.adapter.element.focus({ preventScroll: true });
      this.render();
    },
    accept: (id, replacement) => {
      const found = this.find(id);
      if (!found) return;
      const { editor, item } = found;
      this.activeId = "";
      void this.apply(editor, editsFor(item.start, item.original, replacement));
    },
    copy: (text) => void this.copy(text),
    fixAll: () => {
      const editor = this.current;
      if (!editor) return;
      const all = this.visible(editor).flatMap((item) => {
        const replacement = item.replacements[0]?.text;
        if (replacement === undefined) return [];
        const edits = editsFor(item.start, item.original, replacement);
        return edits.length ? [edits] : [];
      });
      const applicable = editor.adapter.canApplyEach(all);
      const safe = all.filter((_, index) => applicable[index]);
      if (!safe.length) return;
      void this.apply(editor, safe.flat()).then((applied) => {
        const skipped = all.length - safe.length;
        if (applied && skipped)
          this.status = `${skipped} suggestion${skipped === 1 ? "" : "s"} left to edit by hand.`;
        this.render();
      });
    },
    undo: () => {
      const editor = this.current;
      if (!editor) return;
      void editor.adapter.undo().then((result) => {
        this.status = result === "applied" ? "Undone." : applyMessages[result];
        this.sync(editor);
        this.analyzeSoon(editor, 0);
        this.render();
      });
    },
    dismiss: (id) => {
      const found = this.find(id);
      if (!found) return;
      found.editor.dismissed.add(dismissKey(found.item));
      this.activeId = "";
      this.render();
    },
    ignoreWord: (id) => this.remember(id, "ignoredWords"),
    addWord: (id) => this.remember(id, "personalDictionary"),
    disableRule: (id) => {
      const found = this.find(id);
      const ruleId = found?.item.ruleId;
      if (!found || !ruleId) return;
      found.editor.local = found.editor.local.filter(
        (s) => s.ruleId !== ruleId,
      );
      void this.send({ type: "rules:disable", ruleId });
      this.render();
    },
    show: (id) => {
      const found = this.find(id);
      if (!found) return;
      this.activeId = id;
      found.editor.adapter.select(found.item);
      this.render();
    },
    runAi: (action, custom) => void this.runAi(action, custom),
    cancel: () => {
      this.cancelRequests();
      this.status = "Cancelled.";
      this.render();
    },
    applyPreview: () => {
      const editor = this.current;
      const preview = editor?.preview;
      if (!editor || !preview) return;
      const edits = editsFor(
        preview.range.start,
        preview.original,
        preview.text,
      );
      editor.preview = undefined;
      void this.apply(editor, edits).then((applied) => {
        if (!applied) editor.preview = preview;
        this.render();
      });
    },
    copyPreview: () => {
      const preview = this.current?.preview;
      if (preview) void this.copy(preview.text);
    },
    discardPreview: () => {
      if (this.current) this.current.preview = undefined;
      this.render();
    },
    openSettings: () => void this.send({ type: "options:open" }),
    moveBadge: (position) => {
      if (!this.state) return;
      this.state.preferences.badgePosition = position;
      this.overlay?.setBadgePosition(position);
      this.render();
      void this.send({ type: "badge:move", position });
    },
  };

  private remember(
    id: string,
    list: "ignoredWords" | "personalDictionary",
  ): void {
    const found = this.find(id);
    if (!found) return;
    const word = found.item.original;
    found.editor.local = found.editor.local.filter((s) => s.original !== word);
    void this.send({ type: "words:add", list, word });
    this.render();
  }
}
