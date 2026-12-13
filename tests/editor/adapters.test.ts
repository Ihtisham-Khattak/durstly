// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
  createEditorAdapter,
  editsFor,
  findEditingHost,
} from "../../apps/extension/editor/adapters";
import { profileFor } from "../../apps/extension/editor/sites";
import { buildTextMap } from "../../apps/extension/editor/text-map";

beforeEach(() => document.body.replaceChildren());

// jsdom has no editing commands, so these exercise the non-command path.
// Real command, undo and formatting behaviour is covered end to end.
const mount = (html: string): HTMLElement => {
  document.body.innerHTML = html;
  return document.body.firstElementChild as HTMLElement;
};

describe("generic editor adapters", () => {
  it("replaces in input and textarea with a native input event, and undoes", async () => {
    for (const element of [
      document.createElement("input"),
      document.createElement("textarea"),
    ]) {
      element.value = "teh word";
      document.body.append(element);
      let inputs = 0;
      element.addEventListener("input", () => inputs++);
      const adapter = createEditorAdapter(element)!;
      expect(await adapter.apply(editsFor(0, "teh", "the"))).toBe("applied");
      expect(element.value).toBe("the word");
      expect(inputs).toBe(1);
      expect(await adapter.undo()).toBe("applied");
      expect(element.value).toBe("teh word");
    }
  });
  it("refuses stale edits and newlines in single-line inputs", async () => {
    const input = mount('<input type="text">') as HTMLInputElement;
    input.value = "new text";
    const adapter = createEditorAdapter(input)!;
    expect(await adapter.apply(editsFor(0, "old", "x"))).toBe("stale");
    expect(await adapter.apply(editsFor(0, "new", "a\nb"))).toBe("unsafe");
    expect(input.value).toBe("new text");
  });
});

describe("rich text", () => {
  it("separates blocks and protects mentions", () => {
    const root = mount(
      '<div contenteditable="true"><p>Hi&nbsp;<span contenteditable="false">@sam</span></p><ul><li>one</li><li>two</li></ul>last<br>line</div>',
    );
    expect(buildTextMap(root, profileFor("x.test")).text).toBe(
      "Hi ￼\none\ntwo\nlast\nline",
    );
  });
  it("skips quoted mail and signatures on Gmail", () => {
    const root = mount(
      '<div contenteditable="true"><div>Mine</div><div class="gmail_signature">Sig</div><div class="gmail_quote">Theirs</div></div>',
    );
    expect(createEditorAdapter(root)!.getText()).toBe("Mine");
  });
  it("edits plain runs but not across formatting, links or blocks", async () => {
    const root = mount(
      '<div contenteditable="true"><p>a <b>bold</b> wrold</p><p>next</p></div>',
    );
    const adapter = createEditorAdapter(root)!;
    const text = adapter.getText();
    expect(adapter.canApply(editsFor(0, "a bold", "x"))).toBe(false);
    expect(
      adapter.canApply(editsFor(text.indexOf("wrold"), "wrold\nnext", "z")),
    ).toBe(false);
    expect(
      await adapter.apply(editsFor(text.indexOf("wrold"), "wrold", "world")),
    ).toBe("applied");
    expect(root.innerHTML).toBe("<p>a <b>bold</b> world</p><p>next</p>");
    expect(await adapter.apply(editsFor(2, "bold", "bald"))).toBe("applied");
    expect(root.querySelector("b")?.textContent).toBe("bald");
  });
  it("finds the outermost editing host, not islands marked non-editable", () => {
    mount(
      '<div contenteditable="true" id="outer"><p><span contenteditable="true" id="inner">x</span></p></div>',
    );
    const inner = document.getElementById("inner")!;
    expect(findEditingHost(inner.firstChild)?.id).toBe("outer");
    const off = mount('<div contenteditable="false">x</div>');
    expect(findEditingHost(off)).toBeNull();
  });
});

describe("fields that are left alone", () => {
  it.each([
    '<input type="password">',
    '<input type="email">',
    '<input type="search">',
    '<input type="text" name="otp_code">',
    '<input type="text" id="cardNumber">',
    '<input type="text" autocomplete="one-time-code">',
    '<input type="text" role="combobox">',
    "<textarea readonly></textarea>",
    "<textarea disabled></textarea>",
    '<div contenteditable="false">x</div>',
    '<div role="textbox">x</div>',
    '<div contenteditable="true" spellcheck="false">x</div>',
  ])("rejects %s", (html) => {
    expect(createEditorAdapter(mount(html))).toBeNull();
  });
  it("rejects a field whose wrapper names it sensitive", () => {
    mount('<div aria-label="Password"><input type="text"></div>');
    expect(createEditorAdapter(document.querySelector("input")!)).toBeNull();
  });
  it("leaves hidden content out of rich text", () => {
    const root = mount(
      '<div contenteditable="true">seen <span hidden>secret</span><span aria-hidden="true">also</span></div>',
    );
    expect(createEditorAdapter(root)!.getText()).toBe("seen \uFFFC\uFFFC");
  });
  it("rejects a field labelled as sensitive", () => {
    mount('<label for="f">Security code</label><input id="f" type="text">');
    expect(createEditorAdapter(document.querySelector("input")!)).toBeNull();
  });
  it.each(["author", "shipping_note", "opinion", "spinner-title"])(
    "does not mistake %s for a secret",
    (name) => {
      expect(
        createEditorAdapter(mount(`<input type="text" name="${name}">`)),
      ).not.toBeNull();
    },
  );
});
