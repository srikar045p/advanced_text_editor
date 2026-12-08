/**
 * What saved (and pasted) HTML may contain. Rich text needs a small, known set of tags,
 * attributes and CSS properties; everything else is removed, so content shown by the host app
 * can't overlay its page, load tracking images, inherit its CSS classes or carry forms.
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
  'colspan', 'rowspan',                 // pasted tables
  'dir', 'style',
];

/** Image sources allowed in content: http(s) and raster data: images (no SVG, no scripts). */
export const SAFE_IMAGE_SRC = /^(https?:\/\/|data:image\/(png|jpe?g|gif|webp|avif);base64,)/i;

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
  'vertical-align': oneOf('baseline', 'sub', 'super'),
  'direction': oneOf('ltr', 'rtl'),
  // Indentation (the browser's indent command writes margins) and spacing from pasted content.
  'margin-top': spacing, 'margin-bottom': spacing,
  // "auto" only centres a horizontal line.
  'margin-right': (v, tag) => spacing(v) || tag === 'HR' && v.trim() === 'auto',
  'margin-left': (v, tag) => spacing(v) || tag === 'HR' && v.trim() === 'auto',
  'padding-top': spacing, 'padding-right': spacing, 'padding-bottom': spacing, 'padding-left': spacing,
  // Borders: removing them anywhere (indent writes "border: none"); styling them on <hr> only.
  'border-top-style': (v, tag) => v.trim() === 'none' || tag === 'HR' && oneOf('solid', 'dashed', 'dotted', 'double')(v),
  'border-top-width': (v, tag) => /^0(px)?$/.test(v.trim()) || tag === 'HR' && lengthIn(v, { px: 8, pt: 6, em: 0.5, '%': 0 }),
  'border-top-color': (v, tag) => tag === 'HR' && isColor(v),
  'border-right-style': (v) => v.trim() === 'none', 'border-bottom-style': (v) => v.trim() === 'none',
  'border-left-style': (v) => v.trim() === 'none',
  'border-right-width': (v) => /^0(px)?$/.test(v.trim()), 'border-bottom-width': (v) => /^0(px)?$/.test(v.trim()),
  'border-left-width': (v) => /^0(px)?$/.test(v.trim()),
  'width': (v, tag) => tag === 'HR' && /^(\d{1,3})%$/.test(v.trim()) && parseInt(v, 10) >= 10 && parseInt(v, 10) <= 100,
};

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
