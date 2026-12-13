/**
 * What differs between sites. Everything else uses the generic adapter; these
 * selectors come from publicly visible markup and need checking on the live
 * sites (see docs/development/COMPATIBILITY.md).
 */
export interface SiteProfile {
  id: "generic" | "gmail" | "slack";
  /** Blocks that are never checked, sent to AI, or edited. */
  excluded: string;
  /** Inline tokens kept as one placeholder character and never edited. */
  opaque: string;
}

const excluded = [
  "blockquote[type=cite]",
  ".gmail_quote",
  ".gmail_quote_container",
  ".gmail_signature",
  "[data-smartmail=gmail_signature]",
  "[data-signature]",
  "pre",
  "style",
  "script",
];
const opaque = [
  "[contenteditable=false]",
  "img",
  "svg",
  "video",
  "code",
  "kbd",
  "samp",
  "input",
  "select",
  "button",
  // Hidden content is never read into what may be sent.
  "[hidden]",
  "[aria-hidden=true]",
];

const generic: SiteProfile = {
  id: "generic",
  excluded: excluded.join(","),
  opaque: opaque.join(","),
};

const gmail: SiteProfile = {
  id: "gmail",
  excluded: [...excluded, ".gmail_extra", ".gmail_attr"].join(","),
  opaque: generic.opaque,
};

const slack: SiteProfile = {
  id: "slack",
  // Slack composers are Quill editors; quotes and code blocks are left alone.
  excluded: [
    ...excluded,
    "blockquote",
    ".ql-syntax",
    ".ql-code-block-container",
  ].join(","),
  opaque: [
    ...opaque,
    "ts-mention",
    "[data-stringify-type=mention]",
    "[data-stringify-type=channel]",
    "[data-stringify-type=emoji]",
    ".ql-mention",
    ".ql-emoji",
  ].join(","),
};

export function profileFor(hostname: string): SiteProfile {
  if (hostname === "mail.google.com") return gmail;
  if (hostname === "app.slack.com") return slack;
  return generic;
}
