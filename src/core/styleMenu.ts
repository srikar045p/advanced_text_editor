/**
 * The ▾ part of a split toolbar button: opens a menu of styles shown as they look, with the
 * current one ticked (ARIA menu button + menuitemradio). Framework-agnostic so React and
 * Angular behave identically.
 *
 * Mouse: the editor keeps focus and its selection. Keyboard (Enter / Space / ↓ on the
 * button): focus moves into the menu; ↑ / ↓ / Home / End move, Enter / Space apply,
 * Escape closes and returns to the button, Tab closes.
 */

export interface StyleMenuItem {
  value: string;
  /** What the item looks like ("a. b. c."). */
  preview: string;
  /** Accessible name ("a, b, c"). */
  label: string;
}

export interface StyleMenuOptions {
  /** Accessible name of the ▾ button and the menu, e.g. "Numbered list styles". */
  label: string;
  items: StyleMenuItem[];
  onSelect: (value: string) => void;
}

const CHECK = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z" fill="currentColor"/></svg>';
let uid = 0;

export class StyleMenu {
  readonly button: HTMLButtonElement;
  private menu: HTMLDivElement;
  private items: HTMLElement[] = [];
  private current: string | null = null;
  private open = false;
  private readonly id = `ae-menu-${++uid}`;
  private onDocPointer = (e: Event) => {
    const t = e.target as Node;
    if (!this.menu.contains(t) && !this.button.contains(t)) this.close(false);
  };
  private onViewportChange = (e: Event) => {
    if (e.target instanceof Node && this.menu.contains(e.target)) return;
    // If the keyboard was in the menu, focus goes back to the ▾ button rather than staying
    // on an item that is now hidden.
    this.close(this.menu.contains(document.activeElement));
  };

  constructor(host: HTMLElement, private options: StyleMenuOptions) {
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'ae-split-arrow';
    this.button.setAttribute('aria-label', options.label);
    this.button.title = options.label;
    this.button.setAttribute('aria-haspopup', 'menu');
    this.button.setAttribute('aria-expanded', 'false');
    this.button.setAttribute('aria-controls', this.id);
    this.button.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M7 10l5 5 5-5z" fill="currentColor"/></svg>';

    this.menu = document.createElement('div');
    this.menu.id = this.id;
    this.menu.className = 'ae-menu';
    this.menu.setAttribute('role', 'menu');
    this.menu.setAttribute('aria-label', options.label);
    this.menu.hidden = true;
    this.items = options.items.map((item) => {
      const el = document.createElement('div');
      el.className = 'ae-menu-item';
      el.setAttribute('role', 'menuitemradio');
      el.setAttribute('aria-label', item.label);
      el.setAttribute('aria-checked', 'false');
      el.tabIndex = -1;
      el.dataset.value = item.value;
      el.innerHTML = `<span class="ae-menu-check">${CHECK}</span><span class="ae-menu-preview"></span>`;
      (el.lastChild as HTMLElement).textContent = item.preview;
      return el;
    });
    this.menu.append(...this.items);
    host.append(this.button, this.menu);

    this.button.addEventListener('mousedown', (e) => e.preventDefault());
    this.button.addEventListener('click', (e) => {
      if (this.open) { this.close(false); return; }
      // detail 0: activated from the keyboard (Enter / Space), so focus goes into the menu.
      this.show(e.detail === 0);
    });
    this.button.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); this.show(true, e.key === 'ArrowUp'); }
    });
    this.menu.addEventListener('mousedown', (e) => e.preventDefault());
    this.menu.addEventListener('click', (e) => {
      const item = (e.target as Element).closest<HTMLElement>('.ae-menu-item');
      if (item) this.select(item.dataset.value!);
    });
    this.menu.addEventListener('keydown', (e) => this.onKey(e));
  }

  /** The current style (ticked), or null. */
  setValue(value: string | null) {
    this.current = value;
    this.items.forEach((el) => el.setAttribute('aria-checked', String(el.dataset.value === value)));
  }

  setDisabled(disabled: boolean) {
    this.button.disabled = disabled;
    if (disabled) this.close(false);
  }

  destroy() {
    this.close(false);
    this.button.remove();
    this.menu.remove();
  }

  private show(focusMenu: boolean, last = false) {
    if (this.open || this.button.disabled) return;
    this.open = true;
    this.menu.hidden = false;
    this.button.setAttribute('aria-expanded', 'true');
    this.place();
    document.addEventListener('pointerdown', this.onDocPointer, true);
    window.addEventListener('scroll', this.onViewportChange, true);
    window.addEventListener('resize', this.onViewportChange);
    if (focusMenu) {
      const checked = this.items.findIndex((el) => el.dataset.value === this.current);
      this.focusItem(checked >= 0 ? checked : last ? this.items.length - 1 : 0);
    }
  }

  private close(returnFocus: boolean) {
    if (!this.open) return;
    this.open = false;
    this.menu.hidden = true;
    this.button.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', this.onDocPointer, true);
    window.removeEventListener('scroll', this.onViewportChange, true);
    window.removeEventListener('resize', this.onViewportChange);
    if (returnFocus) this.button.focus();
  }

  /** position: fixed below the button, so the editor's overflow-hidden frame can't cut it off. */
  private place() {
    const r = this.button.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 8;
    const up = below < 180 && r.top - 8 > below;
    Object.assign(this.menu.style, {
      left: `${Math.round(Math.min(r.left, window.innerWidth - 180))}px`,
      top: up ? '' : `${Math.round(r.bottom + 2)}px`,
      bottom: up ? `${Math.round(window.innerHeight - r.top + 2)}px` : '',
    });
  }

  private focusItem(i: number) {
    const n = this.items.length;
    this.items[((i % n) + n) % n]?.focus();
  }

  private select(value: string) {
    // Close first: applying the style focuses the editor (where the selection is).
    this.close(false);
    this.options.onSelect(value);
  }

  private onKey(e: KeyboardEvent) {
    const i = this.items.indexOf(document.activeElement as HTMLElement);
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); this.focusItem(i + 1); return;
      case 'ArrowUp': e.preventDefault(); this.focusItem(i - 1); return;
      case 'Home': e.preventDefault(); this.focusItem(0); return;
      case 'End': e.preventDefault(); this.focusItem(this.items.length - 1); return;
      case 'Enter': case ' ':
        e.preventDefault();
        if (i >= 0) this.select(this.items[i].dataset.value!);
        return;
      case 'Escape': e.preventDefault(); e.stopPropagation(); this.close(true); return;
      case 'Tab': this.close(false); return;
    }
  }
}

/** Items for the two list split buttons. */
export const NUMBER_STYLE_ITEMS: StyleMenuItem[] = [
  { value: '1', preview: '1. 2. 3.', label: '1, 2, 3' },
  { value: 'a', preview: 'a. b. c.', label: 'a, b, c' },
  { value: 'A', preview: 'A. B. C.', label: 'A, B, C' },
  { value: 'i', preview: 'i. ii. iii.', label: 'i, ii, iii' },
  { value: 'I', preview: 'I. II. III.', label: 'I, II, III' },
];
export const BULLET_STYLE_ITEMS: StyleMenuItem[] = [
  { value: 'disc', preview: '●  Disc', label: 'Disc' },
  { value: 'circle', preview: '○  Circle', label: 'Circle' },
  { value: 'square', preview: '■  Square', label: 'Square' },
];
