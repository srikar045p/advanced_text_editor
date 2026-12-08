/**
 * What saved (and pasted) HTML may contain. Rich text needs a small, known set of tags,
 * attributes and CSS properties; everything else is removed, so content shown by the host app
 * can't run scripts, overlay its page, inherit its CSS classes or carry forms. Images may load
 * from any http(s) address unless the editor's imageOrigins option limits them.
 */

export const ALLOWED_TAGS = [
  'p', 'br', 'div', 'span', 'font',
  'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'del', 'ins', 'sub', 'sup', 'small', 'mark', 'code',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'hr',
  'ul', 'ol', 'li', 'a', 'img',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'colgroup', 'col',
];

export const ALLOWED_ATTR = [
  'href', 'target', 'rel', 'title',     // links
  'src', 'alt', 'width', 'height',      // images
  'type', 'start', 'reversed',          // ordered lists
  'color', 'face', 'size',              // <font> from the browser's commands / older content
  'colspan', 'rowspan', 'scope',        // tables (spans are capped, see checkAttribute)
  'dir', 'style',
];

/**
 * Image sources allowed in content: http(s), paths on the same site (/uploads/…, for upload
 * callbacks) and raster data: images (no SVG, no scripts).
 */
export const SAFE_IMAGE_SRC = /^(https?:\/\/|\/(?![\/\\])|data:image\/(png|jpe?g|gif|webp|avif);base64,)/i;

const NO_FUNCTIONS = /(url|var|expression|attr|image|calc|env)\s*\(|[<>{}\\]|javascript:/i;
const LENGTH = /^(\d+(\.\d+)?)(px|pt|em|rem|%)?$/;

function lengthIn(value: string, max: { px: number; pt: number; em: number; '%': number }): boolean {
  const m = LENGTH.exec(value.trim());
  if (!m) return false;
  const n = parseFloat(m[1]);
  const unit = (m[3] || 'px') as 'px' | 'pt' | 'em' | 'rem' | '%';
  const limit = unit === 'rem' ? max.em : max[unit];
  return n >= 0 && n <= limit;
}

const CELL = /^(TD|TH)$/;
const TABLE_PART = /^(TABLE|TD|TH)$/;
const borderStyle = (v: string, tag: string) => v.trim() === 'none' || TABLE_PART.test(tag) && oneOf('solid', 'dashed', 'dotted', 'double')(v);
const borderWidth = (v: string, tag: string) => /^0(px)?$/.test(v.trim()) || TABLE_PART.test(tag) && lengthIn(v, { px: 4, pt: 3, em: 0.25, '%': 0 });
const borderColor = (v: string, tag: string) => TABLE_PART.test(tag) && isColor(v);
const isColor = (v: string) =>
  !NO_FUNCTIONS.test(v) && (typeof CSS === 'undefined' || !CSS.supports || CSS.supports('color', v));
const oneOf = (...words: string[]) => (v: string) => words.includes(v.trim().toLowerCase());
const spacing = (v: string) => lengthIn(v, { px: 400, pt: 300, em: 25, '%': 50 });

/** Allowed CSS longhand properties and how each value is checked. */
const STYLE_RULES: Record<string, (value: string, tag: string) => boolean> = {
  'color': isColor,
  'background-color': isColor,
  'font-size': (v) => oneOf('xx-small', 'x-small', 'small', 'medium', 'large', 'x-large', 'xx-large', 'xxx-large', 'smaller', 'larger')(v)
    || lengthIn(v, { px: 400, pt: 300, em: 20, '%': 1000 }),
  'font-family': (v) => !NO_FUNCTIONS.test(v) && /^[\w\s"',.-]+$/.test(v),
  'font-weight': (v) => oneOf('normal', 'bold', 'bolder', 'lighter')(v) || /^[1-9]00$/.test(v.trim()),
  'font-style': oneOf('normal', 'italic', 'oblique'),
  'text-decoration-line': (v) => v.trim().split(/\s+/).every((w) => ['none', 'underline', 'line-through', 'overline'].includes(w)),
  'text-decoration-style': oneOf('solid', 'double', 'dotted', 'dashed', 'wavy'),
  'text-decoration-color': isColor,
  'text-decoration-thickness': (v) => oneOf('auto', 'from-font')(v) || lengthIn(v, { px: 10, pt: 8, em: 1, '%': 0 }),
  'text-align': oneOf('left', 'right', 'center', 'justify', 'start', 'end'),
  'line-height': (v) => v.trim() === 'normal' || /^\d+(\.\d+)?$/.test(v.trim()) && parseFloat(v) <= 5
    || lengthIn(v, { px: 200, pt: 150, em: 5, '%': 500 }),
  'list-style-type': oneOf('disc', 'circle', 'square', 'decimal', 'lower-alpha', 'upper-alpha',
    'lower-latin', 'upper-latin', 'lower-roman', 'upper-roman', 'none'),
  'vertical-align': (v, tag) => oneOf('baseline', 'sub', 'super')(v) || CELL.test(tag) && oneOf('top', 'middle', 'bottom')(v),
  'direction': oneOf('ltr', 'rtl'),
  // Indentation (the browser's indent command writes margins) and spacing from pasted content.
  'margin-top': spacing, 'margin-bottom': spacing,
  // "auto" only centres a horizontal line or an image.
  'margin-right': (v, tag) => spacing(v) || (tag === 'HR' || tag === 'IMG') && v.trim() === 'auto',
  'margin-left': (v, tag) => spacing(v) || (tag === 'HR' || tag === 'IMG') && v.trim() === 'auto',
  // Image alignment (1.5.0): floated left / right, or centred on its own line.
  'float': (v, tag) => tag === 'IMG' && oneOf('left', 'right', 'none')(v),
  'display': (v, tag) => tag === 'IMG' && oneOf('block', 'inline')(v),
  'padding-top': spacing, 'padding-right': spacing, 'padding-bottom': spacing, 'padding-left': spacing,
  // Borders: removing them anywhere (indent writes "border: none"); styling them on <hr> (top)
  // and on tables and their cells (all sides, thin lines only).
  'border-top-style': (v, tag) => v.trim() === 'none' || (tag === 'HR' || TABLE_PART.test(tag)) && oneOf('solid', 'dashed', 'dotted', 'double')(v),
  'border-top-width': (v, tag) => /^0(px)?$/.test(v.trim()) || tag === 'HR' && lengthIn(v, { px: 8, pt: 6, em: 0.5, '%': 0 })
    || TABLE_PART.test(tag) && lengthIn(v, { px: 4, pt: 3, em: 0.25, '%': 0 }),
  'border-top-color': (v, tag) => (tag === 'HR' || TABLE_PART.test(tag)) && isColor(v),
  'border-right-style': borderStyle, 'border-bottom-style': borderStyle, 'border-left-style': borderStyle,
  'border-right-width': borderWidth, 'border-bottom-width': borderWidth, 'border-left-width': borderWidth,
  'border-right-color': borderColor, 'border-bottom-color': borderColor, 'border-left-color': borderColor,
  'border-collapse': (v, tag) => tag === 'TABLE' && oneOf('collapse', 'separate')(v),
  // Widths in %: horizontal lines, tables, columns and cells (column resizing); images (1.5.0).
  'width': (v, tag) => {
    const m = /^(\d{1,3}(\.\d+)?)%$/.exec(v.trim());
    if (!m) return false;
    const n = parseFloat(m[1]);
    if (tag === 'HR' || tag === 'TABLE') return n >= 10 && n <= 100;
    return /^(COL|TD|TH|IMG)$/.test(tag) && n > 0 && n <= 100;
  },
  // Row height (row resizing), in px.
  'height': (v, tag) => /^(TR|TD|TH)$/.test(tag) && lengthIn(v, { px: 2000, pt: 1500, em: 0, '%': 0 }),
};

/** Biggest colspan / rowspan kept: a huge span would make a table that freezes the page. */
export const MAX_SPAN = 100;

/** Attribute values that need more than "allowed or not". False removes the attribute. */
export function checkAttribute(name: string, value: string, tag: string): boolean {
  if (name === 'colspan' || name === 'rowspan') return /^\d{1,3}$/.test(value.trim()) && +value >= 1 && +value <= MAX_SPAN;
  if (name === 'scope') return /^(TH|TD)$/.test(tag) && /^(row|col|rowgroup|colgroup)$/.test(value.trim());
  return true;
}

let parser: HTMLElement | null = null;

/**
 * Keeps only allowed CSS properties with valid values. Shorthands ("margin", "background")
 * are expanded by the browser's own CSS parser first, so e.g. the background-color of
 * "background: url(…) red" survives and the image doesn't. Returns '' when nothing is left.
 */
const TRANSPARENT = /^(transparent|rgba\(\s*\d+,\s*\d+,\s*\d+,\s*0(\.0+)?\s*\))$/i;
const CSS_WIDE = /^(initial|inherit|unset|revert|revert-layer)$/i;

export function cleanStyle(style: string, tagName: string): string {
  if (!style || typeof document === 'undefined') return '';
  parser = parser || document.createElement('div');
  parser.removeAttribute('style');
  parser.style.cssText = style;
  const out = document.createElement('div');
  for (let i = 0; i < parser.style.length; i++) {
    const prop = parser.style.item(i);
    const value = parser.style.getPropertyValue(prop);
    const rule = STYLE_RULES[prop];
    // CSS-wide keywords (initial, inherit, …) carry no formatting of their own and would make
    // the content depend on the host page's CSS; e.g. `background: url(…)` expands to
    // `background-color: initial`, which WebKit then writes back as `background-color: ;`.
    if (CSS_WIDE.test(value.trim())) continue;
    // A transparent background (what Firefox and WebKit make of `background: url(…)`) has no effect.
    if (prop === 'background-color' && TRANSPARENT.test(value.trim())) continue;
    if (rule && value && rule(value, tagName.toUpperCase())) out.style.setProperty(prop, value);
  }
  // Re-serialized by the browser: shorthands come back where all parts are present.
  return out.style.cssText;
}
