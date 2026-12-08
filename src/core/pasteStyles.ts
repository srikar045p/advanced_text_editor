/**
 * Pasted HTML from other pages: drop the source page's own look, keep real formatting.
 *
 * When copying from a web page, browsers write the page's computed styles into the copied
 * HTML: its text colour, background, font and size end up inline on every piece of text
 * (e.g. `color: rgb(32, 32, 32); background-color: rgb(255, 255, 255); font-size: 18px`).
 * Kept as-is, a light page's white background shows up in a dark editor, and pasted text
 * looks different from the text around it.
 *
 * Runs BEFORE sanitizing, so the HTML stays inside an inert <template> throughout.
 *
 * Rule: for colour, background, font family and font size, a value that covers more than
 * half of the pasted text is the source page's default, not formatting, and is removed.
 * Values on smaller parts (a red word, a highlighted phrase) are kept.
 */

const PROPS = ['color', 'background-color', 'font-family', 'font-size'] as const;
type Prop = (typeof PROPS)[number];

/** Marker on HTML the editor itself put on the clipboard (copy / cut inside an editor). */
export const CLIPBOARD_MARKER = 'data-ae-clipboard';

function valueOf(el: Element, prop: Prop): string {
  const v = (el as HTMLElement).style?.getPropertyValue(prop) || '';
  if (v) return v.trim();
  if (el.nodeName === 'FONT') {
    if (prop === 'color') return el.getAttribute('color') || '';
    if (prop === 'font-family') return el.getAttribute('face') || '';
  }
  return '';
}

function clear(el: Element, prop: Prop) {
  (el as HTMLElement).style?.removeProperty(prop);
  if (el.getAttribute('style') === '') el.removeAttribute('style');
  if (el.nodeName === 'FONT') {
    if (prop === 'color') el.removeAttribute('color');
    if (prop === 'font-family') el.removeAttribute('face');
  }
}

/** Removes the source page's default colour, background, font and size from pasted HTML. */
export function removeSourceDefaults(html: string): string {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const root = tpl.content;
  const texts: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (/\S/.test((n as Text).data)) texts.push(n as Text);
  }
  const total = texts.reduce((sum, t) => sum + t.data.trim().length, 0);
  if (!total) return html;

  for (const prop of PROPS) {
    // Characters per value, from the nearest element that sets it.
    const share = new Map<string, number>();
    for (const t of texts) {
      let v = '';
      for (let el = t.parentElement; el; el = el.parentElement) {
        v = valueOf(el, prop);
        if (v) break;
      }
      share.set(v, (share.get(v) || 0) + t.data.trim().length);
    }
    for (const [v, n] of share) {
      if (v && n / total > 0.5) {
        root.querySelectorAll('*').forEach((el) => { if (valueOf(el, prop) === v) clear(el, prop); });
      }
    }
  }
  // Serialize from the template itself: this HTML is not sanitized yet, and moving it into
  // an ordinary element would load it (an <img onerror> would run).
  return tpl.innerHTML;
}
