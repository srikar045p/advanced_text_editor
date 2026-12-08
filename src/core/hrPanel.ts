/**
 * Options for horizontal lines, behind the ▾ of the horizontal-line button (and next to a
 * line the user clicked): style, thickness, colour, width, and Delete.
 *
 * - With a line to edit (selected, or right next to the caret) every change applies to it
 *   straight away (one undo step each); "Delete line" removes it.
 * - Otherwise the choices are collected and "Insert line" inserts a line with them.
 *
 * All controls are plain buttons (Tab / Enter / Space); Escape closes and returns focus.
 */
import type { HrLineStyle, HrOptions } from './horizontalRule.js';
import { HR_STYLES, HR_THICKNESSES, HR_WIDTHS } from './horizontalRule.js';
import { normalizeColor } from './colors.js';

export interface HrPanelOptions {
  onInsert: (o: HrOptions) => boolean;
  onStyle: (o: HrOptions) => boolean;
  onDelete: () => boolean;
  /** Where the line being edited is on screen (to open next to it), or null. */
  lineRect: () => DOMRect | null;
}

const LINE_COLORS: { value: string; name: string }[] = [
  { value: '#9ca3af', name: 'Grey' }, { value: '#000000', name: 'Black' }, { value: '#4b5563', name: 'Dark grey' },
  { value: '#dc2626', name: 'Red' }, { value: '#ea580c', name: 'Orange' }, { value: '#16a34a', name: 'Green' },
  { value: '#2563eb', name: 'Blue' }, { value: '#7c3aed', name: 'Purple' },
];
const STYLE_NAMES: Record<HrLineStyle, string> = { solid: 'Solid', dashed: 'Dashed', dotted: 'Dotted', double: 'Double' };
let uid = 0;

export class HrPanel {
  readonly button: HTMLButtonElement;
  private panel: HTMLDivElement;
  private footer: HTMLButtonElement;
  private target: (HrOptions & { selected: boolean }) | null = null;
  private pending: HrOptions = {};
  private open = false;
  private openedFromLine = false;
  private readonly id = `ae-hr-${++uid}`;
  private onDocPointer = (e: Event) => {
    const t = e.target as Node;
    if (!this.panel.contains(t) && !this.button.contains(t) && (t as Element).nodeName !== 'HR') this.close(false);
  };
  private onViewportChange = (e: Event) => {
    if (e.target instanceof Node && this.panel.contains(e.target)) return;
    this.close(this.panel.contains(document.activeElement));
  };

  constructor(host: HTMLElement, private options: HrPanelOptions) {
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'ae-split-arrow';
    this.button.title = 'Horizontal line options';
    this.button.setAttribute('aria-label', 'Horizontal line options');
    this.button.setAttribute('aria-haspopup', 'dialog');
    this.button.setAttribute('aria-expanded', 'false');
    this.button.setAttribute('aria-controls', this.id);
    this.button.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M7 10l5 5 5-5z" fill="currentColor"/></svg>';

    this.panel = document.createElement('div');
    this.panel.id = this.id;
    this.panel.className = 'ae-hr-panel';
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-label', 'Horizontal line');
    this.panel.setAttribute('data-ae-no-tooltips', '');
    this.panel.hidden = true;

    const group = (label: string, items: HTMLButtonElement[]) => {
      const h = document.createElement('div');
      h.className = 'ae-hr-heading';
      h.textContent = label;
      const g = document.createElement('div');
      g.className = 'ae-hr-group';
      g.setAttribute('role', 'group');
      g.setAttribute('aria-label', label);
      g.append(...items);
      this.panel.append(h, g);
    };
    const option = (name: string, inner: string, change: HrOptions, key: string) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ae-hr-option';
      b.setAttribute('aria-label', name);
      b.title = name;
      b.setAttribute('aria-pressed', 'false');
      b.dataset.key = key;
      b.innerHTML = inner;
      b.addEventListener('click', () => this.choose(change));
      return b;
    };

    group('Style', HR_STYLES.map((st) => option(STYLE_NAMES[st],
      `<span class="ae-hr-preview" style="border-top: ${st === 'double' ? 3 : 2}px ${st} currentColor"></span>`, { style: st }, `style:${st}`)));
    group('Thickness', HR_THICKNESSES.map((t) => option(`${t} px`,
      `<span class="ae-hr-preview" style="border-top: ${t}px solid currentColor"></span>`, { thickness: t }, `thickness:${t}`)));
    const colorItems = [option('Default colour', 'Default', { color: null }, 'color:'),
      ...LINE_COLORS.map((c) => option(c.name, `<span class="ae-hr-swatch" style="background:${c.value}"></span>`, { color: c.value }, `color:${c.value}`))];
    group('Colour', colorItems);
    group('Width', HR_WIDTHS.map((w) => option(`${w}%`, `${w}%`, { width: w }, `width:${w}`)));

    this.footer = document.createElement('button');
    this.footer.type = 'button';
    this.footer.className = 'ae-hr-footer';
    this.footer.addEventListener('click', () => {
      if (this.target) { if (this.options.onDelete()) this.close(false); }
      else if (this.options.onInsert(this.pending)) { this.pending = {}; this.close(false); }
    });
    this.panel.appendChild(this.footer);

    host.append(this.button, this.panel);
    this.button.addEventListener('mousedown', (e) => e.preventDefault());
    this.button.addEventListener('click', () => (this.open ? this.close(false) : this.show(false)));
    this.button.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); this.show(false); } });
    this.panel.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(true); }
    });
    this.render();
  }

  /**
   * The line options apply to (from the editor's state), or null. When the user selects a
   * line by clicking it, the panel opens next to it.
   */
  setTarget(target: (HrOptions & { selected: boolean }) | null) {
    const wasSelected = !!this.target?.selected;
    this.target = target;
    this.render();
    if (target?.selected && !wasSelected && !this.button.disabled) this.show(true);
    else if (!target && this.open && this.openedFromLine) this.close(false);
  }

  setDisabled(disabled: boolean) {
    this.button.disabled = disabled;
    this.panel.querySelectorAll('button').forEach((b) => { b.disabled = disabled; });
    if (disabled) this.close(false);
  }

  destroy() {
    this.close(false);
    this.button.remove();
    this.panel.remove();
  }

  private choose(change: HrOptions) {
    if (this.target) {
      this.options.onStyle(change); // the editor's state comes back through setTarget
    } else {
      this.pending = { ...this.pending, ...change };
      if (change.color === null) delete this.pending.color;
      this.render();
    }
  }

  private render() {
    const o: HrOptions = this.target ?? this.pending;
    const style = o.style ?? (o.thickness || o.color ? 'solid' : undefined);
    const color = normalizeColor(o.color ?? null);
    this.panel.querySelectorAll<HTMLButtonElement>('.ae-hr-option').forEach((b) => {
      const [k, v] = (b.dataset.key || '').split(':');
      const on = k === 'style' ? v === style
        : k === 'thickness' ? Number(v) === (o.thickness ?? (style ? 1 : NaN))
        : k === 'color' ? (v === '' ? !color : v === color)
        : Number(v) === (o.width ?? 100);
      b.setAttribute('aria-pressed', String(on));
    });
    this.footer.textContent = this.target ? 'Delete line' : 'Insert line';
    this.footer.classList.toggle('ae-hr-delete', !!this.target);
    this.panel.setAttribute('aria-label', this.target ? 'Edit horizontal line' : 'Insert horizontal line');
  }

  private show(fromLine: boolean) {
    if (this.button.disabled) return;
    this.openedFromLine = fromLine;
    if (!this.open) {
      this.open = true;
      this.panel.hidden = false;
      this.button.setAttribute('aria-expanded', 'true');
      document.addEventListener('pointerdown', this.onDocPointer, true);
      window.addEventListener('scroll', this.onViewportChange, true);
      window.addEventListener('resize', this.onViewportChange);
    }
    this.place(fromLine ? this.options.lineRect() : null);
    // Keyboard users land on the first option; a click on a line keeps focus in the text
    // (so Delete / arrows keep working on the selected line).
    if (!fromLine) this.panel.querySelector<HTMLButtonElement>('.ae-hr-option')?.focus();
  }

  private close(returnFocus: boolean) {
    if (!this.open) return;
    this.open = false;
    this.panel.hidden = true;
    this.button.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', this.onDocPointer, true);
    window.removeEventListener('scroll', this.onViewportChange, true);
    window.removeEventListener('resize', this.onViewportChange);
    if (returnFocus) this.button.focus();
  }

  /** Below the line (or the ▾ button), fixed, kept inside the window. */
  private place(rect: DOMRect | null) {
    const r = rect ?? this.button.getBoundingClientRect();
    const w = this.panel.offsetWidth || 240;
    const h = this.panel.offsetHeight || 260;
    const left = rect ? r.left + r.width / 2 - w / 2 : r.left;
    const up = window.innerHeight - r.bottom < h + 8 && r.top > window.innerHeight - r.bottom;
    Object.assign(this.panel.style, {
      left: `${Math.round(Math.max(4, Math.min(left, window.innerWidth - w - 4)))}px`,
      top: up ? '' : `${Math.round(r.bottom + 6)}px`,
      bottom: up ? `${Math.round(window.innerHeight - r.top + 6)}px` : '',
    });
  }
}
