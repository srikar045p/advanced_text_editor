/**
 * Font size in px, applied by the editor itself (not execCommand('fontSize'), which only
 * knows the 7 legacy <font size> steps).
 *
 * The selection is split at its edges, the largest fully selected inline pieces are wrapped
 * in <span style="font-size: Npx"> (so <b>, <i>, colours and links inside are kept, and a
 * fully selected <sub> stays relatively smaller), sizes nested inside are reset, and spans
 * that end up redundant are merged or removed.
 */

/** Sizes the editor accepts, in px. */
export const FONT_SIZE_MIN = 8;
export const FONT_SIZE_MAX = 96;
/** The size list shown by the toolbars unless `fontSizes` is given. */
export const DEFAULT_FONT_SIZES: readonly number[] = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 72];

/**
 * A number, or a string like "15" / "15px" / "10.5", within 8–96 px. Returns the size
 * rounded to one decimal, or null when it is not a valid size.
 */
export function parseFontSize(value: number | string | null | undefined): number | null {
  let n: number;
  if (typeof value === 'number') n = value;
  else if (typeof value === 'string' && /^\s*\d+(\.\d+)?\s*(px)?\s*$/i.test(value)) n = parseFloat(value);
  else return null;
  if (!Number.isFinite(n) || n < FONT_SIZE_MIN || n > FONT_SIZE_MAX) return null;
  return Math.round(n * 10) / 10;
}

/** "15", "10.5": how a size is shown in the toolbar field. */
export function formatFontSize(px: number): string {
  return String(Math.round(px * 10) / 10);
}

const INLINE = new Set(['SPAN', 'FONT', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'DEL', 'INS', 'SUB', 'SUP', 'SMALL', 'MARK', 'CODE', 'A']);
/** Whitespace directly in these is layout between blocks, not text. */
const STRUCTURAL = new Set(['OL', 'UL', 'TABLE', 'TBODY', 'THEAD', 'TFOOT', 'TR', 'BLOCKQUOTE']);

function textNodesIn(root: Node): Text[] {
  if (root.nodeType === Node.TEXT_NODE) return [root as Text]; // a walker never returns its own root
  const out: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) out.push(n as Text);
  return out;
}

function isLayoutWhitespace(t: Text, root: Node): boolean {
  if (/\S/.test(t.data)) return false;
  const p = t.parentNode;
  return !p || p === root || STRUCTURAL.has(p.nodeName);
}

/**
 * Text nodes with at least one selected character. With `split`, text nodes cut by the
 * selection edges are split first, so every returned node is selected as a whole.
 */
export function selectedTextNodes(root: HTMLElement, range: Range, split: boolean): Text[] {
  let sc = range.startContainer, so = range.startOffset, ec = range.endContainer, eo = range.endOffset;
  if (split) {
    if (ec.nodeType === Node.TEXT_NODE && eo > 0 && eo < (ec as Text).length) (ec as Text).splitText(eo);
    if (sc.nodeType === Node.TEXT_NODE && so > 0 && so < (sc as Text).length) {
      const tail = (sc as Text).splitText(so);
      if (ec === sc) { ec = tail; eo -= so; }
      sc = tail; so = 0;
    }
  }
  const r = document.createRange();
  r.setStart(sc, so); r.setEnd(ec, eo);
  return textNodesIn(r.commonAncestorContainer).filter((t) => {
    if (!t.length || !r.intersectsNode(t) || isLayoutWhitespace(t, root)) return false;
    if (t === sc && so >= t.length) return false; // starts after this node's last character
    if (t === ec && eo === 0) return false;      // ends before this node's first character
    return true;
  });
}

/** Removes sizes inside el (span font-size, <font size>) and unwraps what is left empty. */
function resetSizesInside(el: Element) {
  el.querySelectorAll<HTMLElement>('span[style], font[size]').forEach((inner) => {
    if (inner.nodeName === 'SPAN') inner.style.removeProperty('font-size');
    else inner.removeAttribute('size');
    if (inner.getAttribute('style') === '') inner.removeAttribute('style');
    if (inner.attributes.length === 0) inner.replaceWith(...Array.from(inner.childNodes));
  });
}

function nextMeaningful(n: Node): Node | null {
  let s = n.nextSibling;
  while (s && s.nodeType === Node.TEXT_NODE && !(s as Text).length) s = s.nextSibling;
  return s;
}

function sameSpan(a: Node | null, b: Element): a is HTMLElement {
  if (!a || a.nodeName !== 'SPAN') return false;
  const el = a as HTMLElement;
  if (el.attributes.length !== b.attributes.length) return false;
  return Array.from(b.attributes).every((attr) => el.getAttribute(attr.name) === attr.value);
}

/**
 * Sets the font size of the selected text. Returns a range over the same text afterwards
 * (for the caret / selection), or null if the selection held no text.
 */
export function applyFontSize(root: HTMLElement, range: Range, px: number): Range | null {
  const texts = selectedTextNodes(root, range, true);
  if (!texts.length) return null;
  const selected = new Set<Text>(texts);
  const covered = (el: Element) => textNodesIn(el).every((t) => !t.length || selected.has(t) || isLayoutWhitespace(t, root));

  // Largest inline ancestor whose text is all selected (stops at blocks and the editor).
  const tops: Node[] = [];
  for (const t of texts) {
    let top: Node = t;
    for (let p = t.parentElement; p && p !== root && INLINE.has(p.nodeName) && covered(p); p = p.parentElement) top = p;
    if (!tops.includes(top)) tops.push(top);
  }
  // Neighbouring pieces share one span.
  const groups: Node[][] = [];
  for (const top of tops) {
    const last = groups[groups.length - 1];
    if (last && nextMeaningful(last[last.length - 1]) === top) last.push(top);
    else groups.push([top]);
  }

  const value = formatFontSize(px) + 'px';
  const spans: HTMLElement[] = [];
  for (const group of groups) {
    let span: HTMLElement;
    const only = group[0] as HTMLElement;
    if (group.length === 1 && only.nodeName === 'SPAN' && only.attributes.length === 1 && only.hasAttribute('style')) {
      span = only; // an existing styled span: just change its size
    } else {
      span = document.createElement('span');
      group[0].parentNode!.insertBefore(span, group[0]);
      group.forEach((n) => span.appendChild(n));
    }
    resetSizesInside(span);
    span.style.setProperty('font-size', value);
    spans.push(span);
  }

  for (const span of spans) {
    if (!span.isConnected) continue;
    // Same size as the text around it already has: the span adds nothing.
    const outer = span.parentElement?.closest<HTMLElement>('span[style*="font-size"]');
    if (outer && root.contains(outer) && outer.style.fontSize === span.style.fontSize && span.style.length === 1) {
      span.replaceWith(...Array.from(span.childNodes));
      continue;
    }
    // Merge identical neighbours (e.g. sizing text right next to text that already has it).
    for (let next = nextMeaningful(span); sameSpan(next, span); next = nextMeaningful(span)) {
      while (next.firstChild) span.appendChild(next.firstChild);
      next.remove();
    }
    const prev = span.previousSibling;
    if (sameSpan(prev, span)) {
      while (span.firstChild) prev.appendChild(span.firstChild);
      span.remove();
    }
  }

  const out = document.createRange();
  out.setStart(texts[0], 0);
  out.setEnd(texts[texts.length - 1], texts[texts.length - 1].length);
  return out;
}

/** The size (px) of the selected text, or null when it is mixed. */
export function fontSizeOf(root: HTMLElement, range: Range): number | null {
  const sizeAt = (n: Node) => {
    const el = n.nodeType === Node.ELEMENT_NODE ? (n as Element) : n.parentElement;
    return el ? Math.round(parseFloat(getComputedStyle(el).fontSize) * 10) / 10 : NaN;
  };
  if (range.collapsed) {
    const s = sizeAt(range.startContainer);
    return Number.isFinite(s) ? s : null;
  }
  const sizes = new Set(selectedTextNodes(root, range, false).map(sizeAt));
  if (sizes.size !== 1) return null;
  const s = [...sizes][0];
  return Number.isFinite(s) ? s : null;
}
