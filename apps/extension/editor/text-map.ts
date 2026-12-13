import type { SiteProfile } from "./sites";
import type { TextRange } from "./types";

export interface Segment {
  node: Node;
  start: number;
  end: number;
  kind: "text" | "opaque" | "break";
}
/** A plain-text view of rich content that remembers where each part lives. */
export interface TextMap {
  text: string;
  segments: Segment[];
}
export const OPAQUE = "￼";

const BLOCK = new Set(
  "ADDRESS ARTICLE ASIDE BLOCKQUOTE DD DIV DL DT FIGURE FOOTER H1 H2 H3 H4 H5 H6 HEADER HR LI MAIN NAV OL P SECTION TABLE TD TH TR UL".split(
    " ",
  ),
);

export function buildTextMap(root: Node, profile: SiteProfile): TextMap {
  let text = "";
  let pendingBreak = false;
  const segments: Segment[] = [];
  const push = (node: Node, value: string, kind: Segment["kind"]) => {
    // Block boundaries become newlines only between two pieces of content.
    if (pendingBreak && text && !text.endsWith("\n")) text += "\n";
    pendingBreak = false;
    segments.push({
      node,
      start: text.length,
      end: text.length + value.length,
      kind,
    });
    text += value;
  };
  const visit = (node: Node): void => {
    if (node instanceof Text) {
      // Indentation in page source between blocks is not writing.
      if (/^\s*\n\s*$/.test(node.data)) return;
      if (node.data) push(node, node.data.replace(/ /g, " "), "text");
      return;
    }
    if (!(node instanceof Element)) return;
    if (node !== root) {
      if (node.matches(profile.excluded)) {
        pendingBreak = true;
        return;
      }
      if (node.matches(profile.opaque)) {
        push(node, OPAQUE, "opaque");
        return;
      }
      if (node.tagName === "BR") {
        // A trailing <br> only keeps an empty block open.
        if (node.nextSibling) push(node, "\n", "break");
        return;
      }
    }
    const block = node !== root && BLOCK.has(node.tagName);
    if (block) pendingBreak = true;
    node.childNodes.forEach(visit);
    if (block) pendingBreak = true;
  };
  visit(root);
  return { text, segments };
}

/** Text offset of a DOM position. */
export function offsetOf(map: TextMap, node: Node, offset: number): number {
  const exact = map.segments.find((part) => part.node === node);
  if (exact?.kind === "text") return exact.start + offset;
  const point = node.ownerDocument!.createRange();
  point.setStart(node, offset);
  for (const part of map.segments) {
    if (part.node === node || part.node.contains(node)) return part.start;
    if (point.comparePoint(part.node, 0) >= 0) return part.start;
  }
  return map.text.length;
}

export function domRange(map: TextMap, range: TextRange): Range | null {
  const { segments } = map;
  const collapsed = range.start === range.end;
  const last = segments.at(-1);
  if (!last) return null;
  const first = collapsed
    ? segments.find((s) => s.start <= range.start && range.start <= s.end)
    : (segments.find((s) => s.start <= range.start && range.start < s.end) ??
      segments.find((s) => s.start >= range.start) ??
      last);
  const final = collapsed
    ? first
    : (segments.find((s) => s.start < range.end && range.end <= s.end) ??
      [...segments].reverse().find((s) => s.end <= range.end) ??
      last);
  if (!first || !final) return null;
  const result = first.node.ownerDocument!.createRange();
  const within = (part: Segment, at: number) =>
    Math.max(0, Math.min(at - part.start, part.end - part.start));
  if (first.kind === "text")
    result.setStart(first.node, within(first, range.start));
  else result.setStartBefore(first.node);
  if (final.kind === "text")
    result.setEnd(final.node, within(final, range.end));
  else result.setEndAfter(final.node);
  return result;
}

/**
 * True when a range lies in adjacent text nodes of one parent, so replacing it
 * cannot remove or merge formatting, mentions, links or line breaks.
 */
export function isPlainRun(map: TextMap, range: TextRange): boolean {
  if (range.start === range.end)
    return map.segments.some(
      (s) =>
        s.kind === "text" && s.start <= range.start && range.start <= s.end,
    );
  const parts = map.segments.filter(
    (s) => s.start < range.end && s.end > range.start,
  );
  let position = range.start;
  for (const [index, part] of parts.entries()) {
    if (part.kind !== "text" || part.start > position) return false;
    if (index && parts[index - 1]!.node.nextSibling !== part.node) return false;
    position = part.end;
  }
  return position >= range.end;
}
