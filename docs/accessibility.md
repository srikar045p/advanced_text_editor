# Keyboard and accessibility

[← Back to the README](../README.md)

- Every toolbar button works with Enter / Space. After an action, focus returns to the text.
- The link dialog is modal: focus moves into it, Tab stays inside, Escape / Cancel returns focus to where it was.
- **Tab** indents a list item (Shift+Tab outdents). Outside lists, Tab moves focus out of the editor as usual.
- **Font size field:** type a size and press Enter, or ↓ / ↑ to open the list and move, Enter to apply. Escape closes the list; a second Escape restores the size and returns to the text.
- **List style menus** (▾ next to the list buttons): Enter / Space / ↓ opens the menu with focus on the current style; ↑ / ↓ / Home / End move, Enter applies, Escape closes.
- **Colour panels:** Enter / ↓ on a colour button opens its panel with focus on the current colour; arrows move through the swatches, Enter applies, Tab reaches Recent and Custom, Escape closes. Every swatch is named.
- **Horizontal lines:** click a line to select it (Delete removes it, Escape leaves it); with the caret next to a line, the ▾ of the line button edits it.
- **Preview** (`previewOnClose`): the Edit button is the keyboard path back into the editor; links in the preview are ordinary links.
- **Resize handle** (`resizable`): a focusable separator named "Resize editor"; ↑ / ↓ (Shift: bigger steps), Page Up / Down, Home / End.
- **Tooltips** show the action and its shortcut on keyboard focus and on hover; Escape hides them. Each button's accessible name is the action ("Bold"), and the shortcut is its description.
- The content area is a labelled multi-line textbox (`role="textbox"`, labelled by the placeholder), the toolbar is a `role="toolbar"`, and toggle buttons expose `aria-pressed`.
- Toolbar buttons are `type="button"`, so the editor can sit inside a `<form>` without submitting it.
- **Tables:** the table button opens a size picker (arrow keys choose rows × columns, Enter inserts). In a table, Tab / Shift+Tab move between cells and Tab in the last cell adds a row. While the caret is in a table, the toolbar shows a "Table cells" group (insert row / column, delete row / column, merge, split, cell colour and vertical alignment menus — Escape closes a menu). The gear on each table, or the toolbar's table button, opens the table options (headers, caption, borders, width, delete), which are plain buttons with Escape to close.
- **Images:** the image button opens a dialog (choose files, or an address with alt text). A selected image keeps the focus, so Delete removes it; its options bar has an "Alt text" button that opens a field (Enter applies and returns to the image, Escape cancels) and named buttons for size, alignment and delete. The delete button shown over a hovered image is a mouse shortcut (not in the Tab order). Refused files are announced.
- **Paste options:** after a formatted paste, Escape hides the Keep formatting / Clean / Plain text bar.
- **Length limits:** an edit refused at a limit is announced ("Character limit reached (500).").
- **Fullscreen:** the button is a toggle (`aria-pressed`); Escape leaves fullscreen when no menu or dialog used it first.
