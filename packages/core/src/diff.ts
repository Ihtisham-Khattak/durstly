export interface TextEdit {
  start: number;
  end: number;
  original: string;
  replacement: string;
}

const tokenPattern = /\s+|[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}]+)*|./gsu;
const MAX_CELLS = 1_500_000;

function single(before: string, after: string): TextEdit[] {
  let head = 0;
  while (head < before.length && before[head] === after[head]) head++;
  let tail = 0;
  while (
    tail < before.length - head &&
    tail < after.length - head &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  )
    tail++;
  if (head === before.length && before.length === after.length) return [];
  return [
    {
      start: head,
      end: before.length - tail,
      original: before.slice(head, before.length - tail),
      replacement: after.slice(head, after.length - tail),
    },
  ];
}

/**
 * Word-level diff. Small, separate edits let an editor keep the formatting
 * around words that did not change. Offsets refer to `before`.
 */
export function diffText(before: string, after: string): TextEdit[] {
  if (before === after) return [];
  const a = before.match(tokenPattern) ?? [];
  const b = after.match(tokenPattern) ?? [];
  if (a.length * b.length > MAX_CELLS) return single(before, after);
  const width = b.length + 1;
  const common = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      common[i * width + j] =
        a[i] === b[j]
          ? common[(i + 1) * width + j + 1]! + 1
          : Math.max(common[(i + 1) * width + j]!, common[i * width + j + 1]!);
  const edits: TextEdit[] = [];
  let i = 0;
  let j = 0;
  let offset = 0;
  let open: TextEdit | undefined;
  const change = () =>
    (open ??= { start: offset, end: offset, original: "", replacement: "" });
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      if (open) edits.push(open);
      open = undefined;
      offset += a[i]!.length;
      i++;
      j++;
    } else if (
      j >= b.length ||
      (i < a.length &&
        common[(i + 1) * width + j]! >= common[i * width + j + 1]!)
    ) {
      const edit = change();
      edit.original += a[i]!;
      offset += a[i]!.length;
      edit.end = offset;
      i++;
    } else {
      change().replacement += b[j]!;
      j++;
    }
  }
  if (open) edits.push(open);
  return edits;
}
