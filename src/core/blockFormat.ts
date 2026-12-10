/**
 * Alignment and block format (paragraph, headings, code block, quote) done by the editor
 * itself instead of document.execCommand, which differs between browsers and has bugs
 * (Chrome: a code block turned into a paragraph became `<pre><p>…</p>…</pre>`; a paragraph
 * could not be taken out of a quote; a quote got bare text instead of paragraphs).
 */
import { blocksForLineHeight } from './lineHeight.js';

export type Alignment = 'left' | 'center' | 'right' | 'justify';

export const BLOCK_FORMATS = ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'pre', 'blockquote'] as const;
export type BlockFormat = (typeof BLOCK_FORMATS)[number];

/** "h2", "<H2>", "Heading" variants → "h2"; null if not a block format. */
export function parseBlockFormat(value: string | undefined | null): BlockFormat | null {
  const v = (value || '').trim().replace(/^<|>$/g, '').toLowerCase();
  return (BLOCK_FORMATS as readonly string[]).includes(v) ? (v as BlockFormat) : null;
}

/** Sets text-align on the innermost blocks (paragraphs, headings, list items, cells…) in the range. */
export function alignBlocks(root: HTMLElement, range: Range, align: Alignment): boolean {
  const blocks = blocksForLineHeight(root, range);
  for (const b of blocks) b.style.setProperty('text-align', align);
  return blocks.length > 0;
}

/** Alignment of the block at the caret, as displayed. */
export function alignmentOf(root: HTMLElement, range: Range): Alignment {
  const b = blocksForLineHeight(root, range)[0];
  const a = b ? getComputedStyle(b).textAlign : 'left';
  if (a === 'center' || a === '-webkit-center') return 'center';
  if (a === 'right' || a === 'end' || a === '-webkit-right') return 'right';
  if (a === 'justify') return 'justify';
  return 'left';
}

/** The block format at the caret: 'p', 'h2', 'pre', 'blockquote'…, or null. */
export function blockFormatOf(root: HTMLElement, node: Node): BlockFormat | null {
  for (let n: Node | null = node; n && n !== root; n = n.parentNode) {
    const tag = n.nodeName.toLowerCase();
    if (/^(p|h[1-6]|pre)$/.test(tag)) {
      // A paragraph inside a quote reports the quote (the toolbar shows "Blockquote").
      return tag === 'p' && n.parentNode?.nodeName === 'BLOCKQUOTE' ? 'blockquote' : (tag as BlockFormat);
    }
    if (tag === 'blockquote') return 'blockquote';
    if (tag === 'li' || tag === 'td' || tag === 'th') return null;
  }
  return null;
}

const TEXT_BLOCK = /^(P|H[1-6]|PRE|DIV)$/;

function rename(el: HTMLElement, tag: string, map: Map<Node, Node>): HTMLElement {
  if (el.nodeName.toLowerCase() === tag) return el;
  const n = document.createElement(tag);
  Array.from(el.attributes).forEach((a) => n.setAttribute(a.name, a.value));
  while (el.firstChild) n.appendChild(el.firstChild);
  el.replaceWith(n);
  map.set(el, n);
  return n;
}

/** A code block → one block per line (lines split at <br> and "\n"). */
function splitLines(pre: HTMLElement, tag: string, map: Map<Node, Node>): HTMLElement[] {
  const lines: HTMLElement[] = [];
  const make = () => {
    const el = document.createElement(tag);
    Array.from(pre.attributes).forEach((a) => el.setAttribute(a.name, a.value));
    lines.push(el);
    return el;
  };
  let line = make();
  for (const child of Array.from(pre.childNodes)) {
    if (child.nodeName === 'BR') { line = make(); continue; }
    if (child.nodeType === Node.TEXT_NODE && (child as Text).data.includes('\n')) {
      const parts = (child as Text).data.split('\n');
      // Keep the original text node for the first part (the caret may be in it).
      (child as Text).data = parts[0];
      line.appendChild(child);
      for (const part of parts.slice(1)) { line = make(); if (part) line.appendChild(document.createTextNode(part)); }
      continue;
    }
    line.appendChild(child);
  }
  // A trailing empty line (from a final line break) is not a line of its own.
  if (lines.length > 1 && !lines[lines.length - 1].textContent) lines.pop();
  lines.forEach((l) => { if (!l.textContent && !l.querySelector('br, img')) l.appendChild(document.createElement('br')); });
  pre.replaceWith(...lines);
  map.set(pre, lines[0]);
  return lines;
}

/**
 * Changes the block format of the blocks the range touches. Returns false when nothing
 * applies (e.g. headings inside list items, which stay list items). `map` records replaced
 * elements (old → new) so the caller can restore the selection.
 */
export function formatBlocks(root: HTMLElement, range: Range, format: BlockFormat, map: Map<Node, Node>): boolean {
  const blocks = blocksForLineHeight(root, range);
  if (!blocks.length || blocks.some((b) => b.nodeName === 'LI')) return false;

  if (format === 'blockquote') {
    // Wrap the selected blocks (as they are: paragraphs stay paragraphs) in one quote.
    const targets = blocks.map((b) => (b.nodeName === 'TD' || b.nodeName === 'TH' ? b : b));
    if (targets.every((b) => b.closest('blockquote'))) return false;
    const first = targets[0];
    const parent = first.parentNode!;
    if (targets.some((b) => b.parentNode !== parent) || /^(TD|TH)$/.test(first.nodeName)) {
      // Blocks in different places: quote each one on its own.
      targets.forEach((b) => { if (!b.closest('blockquote')) { const q = document.createElement('blockquote'); b.before(q); q.appendChild(b); } });
      return true;
    }
    const quote = document.createElement('blockquote');
    first.before(quote);
    const last = targets[targets.length - 1];
    for (let n: Node | null = first; n;) {
      const next: Node | null = n === last ? null : n.nextSibling;
      quote.appendChild(n);
      n = next;
    }
    return true;
  }

  let changed = false;
  // Several blocks into one code block (lines joined with <br>), as browsers do.
  if (format === 'pre' && blocks.length > 1 && blocks.every((b) => TEXT_BLOCK.test(b.nodeName) && b.parentNode === blocks[0].parentNode)) {
    const pre = document.createElement('pre');
    blocks[0].before(pre);
    blocks.forEach((b, i) => {
      if (i) pre.appendChild(document.createElement('br'));
      while (b.firstChild) { if (b.firstChild.nodeName === 'BR' && b.childNodes.length === 1) { b.firstChild.remove(); break; } pre.appendChild(b.firstChild); }
      map.set(b, pre);
      b.remove();
    });
    return true;
  }

  for (const block of blocks) {
    if (block.nodeName === 'TD' || block.nodeName === 'TH') {
      // Text directly in a cell: wrap it in the new block, inside the cell.
      const el = document.createElement(format);
      while (block.firstChild) el.appendChild(block.firstChild);
      block.appendChild(el);
      map.set(block, el);
      changed = true;
      continue;
    }
    let target: HTMLElement = block;
    if (block.nodeName === 'BLOCKQUOTE') {
      // Text directly in a quote: becomes the new block, still inside the quote (p: out of it).
      const el = document.createElement(format);
      while (block.firstChild) el.appendChild(block.firstChild);
      block.appendChild(el);
      map.set(block, el);
      target = el;
      changed = true;
    } else if (block.nodeName === 'PRE' && format !== 'pre') {
      splitLines(block, format, map);
      changed = true;
      continue;
    } else if (TEXT_BLOCK.test(block.nodeName)) {
      const renamed = rename(block, format, map);
      if (renamed !== block) changed = true;
      target = renamed;
    }
    // "Paragraph" also takes the block out of a quote.
    if (format === 'p' && target.parentElement?.nodeName === 'BLOCKQUOTE') {
      liftOutOfQuote(target);
      changed = true;
    }
  }
  return changed;
}

/** Moves a block out of its quote, splitting the quote around it. */
function liftOutOfQuote(block: HTMLElement) {
  const quote = block.parentElement!;
  const after = document.createElement('blockquote');
  Array.from(quote.attributes).forEach((a) => after.setAttribute(a.name, a.value));
  while (block.nextSibling) after.appendChild(block.nextSibling);
  quote.after(block);
  if (after.childNodes.length && (after.textContent || '').trim()) block.after(after);
  if (!(quote.textContent || '').trim() && !quote.querySelector('img, br')) quote.remove();
}

// Block elements that may not sit inside a paragraph or heading (HTML would not parse them there).
const NESTED_BLOCK = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'TABLE', 'BLOCKQUOTE', 'PRE', 'HR', 'DIV', 'FIGURE']);

/**
 * Takes block elements out of paragraphs and headings that contain them. Chrome's insertHTML
 * does this when blocks are pasted into an empty heading line: `<h2><p>One</p><p>Two</p></h2>`.
 * The blocks become siblings, in order; text around them stays in copies of the heading (or
 * paragraph), and a part with no text (the empty line's <br>) is dropped. The caret stays where
 * it was. Returns true if anything moved.
 */
export function unnestBlocks(root: HTMLElement): boolean {
  const hosts = Array.from(root.querySelectorAll<HTMLElement>('p, h1, h2, h3, h4, h5, h6'))
    .filter((h) => Array.from(h.children).some((c) => NESTED_BLOCK.has(c.tagName)));
  if (!hosts.length) return false;
  const sel = root.ownerDocument.getSelection();
  const caret = sel && sel.rangeCount && root.contains(sel.anchorNode)
    ? { anchor: sel.anchorNode!, anchorOffset: sel.anchorOffset, focus: sel.focusNode!, focusOffset: sel.focusOffset }
    : null;
  let last: Node | null = null;
  for (const host of hosts) {
    if (!host.isConnected) continue;
    const parts: Node[] = [];
    let run: HTMLElement | null = null;
    const flush = () => {
      if (run && ((run.textContent || '').trim() || run.querySelector('img'))) parts.push(run);
      run = null;
    };
    for (const child of Array.from(host.childNodes)) {
      if (child.nodeType === Node.ELEMENT_NODE && NESTED_BLOCK.has((child as Element).tagName)) {
        flush();
        parts.push(child);
      } else {
        run ??= host.cloneNode(false) as HTMLElement;
        run.appendChild(child);
      }
    }
    flush();
    host.replaceWith(...parts);
    last = parts[parts.length - 1] ?? last;
  }
  if (sel && caret) {
    if (caret.anchor.isConnected && caret.focus.isConnected) {
      sel.setBaseAndExtent(caret.anchor, caret.anchorOffset, caret.focus, caret.focusOffset);
    } else if (last?.isConnected) {
      const r = root.ownerDocument.createRange();
      r.selectNodeContents(last);
      r.collapse(false);
      sel.removeAllRanges();
      sel.addRange(r);
    }
  }
  return true;
}
