/**
 * The colour panel behind the text-colour and highlight buttons: "Default" / "None",
 * a palette grid, recently used colours (this editor, in memory) and a custom colour
 * (hex field, the native picker, and an eyedropper where the browser has one).
 * Framework-agnostic so React and Angular behave identically.
 *
 * Keyboard: Enter / Space / ↓ on the button opens it with focus on the current colour;
 * arrow keys move through the swatches, Enter applies, Tab moves between sections,
 * Escape closes and returns to the button. The editor's selection is kept meanwhile.
 */
import { normalizeColor } from './colors.js';
import type { ColorKind, PaletteColor } from './colors.js';

export interface ColorPanelOptions {
  kind: ColorKind;
  colors: readonly PaletteColor[];
  columns: number;
  /** How many recently used colours to keep (0 hides the row). */
  recentCount: number;
  /** Apply a colour (#rrggbb) or remove it (null). Return false if nothing was applied. */
  onApply: (color: string | null) => boolean;
  icon: string;
}

const CHECK = '<svg class="ae-swatch-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>';
let uid = 0;

/** Black or white, whichever reads better on the colour (for the tick mark). */
function contrastOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255];
  return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? '#111827' : '#ffffff';
}

export class ColorPanel {
  readonly button: HTMLButtonElement;
  private indicator: HTMLSpanElement;
  private panel: HTMLDivElement;
  private grid: HTMLDivElement;
  private recentRow: HTMLDivElement;
  private recentLabel: HTMLDivElement;
  private hexInput: HTMLInputElement;
  private nativeInput: HTMLInputElement;
  private recent: string[] = [];
  private current: string | null = null;
  private open = false;
  private readonly id = `ae-colors-${++uid}`;
  private readonly label: string;
  private onDocPointer = (e: Event) => {
    const t = e.target as Node;
    if (!this.panel.contains(t) && !this.button.contains(t)) this.close(false);
  };
  private onViewportChange = (e: Event) => {
    if (e.target instanceof Node && this.panel.contains(e.target)) return;
    this.close(this.panel.contains(document.activeElement));
  };

  constructor(host: HTMLElement, private options: ColorPanelOptions) {
    const text = options.kind === 'text';
    this.label = text ? 'Text colour' : 'Highlight colour';

    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'ae-color-trigger';
    this.button.title = this.label;
    this.button.setAttribute('aria-label', this.label);
    this.button.setAttribute('aria-haspopup', 'dialog');
    this.button.setAttribute('aria-expanded', 'false');
    this.button.setAttribute('aria-controls', this.id);
    this.button.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="${options.icon}"/></svg>`;
    this.indicator = document.createElement('span');
    this.indicator.className = 'ae-color-indicator';
    this.button.appendChild(this.indicator);

    this.panel = document.createElement('div');
    this.panel.id = this.id;
    this.panel.className = 'ae-color-panel';
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-label', this.label);
    this.panel.setAttribute('data-ae-no-tooltips', '');
    this.panel.hidden = true;

    const none = document.createElement('button');
    none.type = 'button';
    none.className = 'ae-color-none';
    none.textContent = text ? 'Default' : 'None';
    none.setAttribute('aria-label', text ? 'Default colour (remove text colour)' : 'No highlight (remove highlight)');
    none.addEventListener('click', () => this.apply(null));

    this.grid = document.createElement('div');
    this.grid.className = 'ae-swatches';
    this.grid.setAttribute('role', 'group');
    this.grid.setAttribute('aria-label', 'Colours');

    this.recentLabel = document.createElement('div');
    this.recentLabel.className = 'ae-color-heading';
    this.recentLabel.textContent = 'Recent';
    this.recentRow = document.createElement('div');
    this.recentRow.className = 'ae-swatches ae-swatches-recent';
    this.recentRow.setAttribute('role', 'group');
    this.recentRow.setAttribute('aria-label', 'Recent colours');

    const customLabel = document.createElement('div');
    customLabel.className = 'ae-color-heading';
    customLabel.textContent = 'Custom';
    const custom = document.createElement('div');
    custom.className = 'ae-color-custom';
    this.hexInput = document.createElement('input');
    this.hexInput.type = 'text';
    this.hexInput.className = 'ae-color-hex';
    this.hexInput.placeholder = '#rrggbb';
    this.hexInput.maxLength = 7;
    this.hexInput.setAttribute('aria-label', 'Hex colour');
    this.hexInput.setAttribute('spellcheck', 'false');
    this.nativeInput = document.createElement('input');
    this.nativeInput.type = 'color';
    this.nativeInput.className = 'ae-color-native';
    this.nativeInput.setAttribute('aria-label', 'Pick a colour');
    const applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'ae-color-apply';
    applyBtn.textContent = 'Apply';
    applyBtn.addEventListener('click', () => this.applyHex());
    custom.append(this.hexInput, this.nativeInput);
    if (typeof window !== 'undefined' && 'EyeDropper' in window) {
      const eye = document.createElement('button');
      eye.type = 'button';
      eye.className = 'ae-color-eyedropper';
      eye.setAttribute('aria-label', 'Pick a colour from the screen');
      eye.title = 'Pick from screen';
      eye.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M20.71 5.63l-2.34-2.34a1 1 0 0 0-1.41 0l-3.12 3.12-1.93-1.91-1.41 1.41 1.42 1.42L3 16.25V21h4.75l8.92-8.92 1.42 1.42 1.41-1.41-1.92-1.92 3.12-3.12a1 1 0 0 0 .01-1.42zM6.92 19 5 17.08l8.06-8.06 1.92 1.92L6.92 19z"/></svg>';
      eye.addEventListener('click', () => this.eyedropper());
      custom.appendChild(eye);
    }
    custom.appendChild(applyBtn);

    this.panel.append(none, this.grid, this.recentLabel, this.recentRow, customLabel, custom);
    host.append(this.button, this.panel);
    this.setColors(options.colors, options.columns);
    this.renderRecent();

    this.button.addEventListener('mousedown', (e) => e.preventDefault());
    this.button.addEventListener('click', () => (this.open ? this.close(false) : this.show()));
    this.button.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); this.show(); }
    });
    this.hexInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.applyHex(); } });
    this.hexInput.addEventListener('input', () => this.hexInput.removeAttribute('aria-invalid'));
    this.nativeInput.addEventListener('input', () => { this.hexInput.value = this.nativeInput.value; });
    this.nativeInput.addEventListener('change', () => this.apply(this.nativeInput.value));
    this.panel.addEventListener('keydown', (e) => this.onKey(e));
    this.panel.addEventListener('focusout', (e) => {
      const next = e.relatedTarget as Node | null;
      // Leaving to the editor or elsewhere closes it (not while the native picker is open).
      if (next && !this.panel.contains(next) && next !== this.button) this.close(false);
    });
  }

  /** The text's own colour at the caret (#rrggbb or null) and what the indicator shows. */
  setValue(own: string | null, shown?: string | null) {
    this.current = normalizeColor(own);
    const show = normalizeColor(shown ?? own);
    this.indicator.style.background = show || (this.options.kind === 'text' ? 'currentColor' : 'transparent');
    this.panel.querySelectorAll<HTMLElement>('.ae-swatch').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.color === this.current));
    });
  }

  setColors(colors: readonly PaletteColor[], columns = this.options.columns) {
    this.options.colors = colors;
    this.options.columns = Math.max(1, Math.floor(columns) || 10);
    this.grid.style.setProperty('--ae-swatch-columns', String(this.options.columns));
    this.grid.replaceChildren(...colors.map((c, i) => this.swatch(c, i === 0)));
    this.setValue(this.current);
  }

  setRecentCount(n: number) {
    this.options.recentCount = Math.max(0, Math.floor(n) || 0);
    this.recent = this.recent.slice(0, this.options.recentCount);
    this.renderRecent();
  }

  setDisabled(disabled: boolean) {
    this.button.disabled = disabled;
    this.panel.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input').forEach((c) => { c.disabled = disabled; });
    if (disabled) this.close(false);
  }

  destroy() {
    this.close(false);
    this.button.remove();
    this.panel.remove();
  }

  private swatch(c: PaletteColor, tabbable: boolean): HTMLButtonElement {
    const hex = normalizeColor(c.value) || c.value;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ae-swatch';
    b.dataset.color = hex;
    b.tabIndex = tabbable ? 0 : -1;
    b.setAttribute('aria-label', c.name);
    b.title = c.name;
    b.setAttribute('aria-pressed', 'false');
    b.style.background = hex;
    b.style.color = contrastOn(hex);
    b.innerHTML = CHECK;
    b.disabled = this.button?.disabled ?? false;
    b.addEventListener('click', () => this.apply(hex));
    return b;
  }

  private renderRecent() {
    const show = this.options.recentCount > 0 && this.recent.length > 0;
    this.recentLabel.hidden = !show;
    this.recentRow.hidden = !show;
    this.recentRow.style.setProperty('--ae-swatch-columns', String(this.options.columns));
    const nameOf = (hex: string) => this.options.colors.find((c) => normalizeColor(c.value) === hex)?.name || `Custom ${hex}`;
    this.recentRow.replaceChildren(...this.recent.map((hex, i) => this.swatch({ value: hex, name: nameOf(hex) }, i === 0)));
    this.setValue(this.current);
  }

  private show() {
    if (this.open || this.button.disabled) return;
    this.open = true;
    this.panel.hidden = false;
    this.button.setAttribute('aria-expanded', 'true');
    this.hexInput.value = this.current || '';
    this.hexInput.removeAttribute('aria-invalid');
    this.nativeInput.value = this.current || (this.options.kind === 'text' ? '#000000' : '#ffff00');
    this.place();
    document.addEventListener('pointerdown', this.onDocPointer, true);
    window.addEventListener('scroll', this.onViewportChange, true);
    window.addEventListener('resize', this.onViewportChange);
    const target = this.grid.querySelector<HTMLElement>('.ae-swatch[aria-pressed="true"]') || this.grid.querySelector<HTMLElement>('.ae-swatch');
    if (target) this.focusSwatch(target);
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

  /** Fixed position below the button (the editor frame has overflow: hidden). */
  private place() {
    const r = this.button.getBoundingClientRect();
    const w = this.panel.offsetWidth || 260;
    const h = this.panel.offsetHeight || 300;
    const left = Math.max(4, Math.min(r.left, window.innerWidth - w - 4));
    const up = window.innerHeight - r.bottom < h + 8 && r.top > window.innerHeight - r.bottom;
    Object.assign(this.panel.style, {
      left: `${Math.round(left)}px`,
      top: up ? '' : `${Math.round(r.bottom + 2)}px`,
      bottom: up ? `${Math.round(window.innerHeight - r.top + 2)}px` : '',
    });
  }

  private apply(color: string | null) {
    const ok = this.options.onApply(color);
    if (ok && color) {
      const hex = normalizeColor(color)!;
      this.recent = [hex, ...this.recent.filter((c) => c !== hex)].slice(0, this.options.recentCount);
      this.renderRecent();
    }
    if (ok) this.close(false); // applying puts focus back in the text
  }

  private applyHex() {
    const hex = normalizeColor(this.hexInput.value.trim().startsWith('#') ? this.hexInput.value : '#' + this.hexInput.value);
    if (!hex || !/^#?[0-9a-f]{3}([0-9a-f]{3})?$/i.test(this.hexInput.value.trim())) {
      this.hexInput.setAttribute('aria-invalid', 'true');
      this.hexInput.focus();
      return;
    }
    this.apply(hex);
  }

  private async eyedropper() {
    try {
      const Dropper = (window as unknown as { EyeDropper: new () => { open(): Promise<{ sRGBHex: string }> } }).EyeDropper;
      const result = await new Dropper().open();
      this.apply(result.sRGBHex);
    } catch { /* cancelled */ }
  }

  private focusSwatch(el: HTMLElement) {
    el.parentElement?.querySelectorAll<HTMLElement>('.ae-swatch').forEach((b) => { b.tabIndex = -1; });
    el.tabIndex = 0;
    el.focus();
  }

  private onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.close(true);
      return;
    }
    const el = document.activeElement as HTMLElement | null;
    if (!el || !el.classList.contains('ae-swatch')) return;
    const group = Array.from(el.parentElement!.querySelectorAll<HTMLElement>('.ae-swatch'));
    const i = group.indexOf(el);
    const cols = this.options.columns;
    let j = i;
    switch (e.key) {
      case 'ArrowRight': j = Math.min(group.length - 1, i + 1); break;
      case 'ArrowLeft': j = Math.max(0, i - 1); break;
      case 'ArrowDown': j = i + cols < group.length ? i + cols : i; break;
      case 'ArrowUp': j = i - cols >= 0 ? i - cols : i; break;
      case 'Home': j = 0; break;
      case 'End': j = group.length - 1; break;
      default: return;
    }
    e.preventDefault();
    this.focusSwatch(group[j]);
  }
}
