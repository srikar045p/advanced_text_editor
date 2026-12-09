/**
 * Fullscreen (1.5.0): the whole editor (toolbar, text, status bar) fills the window. Not the
 * browser's Fullscreen API: the page stays as it is underneath (no permission prompt, works
 * in iframes), its scrolling is paused while the editor covers it.
 *
 * The toolbar button toggles it (aria-pressed); Escape leaves it when nothing else (a menu,
 * a dialog) used the key first. Focus stays where it was.
 */
import { Icons } from './icons.js';

export interface FullscreenOptions {
  onChange?: (fullscreen: boolean) => void;
}

/** Editors in fullscreen: the page scroll is restored when the last one leaves. */
let active = 0;
let savedOverflow = '';

const svg = (path: string) => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="${path}" fill="currentColor"/></svg>`;

export class FullscreenToggle {
  readonly button: HTMLButtonElement;
  private on = false;
  private onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && this.on && !e.defaultPrevented) { e.preventDefault(); this.set(false); }
  };

  constructor(host: HTMLElement, private wrapper: HTMLElement, private options: FullscreenOptions = {}) {
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.setAttribute('aria-pressed', 'false');
    this.button.addEventListener('mousedown', (e) => e.preventDefault());
    this.button.addEventListener('click', () => this.set(!this.on));
    host.appendChild(this.button);
    wrapper.addEventListener('keydown', this.onKey);
    this.render();
  }

  get active() { return this.on; }

  set(on: boolean) {
    if (on === this.on) return;
    this.on = on;
    this.wrapper.classList.toggle('ae-fullscreen', on);
    if (on) {
      if (active++ === 0) { savedOverflow = document.documentElement.style.overflow; document.documentElement.style.overflow = 'hidden'; }
    } else if (--active === 0) {
      document.documentElement.style.overflow = savedOverflow;
    }
    this.render();
    // Escape is listened for inside the editor: entering by mouse leaves the focus where it
    // was (the button doesn't take it), so move it into the text.
    if (on && !this.wrapper.contains(document.activeElement)) {
      this.wrapper.querySelector<HTMLElement>('.editor-content')?.focus({ preventScroll: true });
    }
    this.options.onChange?.(on);
  }

  setDisabled(disabled: boolean) {
    this.button.disabled = disabled;
  }

  destroy() {
    this.set(false);
    this.wrapper.removeEventListener('keydown', this.onKey);
    this.button.remove();
  }

  private render() {
    const label = this.on ? 'Exit fullscreen' : 'Fullscreen';
    this.button.setAttribute('aria-pressed', String(this.on));
    this.button.setAttribute('aria-label', label);
    this.button.title = this.on ? 'Exit fullscreen (Esc)' : 'Fullscreen';
    this.button.innerHTML = svg(this.on ? Icons.fullscreenExit : Icons.fullscreen);
  }
}
