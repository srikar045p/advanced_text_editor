/**
 * Line height per block: style="line-height: 1.5" on the innermost paragraph, heading,
 * list item or code block the selection touches. Inside a quote its paragraphs get it,
 * not the quote (a quote with text directly inside gets it itself).
 */
import { selectedTextNodes } from './fontSize.js';

/** The list shown by the toolbars unless `lineHeights` is given ("Default" comes first). */
export const DEFAULT_LINE_HEIGHTS: readonly number[] = [1, 1.15, 1.5, 2, 2.5, 3];

/** Unitless line heights the editor writes (the content allow-list keeps up to 5). */
export function parseLineHeight(value: number | string | null | undefined): number | null {
  let n: number;
  if (typeof value === 'number') n = value;
  else if (typeof value === 'string' && /^\s*\d+(\.\d+)?\s*$/.test(value)) n = parseFloat(value);
  else return null;
  if (!Number.isFinite(n) || n < 0.5 || n > 5) return null;
  return Math.round(n * 100) / 100;
}

const BLOCKS = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'PRE', 'DIV', 'BLOCKQUOTE', 'TD', 'TH']);

function blockOf(node: Node, root: HTMLElement): HTMLElement | null {
  for (let n: Node | null = node.nodeType === Node.ELEMENT_NODE ? node : node.parentNode; n && n !== root; n = n.parentNode) {
    if (BLOCKS.has(n.nodeName)) return n as HTMLElement;
  }
  return null;
}

/** Innermost blocks the range touches, in document order (empty lines included). */
export function blocksForLineHeight(root: HTMLElement, range: Range): HTMLElement[] {
  const out: HTMLElement[] = [];
  const add = (b: HTMLElement | null) => { if (b && !out.includes(b)) out.push(b); };
  if (range.collapsed) {
    add(blockOf(range.startContainer, root));
    return out;
  }
  for (const t of selectedTextNodes(root, range, false)) add(blockOf(t, root));
  // Empty lines (<p><br></p>) in the selection have no text but are part of it.
  root.querySelectorAll<HTMLElement>('p, h1, h2, h3, h4, h5, h6, li, pre').forEach((b) => {
    if (!(b.textContent || '').trim() && !b.querySelector('p, li, ol, ul, pre, blockquote, h1, h2, h3, h4, h5, h6') && range.intersectsNode(b)) add(b);
  });
  const order = (a: Node, b: Node) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
  return out.sort(order);
}

/** Sets (or with null removes) the line height. Returns true if anything changed. */
export function applyLineHeight(blocks: HTMLElement[], value: number | null): boolean {
  let changed = false;
  for (const b of blocks) {
    const before = b.getAttribute('style');
    if (value === null) b.style.removeProperty('line-height');
    else b.style.setProperty('line-height', String(value));
    if (b.getAttribute('style') === '') b.removeAttribute('style');
    if (b.getAttribute('style') !== before) changed = true;
  }
  return changed;
}

/** The blocks' own value: "1.5"; "" when none has one (Default); null when they differ. */
export function lineHeightOf(blocks: HTMLElement[]): string | null {
  const values = new Set(blocks.map((b) => b.style.lineHeight || ''));
  if (values.size > 1) return null;
  return values.size ? [...values][0] : '';
}
