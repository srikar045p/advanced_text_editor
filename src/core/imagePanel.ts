/**
 * Image controls (1.5.0), framework-agnostic so React and Angular behave the same:
 *
 * - A toolbar button that opens "Insert image": choose files from the computer, or give an
 *   image address and its alt text.
 * - A bar under a selected (clicked) image: alt text, size, alignment, delete. It does not
 *   take focus when it appears, so Delete and the arrow keys keep working on the image.
 *
 * Messages (refused files, uploading) are shown in the panel and announced (role="status").
 */
import type { ImageAlign, ImageState } from './image.js';
import { Icons } from './icons.js';

export interface ImagePanelOptions {
  onFiles: (files: File[]) => Promise<unknown>;
  onUrl: (src: string, alt: string) => boolean;
  onAlt: (alt: string) => boolean;
  onWidth: (percent: number | null) => boolean;
  onAlign: (align: ImageAlign) => boolean;
  onDelete: () => boolean;
  /** Focus back on the selected image (Enter / Escape in the alt text). */
  onReturn: () => void;
  /** Where the selected image is on screen, or null. */
  imageRect: () => DOMRect | null;
  /** The visible part of the text area: the bar stays inside it. */
  viewRect: () => DOMRect | null;
  /** The editor's text area: the bar follows its scrolling. */
  content?: HTMLElement;
  /** The toolbar icon (SVG path). */
  icon: string;
}

const ACCEPT = 'image/png,image/jpeg,image/gif,image/webp';
const WIDTHS: (number | null)[] = [25, 50, 75, 100, null];
const ALIGNS: { value: ImageAlign; name: string; icon: string }[] = [
  { value: 'inline', name: 'In line', icon: Icons.imageInline }, { value: 'left', name: 'Left', icon: Icons.imageLeft },
  { value: 'center', name: 'Centre', icon: Icons.imageCenter }, { value: 'right', name: 'Right', icon: Icons.imageRight },
];
const icon = (path: string) => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="${path}" fill="currentColor"/></svg>`;
let uid = 0;

export class ImagePanel {
  readonly button: HTMLButtonElement;
  private dialog: HTMLDivElement;
  private fileInput: HTMLInputElement;
  private urlInput: HTMLInputElement;
  private altInput: HTMLInputElement;
  private status: HTMLDivElement;
  private bar: HTMLDivElement;
  private barAlt: HTMLInputElement;
  private barAltButton: HTMLButtonElement;
  private barAltRow: HTMLDivElement;
  private barStatus: HTMLDivElement;
  private target: ImageState | null = null;
  private open = false;
  private disabled = false;
  private frame = 0;
  private readonly id = `ae-image-${++uid}`;
  private onDocPointer = (e: Event) => {
    const t = e.target as Node;
    if (!this.dialog.contains(t) && !this.button.contains(t)) this.close(false);
  };
  private onViewportChange = (e: Event) => {
    if (e.target instanceof Node && (this.dialog.contains(e.target) || this.bar.contains(e.target))) return;
    if (this.open) this.close(this.dialog.contains(document.activeElement));
    this.scheduleBar();
  };

  constructor(host: HTMLElement, private options: ImagePanelOptions) {
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.title = 'Image';
    this.button.setAttribute('aria-label', 'Image');
    this.button.setAttribute('aria-haspopup', 'dialog');
    this.button.setAttribute('aria-expanded', 'false');
    this.button.setAttribute('aria-controls', this.id);
    this.button.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="${options.icon}" fill="currentColor"/></svg>`;

    // ── Insert dialog ──
    this.dialog = document.createElement('div');
    this.dialog.id = this.id;
    this.dialog.className = 'ae-image-panel';
    this.dialog.setAttribute('role', 'dialog');
    this.dialog.setAttribute('aria-label', 'Insert image');
    this.dialog.setAttribute('data-ae-no-tooltips', '');
    this.dialog.hidden = true;

    this.fileInput = document.createElement('input');
    this.fileInput.type = 'file';
    this.fileInput.accept = ACCEPT;
    this.fileInput.multiple = true;
    this.fileInput.hidden = true;
    this.fileInput.tabIndex = -1;
    this.fileInput.addEventListener('change', () => {
      const files = Array.from(this.fileInput.files || []);
      this.fileInput.value = '';
      if (files.length) this.addFiles(files);
    });
    const choose = this.textButton('Choose from computer…', () => this.fileInput.click());
    choose.classList.add('ae-image-primary');

    this.urlInput = this.input('Image address', 'https://…', 'url');
    this.altInput = this.input('Alt text (describes the image)', 'Alt text', 'text');
    const insert = this.textButton('Insert', () => this.insertUrl());
    const form = document.createElement('div');
    form.className = 'ae-image-url';
    form.append(this.urlInput, this.altInput, insert);
    form.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.target as Element).nodeName === 'INPUT') { e.preventDefault(); this.insertUrl(); } });

    this.status = document.createElement('div');
    this.status.className = 'ae-image-status';
    this.status.setAttribute('role', 'status');

    const or = document.createElement('div');
    or.className = 'ae-image-or';
    or.textContent = 'or by address';
    this.dialog.append(choose, this.fileInput, or, form, this.status);

    // ── Bar for a selected image ──
    this.bar = document.createElement('div');
    this.bar.className = 'ae-image-bar';
    this.bar.setAttribute('role', 'toolbar');
    this.bar.setAttribute('aria-label', 'Image options');
    this.bar.setAttribute('data-ae-no-tooltips', '');
    this.bar.hidden = true;
    // One compact row: alt text (behind a button), size, alignment, delete.
    this.barAltButton = this.textButton('Alt', () => this.toggleAlt(), 'Alt text');
    this.barAltButton.setAttribute('aria-expanded', 'false');
    this.barAlt = this.input('Alt text', 'Describe the image', 'text');
    this.barAlt.addEventListener('change', () => this.options.onAlt(this.barAlt.value));
    this.barAlt.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); this.options.onAlt(this.barAlt.value); this.toggleAlt(false); this.options.onReturn(); }
    });
    this.barAltRow = document.createElement('div');
    this.barAltRow.className = 'ae-image-alt-row';
    this.barAltRow.hidden = true;
    this.barAltRow.appendChild(this.barAlt);
    const sizes = this.group('Size', WIDTHS.map((w) => {
      const b = this.textButton(w ? `${w}%` : '1:1', () => this.options.onWidth(w), w ? `Width ${w}%` : 'Original size');
      b.dataset.width = w ? String(w) : '';
      b.setAttribute('aria-pressed', 'false');
      return b;
    }));
    const aligns = this.group('Alignment', ALIGNS.map((a) => {
      const b = this.iconButton(a.icon, () => this.options.onAlign(a.value), `Align ${a.name.toLowerCase()}`);
      b.dataset.align = a.value;
      b.setAttribute('aria-pressed', 'false');
      return b;
    }));
    const del = this.iconButton(Icons.trash, () => this.options.onDelete(), 'Delete image');
    del.classList.add('ae-image-delete');
    this.barStatus = document.createElement('div');
    this.barStatus.className = 'ae-image-status';
    this.barStatus.setAttribute('role', 'status');
    const sep = () => { const d = document.createElement('span'); d.className = 'ae-image-sep'; return d; };
    this.bar.append(this.barAltButton, sep(), sizes, sep(), aligns, sep(), del, this.barAltRow, this.barStatus);
    // Mouse on the bar's buttons keeps the editor's focus (the image stays selected).
    this.bar.addEventListener('mousedown', (e) => { if ((e.target as Element).nodeName !== 'INPUT') e.preventDefault(); });

    host.append(this.button, this.dialog, this.bar);
    this.button.addEventListener('mousedown', (e) => e.preventDefault());
    this.button.addEventListener('click', () => (this.open ? this.close(false) : this.show()));
    this.button.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); this.show(); } });
    this.dialog.addEventListener('mousedown', (e) => { if ((e.target as Element).nodeName !== 'INPUT') e.preventDefault(); });
    for (const el of [this.dialog, this.bar]) {
      el.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        if (el === this.dialog) this.close(true);
        else { this.barAlt.value = this.target?.alt ?? ''; this.toggleAlt(false); this.options.onReturn(); }
      });
    }
    window.addEventListener('scroll', this.onViewportChange, true);
    window.addEventListener('resize', this.onViewportChange);
    // Its own scroll events too (WebKit doesn't pass element scrolls to window capture listeners).
    options.content?.addEventListener('scroll', this.onContentScroll);
  }

  private onContentScroll = () => this.scheduleBar();

  /** The selected image (from the editor's state), or null. */
  setTarget(target: ImageState | null) {
    this.target = target;
    if (target) {
      if (document.activeElement !== this.barAlt) this.barAlt.value = target.alt;
      this.barAltButton.setAttribute('aria-pressed', String(!!target.alt));
      this.bar.querySelectorAll<HTMLButtonElement>('button[data-width]').forEach((b) =>
        b.setAttribute('aria-pressed', String(b.dataset.width === String(target.width ?? ''))));
      this.bar.querySelectorAll<HTMLButtonElement>('button[data-align]').forEach((b) =>
        b.setAttribute('aria-pressed', String(b.dataset.align === target.align)));
    } else {
      this.barStatus.textContent = '';
      this.toggleAlt(false);
    }
    this.button.classList.toggle('active', !!target);
    this.scheduleBar();
  }

  /** Shows a message (e.g. why a file was refused) in the open dialog or the image bar. */
  showMessage(message: string) {
    (this.open ? this.status : this.target ? this.barStatus : this.status).textContent = message;
  }

  setDisabled(disabled: boolean) {
    this.disabled = disabled;
    this.button.disabled = disabled;
    [this.dialog, this.bar].forEach((el) => el.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input').forEach((b) => { b.disabled = disabled; }));
    if (disabled) this.close(false);
    this.scheduleBar();
  }

  destroy() {
    this.close(false);
    cancelAnimationFrame(this.frame);
    window.removeEventListener('scroll', this.onViewportChange, true);
    window.removeEventListener('resize', this.onViewportChange);
    this.options.content?.removeEventListener('scroll', this.onContentScroll);
    this.button.remove();
    this.dialog.remove();
    this.bar.remove();
  }

  private async addFiles(files: File[]) {
    this.status.textContent = files.length > 1 ? `Adding ${files.length} images…` : 'Adding image…';
    const before = this.status.textContent;
    await this.options.onFiles(files);
    // A refused file has put its reason in the status; otherwise we're done.
    if (this.status.textContent === before) { this.status.textContent = ''; this.close(false); }
  }

  private insertUrl() {
    const src = this.urlInput.value.trim();
    if (!src) { this.urlInput.focus(); return; }
    if (this.options.onUrl(src, this.altInput.value)) {
      this.urlInput.value = '';
      this.altInput.value = '';
      this.status.textContent = '';
      this.close(false);
    } else if (!this.status.textContent) {
      this.status.textContent = 'This image address is not allowed (use https://…).';
    }
  }

  private input(label: string, placeholder: string, type: string) {
    const i = document.createElement('input');
    i.type = type;
    i.placeholder = placeholder;
    i.setAttribute('aria-label', label);
    i.maxLength = type === 'url' ? 2048 : 500;
    i.autocomplete = 'off';
    return i;
  }

  private group(label: string, items: HTMLElement[]) {
    const g = document.createElement('div');
    g.className = 'ae-image-group';
    g.setAttribute('role', 'group');
    g.setAttribute('aria-label', label);
    g.append(...items);
    return g;
  }

  private toggleAlt(show = this.barAltRow.hidden) {
    this.barAltRow.hidden = !show;
    this.barAltButton.setAttribute('aria-expanded', String(show));
    if (show) this.barAlt.focus();
    this.scheduleBar();
  }

  private iconButton(path: string, onClick: () => unknown, name: string) {
    const b = this.textButton('', onClick, name);
    b.classList.add('ae-image-icon');
    b.innerHTML = icon(path);
    return b;
  }

  private textButton(text: string, onClick: () => unknown, name?: string) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ae-image-option';
    b.textContent = text;
    if (name) { b.setAttribute('aria-label', name); b.title = name; }
    b.addEventListener('click', () => { onClick(); });
    return b;
  }

  private show() {
    if (this.disabled) return;
    if (!this.open) {
      this.open = true;
      this.dialog.hidden = false;
      this.button.setAttribute('aria-expanded', 'true');
      document.addEventListener('pointerdown', this.onDocPointer, true);
    }
    this.status.textContent = '';
    this.place(this.dialog, this.button.getBoundingClientRect(), false);
    this.dialog.querySelector<HTMLButtonElement>('button')?.focus();
  }

  private close(returnFocus: boolean) {
    if (!this.open) return;
    this.open = false;
    this.dialog.hidden = true;
    this.button.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', this.onDocPointer, true);
    if (returnFocus) this.button.focus();
  }

  private scheduleBar() {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      const rect = this.target && !this.disabled ? this.options.imageRect() : null;
      const view = this.options.viewRect();
      // Only while some of the image is visible in the text area.
      const visible = !!rect && !!view && rect.bottom > view.top && rect.top < view.bottom && rect.bottom > 0 && rect.top < window.innerHeight;
      // Keep it open while the user types alt text, even if a re-render briefly drops the target.
      if (!visible && this.bar.contains(document.activeElement)) return;
      this.bar.hidden = !visible;
      if (visible && rect && view) this.placeBar(rect, view);
    });
  }

  /**
   * Under the image, centred, inside the visible text area: when the image's bottom is
   * scrolled out (or there's no room under it), the bar sits at the bottom of the visible
   * area, over the image, so it never floats over the toolbar or the rest of the page.
   */
  private placeBar(r: DOMRect, view: DOMRect) {
    const el = this.bar;
    const w = el.offsetWidth || 360;
    const h = el.offsetHeight || 40;
    const bottomLimit = Math.min(view.bottom, window.innerHeight) - h - 4;
    const topLimit = Math.max(view.top, 0) + 4;
    let top = r.bottom + 8;
    if (top > bottomLimit) top = Math.min(r.bottom, bottomLimit + 4) - h - 8;
    top = Math.max(topLimit, Math.min(top, bottomLimit));
    const left = r.left + r.width / 2 - w / 2;
    Object.assign(el.style, {
      left: `${Math.round(Math.max(Math.max(view.left, 4), Math.min(left, Math.min(view.right, window.innerWidth) - w - 4)))}px`,
      top: `${Math.round(top)}px`,
      bottom: '',
    });
  }

  /** Below the anchor (centred for an image), fixed, kept inside the window. */
  private place(el: HTMLElement, r: DOMRect, centred: boolean) {
    const w = el.offsetWidth || 280;
    const h = el.offsetHeight || 120;
    const left = centred ? r.left + r.width / 2 - w / 2 : r.left;
    const up = window.innerHeight - r.bottom < h + 8 && r.top > window.innerHeight - r.bottom;
    Object.assign(el.style, {
      left: `${Math.round(Math.max(4, Math.min(left, window.innerWidth - w - 4)))}px`,
      top: up ? '' : `${Math.round(r.bottom + 8)}px`,
      bottom: up ? `${Math.round(window.innerHeight - r.top + 8)}px` : '',
    });
  }
}
