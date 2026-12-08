# Tables

[← Back to the README](../README.md)

- The table button inserts a table with a size picker (mouse, or arrow keys and Enter), by default with a header row and borders. While the caret is in a table, a **Table** button at its top-right corner (and the toolbar button) opens the table options: insert / delete rows and columns, merge selected cells, split, alignment, cell colour, header row / column, caption, borders, width (100 / 75 / 50 % / auto), column narrower / wider, delete table.
- Drag a column's right edge or a row's bottom edge to resize. Widths are saved in % (a `<colgroup>`), row heights in px, so the table looks the same in your app.
- Tab / Shift+Tab move between cells; Tab in the last cell adds a row.
- Saved HTML: `<table style="border-collapse: collapse; width: 100%;">` with `<thead>` / `<th scope="col">` for a header row and `<th scope="row">` for a header column; borders and padding are inline styles on the cells.

## Core API

- `insertTable({ rows, cols, headerRow, borders })` (at most 50 × 20), `insertTableRow('above' | 'below')`, `insertTableColumn('left' | 'right')`, `deleteTableRow()`, `deleteTableColumn()`, `deleteTable()`, `mergeTableCells()`, `splitTableCell()`, `toggleTableHeaderRow()`, `toggleTableHeaderColumn()`, `toggleTableCaption()`, `setTableBorders(on)`, `setTableWidth(% | null)`, `setTableCellBackground(colour | null)`, `setTableCellAlignment(align, valign)`, `resizeTableColumn(delta %)`, `setTableRowHeight(px | null)`; state `table`.
