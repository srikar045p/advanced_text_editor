/**
 * Horizontal line styles: style, thickness, colour and width, as inline styles on the <hr>
 * (border-top-*, width + auto side margins), so the output shows exactly what the editor
 * shows. All of them are on the content allow-list since 1.2.2.
 */
import { normalizeColor } from './colors.js';

export type HrLineStyle = 'solid' | 'dashed' | 'dotted' | 'double';

export interface HrOptions {
  style?: HrLineStyle;
  /** px, 1–4 */
  thickness?: number;
  /** Any CSS colour; null = the browser's default grey line. */
  color?: string | null;
  /** % of the text width, centred: 100, 75 or 50. */
  width?: number;
}

export const HR_STYLES: HrLineStyle[] = ['solid', 'dashed', 'dotted', 'double'];
export const HR_THICKNESSES = [1, 2, 3, 4];
export const HR_WIDTHS = [100, 75, 50];
/** Line colour used when a style or thickness is chosen without a colour. */
export const HR_DEFAULT_COLOR = '#9ca3af';

/** The options set on a line (only what it has; a plain <hr> gives {}). */
export function readHrOptions(hr: HTMLElement): HrOptions {
  const s = hr.style;
  const out: HrOptions = {};
  const style = s.borderTopStyle as HrLineStyle;
  if (HR_STYLES.includes(style)) out.style = style;
  const thickness = parseFloat(s.borderTopWidth);
  if (thickness > 0) out.thickness = Math.round(thickness);
  const color = normalizeColor(s.borderTopColor);
  if (color) out.color = color;
  const width = parseFloat(s.width);
  if (s.width.endsWith('%') && width > 0) out.width = Math.round(width);
  return out;
}

/** Validated options, or null if any value is not allowed. */
export function checkHrOptions(o: HrOptions): HrOptions | null {
  const out: HrOptions = {};
  if (o.style !== undefined) { if (!HR_STYLES.includes(o.style)) return null; out.style = o.style; }
  if (o.thickness !== undefined) { if (!HR_THICKNESSES.includes(o.thickness)) return null; out.thickness = o.thickness; }
  if (o.color !== undefined) {
    if (o.color === null) out.color = null;
    else { const c = normalizeColor(o.color); if (!c) return null; out.color = c; }
  }
  if (o.width !== undefined) { if (!HR_WIDTHS.includes(o.width)) return null; out.width = o.width; }
  return out;
}

/**
 * Applies options to a line, keeping the ones not given. A line with no style, thickness
 * or colour keeps the browser's default look (only its width can change).
 */
export function writeHrOptions(hr: HTMLElement, change: HrOptions) {
  const merged: HrOptions = { ...readHrOptions(hr), ...change };
  if (change.color === null) delete merged.color;
  const s = hr.style;
  ['border-top-style', 'border-top-width', 'border-top-color', 'border-right-width', 'border-bottom-width',
    'border-left-width', 'width', 'margin-left', 'margin-right'].forEach((p) => s.removeProperty(p));
  if (merged.style || merged.thickness || merged.color) {
    const style = merged.style || 'solid';
    // A double line needs at least 3px to show both lines.
    const thickness = Math.max(merged.thickness || 1, style === 'double' ? 3 : 1);
    s.setProperty('border-top-style', style);
    s.setProperty('border-top-width', `${thickness}px`);
    s.setProperty('border-top-color', merged.color || HR_DEFAULT_COLOR);
    // Only the top border draws the line (the browser's default is a 1px inset box).
    s.setProperty('border-right-width', '0px');
    s.setProperty('border-bottom-width', '0px');
    s.setProperty('border-left-width', '0px');
  }
  if (merged.width && merged.width < 100) {
    s.setProperty('width', `${merged.width}%`);
    s.setProperty('margin-left', 'auto');
    s.setProperty('margin-right', 'auto');
  }
  if (hr.getAttribute('style') === '') hr.removeAttribute('style');
}
