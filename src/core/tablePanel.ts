/**
 * Table controls, framework-agnostic so React and Angular behave the same:
 *
 * - A toolbar button. Outside a table it opens a size picker (arrow keys or the mouse pick
 *   rows × columns, Enter / click inserts). Inside a table it opens the table options.
 * - A gear at the top-right corner of every table while the editor is editable (never part
 *   of the content), which opens the options of that table next to it.
 *
 * The options are for the whole table: header row / column, caption, borders, width, column
 * width, delete. Row, column and cell controls are in the main toolbar (tableCellBar.ts).
 *
 * The options are plain buttons (Tab / Enter / Space); Escape closes and returns focus.
 * Every command goes through the editor (one undo step each); the editor's state comes back
 * through setTarget and updates the pressed buttons.
 */
import type { TableState, InsertTableOptions } from './table.js';
import type { EditorCore } from './EditorCore.js';
import { Icons } from './icons.js';

export type TableCommand =
  | 'rowAbove' | 'rowBelow' | 'deleteRow'
  | 'colLeft' | 'colRight' | 'deleteCol'
  | 'merge' | 'split'
  | 'headerRow' | 'headerColumn' | 'caption' | 'borders'
  | 'narrower' | 'wider' | 'deleteTable';

/** Runs a panel command on the editor (shared by the React and Angular wrappers). */
export function runTableCommand(editor: EditorCore, command: TableCommand): boolean {
  const t = editor.checkSelectionState().table;
  switch (command) {
    case 'rowAbove': return editor.insertTableRow('above');
    case 'rowBelow': return editor.insertTableRow('below');
    case 'deleteRow': return editor.deleteTableRow();
    case 'colLeft': return editor.insertTableColumn('left');
    case 'colRight': return editor.insertTableColumn('right');
    case 'deleteCol': return editor.deleteTableColumn();
    case 'merge': return editor.mergeTableCells();
    case 'split': return editor.splitTableCell();
    case 'headerRow': return editor.toggleTableHeaderRow();
    case 'headerColumn': return editor.toggleTableHeaderColumn();
    case 'caption': return editor.toggleTableCaption();
    case 'borders': return editor.setTableBorders(!t?.borders);
    case 'narrower': return editor.resizeTableColumn(-5);
    case 'wider': return editor.resizeTableColumn(5);
    case 'deleteTable': return editor.deleteTable();
  }
}

export interface TablePanelOptions {
  onInsert: (o: InsertTableOptions) => boolean;
  onCommand: (command: TableCommand) => boolean;
  onWidth: (width: number | null) => boolean;
  /** Where each table of the editor is on screen (its visible part), or null when hidden. */
  tableRects: () => (DOMRect | null)[];
  /** Puts the caret in table `index` (if it isn't there already). */
  focusTable: (index: number) => boolean;
  /** The toolbar icon (SVG path). */
  icon: string;
  /** The editor's text area: the gears follow its changes (tables added, removed, resized). */
  content?: HTMLElement;
}

const PICK_ROWS = 8;
const PICK_COLS = 10;
const WIDTHS: (number | null)[] = [100, 75, 50, null];
const GEAR = 22;
const svg = (path: string, size = 18) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path d="${path}" fill="currentColor"/></svg>`;
let uid = 0;

export class TablePanel {
  readonly button: HTMLButtonElement;
  private gears: HTMLButtonElement[] = [];
  private gearLayer: HTMLDivElement;
  private panel: HTMLDivElement;
  private insertView: HTMLDivElement;
  private editView: HTMLDivElement;
  private picker: HTMLDivElement;
  private pickerCells: HTMLElement[] = [];
  private pickerLabel: HTMLDivElement;
  private headerBox: HTMLInputElement;
  private size = { rows: 3, cols: 3 };
  private target: TableState | null = null;
  private open: 'insert' | 'edit' | null = null;
  /** The gear the options were opened from (they follow it), or null for the toolbar button. */
  private anchorGear: number | null = null;
  private disabled = false;
  private frame = 0;
  private readonly id = `ae-table-${++uid}`;
  private observers: { disconnect(): void }[] = [];
  private onDocPointer = (e: Event) => {
    const t = e.target as Node;
    if (!this.panel.contains(t) && !this.button.contains(t) && !this.gearLayer.contains(t)) this.close(false);
  };
  private onViewportChange = (e: Event) => {
    if (e.target instanceof Node && this.panel.contains(e.target)) return;
    this.refresh();
  };

  constructor(host: HTMLElement, private options: TablePanelOptions) {
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.title = 'Table';
    this.button.setAttribute('aria-label', 'Table');
    this.button.setAttribute('aria-haspopup', 'dialog');
    this.button.setAttribute('aria-expanded', 'false');
    this.button.setAttribute('aria-controls', this.id);
    this.button.innerHTML = svg(options.icon);

    this.gearLayer = document.createElement('div');
    this.gearLayer.className = 'ae-table-gears';
    this.gearLayer.setAttribute('data-ae-no-tooltips', '');

    this.panel = document.createElement('div');
    this.panel.id = this.id;
    this.panel.className = 'ae-table-panel';
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('data-ae-no-tooltips', '');
    this.panel.hidden = true;

    // ── Insert: size picker ──
    this.insertView = document.createElement('div');
    this.picker = document.createElement('div');
    this.picker.className = 'ae-table-picker';
    this.picker.tabIndex = 0;
    this.picker.setAttribute('role', 'slider');
    this.picker.setAttribute('aria-roledescription', 'table size picker');
    this.picker.setAttribute('aria-label', 'Table size: arrow keys choose rows and columns, Enter inserts');
    this.picker.style.gridTemplateColumns = `repeat(${PICK_COLS}, 1fr)`;
    for (let r = 1; r <= PICK_ROWS; r++) {
      for (let c = 1; c <= PICK_COLS; c++) {
        const cell = document.createElement('span');
        cell.className = 'ae-table-picker-cell';
        cell.dataset.r = String(r);
        cell.dataset.c = String(c);
        this.pickerCells.push(cell);
      }
    }
    this.picker.append(...this.pickerCells);
    this.picker.addEventListener('mouseover', (e) => {
      const c = (e.target as HTMLElement).closest<HTMLElement>('.ae-table-picker-cell');
      if (c) this.setSize(Number(c.dataset.r), Number(c.dataset.c));
    });
    this.picker.addEventListener('click', (e) => {
      const c = (e.target as HTMLElement).closest<HTMLElement>('.ae-table-picker-cell');
      if (c) { this.setSize(Number(c.dataset.r), Number(c.dataset.c)); this.insert(); }
    });
    this.picker.addEventListener('keydown', (e) => {
      const { rows, cols } = this.size;
      const moves: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
      if (moves[e.key]) { e.preventDefault(); this.setSize(rows + moves[e.key][0], cols + moves[e.key][1]); }
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.insert(); }
    });
    this.pickerLabel = document.createElement('div');
    this.pickerLabel.className = 'ae-table-picker-label';
    this.pickerLabel.setAttribute('aria-hidden', 'true');
    const header = document.createElement('label');
    header.className = 'ae-table-check';
    this.headerBox = document.createElement('input');
    this.headerBox.type = 'checkbox';
    this.headerBox.checked = true;
    header.append(this.headerBox, document.createTextNode(' Header row'));
    const insertBtn = this.textButton('Insert table', () => this.insert());
    insertBtn.classList.add('ae-table-primary');
    this.insertView.append(this.heading('Insert table'), this.picker, this.pickerLabel, header, insertBtn);

    // ── Edit: options for the whole table ──
    this.editView = document.createElement('div');
    const cmd = (label: string, c: TableCommand, pressedKey?: keyof TableState, name?: string) => {
      const b = this.textButton(label, () => this.options.onCommand(c), name);
      b.dataset.cmd = c;
      if (pressedKey) { b.dataset.pressed = pressedKey; b.setAttribute('aria-pressed', 'false'); }
      return b;
    };
    this.group(this.editView, 'Table', [cmd('Header row', 'headerRow', 'headerRow'), cmd('Header column', 'headerColumn', 'headerColumn'),
      cmd('Caption', 'caption', 'caption'), cmd('Borders', 'borders', 'borders')]);
    this.group(this.editView, 'Table width', WIDTHS.map((w) => {
      const b = this.textButton(w ? `${w}%` : 'Auto', () => this.options.onWidth(w), w ? `Width ${w}%` : 'Automatic width');
      b.dataset.width = w ? String(w) : '';
      b.setAttribute('aria-pressed', 'false');
      return b;
    }));
    this.group(this.editView, 'Column width', [cmd('Narrower', 'narrower', undefined, 'Column narrower'), cmd('Wider', 'wider', undefined, 'Column wider')]);
    const del = cmd('Delete table', 'deleteTable');
    del.classList.add('ae-table-delete');
    this.editView.appendChild(del);

    this.panel.append(this.insertView, this.editView);
    host.append(this.button, this.gearLayer, this.panel);

    // Mouse: the editor keeps focus and its selection.
    this.button.addEventListener('mousedown', (e) => e.preventDefault());
    this.button.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); this.show(null); } });
    this.button.addEventListener('click', () => (this.open ? this.close(false) : this.show(null)));
    this.panel.addEventListener('mousedown', (e) => {
      // Keep the editor's selection, except for the picker and checkbox, which take focus.
      if (!(e.target as Element).closest('.ae-table-picker, input')) e.preventDefault();
    });
    this.panel.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(true); }
    });
    window.addEventListener('scroll', this.onViewportChange, true);
    window.addEventListener('resize', this.onViewportChange);
    if (options.content) {
      const again = () => this.refresh();
      // Its own scroll events too (WebKit doesn't pass element scrolls to window capture listeners).
      options.content.addEventListener('scroll', again);
      this.observers.push({ disconnect: () => options.content!.removeEventListener('scroll', again) });
      if (typeof MutationObserver !== 'undefined') {
        const m = new MutationObserver(again);
        m.observe(options.content, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'contenteditable'] });
        this.observers.push(m);
      }
      if (typeof ResizeObserver !== 'undefined') {
        const r = new ResizeObserver(again);
        r.observe(options.content);
        this.observers.push(r);
      }
    }
    this.setSize(3, 3);
    this.render();
  }

  /** The caret's table (from the editor's state), or null. */
  setTarget(target: TableState | null) {
    this.target = target;
    // Close rather than swap the contents under the user: table options with the caret gone
    // from the table, or the size picker once the caret is in one.
    if ((this.open === 'edit' && !target) || (this.open === 'insert' && target)) this.close(false);
    this.render();
    this.refresh();
  }

  /** Re-places the gears (call after content changes: tables added, removed or resized). */
  refresh() {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.placeGears());
  }

  setDisabled(disabled: boolean) {
    this.disabled = disabled;
    this.button.disabled = disabled;
    this.panel.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input').forEach((b) => { b.disabled = disabled; });
    if (disabled) this.close(false);
    this.refresh();
  }

  destroy() {
    this.close(false);
    cancelAnimationFrame(this.frame);
    window.removeEventListener('scroll', this.onViewportChange, true);
    window.removeEventListener('resize', this.onViewportChange);
    this.observers.forEach((o) => o.disconnect());
    this.button.remove();
    this.gearLayer.remove();
    this.panel.remove();
  }

  private heading(text: string) {
    const h = document.createElement('div');
    h.className = 'ae-table-heading';
    h.textContent = text;
    return h;
  }

  private group(parent: HTMLElement, label: string, items: HTMLElement[]) {
    const g = document.createElement('div');
    g.className = 'ae-table-group';
    g.setAttribute('role', 'group');
    g.setAttribute('aria-label', label);
    g.append(...items);
    parent.append(this.heading(label), g);
  }

  private textButton(text: string, onClick: () => unknown, name?: string) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ae-table-option';
    b.textContent = text;
    if (name) { b.setAttribute('aria-label', name); b.title = name; }
    b.addEventListener('click', () => { onClick(); });
    return b;
  }

  private setSize(rows: number, cols: number) {
    this.size = { rows: Math.max(1, Math.min(PICK_ROWS, rows)), cols: Math.max(1, Math.min(PICK_COLS, cols)) };
    const { rows: r, cols: c } = this.size;
    for (const cell of this.pickerCells) cell.classList.toggle('ae-on', Number(cell.dataset.r) <= r && Number(cell.dataset.c) <= c);
    this.pickerLabel.textContent = `${r} × ${c}`;
    this.picker.setAttribute('aria-valuetext', `${r} rows by ${c} columns`);
  }

  private insert() {
    if (this.options.onInsert({ rows: this.size.rows, cols: this.size.cols, headerRow: this.headerBox.checked })) this.close(false);
  }

  private render() {
    const t = this.target;
    const edit = this.open ? this.open === 'edit' : !!t;
    this.insertView.hidden = edit;
    this.editView.hidden = !edit;
    this.panel.setAttribute('aria-label', edit ? 'Table options' : 'Insert table');
    this.button.classList.toggle('active', !!t);
    if (!t) return;
    this.editView.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
      if (b.dataset.pressed) b.setAttribute('aria-pressed', String(!!t[b.dataset.pressed as keyof TableState]));
      if (b.dataset.width !== undefined) b.setAttribute('aria-pressed', String(String(t.width ?? '') === b.dataset.width));
    });
  }

  /** gear: the table's gear the options open from; null: the toolbar button. */
  private show(gear: number | null) {
    if (this.disabled) return;
    if (gear !== null && !this.options.focusTable(gear)) return;
    this.anchorGear = gear;
    this.open = gear !== null || this.target ? 'edit' : 'insert';
    this.panel.hidden = false;
    this.button.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', this.onDocPointer, true);
    this.render();
    this.place(gear !== null ? this.gears[gear].getBoundingClientRect() : this.button.getBoundingClientRect(), gear !== null);
    (this.open === 'edit' ? this.editView.querySelector<HTMLButtonElement>('button:not(:disabled)') : this.picker)?.focus();
  }

  private close(returnFocus: boolean) {
    if (!this.open) return;
    const gear = this.anchorGear;
    this.open = null;
    this.anchorGear = null;
    this.panel.hidden = true;
    this.button.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', this.onDocPointer, true);
    this.render();
    if (returnFocus) (gear !== null && this.gears[gear] && !this.gears[gear].hidden ? this.gears[gear] : this.button).focus();
  }

  /** One gear per table, at its top-right corner, while the table is visible. */
  private placeGears() {
    const rects = this.disabled ? [] : this.options.tableRects();
    while (this.gears.length < rects.length) {
      const index = this.gears.length;
      const g = document.createElement('button');
      g.type = 'button';
      g.className = 'ae-table-gear';
      g.title = 'Table options';
      g.setAttribute('aria-label', 'Table options');
      g.setAttribute('aria-haspopup', 'dialog');
      g.setAttribute('aria-controls', this.id);
      g.innerHTML = svg(Icons.gear, 16);
      g.addEventListener('mousedown', (e) => e.preventDefault());
      g.addEventListener('click', () => (this.open && this.anchorGear === index ? this.close(false) : this.show(index)));
      this.gearLayer.appendChild(g);
      this.gears.push(g);
    }
    while (this.gears.length > rects.length) this.gears.pop()!.remove();
    rects.forEach((rect, i) => {
      const g = this.gears[i];
      const visible = !!rect && rect.width > 0 && rect.bottom > 0 && rect.top < window.innerHeight;
      g.hidden = !visible;
      if (!visible || !rect) return;
      // Just above the table's top-right corner; inside the table when there's no room above.
      const top = rect.top - GEAR - 2 >= 0 ? rect.top - GEAR - 2 : rect.top + 2;
      g.style.left = `${Math.round(Math.max(4, Math.min(rect.right - GEAR, window.innerWidth - GEAR - 4)))}px`;
      g.style.top = `${Math.round(top)}px`;
    });
    if (this.open) {
      if (this.anchorGear !== null) {
        const g = this.gears[this.anchorGear];
        if (g && !g.hidden) this.place(g.getBoundingClientRect(), true);
        else this.close(this.panel.contains(document.activeElement));
      } else {
        this.place(this.button.getBoundingClientRect());
      }
    }
  }

  /** Below the anchor (its right edge for a gear), fixed, kept inside the window. */
  private place(r: DOMRect, alignRight = false) {
    const w = this.panel.offsetWidth || 260;
    const h = this.panel.offsetHeight || 300;
    const up = window.innerHeight - r.bottom < h + 8 && r.top > window.innerHeight - r.bottom;
    Object.assign(this.panel.style, {
      left: `${Math.round(Math.max(4, Math.min(alignRight ? r.right - w : r.left, window.innerWidth - w - 4)))}px`,
      top: up ? '' : `${Math.round(r.bottom + 6)}px`,
      bottom: up ? `${Math.round(window.innerHeight - r.top + 6)}px` : '',
    });
  }
}
