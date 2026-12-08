/**
 * Height limits and resizing of the text area (the toolbar is never part of it).
 *
 * minHeight / maxHeight map to CSS variables on the text area, so themes can set them too:
 *   --ae-content-min-height (default 200px), --ae-content-max-height (default none).
 * Plain CSS lets min-height win over max-height; here the max wins, as documented: the
 * min height is capped by --ae-content-height-cap, which is set together with a max height.
 */

export type CssLength = number | string;

/** A number is px; a string must be a CSS length the browser accepts ("50vh", "20rem"). */
export function toCssLength(value: CssLength | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? `${value}px` : null;
  const v = value.trim();
  if (/^none$/i.test(v)) return null;
  if (typeof CSS !== 'undefined' && CSS.supports && !CSS.supports('max-height', v)) return null;
  return v;
}

export function applyHeightLimits(content: HTMLElement, minHeight?: CssLength | null, maxHeight?: CssLength | null) {
  const min = toCssLength(minHeight);
  const max = toCssLength(maxHeight);
  const set = (name: string, v: string | null) => (v ? content.style.setProperty(name, v) : content.style.removeProperty(name));
  set('--ae-content-min-height', min);
  set('--ae-content-max-height', max);
  set('--ae-content-height-cap', max);
  // A height set with the resize handle is kept within the new limits, so removing a limit
  // later does not bring back a size the user never saw.
  if (content.style.height && content.isConnected) {
    content.style.height = getComputedStyle(content).height;
  }
}

/**
 * A handle at the bottom edge that changes the text area's height between its limits.
 * Mouse / touch drag, or from the keyboard: ↑ / ↓ (Shift for bigger steps), Page Up /
 * Page Down, Home (min) and End (max). Exposed as a focusable separator, "Resize editor".
 */
export class ResizeHandle {
  readonly element: HTMLDivElement;
  private startY = 0;
  private startHeight = 0;
  private dragging = false;

  constructor(host: HTMLElement, private target: HTMLElement, label = 'Resize editor') {
    this.element = document.createElement('div');
    this.element.className = 'ae-resize';
    this.element.tabIndex = 0;
    this.element.setAttribute('role', 'separator');
    this.element.setAttribute('aria-orientation', 'horizontal');
    this.element.setAttribute('aria-label', label);
    this.element.setAttribute('aria-controls', this.ensureId(target));
    host.appendChild(this.element);

    this.element.addEventListener('pointerdown', this.onDown);
    this.element.addEventListener('pointermove', this.onMove);
    this.element.addEventListener('pointerup', this.onUp);
    this.element.addEventListener('pointercancel', this.onUp);
    this.element.addEventListener('keydown', this.onKey);
    this.element.addEventListener('focus', () => this.updateAria());
    this.updateAria();
  }

  setDisabled(disabled: boolean) {
    this.element.tabIndex = disabled ? -1 : 0;
    this.element.setAttribute('aria-disabled', String(disabled));
    this.element.classList.toggle('ae-resize-disabled', disabled);
  }

  /** Removes the handle; the text area goes back to its natural height. */
  destroy() {
    this.element.remove();
    this.target.style.removeProperty('height');
  }

  private get disabled() { return this.element.getAttribute('aria-disabled') === 'true'; }

  private ensureId(el: HTMLElement) {
    if (!el.id) el.id = `ae-content-${Math.random().toString(36).slice(2, 9)}`;
    return el.id;
  }

  /** Current height and limits in the units `height` uses (it honours box-sizing). */
  private measure() {
    const cs = getComputedStyle(this.target);
    const min = parseFloat(cs.minHeight) || 0;
    const max = cs.maxHeight === 'none' ? Infinity : parseFloat(cs.maxHeight);
    return { height: parseFloat(cs.height) || 0, min, max: Math.max(min, max) };
  }

  private setHeight(h: number) {
    const { min, max } = this.measure();
    const clamped = Math.round(Math.min(max, Math.max(min, h)));
    this.target.style.height = `${clamped}px`;
    this.updateAria();
  }

  private updateAria() {
    if (!this.target.isConnected) return;
    const { height, min, max } = this.measure();
    this.element.setAttribute('aria-valuenow', String(Math.round(height)));
    this.element.setAttribute('aria-valuemin', String(Math.round(min)));
    if (Number.isFinite(max)) this.element.setAttribute('aria-valuemax', String(Math.round(max)));
    else this.element.removeAttribute('aria-valuemax');
  }

  private onDown = (e: PointerEvent) => {
    if (this.disabled || e.button !== 0) return;
    e.preventDefault();
    this.dragging = true;
    this.startY = e.clientY;
    this.startHeight = this.measure().height;
    this.element.setPointerCapture?.(e.pointerId);
    this.element.classList.add('ae-resizing');
  };

  private onMove = (e: PointerEvent) => {
    if (this.dragging) this.setHeight(this.startHeight + (e.clientY - this.startY));
  };

  private onUp = (e: PointerEvent) => {
    if (!this.dragging) return;
    this.dragging = false;
    this.element.releasePointerCapture?.(e.pointerId);
    this.element.classList.remove('ae-resizing');
  };

  private onKey = (e: KeyboardEvent) => {
    if (this.disabled) return;
    const { height, min, max } = this.measure();
    const step = e.shiftKey ? 50 : 10;
    let next: number | null = null;
    switch (e.key) {
      case 'ArrowDown': next = height + step; break;
      case 'ArrowUp': next = height - step; break;
      case 'PageDown': next = height + 100; break;
      case 'PageUp': next = height - 100; break;
      case 'Home': next = min; break;
      case 'End': if (Number.isFinite(max)) next = max; break;
    }
    if (next === null) return;
    e.preventDefault();
    this.setHeight(next);
  };
}
