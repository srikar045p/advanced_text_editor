/**
 * Table controls, framework-agnostic so React and Angular behave the same:
 *
 * - A toolbar button. Outside a table it opens a size picker (arrow keys or the mouse pick
 *   rows × columns, Enter / click inserts). Inside a table it opens the table options.
 * - A small "Table" button that floats at the top-right corner of the table while the caret
 *   is in it, and opens the same options next to the table.
 *
 * The options are plain buttons (Tab / Enter / Space); Escape closes and returns focus.
 * Every command goes through the editor (one undo step each); the editor's state comes back
 * through setTarget and updates the pressed buttons.
 */
import type { TableState, InsertTableOptions } from './table.js';
import type { EditorCore } from './EditorCore.js';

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
  onCellBackground: (color: string | null) => boolean;
  onCellAlign: (align: 'left' | 'center' | 'right' | null, valign: 'top' | 'middle' | 'bottom' | null) => boolean;
  /** Where the caret's table is on screen, or null. */
  tableRect: () => DOMRect | null;
  /** The toolbar icon (SVG path). */
  icon: string;
}

const PICK_ROWS = 8;
const PICK_COLS = 10;
const CELL_COLORS: { value: string; name: string }[] = [
  { value: '#f3f4f6', name: 'Grey' }, { value: '#fee2e2', name: 'Red' }, { value: '#ffedd5', name: 'Orange' },
  { value: '#fef9c3', name: 'Yellow' }, { value: '#dcfce7', name: 'Green' }, { value: '#dbeafe', name: 'Blue' },
  { value: '#ede9fe', name: 'Purple' },
];
const WIDTHS: (number | null)[] = [100, 75, 50, null];
const svg = (path: string, size = 18) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path d="${path}" fill="currentColor"/></svg>`;
let uid = 0;

export class TablePanel {
  readonly button: HTMLButtonElement;
  /** Floats at the table's corner while the caret is in a table. */
  readonly corner: HTMLButtonElement;
  private panel: HTMLDivElement;
  private insertView: HTMLDivElement;
  private editView: HTMLDivElement;
  private picker: HTMLDivElement;
  private pickerCells: HTMLElement[] = [];
  private pickerLabel: HTMLDivElement;
  private headerBox: HTMLInputElement;
  private size = { rows: 3, cols: 3 };
  private target: TableState | null = null;
  private open = false;
  private openedFromTable = false;
  private disabled = false;
  private frame = 0;
  private readonly id = `ae-table-${++uid}`;
  private onDocPointer = (e: Event) => {
    const t = e.target as Node;
    if (!this.panel.contains(t) && !this.button.contains(t) && !this.corner.contains(t)) this.close(false);
  };
  // Scrolling or resizing moves the panel with what it opened from (the table's corner or the
  // toolbar button) rather than closing it.
  private onViewportChange = (e: Event) => {
    if (e.target instanceof Node && this.panel.contains(e.target)) return;
    this.scheduleCorner();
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

    this.corner = document.createElement('button');
    this.corner.type = 'button';
    this.corner.className = 'ae-table-corner';
    this.corner.textContent = 'Table';
    this.corner.title = 'Table options';
    this.corner.setAttribute('aria-label', 'Table options');
    this.corner.setAttribute('aria-haspopup', 'dialog');
    this.corner.setAttribute('aria-controls', this.id);
    this.corner.setAttribute('data-ae-no-tooltips', '');
    this.corner.hidden = true;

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

    // ── Edit: table options ──
    this.editView = document.createElement('div');
    const cmd = (label: string, c: TableCommand, pressedKey?: keyof TableState) => {
      const b = this.textButton(label, () => this.options.onCommand(c));
      b.dataset.cmd = c;
      if (pressedKey) { b.dataset.pressed = pressedKey; b.setAttribute('aria-pressed', 'false'); }
      return b;
    };
    this.group(this.editView, 'Rows', [cmd('Insert above', 'rowAbove'), cmd('Insert below', 'rowBelow'), cmd('Delete row', 'deleteRow')]);
    this.group(this.editView, 'Columns', [cmd('Insert left', 'colLeft'), cmd('Insert right', 'colRight'), cmd('Delete column', 'deleteCol'),
      cmd('Narrower', 'narrower'), cmd('Wider', 'wider')]);
    this.group(this.editView, 'Cells', [cmd('Merge', 'merge'), cmd('Split', 'split')]);
    const align = (label: string, a: 'left' | 'center' | 'right' | null, v: 'top' | 'middle' | 'bottom' | null, key: string) => {
      const b = this.textButton(label, () => this.options.onCellAlign(a, v));
      b.dataset.align = key;
      b.setAttribute('aria-pressed', 'false');
      return b;
    };
    this.group(this.editView, 'Alignment', [align('Left', 'left', null, 'h:left'), align('Centre', 'center', null, 'h:center'), align('Right', 'right', null, 'h:right'),
      align('Top', null, 'top', 'v:top'), align('Middle', null, 'middle', 'v:middle'), align('Bottom', null, 'bottom', 'v:bottom')]);
    const swatch = (name: string, value: string | null) => {
      const b = this.textButton(value ? '' : 'None', () => this.options.onCellBackground(value), name);
      b.classList.add('ae-table-swatch');
      if (value) b.style.background = value;
      b.dataset.color = value ?? '';
      b.setAttribute('aria-pressed', 'false');
      return b;
    };
    this.group(this.editView, 'Cell colour', [swatch('No colour', null), ...CELL_COLORS.map((c) => swatch(c.name, c.value))]);
    this.group(this.editView, 'Table', [cmd('Header row', 'headerRow', 'headerRow'), cmd('Header column', 'headerColumn', 'headerColumn'),
      cmd('Caption', 'caption', 'caption'), cmd('Borders', 'borders', 'borders')]);
    this.group(this.editView, 'Table width', WIDTHS.map((w) => {
      const b = this.textButton(w ? `${w}%` : 'Auto', () => this.options.onWidth(w), w ? `Width ${w}%` : 'Automatic width');
      b.dataset.width = w ? String(w) : '';
      b.setAttribute('aria-pressed', 'false');
      return b;
    }));
    const del = cmd('Delete table', 'deleteTable');
    del.classList.add('ae-table-delete');
    this.editView.appendChild(del);

    this.panel.append(this.insertView, this.editView);
    host.append(this.button, this.corner, this.panel);

    for (const b of [this.button, this.corner]) {
      // Mouse: the editor keeps focus and its selection.
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); this.show(b === this.corner); } });
    }
    this.button.addEventListener('click', () => (this.open ? this.close(false) : this.show(false)));
    this.corner.addEventListener('click', () => (this.open ? this.close(false) : this.show(true)));
    this.panel.addEventListener('mousedown', (e) => {
      // Keep the editor's selection, except for the picker and checkbox, which take focus.
      if (!(e.target as Element).closest('.ae-table-picker, input')) e.preventDefault();
    });
    this.panel.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(true); }
    });
    window.addEventListener('scroll', this.onViewportChange, true);
    window.addEventListener('resize', this.onViewportChange);
    this.setSize(3, 3);
    this.render();
  }

  /** The caret's table (from the editor's state), or null. */
  setTarget(target: TableState | null) {
    const had = !!this.target;
    this.target = target;
    // Moving in or out of a table switches the view: close an open panel rather than swap
    // its contents under the user.
    if (had !== !!target && this.open) this.close(false);
    this.render();
    this.scheduleCorner();
  }

  setDisabled(disabled: boolean) {
    this.disabled = disabled;
    this.button.disabled = disabled;
    this.corner.disabled = disabled;
    this.panel.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input').forEach((b) => { b.disabled = disabled; });
    if (disabled) this.close(false);
    this.scheduleCorner();
  }

  destroy() {
    this.close(false);
    cancelAnimationFrame(this.frame);
    window.removeEventListener('scroll', this.onViewportChange, true);
    window.removeEventListener('resize', this.onViewportChange);
    this.button.remove();
    this.corner.remove();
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
    this.insertView.hidden = !!t;
    this.editView.hidden = !t;
    this.panel.setAttribute('aria-label', t ? 'Table options' : 'Insert table');
    this.button.classList.toggle('active', !!t);
    if (!t) return;
    this.editView.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
      if (b.dataset.pressed) b.setAttribute('aria-pressed', String(!!t[b.dataset.pressed as keyof TableState]));
      if (b.dataset.cmd === 'merge') b.disabled = this.disabled || !t.canMerge;
      if (b.dataset.cmd === 'split') b.disabled = this.disabled || !t.canSplit;
      if (b.dataset.align) {
        const [k, v] = b.dataset.align.split(':');
        b.setAttribute('aria-pressed', String(k === 'h' ? t.cell.align === v : t.cell.valign === v));
      }
      if (b.dataset.color !== undefined) b.setAttribute('aria-pressed', String((t.cell.background ?? '') === b.dataset.color));
      if (b.dataset.width !== undefined) b.setAttribute('aria-pressed', String(String(t.width ?? '') === b.dataset.width));
    });
  }

  private show(fromTable: boolean) {
    if (this.disabled) return;
    this.openedFromTable = fromTable;
    if (!this.open) {
      this.open = true;
      this.panel.hidden = false;
      this.button.setAttribute('aria-expanded', 'true');
      document.addEventListener('pointerdown', this.onDocPointer, true);
    }
    this.place(fromTable ? this.corner.getBoundingClientRect() : this.button.getBoundingClientRect());
    (this.target ? this.editView.querySelector<HTMLButtonElement>('button:not(:disabled)') : this.picker)?.focus();
  }

  private close(returnFocus: boolean) {
    if (!this.open) return;
    this.open = false;
    this.panel.hidden = true;
    this.button.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', this.onDocPointer, true);
    if (returnFocus) (this.openedFromTable && !this.corner.hidden ? this.corner : this.button).focus();
  }

  private scheduleCorner() {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.placeCorner());
  }

  /** At the table's top-right corner, inside the window; hidden when the table is off screen. */
  private placeCorner() {
    const rect = this.target && !this.disabled ? this.options.tableRect() : null;
    const visible = !!rect && rect.bottom > 0 && rect.top < window.innerHeight && rect.width > 0;
    this.corner.hidden = !visible;
    if (this.open) {
      const anchor = this.openedFromTable ? (visible ? rect : null) : this.button.getBoundingClientRect();
      if (anchor) this.place(this.openedFromTable ? this.cornerRect(anchor) : anchor);
      else this.close(this.panel.contains(document.activeElement));
    }
    if (!visible || !rect) return;
    const w = this.corner.offsetWidth || 48;
    const h = this.corner.offsetHeight || 20;
    Object.assign(this.corner.style, {
      left: `${Math.round(Math.max(4, Math.min(rect.right - w, window.innerWidth - w - 4)))}px`,
      top: `${Math.round(Math.max(4, rect.top - h - 2))}px`,
    });
  }

  /** Where the corner button goes for a table rect (its own box may be hidden). */
  private cornerRect(rect: DOMRect) {
    const w = this.corner.offsetWidth || 48;
    const h = this.corner.offsetHeight || 20;
    return new DOMRect(rect.right - w, Math.max(4, rect.top - h - 2), w, h);
  }

  /** Below the anchor, fixed, kept inside the window. */
  private place(r: DOMRect) {
    const w = this.panel.offsetWidth || 260;
    const h = this.panel.offsetHeight || 300;
    const up = window.innerHeight - r.bottom < h + 8 && r.top > window.innerHeight - r.bottom;
    Object.assign(this.panel.style, {
      left: `${Math.round(Math.max(4, Math.min(r.left, window.innerWidth - w - 4)))}px`,
      top: up ? '' : `${Math.round(r.bottom + 6)}px`,
      bottom: up ? `${Math.round(window.innerHeight - r.top + 6)}px` : '',
    });
  }
}
