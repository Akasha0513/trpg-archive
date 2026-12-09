import sanitizeHtml from "sanitize-html";

const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    "a",
    "b",
    "blockquote",
    "br",
    "code",
    "del",
    "details",
    "div",
    "em",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "hr",
    "i",
    "img",
    "li",
    "mark",
    "ol",
    "p",
    "pre",
    "rp",
    "rt",
    "ruby",
    "s",
    "small",
    "span",
    "strong",
    "sub",
    "summary",
    "sup",
    "table",
    "tbody",
    "td",
    "th",
    "thead",
    "tr",
    "u",
    "ul",
  ],
  allowedAttributes: {
    a: ["href", "title", "target", "rel"],
    img: ["src", "alt", "title", "width", "height", "class", "style"],
    "*": ["class", "style", "title", "data-formula"],
  },
  allowedSchemes: ["http", "https", "data"],
  allowedSchemesByTag: {
    a: ["http", "https"],
    img: ["http", "https", "data"],
  },
  allowedStyles: {
    "*": {
      color: [/^#[0-9a-f]{3,8}$/i, /^rgb\(/i, /^rgba\(/i, /^[a-z]+$/i],
      "background-color": [/^#[0-9a-f]{3,8}$/i, /^rgb\(/i, /^rgba\(/i, /^transparent$/i],
      "font-weight": [/^(bold|normal|[1-9]00)$/i],
      "font-style": [/^(italic|normal)$/i],
      "text-decoration": [/^(underline|line-through|none)$/i],
      "text-align": [/^(left|center|right)$/i],
      "font-size": [/^\d+(\.\d+)?(px|em|rem|%)$/i],
      width: [/^\d+(\.\d+)?(px|%)$/i, /^auto$/i],
      "max-width": [/^\d+(\.\d+)?(px|%)$/i],
      display: [/^(block|inline|inline-block|flex|none)$/i],
    },
  },
  transformTags: {
    a: (tagName, attribs) => ({
      tagName,
      attribs: {
        ...attribs,
        target: "_blank",
        rel: "noopener noreferrer",
      },
    }),
  },
};

export function sanitizeLogHtml(dirty: string): string {
  const trimmed = dirty.trim();
  if (!trimmed) return "";
  // Fast path: pure text without any HTML tags (95%+ of TRPG dialogue lines)
  if (!trimmed.includes("<")) {
    return trimmed;
  }
  return sanitizeHtml(trimmed, SANITIZE_OPTIONS).trim();
}

export function htmlToPlainText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
