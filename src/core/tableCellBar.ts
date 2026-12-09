/**
 * Table cell controls in the main toolbar (1.6.0), framework-agnostic.
 *
 * While the caret is in a table, a group appears after a separator: insert row above / below,
 * insert column left / right, delete row / column, merge, split, cell colour and vertical
 * alignment. Left / centre / right alignment of cells uses the toolbar's own align buttons.
 * Options for the whole table (headers, caption, borders, width, delete) stay behind the
 * gear on the table.
 */
import type { TableState } from './table.js';
import { Icons } from './icons.js';

export type TableCellCommand = 'rowAbove' | 'rowBelow' | 'colLeft' | 'colRight' | 'deleteRow' | 'deleteCol' | 'merge' | 'split';

export interface TableCellBarOptions {
  onCommand: (command: TableCellCommand) => boolean;
  onBackground: (color: string | null) => boolean;
  onVerticalAlign: (valign: 'top' | 'middle' | 'bottom') => boolean;
}

const CELL_COLORS: { value: string | null; name: string }[] = [
  { value: null, name: 'No colour' }, { value: '#f3f4f6', name: 'Grey' }, { value: '#fee2e2', name: 'Red' },
  { value: '#ffedd5', name: 'Orange' }, { value: '#fef9c3', name: 'Yellow' }, { value: '#dcfce7', name: 'Green' },
  { value: '#dbeafe', name: 'Blue' }, { value: '#ede9fe', name: 'Purple' },
];
const VALIGNS = [
  { value: 'top', name: 'Top', icon: Icons.cellTop },
  { value: 'middle', name: 'Middle', icon: Icons.cellMiddle },
  { value: 'bottom', name: 'Bottom', icon: Icons.cellBottom },
] as const;

const svg = (path: string) => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="${path}" fill="currentColor"/></svg>`;
let uid = 0;

export class TableCellBar {
  private group: HTMLDivElement;
  private buttons = new Map<TableCellCommand, HTMLButtonElement>();
  private colorButton: HTMLButtonElement;
  private colorMenu: HTMLDivElement;
  private alignButton: HTMLButtonElement;
  private alignMenu: HTMLDivElement;
  private target: TableState | null = null;
  private disabled = false;
  private openMenu: HTMLDivElement | null = null;
  private onDocPointer = (e: Event) => {
    if (this.openMenu && !this.host.contains(e.target as Node)) this.closeMenu(false);
  };

  constructor(private host: HTMLElement, private options: TableCellBarOptions) {
    const sep = document.createElement('div');
    sep.className = 'ae-separator';
    this.group = document.createElement('div');
    this.group.className = 'ae-btn-group ae-table-cell-group';
    this.group.setAttribute('role', 'group');
    this.group.setAttribute('aria-label', 'Table cells');

    const items: [TableCellCommand, string, string][] = [
      ['rowAbove', 'Insert row above', Icons.rowAbove],
      ['rowBelow', 'Insert row below', Icons.rowBelow],
      ['colLeft', 'Insert column left', Icons.colLeft],
      ['colRight', 'Insert column right', Icons.colRight],
      ['deleteRow', 'Delete row', Icons.deleteRow],
      ['deleteCol', 'Delete column', Icons.deleteCol],
      ['merge', 'Merge cells', Icons.mergeCells],
      ['split', 'Split cell', Icons.splitCell],
    ];
    for (const [cmd, name, icon] of items) {
      const b = this.iconButton(name, icon);
      b.addEventListener('click', () => this.options.onCommand(cmd));
      this.buttons.set(cmd, b);
      this.group.appendChild(b);
    }

    // Cell colour: a small menu of swatches.
    const colorWrap = document.createElement('span');
    colorWrap.className = 'ae-cell-menu-wrap';
    this.colorButton = this.iconButton('Cell colour', Icons.cellColor);
    this.colorButton.setAttribute('aria-haspopup', 'true');
    this.colorButton.setAttribute('aria-expanded', 'false');
    this.colorMenu = this.menu('Cell colour');
    for (const c of CELL_COLORS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ae-cell-swatch';
      b.setAttribute('aria-label', c.name);
      b.title = c.name;
      b.dataset.color = c.value ?? '';
      if (c.value) b.style.background = c.value;
      else b.textContent = '∅';
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', () => { this.options.onBackground(c.value); this.closeMenu(true, this.colorButton); });
      this.colorMenu.appendChild(b);
    }
    colorWrap.append(this.colorButton, this.colorMenu);
    this.colorButton.addEventListener('click', () => this.toggleMenu(this.colorMenu, this.colorButton));

    // Vertical alignment: a small menu (top / middle / bottom).
    const alignWrap = document.createElement('span');
    alignWrap.className = 'ae-cell-menu-wrap';
    this.alignButton = this.iconButton('Vertical alignment', Icons.cellMiddle);
    this.alignButton.setAttribute('aria-haspopup', 'true');
    this.alignButton.setAttribute('aria-expanded', 'false');
    this.alignMenu = this.menu('Vertical alignment');
    for (const v of VALIGNS) {
      const b = this.iconButton(`Align ${v.name.toLowerCase()}`, v.icon);
      b.dataset.valign = v.value;
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', () => { this.options.onVerticalAlign(v.value); this.closeMenu(true, this.alignButton); });
      this.alignMenu.appendChild(b);
    }
    alignWrap.append(this.alignButton, this.alignMenu);
    this.alignButton.addEventListener('click', () => this.toggleMenu(this.alignMenu, this.alignButton));

    this.group.append(colorWrap, alignWrap);
    this.host.append(sep, this.group);
    this.host.hidden = true;
    this.host.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.openMenu) {
        e.preventDefault();
        e.stopPropagation();
        this.closeMenu(true);
      }
    });
  }

  /** The caret's table (from the editor's state), or null: the group shows only in a table. */
  setTarget(target: TableState | null) {
    this.target = target;
    this.host.hidden = !target;
    if (!target) { this.closeMenu(false); return; }
    this.buttons.get('merge')!.disabled = this.disabled || !target.canMerge;
    this.buttons.get('split')!.disabled = this.disabled || !target.canSplit;
    this.alignMenu.querySelectorAll<HTMLButtonElement>('button').forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.valign === (target.cell.valign ?? ''))));
    this.colorMenu.querySelectorAll<HTMLButtonElement>('button').forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.color === (target.cell.background ?? ''))));
  }

  setDisabled(disabled: boolean) {
    this.disabled = disabled;
    this.host.querySelectorAll<HTMLButtonElement>('button').forEach((b) => { b.disabled = disabled; });
    if (disabled) this.closeMenu(false);
    else this.setTarget(this.target);
  }

  destroy() {
    this.closeMenu(false);
    this.host.replaceChildren();
  }

  private iconButton(name: string, icon: string) {
    const b = document.createElement('button');
    b.type = 'button';
    b.title = name;
    b.setAttribute('aria-label', name);
    b.innerHTML = svg(icon);
    // The editor keeps its focus and selection (selected cells stay selected).
    b.addEventListener('mousedown', (e) => e.preventDefault());
    return b;
  }

  private menu(label: string) {
    const m = document.createElement('div');
    m.className = 'ae-cell-menu';
    m.id = `ae-cell-menu-${++uid}`;
    m.setAttribute('role', 'group');
    m.setAttribute('aria-label', label);
    m.setAttribute('data-ae-no-tooltips', '');
    m.hidden = true;
    return m;
  }

  private toggleMenu(menu: HTMLDivElement, button: HTMLButtonElement) {
    if (this.openMenu === menu) { this.closeMenu(false); return; }
    this.closeMenu(false);
    this.openMenu = menu;
    menu.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    button.setAttribute('aria-controls', menu.id);
    const r = button.getBoundingClientRect();
    menu.style.left = `${Math.round(Math.max(4, Math.min(r.left, window.innerWidth - menu.offsetWidth - 4)))}px`;
    menu.style.top = `${Math.round(r.bottom + 4)}px`;
    document.addEventListener('pointerdown', this.onDocPointer, true);
    // Keyboard users go into the menu; the mouse leaves the focus in the editor.
    if (button.matches(':focus-visible')) menu.querySelector<HTMLButtonElement>('button')?.focus();
  }

  private closeMenu(returnFocus: boolean, button?: HTMLButtonElement) {
    const menu = this.openMenu;
    if (!menu) return;
    menu.hidden = true;
    this.openMenu = null;
    document.removeEventListener('pointerdown', this.onDocPointer, true);
    const owner = button ?? (menu === this.colorMenu ? this.colorButton : this.alignButton);
    owner.setAttribute('aria-expanded', 'false');
    if (returnFocus && menu.contains(document.activeElement)) owner.focus();
  }
}
