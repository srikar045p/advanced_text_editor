/**
 * The toolbar's font size control: an editable field plus a list of sizes (ARIA combobox
 * with a listbox popup). Framework-agnostic so React and Angular behave identically.
 *
 * Keyboard: type a size and press Enter; ↓ / ↑ open the list and move through it, Enter
 * applies, Escape closes the list (a second Escape restores the current size). Typed values
 * that are not a valid size are reverted. Mouse use keeps the editor's selection.
 */
import { formatFontSize, parseFontSize } from './fontSize.js';

export interface SizeFieldOptions {
  sizes: readonly number[];
  /** Applies a size; return false to reject it (the field then shows the current size). */
  onApply: (px: number) => boolean;
  /** Called after Escape on a closed list, so focus can go back to the text. */
  onCancel?: () => void;
  label?: string;
}

let uid = 0;

export class SizeField {
  readonly element: HTMLDivElement;
  private input: HTMLInputElement;
  private button: HTMLButtonElement;
  private list: HTMLUListElement;
  private sizes: number[] = [];
  private current = '';
  private active = -1;
  private open = false;
  private readonly id = `ae-size-${++uid}`;
  private onDocPointer = (e: Event) => { if (!this.element.contains(e.target as Node)) this.close(); };
  // The list is position: fixed (so the editor's rounded, overflow-hidden frame can't cut it
  // off); it closes when the page scrolls or resizes rather than drifting from the field.
  private onViewportChange = (e: Event) => { if (!(e.target instanceof Node && this.list.contains(e.target))) this.close(); };

  constructor(host: HTMLElement, private options: SizeFieldOptions) {
    const label = options.label || 'Font size';
    this.element = document.createElement('div');
    this.element.className = 'ae-size';

    this.input = document.createElement('input');
    this.input.type = 'text';
    this.input.className = 'ae-size-input';
    this.input.setAttribute('inputmode', 'decimal');
    this.input.setAttribute('autocomplete', 'off');
    this.input.setAttribute('role', 'combobox');
    this.input.setAttribute('aria-label', label);
    this.input.setAttribute('aria-autocomplete', 'none');
    this.input.setAttribute('aria-expanded', 'false');
    this.input.setAttribute('aria-controls', this.id + '-list');

    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'ae-size-toggle';
    this.button.tabIndex = -1; // keyboard users open the list from the field (↓)
    this.button.setAttribute('aria-label', label + ' list');
    this.button.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M7 10l5 5 5-5z" fill="currentColor"/></svg>';

    this.list = document.createElement('ul');
    this.list.id = this.id + '-list';
    this.list.className = 'ae-size-list';
    this.list.setAttribute('role', 'listbox');
    this.list.setAttribute('aria-label', label);
    this.list.hidden = true;

    this.element.append(this.input, this.button, this.list);
    host.appendChild(this.element);
    this.setSizes(options.sizes);

    // The arrow and the list never take focus from the editor, so its selection stays.
    this.button.addEventListener('mousedown', (e) => e.preventDefault());
    this.button.addEventListener('click', () => (this.open ? this.close() : this.show()));
    this.list.addEventListener('mousedown', (e) => e.preventDefault());
    this.list.addEventListener('click', (e) => {
      const li = (e.target as Element).closest('li');
      if (li) this.apply(Number(li.dataset.px));
    });
    this.input.addEventListener('keydown', (e) => this.onKey(e));
    this.input.addEventListener('focus', () => this.input.select());
    this.input.addEventListener('blur', () => { this.close(); this.input.value = this.current; });
  }

  setSizes(sizes: readonly number[]) {
    this.sizes = sizes.map((s) => parseFontSize(s)).filter((s): s is number => s !== null);
    this.list.replaceChildren(...this.sizes.map((px, i) => {
      const li = document.createElement('li');
      li.id = `${this.id}-o${i}`;
      li.setAttribute('role', 'option');
      li.dataset.px = String(px);
      li.textContent = formatFontSize(px);
      return li;
    }));
    this.markSelected();
  }

  /** The size to show ("" for a mixed selection). Not changed while the user is typing. */
  setValue(value: string) {
    this.current = value;
    if (document.activeElement !== this.input) this.input.value = value;
    this.markSelected();
  }

  setDisabled(disabled: boolean) {
    this.input.disabled = disabled;
    this.button.disabled = disabled;
    if (disabled) this.close();
  }

  destroy() {
    this.close();
    this.element.remove();
  }

  private markSelected() {
    Array.from(this.list.children).forEach((li) => {
      li.setAttribute('aria-selected', String((li as HTMLElement).dataset.px === this.current));
    });
  }

  private show() {
    if (this.open || this.input.disabled) return;
    this.open = true;
    this.list.hidden = false;
    this.input.setAttribute('aria-expanded', 'true');
    this.place();
    this.setActive(Math.max(0, this.sizes.findIndex((s) => formatFontSize(s) === this.current)));
    document.addEventListener('pointerdown', this.onDocPointer, true);
    window.addEventListener('scroll', this.onViewportChange, true);
    window.addEventListener('resize', this.onViewportChange);
  }

  /** Below the field, or above it when there is clearly more room there. */
  private place() {
    const r = this.element.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 8;
    const above = r.top - 8;
    const up = below < 160 && above > below;
    const max = Math.max(80, Math.min(260, up ? above : below));
    Object.assign(this.list.style, {
      left: `${Math.round(r.left)}px`,
      minWidth: `${Math.round(r.width)}px`,
      maxHeight: `${Math.round(max)}px`,
      top: up ? '' : `${Math.round(r.bottom + 2)}px`,
      bottom: up ? `${Math.round(window.innerHeight - r.top + 2)}px` : '',
    });
  }

  private close() {
    if (!this.open) return;
    this.open = false;
    this.list.hidden = true;
    this.input.setAttribute('aria-expanded', 'false');
    this.input.removeAttribute('aria-activedescendant');
    this.setActive(-1);
    document.removeEventListener('pointerdown', this.onDocPointer, true);
    window.removeEventListener('scroll', this.onViewportChange, true);
    window.removeEventListener('resize', this.onViewportChange);
  }

  private setActive(i: number) {
    this.active = i;
    Array.from(this.list.children).forEach((li, j) => li.classList.toggle('ae-active', j === i));
    const li = this.list.children[i] as HTMLElement | undefined;
    if (li) {
      this.input.setAttribute('aria-activedescendant', li.id);
      li.scrollIntoView?.({ block: 'nearest' });
    }
  }

  /** Moving through the list: highlight the size and show it in the field. */
  private navigate(i: number) {
    this.setActive(i);
    const px = this.sizes[i];
    if (px !== undefined) {
      this.input.value = formatFontSize(px);
      this.input.select();
    }
  }

  private apply(px: number | null) {
    this.close();
    if (px === null || !this.options.onApply(px)) {
      this.input.value = this.current;
      return;
    }
    this.current = formatFontSize(px);
    this.input.value = this.current;
    this.markSelected();
  }

  private onKey(e: KeyboardEvent) {
    const n = this.sizes.length;
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        e.preventDefault();
        if (!this.open) { this.show(); return; }
        if (e.altKey) { this.close(); return; }
        const step = e.key === 'ArrowDown' ? 1 : -1;
        this.navigate(Math.min(n - 1, Math.max(0, this.active + step)));
        return;
      }
      case 'Home': case 'End':
        if (this.open) { e.preventDefault(); this.navigate(e.key === 'Home' ? 0 : n - 1); }
        return;
      case 'Enter':
        // The field always shows what Enter applies: a typed size, or the size moved to in
        // the list (moving writes it into the field), never one hidden behind the other.
        e.preventDefault();
        this.apply(parseFontSize(this.input.value));
        return;
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        if (this.open) { this.close(); return; }
        this.input.value = this.current;
        this.options.onCancel?.();
        return;
      case 'Tab':
        this.close();
        return;
      default:
        // Typing a new size: the list no longer reflects the field.
        if (e.key.length === 1) this.setActive(-1);
    }
  }
}
