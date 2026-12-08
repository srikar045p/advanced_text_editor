# Undo, paste and length limits

[← Back to the README](../README.md)

## Undo and paste


- The editor keeps its own undo history (100 steps by default, `historyLimit` option in the core), so every toolbar action, typing and paste can be undone, the same in every browser.
- Pasted content is cleaned with the same rules as saved content; **Ctrl/⌘+Shift+V** pastes plain text.
- `pasteMode` sets how formatting from other pages is pasted:
  - `'clean'` (default): keeps bold, links, lists, tables, a red word, a highlight, but not the page's own text colour, background, font and size, so it matches the editor in light and dark themes;
  - `'keep'`: every style the content rules allow;
  - `'plain'`: text only.
- After pasting formatted text, a small bar offers **Keep formatting / Clean / Plain text** to redo that paste another way (until you type; Escape hides it; `showPasteOptions: false` turns it off). Core: `repaste(mode)`, `setPasteMode(mode, showOptions?)`.
- Copying within or between editors keeps formatting exactly.


## Length limits


- `maxLength` (characters) and `maxWords` count the same way as the status bar. An edit that would go over a limit is undone (typing at the limit does nothing; a paste that doesn't fit is refused whole) and announced ("Character limit reached (500).").
- Content set by your app may be over the limit: it is kept, the counter turns red, Angular forms see it as invalid, and only edits that don't make it longer are allowed. Undo / redo always work (they only go back to states the editor already had).
- Count again on your server: limits in the browser can be bypassed.
