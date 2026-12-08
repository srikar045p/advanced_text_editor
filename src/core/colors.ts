/**
 * Colours: the default palettes, colour names, and removing a colour from part of the text.
 */
import { selectedTextNodes } from './fontSize.js';

export type ColorKind = 'text' | 'highlight';

export interface PaletteColor {
  /** #rrggbb */
  value: string;
  /** Accessible name, e.g. "Dark red 1". */
  name: string;
}

const HUES: [string, string][] = [
  ['Red berry', '#980000'], ['Red', '#ff0000'], ['Orange', '#ff9900'], ['Yellow', '#ffff00'], ['Green', '#00ff00'],
  ['Cyan', '#00ffff'], ['Cornflower blue', '#4a86e8'], ['Blue', '#0000ff'], ['Purple', '#9900ff'], ['Magenta', '#ff00ff'],
];
const GREYS: [string, string][] = [
  ['Black', '#000000'], ['Dark grey 4', '#434343'], ['Dark grey 3', '#666666'], ['Dark grey 2', '#999999'], ['Dark grey 1', '#b7b7b7'],
  ['Grey', '#cccccc'], ['Light grey 1', '#d9d9d9'], ['Light grey 2', '#efefef'], ['Light grey 3', '#f3f3f3'], ['White', '#ffffff'],
];

function mix(hex: string, toward: number, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = [n >> 16, (n >> 8) & 255, n & 255].map((c) => Math.round(c + (toward - c) * amount));
  return '#' + ch.map((c) => c.toString(16).padStart(2, '0')).join('');
}

const row = (label: (h: string) => string, f: (hex: string) => string): PaletteColor[] =>
  HUES.map(([name, hex]) => ({ name: label(name), value: f(hex) }));

/** Text colours: greys, the hues, then two lighter and two darker rows (10 × 6). */
export const DEFAULT_COLORS: PaletteColor[] = [
  ...GREYS.map(([name, value]) => ({ name, value })),
  ...row((n) => n, (h) => h),
  ...row((n) => `Light ${n.toLowerCase()} 2`, (h) => mix(h, 255, 0.6)),
  ...row((n) => `Light ${n.toLowerCase()} 1`, (h) => mix(h, 255, 0.35)),
  ...row((n) => `Dark ${n.toLowerCase()} 1`, (h) => mix(h, 0, 0.25)),
  ...row((n) => `Dark ${n.toLowerCase()} 2`, (h) => mix(h, 0, 0.5)),
];

/** Highlights: light tints that keep text readable, then the hues (10 × 4). */
export const DEFAULT_HIGHLIGHT_COLORS: PaletteColor[] = [
  ...row((n) => `Light ${n.toLowerCase()} 3`, (h) => mix(h, 255, 0.8)),
  ...row((n) => `Light ${n.toLowerCase()} 2`, (h) => mix(h, 255, 0.6)),
  ...row((n) => `Light ${n.toLowerCase()} 1`, (h) => mix(h, 255, 0.35)),
  ...row((n) => n, (h) => h),
];

/** "#abc", "#aabbcc", "rgb(…)", "red" → "#aabbcc"; null if it is not a colour. */
export function normalizeColor(value: string | null | undefined): string | null {
  if (!value) return null;
  const v = value.trim();
  if (/^#?[0-9a-f]{6}$/i.test(v)) return ('#' + v.replace('#', '')).toLowerCase();
  if (/^#?[0-9a-f]{3}$/i.test(v)) return ('#' + v.replace('#', '').split('').map((c) => c + c).join('')).toLowerCase();
  if (typeof document === 'undefined') return null;
  // Anything else the browser accepts as a colour (names, rgb()), resolved to rgb.
  const probe = document.createElement('span');
  probe.style.color = '';
  probe.style.color = v;
  if (!probe.style.color || /^(initial|inherit|unset|revert|currentcolor|transparent)$/i.test(v)) return null;
  const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/i.exec(probe.style.color);
  if (m) {
    if (m[4] !== undefined && parseFloat(m[4]) === 0) return null;
    return '#' + [m[1], m[2], m[3]].map((n) => (+n).toString(16).padStart(2, '0')).join('');
  }
  // A named colour: resolve through a computed style.
  document.body.appendChild(probe);
  const rgb = getComputedStyle(probe).color;
  probe.remove();
  const r = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(rgb);
  return r ? '#' + [r[1], r[2], r[3]].map((n) => (+n).toString(16).padStart(2, '0')).join('') : null;
}

const INLINE = /^(SPAN|FONT|B|STRONG|I|EM|U|S|STRIKE|DEL|INS|SUB|SUP|SMALL|MARK|CODE|A)$/;

function hasColor(el: Element, kind: ColorKind): boolean {
  const s = (el as HTMLElement).style;
  if (kind === 'text') return !!s?.color || (el.nodeName === 'FONT' && el.hasAttribute('color'));
  return !!s?.backgroundColor;
}

function clearColor(el: Element, kind: ColorKind) {
  const s = (el as HTMLElement).style;
  if (kind === 'text') {
    s?.removeProperty('color');
    if (el.nodeName === 'FONT') el.removeAttribute('color');
  } else {
    s?.removeProperty('background-color');
  }
  if (el.getAttribute('style') === '') el.removeAttribute('style');
}

/**
 * Removes the text colour or highlight from the selected text. Coloured elements that the
 * selection only partly covers are split at its edges, so text outside keeps its colour;
 * bold, italic, links and other styles stay. Returns a range over the same text afterwards,
 * or null if the selection held no text.
 */
export function removeColorInRange(root: HTMLElement, range: Range, kind: ColorKind): Range | null {
  const texts = selectedTextNodes(root, range, true);
  if (!texts.length) return null;
  const selected = new Set<Text>(texts);
  const textsIn = (el: Element) => {
    const out: Text[] = [];
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) if ((n as Text).length) out.push(n as Text);
    return out;
  };

  for (const t of texts) {
    for (let a = t.parentElement; a && a !== root && INLINE.test(a.nodeName); a = a.parentElement) {
      if (!hasColor(a, kind)) continue;
      const inside = textsIn(a);
      const first = inside.find((n) => selected.has(n));
      const last = [...inside].reverse().find((n) => selected.has(n));
      if (!first || !last) continue;
      // Split off the unselected text before and after into copies that keep the colour.
      const before = document.createRange();
      before.setStart(a, 0);
      before.setEnd(first, 0);
      if (before.toString()) {
        const copy = a.cloneNode(false) as Element;
        copy.appendChild(before.extractContents());
        a.before(copy);
      }
      const after = document.createRange();
      after.setStart(last, last.length);
      after.setEnd(a, a.childNodes.length);
      if (after.toString()) {
        const copy = a.cloneNode(false) as Element;
        copy.appendChild(after.extractContents());
        a.after(copy);
      }
      clearColor(a, kind);
    }
  }
  // Elements left with no attributes and no meaning of their own are unwrapped.
  root.querySelectorAll('span:not([style]), font').forEach((el) => {
    if (el.attributes.length === 0) el.replaceWith(...Array.from(el.childNodes));
  });
  // Copies left empty by the split (any inline element, links included: a link that the
  // selection cuts through leaves empty <a> copies at the cut).
  root.querySelectorAll('span, font, a, b, strong, i, em, u, s, strike, del, ins, sub, sup, small, mark, code').forEach((el) => {
    if (!el.textContent && !el.querySelector('br, img')) el.remove();
  });

  const out = document.createRange();
  out.setStart(texts[0], 0);
  out.setEnd(texts[texts.length - 1], texts[texts.length - 1].length);
  return out;
}

/** The text's own colour (not the theme's), or null when it has none / mixed. */
export function ownColorAt(root: HTMLElement, node: Node, kind: ColorKind): string | null {
  for (let el = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement; el && el !== root; el = el.parentElement) {
    if (!hasColor(el, kind)) continue;
    const s = (el as HTMLElement).style;
    if (kind === 'text') return normalizeColor(s.color || el.getAttribute('color'));
    return normalizeColor(s.backgroundColor);
  }
  return null;
}
