/**
 * Tables: a grid model and the commands that change it.
 *
 * Every row / column / merge operation works on a grid built from the table (each slot
 * points to the cell covering it; a merged cell covers several slots) and then rebuilds the
 * rows from that grid. Spans, header sections and merged cells stay consistent by
 * construction instead of being patched operation by operation.
 *
 * Saved form (all allow-listed): <table style="border-collapse; width">, optional <caption>,
 * optional <colgroup> with % widths, <thead> for a header row (th scope="col"), <tbody>,
 * th scope="row" for a header column, cell borders / padding / background / alignment as
 * inline styles, row height on <tr>.
 */

export interface TableState {
  rows: number;
  cols: number;
  /** Position of the caret's cell. */
  row: number;
  col: number;
  headerRow: boolean;
  headerColumn: boolean;
  caption: boolean;
  borders: boolean;
  /** Table width in %, or null (auto). */
  width: number | null;
  canMerge: boolean;
  canSplit: boolean;
  cell: { background: string | null; align: 'left' | 'center' | 'right' | null; valign: 'top' | 'middle' | 'bottom' | null };
}

export interface InsertTableOptions {
  rows?: number;
  cols?: number;
  /** First row as a header row (default true). */
  headerRow?: boolean;
  /** Cell borders (default true). */
  borders?: boolean;
}

export const MAX_TABLE_ROWS = 50;
export const MAX_TABLE_COLS = 20;
const BORDER = '1px solid #d1d5db';
const PADDING = '6px 8px';

type Cell = HTMLTableCellElement;
interface Grid { table: HTMLTableElement; rows: HTMLTableRowElement[]; slots: Cell[][]; cols: number }

export function rowsOf(table: HTMLTableElement): HTMLTableRowElement[] {
  // Own rows only (not those of a table nested in a cell), in display order.
  const out: HTMLTableRowElement[] = [];
  for (const section of Array.from(table.children)) {
    if (section.nodeName === 'TR') out.push(section as HTMLTableRowElement);
    else if (/^(THEAD|TBODY|TFOOT)$/.test(section.nodeName)) {
      for (const tr of Array.from(section.children)) if (tr.nodeName === 'TR') out.push(tr as HTMLTableRowElement);
    }
  }
  return out;
}

/** The grid: slots[r][c] is the cell covering row r, column c. */
export function buildGrid(table: HTMLTableElement): Grid {
  const rows = rowsOf(table);
  const slots: Cell[][] = rows.map(() => []);
  rows.forEach((tr, r) => {
    let c = 0;
    for (const cell of Array.from(tr.children)) {
      if (!/^(TD|TH)$/.test(cell.nodeName)) continue;
      while (slots[r][c]) c++;
      const cs = Math.max(1, Math.min(100, (cell as Cell).colSpan || 1));
      const rs = Math.max(1, Math.min(rows.length - r, (cell as Cell).rowSpan || 1));
      for (let i = 0; i < rs; i++) for (let j = 0; j < cs; j++) slots[r + i][c + j] = cell as Cell;
      c += cs;
    }
  });
  const cols = Math.max(0, ...slots.map((row) => row.length));
  // Ragged rows (pasted content): fill the gaps with new cells so every row is complete.
  slots.forEach((row, r) => {
    for (let c = 0; c < cols; c++) {
      if (!row[c]) { const cell = newCell(rows[r].querySelector('th') && c === 0 ? 'th' : 'td', null); rows[r].appendChild(cell); row[c] = cell; }
    }
  });
  return { table, rows, slots, cols };
}

function rectOf(g: Grid, cell: Cell) {
  let r0 = Infinity, c0 = Infinity, r1 = -1, c1 = -1;
  g.slots.forEach((row, r) => row.forEach((s, c) => {
    if (s === cell) { r0 = Math.min(r0, r); c0 = Math.min(c0, c); r1 = Math.max(r1, r); c1 = Math.max(c1, c); }
  }));
  return { r0, c0, r1, c1 };
}

/** Writes the grid back: each cell once (at its top-left slot) with its spans, in row order. */
function rebuild(g: Grid) {
  collapseCovered(g);
  const placed = new Set<Cell>();
  g.rows.forEach((tr, r) => {
    const cells: Cell[] = [];
    g.slots[r].forEach((cell, c) => {
      if (placed.has(cell)) return;
      const { r0, c0, r1, c1 } = rectOf(g, cell);
      if (r0 !== r || c0 !== c) return;
      placed.add(cell);
      const cs = c1 - c0 + 1, rs = r1 - r0 + 1;
      if (cs > 1) cell.colSpan = cs; else cell.removeAttribute('colspan');
      if (rs > 1) cell.rowSpan = rs; else cell.removeAttribute('rowspan');
      cells.push(cell);
    });
    // Replace the row's cells, keeping anything else (none expected) out.
    Array.from(tr.children).forEach((ch) => { if (/^(TD|TH)$/.test(ch.nodeName)) ch.remove(); });
    cells.forEach((cell) => tr.appendChild(cell));
  });
  syncColgroup(g);
}

/**
 * Rows that are entirely covered by cells starting in an earlier row hold nothing of their own
 * (e.g. after merging whole rows) and render as zero-height rows: they are removed and the
 * row spans shrink with them.
 */
function collapseCovered(g: Grid) {
  for (let r = g.slots.length - 1; r > 0; r--) {
    if (g.slots[r].length && g.slots[r].every((cell) => g.slots[r - 1].includes(cell))) {
      g.slots.splice(r, 1);
      g.rows.splice(r, 1)[0].remove();
    }
  }
  // Columns are kept: a wide cell still renders correctly, and the grid stays for splitting back.
}

function newCell(tag: 'td' | 'th', like: Cell | null): Cell {
  const cell = document.createElement(tag) as Cell;
  if (like) {
    const keep = ['border-top', 'border-right', 'border-bottom', 'border-left', 'padding', 'vertical-align'];
    const s = like.style;
    keep.forEach((p) => {
      ['', '-width', '-style', '-color', '-top', '-right', '-bottom', '-left'].forEach((suffix) => {
        const prop = p + suffix;
        const v = s.getPropertyValue(prop);
        if (v) cell.style.setProperty(prop, v);
      });
    });
    if (like.getAttribute('scope') === 'col') cell.setAttribute('scope', 'col');
  }
  cell.appendChild(document.createElement('br'));
  return cell;
}

/** <col> elements match the column count; widths are rebalanced to 100%. */
function syncColgroup(g: Grid) {
  const cg = g.table.querySelector(':scope > colgroup');
  if (!cg) return;
  const cols = Array.from(cg.querySelectorAll(':scope > col')) as HTMLElement[];
  while (cols.length < g.cols) { const col = document.createElement('col'); cg.appendChild(col); cols.push(col); }
  while (cols.length > g.cols) cols.pop()!.remove();
  const widths = cols.map((c) => parseFloat(c.style.width) || 0);
  const total = widths.reduce((a, b) => a + b, 0);
  const fallback = 100 / g.cols;
  cols.forEach((c, i) => {
    const w = total > 0 ? (widths[i] || fallback) / (total + widths.filter((x) => !x).length * fallback) * 100 : fallback;
    c.style.width = `${Math.round(w * 10) / 10}%`;
  });
}

// ── Finding the table, cells and selection ─────────────────────────────

/**
 * The cell containing a node. With an offset, a position between cells (Firefox's cell
 * selection puts ranges in the <tr>) counts as the cell at that offset.
 */
export function cellOf(node: Node | null, root: HTMLElement, offset?: number): Cell | null {
  if (node && node.nodeName === 'TR' && offset !== undefined && node.childNodes.length) {
    node = node.childNodes[Math.max(0, Math.min(offset, node.childNodes.length - 1))];
  }
  for (let n: Node | null = node; n && n !== root; n = n.parentNode) {
    if (n.nodeName === 'TD' || n.nodeName === 'TH') return n as Cell;
  }
  return null;
}

export function tableOf(cell: Cell): HTMLTableElement {
  return cell.closest('table') as HTMLTableElement;
}

/** Cells the range covers, expanded to a rectangle of whole cells (for merge, styling). */
export function selectedCells(g: Grid, range: Range, root: HTMLElement): { cells: Cell[]; r0: number; c0: number; r1: number; c1: number } | null {
  const a = cellOf(range.startContainer, root, range.startOffset);
  const b = cellOf(range.endContainer, root, Math.max(0, range.endOffset - 1));
  if (!a || !b || tableOf(a) !== g.table || tableOf(b) !== g.table) return null;
  const ra = rectOf(g, a), rb = rectOf(g, b);
  let r0 = Math.min(ra.r0, rb.r0), c0 = Math.min(ra.c0, rb.c0), r1 = Math.max(ra.r1, rb.r1), c1 = Math.max(ra.c1, rb.c1);
  // Grow until no merged cell sticks out of the rectangle.
  for (let changed = true; changed;) {
    changed = false;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const x = rectOf(g, g.slots[r][c]);
      if (x.r0 < r0 || x.c0 < c0 || x.r1 > r1 || x.c1 > c1) {
        r0 = Math.min(r0, x.r0); c0 = Math.min(c0, x.c0); r1 = Math.max(r1, x.r1); c1 = Math.max(c1, x.c1);
        changed = true;
      }
    }
  }
  const cells: Cell[] = [];
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (!cells.includes(g.slots[r][c])) cells.push(g.slots[r][c]);
  return { cells, r0, c0, r1, c1 };
}

// ── Commands ───────────────────────────────────────────────────────────

export function createTable(options: InsertTableOptions = {}): HTMLTableElement {
  const rows = Math.max(1, Math.min(MAX_TABLE_ROWS, Math.floor(options.rows ?? 3)));
  const cols = Math.max(1, Math.min(MAX_TABLE_COLS, Math.floor(options.cols ?? 3)));
  const header = options.headerRow !== false && rows > 1;
  const borders = options.borders !== false;
  const table = document.createElement('table');
  table.style.borderCollapse = 'collapse';
  table.style.width = '100%';
  const make = (tag: 'td' | 'th') => {
    const cell = document.createElement(tag) as Cell;
    if (borders) cell.style.border = BORDER;
    cell.style.padding = PADDING;
    if (tag === 'th') cell.setAttribute('scope', 'col');
    cell.appendChild(document.createElement('br'));
    return cell;
  };
  if (header) {
    const thead = table.createTHead();
    const tr = thead.insertRow();
    for (let c = 0; c < cols; c++) tr.appendChild(make('th'));
  }
  const tbody = table.createTBody();
  for (let r = header ? 1 : 0; r < rows; r++) {
    const tr = tbody.insertRow();
    for (let c = 0; c < cols; c++) tr.appendChild(make('td'));
  }
  return table;
}

export function insertRow(cell: Cell, where: 'above' | 'below'): Cell {
  const table = tableOf(cell);
  const g = buildGrid(table);
  const { r0, r1 } = rectOf(g, cell);
  let at = where === 'above' ? r0 : r1 + 1;
  const ref = g.rows[where === 'above' ? r0 : r1];
  const tr = document.createElement('tr');
  if (ref.parentElement?.nodeName === 'THEAD') {
    // One header row: a row added next to it goes to the top of the body.
    at = g.rows.findIndex((row) => row.parentElement?.nodeName !== 'THEAD');
    if (at < 0) at = g.rows.length;
    const body = table.tBodies[0] || table.createTBody();
    body.insertBefore(tr, body.firstChild);
  } else if (where === 'above') ref.before(tr);
  else ref.after(tr);
  const newRow: Cell[] = [];
  for (let c = 0; c < g.cols; c++) {
    const above = g.slots[at - 1]?.[c];
    const below = g.slots[at]?.[c];
    if (above && above === below) { newRow.push(above); continue; } // a merged cell spans the new row
    const like = (below || above)!;
    const rowHeader = like.nodeName === 'TH' && like.getAttribute('scope') === 'row';
    const nc = newCell(rowHeader ? 'th' : 'td', like);
    if (rowHeader) nc.setAttribute('scope', 'row'); else nc.removeAttribute('scope');
    newRow.push(nc);
  }
  g.rows.splice(at, 0, tr);
  g.slots.splice(at, 0, newRow);
  rebuild(g);
  return newRow.find((x) => x.parentElement === tr) || newRow[0];
}

export function insertColumn(cell: Cell, where: 'left' | 'right'): Cell {
  const g = buildGrid(tableOf(cell));
  const { c0, c1 } = rectOf(g, cell);
  const at = where === 'left' ? c0 : c1 + 1;
  let first: Cell | null = null;
  g.slots.forEach((row, r) => {
    const left = row[at - 1], right = row[at];
    let nc: Cell;
    if (left && left === right) nc = left; // a merged cell spans the new column
    else {
      const like = (where === 'left' ? right : left) || left || right;
      const tag = like.nodeName === 'TH' && like.getAttribute('scope') === 'col' ? 'th' : 'td';
      nc = newCell(tag, like);
      if (tag === 'th') nc.setAttribute('scope', 'col'); else nc.removeAttribute('scope');
    }
    row.splice(at, 0, nc);
    if (r === rectOf(g, cell).r0 && !first) first = nc;
  });
  g.cols++;
  // Give the new column a share of the neighbour's width.
  const cg = g.table.querySelector(':scope > colgroup');
  if (cg) {
    const cols = Array.from(cg.querySelectorAll(':scope > col')) as HTMLElement[];
    const near = cols[Math.min(cols.length - 1, where === 'left' ? c0 : c1)];
    const w = parseFloat(near?.style.width) || 100 / g.cols;
    const col = document.createElement('col');
    col.style.width = `${w / 2}%`;
    if (near) near.style.width = `${w / 2}%`;
    if (where === 'left' && cols[at]) cols[at].before(col); else if (cols[at - 1]) cols[at - 1].after(col); else cg.appendChild(col);
  }
  rebuild(g);
  return first || cell;
}

/** Removes the caret's row(s); false if it is the last row (delete the table instead). */
export function deleteRows(g: Grid, r0: number, r1: number): boolean {
  if (r1 - r0 + 1 >= g.rows.length) return false;
  const gone = new Set<Cell>();
  for (let r = r0; r <= r1; r++) g.slots[r].forEach((cell) => {
    const x = rectOf(g, cell);
    if (x.r0 >= r0 && x.r1 <= r1) gone.add(cell);
  });
  const trs = g.rows.splice(r0, r1 - r0 + 1);
  g.slots.splice(r0, r1 - r0 + 1);
  rebuild(g);
  trs.forEach((tr) => tr.remove());
  gone.forEach((c) => c.remove());
  // Empty sections (e.g. the header row was deleted) go away.
  Array.from(g.table.querySelectorAll(':scope > thead, :scope > tbody')).forEach((s) => { if (!s.children.length) s.remove(); });
  return true;
}

export function deleteColumns(g: Grid, c0: number, c1: number): boolean {
  if (c1 - c0 + 1 >= g.cols) return false;
  const gone = new Set<Cell>();
  g.slots.forEach((row) => {
    for (let c = c0; c <= c1; c++) { const x = rectOf(g, row[c]); if (x.c0 >= c0 && x.c1 <= c1) gone.add(row[c]); }
    row.splice(c0, c1 - c0 + 1);
  });
  g.cols -= c1 - c0 + 1;
  const cg = g.table.querySelector(':scope > colgroup');
  if (cg) Array.from(cg.querySelectorAll(':scope > col')).slice(c0, c1 + 1).forEach((c) => c.remove());
  gone.forEach((c) => c.remove());
  rebuild(g);
  return true;
}

/** Merges the rectangle into its top-left cell (contents joined, one per line). */
export function mergeCells(g: Grid, sel: { cells: Cell[]; r0: number; c0: number; r1: number; c1: number }): Cell | null {
  if (sel.cells.length < 2) return null;
  // A merge may not cross the header row / body boundary (spans can't cross table sections).
  const sections = new Set(g.rows.slice(sel.r0, sel.r1 + 1).map((tr) => tr.parentElement));
  if (sections.size > 1) return null;
  const target = g.slots[sel.r0][sel.c0];
  for (const cell of sel.cells) {
    if (cell === target) continue;
    const has = (cell.textContent || '').trim() || cell.querySelector('img, table');
    if (has) {
      if ((target.textContent || '').trim() || target.querySelector('img, table')) {
        if (target.lastChild?.nodeName !== 'BR') target.appendChild(document.createElement('br'));
      } else target.replaceChildren();
      while (cell.firstChild) target.appendChild(cell.firstChild);
    }
    cell.remove();
  }
  for (let r = sel.r0; r <= sel.r1; r++) for (let c = sel.c0; c <= sel.c1; c++) g.slots[r][c] = target;
  rebuild(g);
  return target;
}

/** Splits a merged cell back into single cells (the content stays in the first). */
export function splitCell(g: Grid, cell: Cell): boolean {
  const { r0, c0, r1, c1 } = rectOf(g, cell);
  if (r0 === r1 && c0 === c1) return false;
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    if (r === r0 && c === c0) continue;
    const nc = newCell(cell.nodeName === 'TH' ? 'th' : 'td', cell);
    if (cell.getAttribute('scope')) nc.setAttribute('scope', cell.getAttribute('scope')!);
    g.slots[r][c] = nc;
  }
  rebuild(g);
  return true;
}

export function hasHeaderRow(table: HTMLTableElement): boolean {
  const first = rowsOf(table)[0];
  return !!first && first.parentElement?.nodeName === 'THEAD';
}

export function hasHeaderColumn(table: HTMLTableElement): boolean {
  const body = rowsOf(table).filter((tr) => tr.parentElement?.nodeName !== 'THEAD');
  return body.length > 0 && body.every((tr) => tr.firstElementChild?.nodeName === 'TH');
}

function retag(cell: Cell, tag: 'td' | 'th', scope: string | null): Cell {
  if (cell.nodeName.toLowerCase() === tag) {
    if (scope) cell.setAttribute('scope', scope); else cell.removeAttribute('scope');
    return cell;
  }
  const n = document.createElement(tag) as Cell;
  Array.from(cell.attributes).forEach((a) => n.setAttribute(a.name, a.value));
  if (scope) n.setAttribute('scope', scope); else n.removeAttribute('scope');
  while (cell.firstChild) n.appendChild(cell.firstChild);
  cell.replaceWith(n);
  return n;
}

/** Header row on / off: the first row moves into <thead> as th scope="col", or back. */
export function toggleHeaderRow(table: HTMLTableElement): boolean {
  const rows = rowsOf(table);
  const first = rows[0];
  if (!first) return false;
  if (hasHeaderRow(table)) {
    const body = table.tBodies[0] || table.createTBody();
    body.insertBefore(first, body.firstChild);
    table.tHead?.remove();
    Array.from(first.children).forEach((c) => retag(c as Cell, hasHeaderColumn(table) && c === first.firstElementChild ? 'th' : 'td', hasHeaderColumn(table) && c === first.firstElementChild ? 'row' : null));
    return true;
  }
  if (rows.length < 2) return false;
  // Spans can't cross into <thead>.
  if (Array.from(first.children).some((c) => (c as Cell).rowSpan > 1)) return false;
  const thead = table.createTHead();
  thead.appendChild(first);
  Array.from(first.children).forEach((c) => retag(c as Cell, 'th', 'col'));
  return true;
}

/** Header column on / off: the first cell of each body row becomes th scope="row", or back. */
export function toggleHeaderColumn(table: HTMLTableElement): boolean {
  const on = hasHeaderColumn(table);
  const body = rowsOf(table).filter((tr) => tr.parentElement?.nodeName !== 'THEAD');
  if (!body.length) return false;
  body.forEach((tr) => { const c = tr.firstElementChild as Cell | null; if (c) retag(c, on ? 'td' : 'th', on ? null : 'row'); });
  return true;
}

export function toggleCaption(table: HTMLTableElement): HTMLElement | null {
  if (table.caption) { table.deleteCaption(); return null; }
  const cap = table.createCaption();
  cap.appendChild(document.createElement('br'));
  return cap;
}

export function hasBorders(table: HTMLTableElement): boolean {
  const cell = table.querySelector('td, th') as HTMLElement | null;
  return !!cell && parseFloat(cell.style.borderTopWidth) > 0 && cell.style.borderTopStyle !== 'none';
}

export function setBorders(table: HTMLTableElement, on: boolean) {
  table.querySelectorAll<HTMLElement>(':scope > * > tr > td, :scope > * > tr > th, :scope > tr > td, :scope > tr > th').forEach((cell) => {
    ['top', 'right', 'bottom', 'left'].forEach((side) => {
      ['width', 'style', 'color'].forEach((p) => cell.style.removeProperty(`border-${side}-${p}`));
    });
    if (on) cell.style.border = BORDER;
  });
}

export function setTableWidth(table: HTMLTableElement, width: number | null) {
  if (width === null) table.style.removeProperty('width');
  else table.style.width = `${Math.max(10, Math.min(100, Math.round(width)))}%`;
}

/** Column widths in % (creates the <colgroup> on first use). Widths are rebalanced to 100%. */
export function setColumnWidths(table: HTMLTableElement, widths: number[]) {
  const g = buildGrid(table);
  let cg = table.querySelector(':scope > colgroup');
  if (!cg) {
    cg = document.createElement('colgroup');
    const after = table.caption;
    if (after) after.after(cg); else table.insertBefore(cg, table.firstChild);
  }
  cg.replaceChildren(...Array.from({ length: g.cols }, (_, i) => {
    const col = document.createElement('col');
    col.style.width = `${Math.round((widths[i] || 100 / g.cols) * 10) / 10}%`;
    return col;
  }));
  syncColgroup(g);
}

/** Current column widths in % (from <colgroup>, else as rendered). */
export function columnWidths(table: HTMLTableElement): number[] {
  const g = buildGrid(table);
  const cols = Array.from(table.querySelectorAll(':scope > colgroup > col')) as HTMLElement[];
  if (cols.length === g.cols && cols.every((c) => c.style.width.endsWith('%'))) return cols.map((c) => parseFloat(c.style.width));
  const total = table.getBoundingClientRect().width || 1;
  // Rendered widths: from the first row whose cells are all single-column.
  const row = g.slots.find((r) => r.every((cell) => cell.colSpan <= 1)) || g.slots[0];
  return row.map((cell) => (cell.getBoundingClientRect().width / total) * 100);
}

export function setCellBackground(cells: Cell[], color: string | null) {
  cells.forEach((c) => { if (color) c.style.backgroundColor = color; else c.style.removeProperty('background-color'); });
}

export function setCellAlignment(cells: Cell[], align?: 'left' | 'center' | 'right' | null, valign?: 'top' | 'middle' | 'bottom' | null) {
  cells.forEach((c) => {
    if (align !== undefined) { if (align) c.style.textAlign = align; else c.style.removeProperty('text-align'); }
    if (valign !== undefined) { if (valign) c.style.verticalAlign = valign; else c.style.removeProperty('vertical-align'); }
  });
}

export function setRowHeight(tr: HTMLTableRowElement, px: number | null) {
  if (px === null) tr.style.removeProperty('height');
  else tr.style.height = `${Math.max(16, Math.min(2000, Math.round(px)))}px`;
}

export function tableState(cell: Cell, range: Range, root: HTMLElement): TableState {
  const table = tableOf(cell);
  const g = buildGrid(table);
  const { r0, c0, r1, c1 } = rectOf(g, cell);
  const sel = selectedCells(g, range, root);
  const sections = sel ? new Set(g.rows.slice(sel.r0, sel.r1 + 1).map((tr) => tr.parentElement)) : new Set();
  const align = cell.style.textAlign as TableState['cell']['align'];
  const valign = cell.style.verticalAlign as TableState['cell']['valign'];
  const width = table.style.width.endsWith('%') ? parseFloat(table.style.width) : null;
  return {
    rows: g.rows.length,
    cols: g.cols,
    row: r0,
    col: c0,
    headerRow: hasHeaderRow(table),
    headerColumn: hasHeaderColumn(table),
    caption: !!table.caption,
    borders: hasBorders(table),
    width,
    canMerge: !!sel && sel.cells.length > 1 && sections.size === 1,
    canSplit: r1 > r0 || c1 > c0,
    cell: {
      background: cell.style.backgroundColor || null,
      align: (['left', 'center', 'right'] as const).includes(align as 'left') ? align : null,
      valign: (['top', 'middle', 'bottom'] as const).includes(valign as 'top') ? valign : null,
    },
  };
}

/** Next / previous cell in reading order (merged cells once). */
export function neighbourCell(cell: Cell, step: 1 | -1): Cell | null {
  const g = buildGrid(tableOf(cell));
  const order: Cell[] = [];
  g.slots.forEach((row) => row.forEach((c) => { if (!order.includes(c)) order.push(c); }));
  return order[order.indexOf(cell) + step] || null;
}

export { buildGrid as grid, rectOf };
