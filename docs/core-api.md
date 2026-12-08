# Core API (no framework)

[← Back to the README](../README.md)

`EditorCore` is the framework-agnostic editor the React and Angular components are built on. It gives you the editing surface; the toolbar, panels and dialogs are part of the wrappers.

```typescript
import { EditorCore } from '@srikarp/advanced_text_editor/core';
import '@srikarp/advanced_text_editor/styles';

const editor = new EditorCore(document.getElementById('editor')!, {
  initialValue: '<p>Hello</p>',
  placeholder: 'Start typing...',
  onChange: (html) => console.log(html),
});

editor.execCmd('bold');                      // false if the command is not supported
editor.insertLink('example.com', 'Example'); // false if the URL is not allowed
editor.focus();     // focus the text, restoring the last selection
editor.undo(); editor.redo(); // the editor's own history (also Ctrl/⌘+Z, Ctrl+Y)
const handle = editor.saveSelection();  // before your own pop-up takes focus…
editor.restoreSelection(handle);        // …and after: false if the text is gone
editor.setFontSize(16);       // px, 8–96: the selection, or the next typed text at a caret
editor.setLineHeight(1.5);    // paragraphs / headings / list items in the selection; null = Default
editor.setListStyle('a');     // '1' 'a' 'A' 'i' 'I' (numbered) or 'disc' 'circle' 'square' (bullets)
editor.setColor('text', '#cc0000');   // or 'highlight'; null / removeColor('text') removes it
editor.insertHorizontalRule({ style: 'dashed', thickness: 2, color: '#9ca3af', width: 75 });
editor.styleHorizontalRule({ width: 50 }); // the selected line, or the line next to the caret
editor.deleteHorizontalRule();
editor.checkSelectionState(); // at the caret: bold, list, listType, bulletStyle, fontName, fontSize (px), lineHeight, colours, canUndo…
editor.getLinkContext();      // { text, href } for a link dialog: selected text, or the link at the caret
editor.setPlaceholder('…');   // also setAriaLabel('…'): change them after creation
editor.getHTML();   // sanitized HTML ("" when empty)
editor.isEmpty();   // true when only empty paragraphs / <br> are left
editor.destroy();   // remove listeners
```

Options: `initialValue`, `placeholder`, `ariaLabel`, `onChange(html)`, `onStateChange(state)`, `onBlur()`, `onClose()`, `focusScope` (element whose focus counts as "inside the editor" for `onBlur`, e.g. your toolbar's wrapper).

`execCmd` accepts the formatting commands the toolbar uses (bold, lists, alignment, colours, fonts, `formatBlock`, undo/redo, …). For the commands that take markup or URLs it applies the same safety rules as the rest of the editor: `createLink` follows the [link rules](security.md), `insertHTML` is sanitized, and `insertImage` accepts only `http(s)` URLs, same-site paths and raster `data:image/*`. Anything else returns `false` and does nothing.

The core gives you the editing surface only; the toolbar is part of the React/Angular wrappers.


### Methods added in 1.5.0

- **Tables:** see [Tables](tables.md#core-api).
- **Images:** `insertImageFile(file, alt?)`, `insertImageFiles(files)` (resolves with the number added), `insertImage(src, alt?)`, `setImageAlt(text)`, `setImageWidth(% | null)`, `setImageAlign('inline' | 'left' | 'center' | 'right')`, `deleteImage()`, `focusSelectedImage()`, `getImageRect()`, `setImageOptions({ onImageUpload, maxEmbeddedImageSize, imageLimits, imageOrigins, onImageError })`. See [Images](images.md).
- **Paste:** `repaste('clean' | 'keep' | 'plain')`, `setPasteMode(mode, showOptions?)`. See [Paste and limits](paste-and-limits.md).
- **Limits:** `setLimits({ maxLength, maxWords })`, `getLimitErrors()`, `getWordCount()`.
- **State** (`checkSelectionState()` / `onStateChange`): `table` (the caret's table) and `image` (the selected image), both `null` otherwise.
- **Exports:** `checkImage(blob, limits)`, `normalizeImageLimits()`, `normalizeEmbeddedImageSize()`, `DEFAULT_IMAGE_LIMITS`, `ImageError`, `MAX_TABLE_ROWS`, `MAX_TABLE_COLS` and the `TableState`, `ImageState`, `ImageLimits`, `LimitInfo`, `PasteMode` types.

Options added in 1.5.0: `onImageUpload`, `maxEmbeddedImageSize`, `imageLimits`, `imageOrigins`, `onImageError`, `maxLength`, `maxWords`, `onLimitReached`, `pasteMode`, `showPasteOptions` (same meaning as the React props in the README).
