import type { TextRange } from "./types";

const copied = [
  "boxSizing",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "borderTopWidth",
  "borderRightWidth",
  "borderBottomWidth",
  "borderLeftWidth",
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "fontVariant",
  "letterSpacing",
  "wordSpacing",
  "lineHeight",
  "textTransform",
  "textIndent",
  "textAlign",
  "direction",
  "tabSize",
] as const;

/**
 * Inputs expose no ranges, so lay the same text out in a hidden copy of the
 * field and measure that.
 */
export function fieldRects(
  field: HTMLInputElement | HTMLTextAreaElement,
  ranges: readonly TextRange[],
  scratch: Node,
): DOMRect[][] {
  const box = field.getBoundingClientRect();
  const style = getComputedStyle(field);
  const mirror = field.ownerDocument.createElement("div");
  for (const property of copied) mirror.style[property] = style[property];
  const single = field instanceof HTMLInputElement;
  Object.assign(mirror.style, {
    position: "fixed",
    visibility: "hidden",
    borderStyle: "solid",
    overflow: "hidden",
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${field.offsetWidth}px`,
    height: `${field.offsetHeight}px`,
    whiteSpace: single ? "pre" : "pre-wrap",
    overflowWrap: single ? "normal" : "break-word",
  });
  // Single-line inputs centre their text vertically.
  if (single)
    mirror.style.lineHeight = `${field.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)}px`;
  // Leave room for the field's own scrollbar.
  else
    mirror.style.paddingRight = `${parseFloat(style.paddingRight) + Math.max(0, field.offsetWidth - field.clientWidth - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth))}px`;
  const text = field.ownerDocument.createTextNode(`${field.value}​`);
  mirror.append(text);
  scratch.appendChild(mirror);
  mirror.scrollTop = field.scrollTop;
  mirror.scrollLeft = field.scrollLeft;
  const measure = field.ownerDocument.createRange();
  const rects = ranges.map((range) => {
    measure.setStart(text, Math.min(range.start, field.value.length));
    measure.setEnd(text, Math.min(range.end, field.value.length));
    return measure.getClientRects ? Array.from(measure.getClientRects()) : [];
  });
  mirror.remove();
  return rects;
}
