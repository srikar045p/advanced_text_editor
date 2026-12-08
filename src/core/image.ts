/**
 * Image layout in content (1.5.0): width in % of the surrounding block, and alignment as
 * inline styles, so the app shows the image the same way.
 *
 * - inline: in the line of text (default)
 * - left / right: floats, text wraps around it
 * - center: on its own line, centred
 */
export type ImageAlign = 'inline' | 'left' | 'center' | 'right';

export interface ImageState {
  alt: string;
  /** Width in % of the surrounding block, or null (natural size, at most the block's width). */
  width: number | null;
  align: ImageAlign;
  /** Kept in the HTML as a data: URL (not uploaded). */
  embedded: boolean;
}

export function readImageState(img: HTMLImageElement): ImageState {
  const w = /^(\d+(\.\d+)?)%$/.exec(img.style.width);
  return {
    alt: img.getAttribute('alt') || '',
    width: w ? Math.round(parseFloat(w[1])) : null,
    align: imageAlign(img),
    embedded: /^data:/i.test(img.getAttribute('src') || ''),
  };
}

export function imageAlign(img: HTMLImageElement): ImageAlign {
  const f = img.style.cssFloat || img.style.getPropertyValue('float');
  if (f === 'left' || f === 'right') return f;
  if (img.style.display === 'block' && img.style.marginLeft === 'auto' && img.style.marginRight === 'auto') return 'center';
  return 'inline';
}

export function setImageAlign(img: HTMLImageElement, align: ImageAlign) {
  for (const p of ['float', 'display', 'margin-left', 'margin-right', 'margin-bottom']) img.style.removeProperty(p);
  if (align === 'left') Object.assign(img.style, { cssFloat: 'left', marginRight: '1em', marginBottom: '0.5em' });
  if (align === 'right') Object.assign(img.style, { cssFloat: 'right', marginLeft: '1em', marginBottom: '0.5em' });
  if (align === 'center') Object.assign(img.style, { display: 'block', marginLeft: 'auto', marginRight: 'auto' });
  if (!img.getAttribute('style')) img.removeAttribute('style');
}

export function setImageWidth(img: HTMLImageElement, percent: number | null) {
  if (percent == null) img.style.removeProperty('width');
  else img.style.width = `${Math.round(Math.max(5, Math.min(100, percent)))}%`;
  // Width attributes from pasted content would fight the % width.
  img.removeAttribute('width');
  img.removeAttribute('height');
  if (!img.getAttribute('style')) img.removeAttribute('style');
}

/** The block the image's % width is measured against: its content width in px. */
export function containingWidth(img: HTMLElement, root: HTMLElement): number {
  let el: HTMLElement | null = img.parentElement;
  while (el && el !== root && getComputedStyle(el).display.startsWith('inline')) el = el.parentElement;
  const box = el ?? root;
  const cs = getComputedStyle(box);
  return Math.max(1, box.clientWidth - parseFloat(cs.paddingLeft || '0') - parseFloat(cs.paddingRight || '0'));
}
