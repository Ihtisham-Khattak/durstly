import { readFileSync } from "node:fs";
import { buildSync } from "esbuild";

const quill = () => readFileSync("node_modules/quill/dist/quill.js", "utf8");
const quillCss = () =>
  readFileSync("node_modules/quill/dist/quill.snow.css", "utf8");

const bundle = (entry: string) =>
  buildSync({
    entryPoints: [`tests/e2e/editors/${entry}.ts`],
    bundle: true,
    write: false,
    format: "iife",
    define: { "process.env.NODE_ENV": '"production"' },
  }).outputFiles[0]!.text;

const page = (body: string, head = "") =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>fixture</title>
<style>body{font:16px system-ui;margin:24px;max-width:720px}textarea,[contenteditable]{width:100%}textarea{height:110px}[contenteditable]{border:1px solid #bbb;padding:8px;min-height:60px}</style>${head}</head><body>${body}</body></html>`;

/** Counts anything that would submit a message on the user's behalf. */
const sendGuard = `<script>window.sends=0;
addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.isComposing)window.sends++},true);
addEventListener("submit",e=>{e.preventDefault();window.sends++},true);
addEventListener("click",e=>{if(e.target.closest?.("[data-send]"))window.sends++},true);</script>`;

export const GENERIC = "https://fixtures.clearwrite.test";
export const SLACK = "https://app.slack.com";
export const GMAIL = "https://mail.google.com";
export const ORIGINS = [GENERIC, SLACK, GMAIL];

export const pages: Record<string, () => string> = {
  [`${GENERIC}/generic`]: () =>
    page(`${sendGuard}<form>
<label>Message<textarea id="area"></textarea></label>
<label>Title<input id="title" type="text"></label>
<div id="rich" contenteditable="true" aria-label="Rich text"><p>Hello <b>wrold</b> and <a href="https://example.com/">our site</a>.</p><p>Second line.</p></div>
<label>Password<input id="password" type="password" value="teh"></label>
<label>Card number<input id="card" type="text"></label>
<label>Locked<textarea id="locked" readonly>teh locked</textarea></label>
<div contenteditable="false" id="static">teh static</div>
<button data-send type="submit">Send</button></form>`),
  [`${GENERIC}/lexical`]: () =>
    page(
      `<div id="editor" contenteditable="true" aria-label="Lexical"></div><script>${bundle("lexical")}</script>`,
    ),
  [`${GENERIC}/prosemirror`]: () =>
    page(
      `<div id="editor"></div><script>${bundle("prosemirror")}</script>`,
      "<style>.ProseMirror{white-space:pre-wrap;border:1px solid #bbb;padding:8px}</style>",
    ),
  [`${GENERIC}/spa`]: () =>
    page(`<button id="open">Open composer</button><button id="close">Close</button><div id="app"></div>
<script>open_=0;document.getElementById("open").onclick=()=>{history.pushState({},"","/spa/"+(++open_));
const box=document.createElement("div");box.contentEditable="true";box.className="composer";box.innerHTML="<p>List:</p><ul><li>teh first 🎉</li><li>second item</li></ul>";
document.getElementById("app").replaceChildren(box);box.focus()};
document.getElementById("close").onclick=()=>document.getElementById("app").replaceChildren();</script>`),
  [`${SLACK}/client/fixture`]: () =>
    page(
      `${sendGuard}<h1>Channel composer</h1><div id="channel"></div>
<h2>Thread reply</h2><div id="thread"></div><button data-send>Send now</button>
<script>${quill()}</script><script>
const Embed = Quill.import("blots/embed");
class Mention extends Embed{static blotName="mention";static tagName="ts-mention";
static create(v){const n=super.create();n.textContent="@"+v;return n}
static value(n){return n.textContent.slice(1)}}
Quill.register(Mention);
window.composers={channel:new Quill("#channel"),thread:new Quill("#thread")};
composers.channel.setContents([{insert:"Hi "},{insert:{mention:"sam"}},{insert:" I has a "},{insert:"qustion",attributes:{bold:true}},{insert:" about teh release.\\n"}]);
composers.channel.history.clear();
</script>`,
      `<style>${quillCss()}</style>`,
    ),
  [`${GMAIL}/mail/fixture`]: () =>
    page(`${sendGuard}
<div role="dialog" aria-label="New message"><input aria-label="To recipients" role="combobox" type="text" value="teh">
<input name="subjectbox" type="text" aria-label="Subject" id="subject">
<div id="draft1" contenteditable="true" role="textbox" aria-label="Message Body"><div id="own">Please see teh report.</div><div><br></div><div class="gmail_signature">Regards, teh Teem</div><div class="gmail_quote"><div class="gmail_attr">On Monday someone wrote:</div><blockquote>Here is teh old mesage.</blockquote></div></div>
<div data-send role="button">Send</div></div>
<div role="dialog" aria-label="Reply"><div id="draft2" contenteditable="true" role="textbox" aria-label="Message Body">Thanks , I will definately look.</div></div>`),
};
