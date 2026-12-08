# Universal Advanced Text Editor

A powerful, framework-agnostic rich text editor library designed with a "Write Once, Wrap Twice" philosophy. It features a lightweight vanilla TypeScript core wrapped in native components for both **React** and **Angular**.

## Features

-   **Universal Core**: Logic shared across frameworks ensures consistent behavior.
-   **Rich Formatting**: Bold, Italic, Underline, Strikethrough, Sub/Superscript.
-   **Block Formats**: Paragraph, Headings 1–4, Code block, Blockquote.
-   **Advanced Lists**: Numbered (1, a, A, i, I) and bullet (●, ○, ■) lists from split buttons, indent/outdent (also Tab / Shift+Tab).
-   **Alignment**: Left, center, right, justify.
-   **Typography**: Font family, font size in px (pick or type 8–96), line height.
-   **Height**: Optional min / max height (the text scrolls, the toolbar stays) and a keyboard-accessible resize handle.
-   **Tooltips**: Styled, with keyboard shortcuts (⌘ on Mac).
-   **Colors**: Text and highlight colours from a palette, recent colours or a custom hex / picker / eyedropper; remove a colour from part of the text.
-   **Links & Rules**: Insert/remove links (opened in a new tab with `rel="noopener noreferrer"`), horizontal lines with style, thickness, colour and width.
-   **Tables**: insert with a size picker; rows, columns, merge / split, header row and column, caption, borders, widths (drag column edges), cell colour and alignment; Tab moves between cells.
-   **Images**: from the computer, paste, drag and drop or an address; checked and re-encoded before use, uploaded through your callback or embedded when small; resize, align, move by dragging, alt text.
-   **Paste options**: clean (default), keep formatting or plain text, per editor and per paste.
-   **Limits** (optional): `maxLength` / `maxWords` with a counter and Angular form validation.
-   **Fullscreen** (optional).
-   **Preview when closed** (optional): read-only formatted preview; click or Edit to reopen.
-   **Undo / Redo** and **Remove formatting**.
-   **Word & character count** status bar (optional).
-   **Sanitization**: Built-in XSS protection using `DOMPurify`.
-   **Native Wrappers**: First-class support for React refs/props and Angular Forms (ControlValueAccessor).

## Installation

Install the package via NPM:

```bash
npm install @srikarp/advanced_text_editor
```

You will also need the peer dependencies if they are not already installed:

**Supported Versions:**
- **Angular:** >=16.0.0 (Ivy only; shipped as a partially compiled, standalone component)
  - Angular 14–15 apps can't read this version's component inputs. Stay on `1.0.6` there (`npm install @srikarp/advanced_text_editor@1.0.6`), which has fewer features.
- **React:** >=16.8.0

The editor uses the browser's `contentEditable` / `document.execCommand` APIs, so it only runs in the browser. During SSR the Angular component renders its toolbar but does not initialise; in React it initialises in an effect, which only runs on the client.

```bash
# For React
npm install react react-dom

# For Angular
npm install @angular/core @angular/common @angular/forms rxjs
```

### Entry points

| Import path | Contents |
|-------------|----------|
| `@srikarp/advanced_text_editor/react` | `AdvancedEditor` React component |
| `@srikarp/advanced_text_editor/angular` | `EditorComponent` (standalone) and `EditorModule` |
| `@srikarp/advanced_text_editor/core` | Framework-agnostic `EditorCore` class (also the package root) |
| `@srikarp/advanced_text_editor/styles` | Stylesheet (`editor.css`) |

## Styling

To ensure the editor renders correctly, you must import the CSS file.

**In your global CSS/SCSS or root component:**

```css
@import "@srikarp/advanced_text_editor/styles";
```

Or via a bundler (like Webpack/Vite):

```javascript
import "@srikarp/advanced_text_editor/styles";
```

---

## React Usage

Import the `AdvancedEditor` component from the React entry point.

```tsx
import React, { useState } from 'react';
import { AdvancedEditor } from '@srikarp/advanced_text_editor/react';
import '@srikarp/advanced_text_editor/styles'; // Don't forget the styles!

const App = () => {
  const [content, setContent] = useState('<p>Hello World</p>');

  const handleSave = () => {
    console.log('Saved content:', content);
  };

  return (
    <div style={{ padding: '20px' }}>
      <h1>React Editor Example</h1>

      <AdvancedEditor
        initialValue={content}
        onChange={(newHtml) => setContent(newHtml)}
        onClose={handleSave}
      />

      <div style={{ marginTop: '20px' }}>
        <h3>Preview:</h3>
        <div dangerouslySetInnerHTML={{ __html: content }} />
      </div>
    </div>
  );
};

export default App;
```

**Next.js (App Router):** put the editor in a client component, since it needs state for `onChange`:

```tsx
'use client';
import { useState } from 'react';
import { AdvancedEditor } from '@srikarp/advanced_text_editor/react';

export function NotesEditor() {
  const [html, setHtml] = useState('');
  return <AdvancedEditor initialValue={html} onChange={setHtml} />;
}
```

Import the stylesheet once in `app/layout.tsx`: `import '@srikarp/advanced_text_editor/styles';`

### React Props

| Prop | Type | Description |
|------|------|-------------|
| `initialValue` | `string` | HTML content of the editor. Feeding `onChange` output back in is safe; the editor only replaces its content when this value changes from outside (e.g. loading another record). |
| `onChange` | `(html: string) => void` | Callback fired with sanitized HTML when the content changes (not on focus/blur or no-op commands). Empty content is reported as `""`. Setting `initialValue` does not call it, so render or submit the value from `onChange`, not the raw HTML you passed in. |
| `onClose` | `() => void` | Callback fired when the "Close" (X) button is clicked. The button is shown only when this prop is set. |
| `className` | `string` | Optional CSS class for the wrapper. |
| `placeholder` | `string` | Placeholder text. Default: `"Start typing..."`. |
| `showWordCount` | `boolean` | Show the word/character count bar. Default: `true`. |
| `ariaLabel` | `string` | Accessible name of the text area. Default: the placeholder. |
| `fontSizes` | `number[]` | Sizes (px, 8–96) in the font size list. Default: 8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 72. Any size from 8 to 96 can also be typed. |
| `lineHeights` | `number[]` | Line heights in the list (unitless, 0.5–5). Default: 1, 1.15, 1.5, 2, 2.5, 3. "Default" is always first. |
| `minHeight` | `number \| string` | Minimum height of the text area: px, or a CSS length such as `"10rem"`. Default: `200px`. |
| `maxHeight` | `number \| string` | Maximum height of the text area; past it the text scrolls and the toolbar stays. If it is smaller than `minHeight`, it wins. Default: none. |
| `resizable` | `boolean` | Shows a handle under the text area to change its height (mouse and keyboard), within the limits. Default: `false`. |
| `tooltips` | `boolean` | Styled toolbar tooltips with shortcuts. `false` keeps the browser's plain titles. Default: `true`. |
| `colors` | `{ value, name }[]` | Text colours in the colour panel. Default: a 10 × 6 palette. |
| `highlightColors` | `{ value, name }[]` | Highlight colours. Default: 10 × 4 light colours. |
| `colorColumns` | `number` | Swatches per row. Default: `10`. |
| `recentColors` | `number` | Recently used colours kept per editor (in memory). `0` hides them. Default: `8`. |
| `previewOnClose` | `boolean` | Closing shows a read-only preview (click or Edit reopens; links open as links). Shows the Close button even without `onClose`. Default: `false`. |
| `showReopenButton` | `boolean` | Shows the preview's Edit button; otherwise it appears only on keyboard focus. Default: `true`. |
| `open` | `boolean` | Controls open / preview with `previewOnClose`. Omit to let the editor manage it. |
| `onOpen` | `() => void` | Called when the user asks to open the editor from its preview. |
| `onImageUpload` | `(file: File) => Promise<string>` | Uploads an added image (already checked and re-encoded, see [Images](#images)) and resolves with its URL (`https://…` or `/path`). Without it, small images are embedded. |
| `maxEmbeddedImageSize` | `number` | Without `onImageUpload`: largest image (bytes) kept in the HTML as a `data:` URL. Default: 1 MB. `0` refuses image files. NaN, Infinity or negative values use the default. |
| `imageLimits` | `{ maxFileSize?, maxPixels?, maxWidth? }` | Image file limits. Default: 10 MB, 40 million pixels, scaled down to 2000 px wide. Each value must be a finite number above 0; anything else (NaN, Infinity, 0, negative) uses the default, so a mistake can't turn a check off. |
| `imageOrigins` | `string[]` | Sites images may come from besides your own `/paths` and embedded images, e.g. `['https://cdn.example.com']`. Default: any http(s) address. |
| `onImageError` | `(error: ImageError) => void` | An image was refused or its upload failed (`error.code`: `type`, `file-size`, `dimensions`, `decode`, `embed-size`, `upload`, `url`). The editor also shows the message. |
| `maxLength` / `maxWords` | `number` | Most characters / words. Edits that would go over are undone; the counter shows `n / max`. Default: none. |
| `onLimitReached` | `(info) => void` | An edit was undone because of a limit (`{ limit, max, attempted }`). |
| `pasteMode` | `'clean' \| 'keep' \| 'plain'` | Pasted formatting. Default: `'clean'`. See [Paste](#undo-and-paste). |
| `showPasteOptions` | `boolean` | After pasting formatted text, offer Keep formatting / Clean / Plain text. Default: `true`. |
| `fullscreenButton` | `boolean` | Toolbar button that makes the editor fill the window (Escape leaves). Default: `false`. |
| `onFullscreenChange` | `(on: boolean) => void` | Called when the editor enters or leaves fullscreen. |

All of these can change after mount.

---

## Angular Usage

The library provides an `EditorModule` and `EditorComponent`. It fully supports Angular Forms (`ngModel` and `FormControl`).

**1. Import the Module**

You can import the `EditorModule` (for NgModule-based apps) or `EditorComponent` (for Standalone apps).

**Option A: Using NgModule**

In your `app.module.ts`:

```typescript
import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { EditorModule } from '@srikarp/advanced_text_editor/angular'; // Import

import { AppComponent } from './app.component';

@NgModule({
  declarations: [AppComponent],
  imports: [
    BrowserModule,
    FormsModule,
    ReactiveFormsModule,
    EditorModule // Add to imports
  ],
  bootstrap: [AppComponent]
})
export class AppModule { }
```

**Option B: Using Standalone Component**

In your standalone component:

```typescript
import { Component } from '@angular/core';
import { EditorComponent } from '@srikarp/advanced_text_editor/angular';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [EditorComponent],
  template: `...`
})
export class AppComponent {}
```

**2. Use in Template**

```html
<!-- app.component.html -->
<div class="container">
  <h1>Angular Editor Example</h1>

  <!-- Template-driven forms -->
  <advanced-editor
    [(ngModel)]="editorContent"
    (closed)="onEditorClosed()"
  ></advanced-editor>

  <h3>Preview:</h3>
  <div [innerHTML]="editorContent"></div>
</div>
```

**3. Component Logic**

```typescript
// app.component.ts
import { Component } from '@angular/core';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
})
export class AppComponent {
  editorContent = '<p>Initial content for Angular</p>';

  onEditorClosed() {
    console.log('Editor closed. Saving content:', this.editorContent);
  }
}
```

### Angular Inputs/Outputs

| Property | Type | Description |
|----------|------|-------------|
| `ngModel` / `formControl` | `string` | Two-way binding for the editor content (sanitized HTML; `""` when empty, so `Validators.required` works). Disabling the control makes the editor read-only. The control is marked *touched* when the editor loses focus, so `updateOn: 'blur'` is supported. |
| `[placeholder]` | `string` | Placeholder text. Default: `"Start typing..."`. |
| `[showWordCount]` | `boolean` | Show the word/character count bar. Default: `true`. |
| `[ariaLabel]` | `string` | Accessible name of the text area. Default: the placeholder. |
| `[fontSizes]`, `[lineHeights]`, `[minHeight]`, `[maxHeight]`, `[resizable]`, `[tooltips]`, `[colors]`, `[highlightColors]`, `[colorColumns]`, `[recentColors]`, `[previewOnClose]`, `[showReopenButton]`, `[open]` | | Same as the React props above (same defaults). Bare `resizable` / `previewOnClose` attributes turn them on. |
| `[imageUpload]` | `(file: File) => Promise<string>` | Same as `onImageUpload` above. |
| `[maxEmbeddedImageSize]`, `[imageLimits]`, `[imageOrigins]`, `[maxLength]`, `[maxWords]`, `[pasteMode]`, `[showPasteOptions]`, `[fullscreenButton]` | | Same as the React props above. Bare `fullscreenButton` turns it on. |
| `(imageError)` | `EventEmitter<ImageError>` | An image was refused or its upload failed. |
| `(limitReached)` | `EventEmitter<LimitInfo>` | An edit was undone because of `maxLength` / `maxWords`. |
| `(fullscreenChange)` | `EventEmitter<boolean>` | Entered / left fullscreen. |
| validation | | With `maxLength` / `maxWords`, content over the limit (only possible when set by the app) makes the control invalid: `{ maxlength: { requiredLength, actualLength } }`, `{ maxwords: { requiredWords, actualWords } }`. |
| `(opened)` | `EventEmitter<void>` | Emitted when the user asks to open the editor from its preview. |
| `(closed)` | `EventEmitter<void>` | Event emitted when the "Close" (X) button is clicked. The button is shown only when this event is bound. |

---

## Core Usage (no framework)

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

`execCmd` accepts the formatting commands the toolbar uses (bold, lists, alignment, colours, fonts, `formatBlock`, undo/redo, …). For the commands that take markup or URLs it applies the same safety rules as the rest of the editor: `createLink` follows the link rules below, `insertHTML` is sanitized, and `insertImage` accepts only `http(s)` URLs and raster `data:image/*`. Anything else returns `false` and does nothing.

The core gives you the editing surface only; the toolbar is part of the React/Angular wrappers.

## Theming

Colours, sizes and fonts are CSS variables (`--ae-*`) declared on `.editor-wrapper`. Override them with a selector that targets the wrapper; setting them on a plain parent element has no effect.

```css
/* Dark theme, applied when a parent has class "dark" */
.dark .editor-wrapper {
  --ae-border-color: #334155;
  --ae-toolbar-bg: #1e293b;
  --ae-content-bg: #0f172a;
  --ae-content-color: #e5e7eb;
  --ae-color-text: #e5e7eb;
  --ae-color-text-strong: #f8fafc;
  --ae-color-text-muted: #94a3b8;
  --ae-color-text-placeholder: #64748b;
  --ae-color-icon: #cbd5e1;
  --ae-btn-hover-bg: #334155;
  --ae-btn-active-bg: #1e3a8a;
  --ae-btn-active-color: #93c5fd;
  --ae-sep-color: #334155;
  --ae-select-bg: #0f172a;
  --ae-status-bg: #1e293b;
  --ae-status-color: #94a3b8;
}
```

Other useful variables: `--ae-content-font-family`, `--ae-content-font-size`, `--ae-content-line-height`, `--ae-content-min-height`, `--ae-content-max-height`, `--ae-content-padding`, `--ae-border-radius`, `--ae-tooltip-bg`, `--ae-tooltip-color`, `--ae-code-bg`, `--ae-code-color`, `--ae-code-border` (code blocks in the editor; the saved `<pre>` is styled by your app).

"Default" line height means `--ae-content-line-height` (1.7) inside the editor but your app's own default where you display the saved HTML. Set the variable to your app's value, or pick an explicit line height, to make them match. The full list is at the top of `editor.css`.

## Keyboard and accessibility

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

## Security

- All HTML passing through `getHTML()` / `setHTML()` and paste is sanitized with [DOMPurify](https://github.com/cure53/DOMPurify) plus an allow-list (the editor's own DOMPurify instance; your app's settings are untouched):
  - tags: text formatting, headings, paragraphs, lists, links, quotes, code, horizontal lines, images, tables;
  - no `class`, `id`, `data-*`, forms or SVG;
  - inline CSS only from an allow-list with checked values (colours, fonts, alignment, line height, list style, indentation), never `url()`, `var()`, positioning or z-index;
  - images only `http(s)`, same-site paths (`/uploads/…`) or raster `data:image/*` (never SVG); `imageOrigins` limits which sites;
  - tables: `colspan` / `rowspan` capped at 100, `scope` only with its valid values.
- Links: only `http:`, `https:`, `mailto:`, `tel:` and same-site links (`/path`, `./page`, `#anchor`) are accepted; a host with a port (`localhost:3000`) becomes an `https://` link. `javascript:`, `data:` and other schemes are rejected (`insertLink()` returns `false`, and the link dialog shows a message). Bare domains such as `www.example.com` become `https://www.example.com/`. Links open in a new tab with `rel="noopener noreferrer"`.
- Still sanitize again on your server before storing or rendering content from untrusted users.
- Image files are checked in the browser (see [Images](#images)); your upload endpoint must still check them: anyone can call it without the editor.
- Content Security Policy: saved content uses inline `style` attributes (`style-src-attr 'unsafe-inline'` or `style-src 'unsafe-inline'` where you render it), and embedded images need `img-src data:`.

## Tables

- The table button inserts a table with a size picker (mouse, or arrow keys and Enter), by default with a header row and borders. While the caret is in a table, a **Table** button at its top-right corner (and the toolbar button) opens the table options: insert / delete rows and columns, merge selected cells, split, alignment, cell colour, header row / column, caption, borders, width (100 / 75 / 50 % / auto), column narrower / wider, delete table.
- Drag a column's right edge or a row's bottom edge to resize. Widths are saved in % (a `<colgroup>`), row heights in px, so the table looks the same in your app.
- Tab / Shift+Tab move between cells; Tab in the last cell adds a row.
- Saved HTML: `<table style="border-collapse: collapse; width: 100%;">` with `<thead>` / `<th scope="col">` for a header row and `<th scope="row">` for a header column; borders and padding are inline styles on the cells.
- Core: `insertTable({ rows, cols, headerRow, borders })` (at most 50 × 20), `insertTableRow('above' | 'below')`, `insertTableColumn('left' | 'right')`, `deleteTableRow()`, `deleteTableColumn()`, `deleteTable()`, `mergeTableCells()`, `splitTableCell()`, `toggleTableHeaderRow()`, `toggleTableHeaderColumn()`, `toggleTableCaption()`, `setTableBorders(on)`, `setTableWidth(% | null)`, `setTableCellBackground(colour | null)`, `setTableCellAlignment(align, valign)`, `resizeTableColumn(delta %)`, `setTableRowHeight(px | null)`; state `table`.

## Images

- Add images with the image button (choose files, or an address with alt text), by pasting (a screenshot, a copied image) or by dropping files. Click an image to select it: a bar under it sets alt text, size (25–100 % or original), alignment (in line, left, centre, right; left / right let text wrap) and deletes it. Drag the corner handle to resize, drag the image to move it.
- **Every image file is checked before it is used:**
  1. The type is read from the file's bytes, not its name: PNG, JPEG, GIF and WebP only. SVG is refused (it can carry scripts).
  2. File size and pixel count are checked from the header before decoding, so an image that would decode to a huge bitmap is refused without freezing the page.
  3. The image is redrawn and saved again. Only the pixels are kept: metadata (EXIF, GPS location), comments and anything appended after the image data are removed; wide images are scaled down. Animated GIFs keep their first frame.
- Then it goes to `onImageUpload` (the URL it returns must be `https://…` or a `/path`; `http://…` only when the page itself is `http:`, e.g. local development — the same rule applies to addresses typed in the image dialog), or, without it, into the HTML as a `data:` URL when it is at most `maxEmbeddedImageSize` (1 MB). Images inside pasted or dropped HTML as `data:` URLs go through the same checks. When the clipboard holds both an image file and HTML with text (e.g. a copied web page section), the HTML is pasted; an image copied on its own uses the file. Several files at once are added one after the other at the caret.
- Your server must still validate uploads (type, size, decoding in a safe library) and should serve them with the right `Content-Type` and `X-Content-Type-Options: nosniff`.
- Embedded images make the saved HTML larger; for anything beyond a few small images, use `onImageUpload`. The undo history drops its oldest steps past about 40 MB.
- Saved HTML: `<img src="…" alt="…" style="width: 50%; float: left; margin-right: 1em; margin-bottom: 0.5em;">`. In your app, add `img { max-width: 100%; height: auto; }` and clear floats after the content if you use left / right alignment.
- Core: `insertImageFile(file, alt?)`, `insertImageFiles(files)`, `insertImage(src, alt?)`, `setImageAlt(text)`, `setImageWidth(% | null)`, `setImageAlign('inline' | 'left' | 'center' | 'right')`, `deleteImage()`, `setImageOptions({...})`; state `image`. `checkImage(blob, limits)` is exported for your own uploads.

## Length limits

- `maxLength` (characters) and `maxWords` count the same way as the status bar. An edit that would go over a limit is undone (typing at the limit does nothing; a paste that doesn't fit is refused whole) and announced ("Character limit reached (500).").
- Content set by your app may be over the limit: it is kept, the counter turns red, Angular forms see it as invalid, and only edits that don't make it longer are allowed. Undo / redo always work (they only go back to states the editor already had).
- Count again on your server: limits in the browser can be bypassed.

## Undo and paste

- The editor keeps its own undo history (100 steps by default, `historyLimit` option in the core), so every toolbar action, typing and paste can be undone, the same in every browser.
- Pasted content is cleaned with the same rules as saved content; **Ctrl/⌘+Shift+V** pastes plain text.
- `pasteMode` sets how formatting from other pages is pasted:
  - `'clean'` (default): keeps bold, links, lists, tables, a red word, a highlight, but not the page's own text colour, background, font and size, so it matches the editor in light and dark themes;
  - `'keep'`: every style the content rules allow;
  - `'plain'`: text only.
- After pasting formatted text, a small bar offers **Keep formatting / Clean / Plain text** to redo that paste another way (until you type; Escape hides it; `showPasteOptions: false` turns it off). Core: `repaste(mode)`, `setPasteMode(mode, showOptions?)`.
- Copying within or between editors keeps formatting exactly.

## Testing your app (Jest)

Since 1.4.1 the core and React entries also ship as CommonJS (`require`), with their own types, so Jest works with no `transformIgnorePatterns`:

```js
// jest.config.js
module.exports = {
  testEnvironment: 'jsdom',
  // Only if your components import the stylesheet:
  moduleNameMapper: { '\\.css$': '<rootDir>/test/styleStub.js' }, // styleStub.js: module.exports = {};
};
```

The editor loads, renders, sanitizes and returns `getHTML()` under jsdom. jsdom does not implement `document.execCommand`, so toolbar formatting (bold, lists…) can only be tested in a real browser (e.g. Playwright); the editor skips those calls instead of crashing. The Angular entry stays ES modules only (as the Angular CLI expects). Vitest and other ESM-native runners need no configuration. Find toolbar controls by role and name, e.g. `getByRole('button', { name: 'Bold' })` or `getByRole('combobox', { name: 'Font size' })`.

---

## Development

```bash
npm ci
npm test                        # builds the package, then runs browser tests in Chrome
npm run test:angular-compat 16  # compiles a sample Angular 16 app against the built package
npm run test:react-consumers    # Next.js build, TypeScript resolution modes, Jest (CommonJS), arethetypeswrong
ALL_BROWSERS=1 npx playwright test  # also Firefox + WebKit (after `npx playwright install firefox webkit`)
```

Browser tests (Playwright, `test/*.spec.mjs`) run against the built package in `dist/advanced_text_editor`, so they test exactly what gets published. They need Google Chrome installed.

## License

ISC
