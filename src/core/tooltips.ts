/**
 * Styled toolbar tooltips that replace the browser's title boxes (WCAG 1.4.13: dismissible,
 * hoverable, persistent).
 *
 * Toolbar controls are written with plain titles ("Bold (Ctrl+B)"). While installed, this
 * turns each into: accessible name "Bold" (aria-label), the shortcut as its description
 * (aria-describedby; ⌘ on Mac), and one themed tooltip ("Bold ⌘B"). The title is removed,
 * so nothing is read twice; uninstalling puts everything back.
 *
 * Shown after ~400 ms of hovering, right away on keyboard focus; stays while the pointer
 * moves onto it; Escape hides it; positioned (fixed) inside the editor's edges, so the
 * editor's overflow-hidden frame can't clip it.
 */

const HOVER_DELAY = 400;
const HIDE_DELAY = 120;
const SWITCH_DELAY = 80;

function isMac(): boolean {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const platform = nav.userAgentData?.platform || navigator.platform || navigator.userAgent;
  return /mac|iphone|ipad|ipod/i.test(platform);
}

/** "Ctrl+B" → "⌘B" on Mac. Redo is ⌘⇧Z there (Ctrl+Y elsewhere). */
export function shortcutLabel(shortcut: string, mac = isMac()): string {
  if (!mac) return shortcut;
  if (/^Ctrl\+Y$/i.test(shortcut)) return '⌘⇧Z';
  return shortcut.replace(/Ctrl\+/gi, '⌘').replace(/Shift\+/gi, '⇧').replace(/Alt\+/gi, '⌥');
}

let uid = 0;

interface Changed { el: HTMLElement; title: string; labelled: HTMLElement | null; addedLabel: boolean; describedBy: string | null }

export class Tooltips {
  private tip: HTMLDivElement;
  private descriptions: HTMLDivElement;
  private changed: Changed[] = [];
  private targets = new Map<HTMLElement, { text: string }>();
  private observer: MutationObserver;
  private current: HTMLElement | null = null;
  private showTimer = 0;
  private hideTimer = 0;
  private readonly id = `ae-tip-${++uid}`;
  private readonly mac = isMac();

  /**
   * @param toolbar the controls' container
   * @param frame tooltips stay inside this element's left/right edges (the editor wrapper)
   */
  constructor(private toolbar: HTMLElement, private frame: HTMLElement) {
    this.tip = document.createElement('div');
    this.tip.className = 'ae-tooltip';
    this.tip.id = this.id;
    this.tip.setAttribute('role', 'tooltip');
    this.tip.hidden = true;
    this.descriptions = document.createElement('div');
    this.descriptions.hidden = true; // referenced by aria-describedby; hidden text is still used
    frame.append(this.tip, this.descriptions);

    this.scan(toolbar);
    this.observer = new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === 'attributes') this.convert(r.target as HTMLElement);
        else r.addedNodes.forEach((n) => { if (n.nodeType === Node.ELEMENT_NODE) this.scan(n as HTMLElement); });
      }
    });
    this.observer.observe(toolbar, { subtree: true, childList: true, attributes: true, attributeFilter: ['title'] });

    toolbar.addEventListener('pointerover', this.onOver);
    toolbar.addEventListener('pointerout', this.onOut);
    toolbar.addEventListener('focusin', this.onFocusIn);
    toolbar.addEventListener('focusout', this.onFocusOut);
    toolbar.addEventListener('pointerdown', this.onPress, true);
    this.tip.addEventListener('pointerenter', this.onTipEnter);
    this.tip.addEventListener('pointerleave', this.scheduleHide);
    document.addEventListener('keydown', this.onKey, true);
  }

  /** Removes the tooltips and puts back the original titles and attributes. */
  destroy() {
    this.observer.disconnect();
    this.hide();
    this.toolbar.removeEventListener('pointerover', this.onOver);
    this.toolbar.removeEventListener('pointerout', this.onOut);
    this.toolbar.removeEventListener('focusin', this.onFocusIn);
    this.toolbar.removeEventListener('focusout', this.onFocusOut);
    this.toolbar.removeEventListener('pointerdown', this.onPress, true);
    document.removeEventListener('keydown', this.onKey, true);
    for (const c of this.changed) {
      c.el.setAttribute('title', c.title);
      c.el.removeAttribute('data-ae-title');
      if (c.labelled && c.addedLabel) c.labelled.removeAttribute('aria-label');
      if (c.labelled) {
        if (c.describedBy === null) c.labelled.removeAttribute('aria-describedby');
        else c.labelled.setAttribute('aria-describedby', c.describedBy);
      }
    }
    this.changed = [];
    this.targets.clear();
    this.tip.remove();
    this.descriptions.remove();
  }

  private scan(root: HTMLElement) {
    if (root.hasAttribute('title')) this.convert(root);
    root.querySelectorAll<HTMLElement>('[title]').forEach((el) => this.convert(el));
  }

  private convert(el: HTMLElement) {
    const title = el.getAttribute('title');
    if (!title) return;
    // Pop-up panels (colour swatches): their controls are named already, and a tooltip
    // would cover the neighbouring swatches. They keep the browser's own title.
    if (el.closest('[data-ae-no-tooltips]')) return;
    const m = /^(.*?)\s*\(((?:Ctrl|Shift|Alt)\+[^)]+)\)$/.exec(title);
    const name = (m ? m[1] : title).trim();
    const shortcut = m ? shortcutLabel(m[2], this.mac) : '';

    // A wrapper with a title (the colour pickers) names its focusable control.
    const focusable = el.matches('button, select, input, [tabindex]')
      ? el
      : el.querySelector<HTMLElement>('button, select, input, [tabindex]');
    const record: Changed = { el, title, labelled: focusable, addedLabel: false, describedBy: focusable?.getAttribute('aria-describedby') ?? null };
    if (focusable) {
      if (!focusable.hasAttribute('aria-label') && !focusable.hasAttribute('aria-labelledby')) {
        focusable.setAttribute('aria-label', name);
        record.addedLabel = true;
      }
      if (shortcut) {
        const d = document.createElement('span');
        d.id = `${this.id}-d${this.descriptions.childElementCount}`;
        d.textContent = shortcut;
        this.descriptions.appendChild(d);
        focusable.setAttribute('aria-describedby', [record.describedBy, d.id].filter(Boolean).join(' '));
      }
    }
    el.setAttribute('data-ae-title', title);
    el.removeAttribute('title');
    this.changed.push(record);
    const text = shortcut ? `${name}  ${shortcut}` : name;
    this.targets.set(el, { text });
    if (focusable && focusable !== el) this.targets.set(focusable, { text });
  }

  private targetOf(node: EventTarget | null): HTMLElement | null {
    for (let n = node as HTMLElement | null; n && n !== this.toolbar; n = n.parentElement) {
      if (this.targets.has(n)) return n;
    }
    return null;
  }

  private onOver = (e: PointerEvent) => {
    const t = this.targetOf(e.target);
    if (!t) return;
    this.cancelHide();
    if (t === this.current) return;
    clearTimeout(this.showTimer);
    // Moving between buttons while a tooltip is open switches quickly, but not at once: the
    // pointer may only be crossing a button on its way onto the open tooltip (WCAG 1.4.13).
    this.showTimer = window.setTimeout(() => this.show(t), this.current ? SWITCH_DELAY : HOVER_DELAY);
  };

  private onOut = (e: PointerEvent) => {
    const t = this.targetOf(e.target);
    if (!t || t.contains(e.relatedTarget as Node)) return;
    clearTimeout(this.showTimer);
    this.scheduleHide();
  };

  private onFocusIn = (e: FocusEvent) => {
    const t = this.targetOf(e.target);
    if (!t) return;
    let keyboard = true;
    try { keyboard = (e.target as Element).matches(':focus-visible'); } catch { /* older engines */ }
    if (keyboard) { clearTimeout(this.showTimer); this.cancelHide(); this.show(t); }
  };

  private onFocusOut = () => this.hide();
  private onPress = () => { clearTimeout(this.showTimer); this.hide(); };

  private onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && this.current) this.hide(); // the key still does its normal job
  };

  private cancelHide = () => clearTimeout(this.hideTimer);
  /** Reached the tooltip: keep it, and drop a switch to a button crossed on the way. */
  private onTipEnter = () => { clearTimeout(this.hideTimer); clearTimeout(this.showTimer); };
  private scheduleHide = () => {
    clearTimeout(this.hideTimer);
    this.hideTimer = window.setTimeout(() => this.hide(), HIDE_DELAY);
  };

  private show(target: HTMLElement) {
    const info = this.targets.get(target);
    if (!info || !target.isConnected) return;
    this.current = target;
    this.tip.textContent = info.text;
    this.tip.hidden = false;
    this.tip.style.left = '0px';
    this.tip.style.top = '0px';
    const r = target.getBoundingClientRect();
    const f = this.frame.getBoundingClientRect();
    const w = this.tip.offsetWidth;
    const h = this.tip.offsetHeight;
    const minLeft = Math.max(4, f.left + 4);
    const maxLeft = Math.min(window.innerWidth - 4, f.right - 4) - w;
    const left = Math.max(minLeft, Math.min(maxLeft, r.left + r.width / 2 - w / 2));
    const below = r.bottom + 6;
    const top = below + h > window.innerHeight - 4 ? r.top - 6 - h : below;
    this.tip.style.left = `${Math.round(left)}px`;
    this.tip.style.top = `${Math.round(top)}px`;
  }

  private hide() {
    clearTimeout(this.showTimer);
    clearTimeout(this.hideTimer);
    this.current = null;
    this.tip.hidden = true;
  }
}
