# Changelog

## 1.5.3

A smaller package, two editor fixes, and a safer DOMPurify range. No API changes; content saved with 1.5.x loads and looks the same.

### Fixed
- **Pasting into an empty heading** no longer nests the pasted blocks in the heading. Paragraphs or a list pasted on an empty heading line (for example after selecting all and deleting) gave invalid HTML such as `<h2><p>One</p><p>Two</p></h2>`; the blocks are now saved as they were pasted (`<p>One</p><p>Two</p>`), with the caret after them and the paste as one undo step. Pasting into a heading that has text is unchanged.
- **Dark themes: block quotes** had a fixed light grey background (`#f3f4f6`) that made their text hard to read on a dark background. The default is now a translucent grey that suits light and dark themes, and three new variables set it: `--ae-quote-bg`, `--ae-quote-color`, `--ae-quote-border`.
- **Dark themes: dialog buttons** (for example Cancel in the link dialog) turned light grey on hover. They now use `--ae-btn-hover-bg`.
- **`instanceof ImageError`** works with errors from the React and Angular components. The components used their own copy of the core, so an `ImageError` they emitted was not an instance of the `ImageError` exported from the package root (#39).

### Changed
- **Package size (#39): 618.5 kB → about 237 kB packed, 2.6 MB → about 1 MB unpacked.**
  - The core ships once. The React entry imports it instead of bundling its own copy, and the Angular entry no longer carries a third copy (`angular/core/`). An app that uses a component and also imports from the package root (for example `ImageError` or `DEFAULT_COLORS`) bundles the core once: about 105 kB smaller (29 kB gzipped) for React.
  - No source maps: the Angular entry shipped 748 kB of maps with the TypeScript sources inside, the other entries pointed at maps that were not published (which can cause "Failed to parse source map" warnings), and the declaration maps pointed at sources that were not published.
  - `CHANGELOG.md` is no longer in the package; the README links to it.
  - Nothing changes in what runs in the browser, in the public `exports` or in the types. The shared code sits in `chunks/` and an internal `internal.js`, which are not part of the public API.
- **DOMPurify `^3.4.6`** (was `^3.3.0`), so installs that still resolve an older 3.x get versions with the 2026 DOMPurify security fixes.
- **npm "homepage"** is the live demo site: https://advancedtexteditor-demos.vercel.app/, and the npm keywords add `nextjs`, `reactive-forms`, `sanitize-html`, `paste-from-word` and `dark-mode`.
- README: the dark theme example also sets the dialog colours, and lists the new quote variables.
- `npm run check:package` (CI and before every publish) now also fails if the core is shipped more than once, if the entries hand out different copies of its classes, or if the React + root bundle grows by more than 4 kB.

## 1.5.2

Fixes and usability improvements for the 1.5 tables, images and fullscreen. Content saved with 1.5.x loads and looks the same.

### Fixed
- **Tables look the same in the editor as in your app.** An old editor-only table style drew borders on every cell (even with Borders turned off), left-aligned header cells on a grey background, aligned cells to the top and left-aligned captions. It is removed: header cells, captions and cell alignment now keep the browser's defaults, exactly as the saved HTML shows elsewhere.
- **Fullscreen:** Escape now leaves fullscreen right after entering it with the mouse (the editor takes the focus).
- **Image options bar** stays inside the visible text area when the editor scrolls (it used to float over the toolbar and the page with tall images), and hides when the image scrolls out of view.
- **Safari:** the image frame, the image bar and the table gears follow scrolling inside the editor (WebKit doesn't report scrolling inside an element to page-level listeners).
- Resizing images and table columns / rows uses the position where the mouse is released, so the last movement is never lost.

### Changed: check these when upgrading
- **Table cell controls moved to the toolbar.** While the caret is in a table, a "Table cells" group appears after a separator: insert row above / below, insert column left / right, delete row / column, merge, split, cell colour, vertical alignment. The table options panel keeps only whole-table options: header row / column, caption, borders, width, column width, delete table.
- **The "Table" corner button is now a gear on every table** (shown whenever the editor is editable, never saved or shown in the preview). Its accessible name is still "Table options".
- **Image options bar** is one compact row with icons; alt text is behind an "Alt text" button.
- **Images resize from eight handles** (corners and sides), always keeping their proportions; hovering an image shows a delete button.
- Core: `getTableRects()`, `focusTable(index)` and `getContentRect()` (used by the table gears and the image bar).

## 1.5.1

Documentation and npm metadata only. The code is the same as 1.5.0.

### Changed
- README rewritten as a landing page:
  - a screenshot and badges;
  - a quick start for React and Angular (reactive forms);
  - compatibility and a short security summary.
- The detailed guides moved to `docs/` on GitHub: tables, images, paste and limits, security, keyboard and accessibility, core API, testing.
- New recipes (`docs/recipes.md`):
  - saving to an API, loading HTML, read-only;
  - uploading images to your backend, Angular validation;
  - rendering saved content safely (including Angular's `[innerHTML]`, which strips inline styles), dark theme.
- The package's `keywords` and `description` are now published (1.5.0 and earlier shipped none).

## 1.5.0

Tables, images, paste options, length limits and fullscreen. Content saved with 1.4.x loads and looks the same; every new option is off or keeps today's behaviour by default.

### Added
- **Tables (#31):** insert with a size picker (mouse or arrow keys); a Table button at the table's corner opens its options: rows and columns (insert / delete), merge and split cells, header row and header column (`th scope`), caption, borders, table width, column widths (drag column edges, or Narrower / Wider), row height (drag row edges), cell colour and alignment, delete table. Tab / Shift+Tab move between cells; Tab in the last cell adds a row. Borderless tables show a faint guide in the editor only. Every change is one undo step. Core methods and state `table` (see README).
- **Images (#32):** from the computer, paste, drop, or an address with alt text. Files are checked by their bytes (PNG, JPEG, GIF, WebP; no SVG), size and pixel count are checked before decoding, and the image is re-encoded (metadata and appended data removed, scaled to 2000 px). Then uploaded with `onImageUpload` (`[imageUpload]` in Angular) or embedded up to `maxEmbeddedImageSize` (1 MB). Select an image to set alt text, size, alignment, or delete it; drag its corner to resize and the image itself to move it. Options `imageLimits`, `imageOrigins`, `onImageError` / `(imageError)`. Core: `insertImageFile(s)`, `insertImage`, `setImageAlt/Width/Align`, `deleteImage`, `checkImage`; state `image`.
- **Paste options (#16):** `pasteMode` `'clean'` (default, as before) / `'keep'` / `'plain'`, and a bar after a formatted paste to redo it as Keep formatting / Clean / Plain text (`showPasteOptions`, default on). Core: `repaste(mode)`, `setPasteMode()`.
- **Length limits (#17):** `maxLength`, `maxWords` with a "n / max" counter (shown even without `showWordCount`), refused edits announced, `onLimitReached` / `(limitReached)`, and Angular validation errors `maxlength` / `maxwords`. Core: `setLimits()`, `getLimitErrors()`.
- **Fullscreen (#18):** opt-in `fullscreenButton`; Escape leaves; page scrolling is paused meanwhile; `onFullscreenChange` / `(fullscreenChange)`.

### Security
- Dropped HTML from other pages is now sanitized like a paste (the browser used to insert it unchecked).
- Images: `imageOrigins` can limit which sites images load from (no tracking pixels in pasted content). Same-site image paths (`/uploads/…`) are now allowed in content.
- The undo history keeps at most about 40 MB of snapshots (dropping the oldest steps), so large embedded images can't exhaust memory.

### Changed: check these when upgrading
- The toolbar has two new buttons (Image, Table) after the horizontal line; tests that count toolbar buttons need updating.
- `EditorState` has new fields `table` and `image` (null when not in a table / no image selected).
- Pasting formatted text shows the paste options bar; set `showPasteOptions: false` to keep 1.4 behaviour exactly.

## 1.4.1

Fixes. No new options; content and APIs are unchanged.

### Fixed
- **Jest / CommonJS (#19):** the core and React entries now also ship as CommonJS (`require`), each with its own bundled types (`core.d.cts`, `react.d.cts`), so Jest works without `transformIgnorePatterns`. Checked with "Are the types wrong" (every entry, every resolution mode) and a real Jest + jsdom project. The Angular entry stays ES modules only.
- **The editor no longer crashes where `document.execCommand` is missing** (jsdom, and so Jest): it loads, shows, sanitizes and saves content; only toolbar formatting needs a real browser.
- **Alignment and block format are done by the editor itself (#20)**, the same in every browser. Output for alignment and headings is unchanged. Browser bugs that are gone:
  - Code block → Paragraph / Heading gave `<pre><p>…</p>…</pre>`: now one paragraph (or heading) per line.
  - A paragraph could not be taken out of a quote: Paragraph now moves it out (the quote is split around it).
  - Quote on paragraphs left bare text in the quote: the paragraphs are now kept inside it.
  - The selection stays on the same text after a block format change.
- The toolbar's alignment and block format follow the content itself (not `queryCommand*`, which differs between browsers).

### Notes
- The rest of the move off `execCommand` is tracked in #26 (inline formatting), #27 (lists), #28 (links, colours, font, remove formatting) and #29 (paste, line breaks, deleting).

## 1.4.0

Colour panel, horizontal line styles and a preview mode. Content saved with 1.3.x loads and looks the same.

### Added
- **Colour panel** for text colour and highlight, replacing the browser's bare colour input:
  - "Default" / "None" removes the colour from the selection; text the selection only partly covers is split at its edges, and bold, italic and links stay.
  - A 10 × 6 palette (10 × 4 light colours for highlights); every swatch is named (e.g. "Dark red 1") and the current colour is ticked.
  - The last 8 colours used in this editor ("Recent"; per editor, in memory).
  - Custom colour: a hex field, the native picker, and an eyedropper where the browser has one (Chrome, Edge).
  - Keyboard: Enter / ↓ opens it, arrows move through the swatches, Enter applies, Escape closes. The selection is kept while it is open.
  - Options: `colors`, `highlightColors` (`{ value, name }[]`), `colorColumns` (default 10), `recentColors` (count, default 8; 0 hides them). Core: `setColor('text' | 'highlight', colour | null)`, `removeColor(kind)`; state `textColor`, `highlightColor` (the text's own colour, null when it uses the default).
- **Horizontal line styles:** the line button gets a ▾ with style (solid, dashed, dotted, double), thickness (1–4 px), colour and width (100 / 75 / 50 %, centred), saved as inline styles on the `<hr>`. Clicking a line selects it (an outline in the editor only, never saved) and opens the same options next to it, with "Delete line"; Delete / Backspace remove a selected line, Escape leaves it. With the caret right next to a line, the ▾ edits that line. Changing one option keeps the others; each change is one undo step. Core: `insertHorizontalRule(options?)`, `styleHorizontalRule(options)`, `deleteHorizontalRule()`; state `horizontalRule`.
- **Preview when closed:** with `previewOnClose`, the close button shows a read-only preview of the content in the same place (no toolbar). Clicking it opens the editor again with the caret at the end; links in it open as links. An Edit button is the keyboard path (`showReopenButton: false` keeps it hidden until it is focused). `open` / `[open]` lets the app control the state (the editor then only asks, through `onOpen` / `(opened)` and `onClose` / `(closed)`). The preview uses the same sanitizing as `getHTML()`, follows content updates, and is read-only (links still work) while the editor is disabled.
- Core: `focusEnd()`; exports `DEFAULT_COLORS`, `DEFAULT_HIGHLIGHT_COLORS`, `normalizeColor`, `HR_STYLES`, `HR_THICKNESSES`, `HR_WIDTHS` and the `ColorKind`, `PaletteColor`, `HrOptions` types.

Also covered: removing a colour from coloured text that contains a link keeps one link (no empty link copies); "the line next to the caret" is found inside table cells, list items and quotes too; turning `previewOnClose` off while the editor is in preview shows the editor again.

### Changed: check these when upgrading
- The colour buttons are now buttons named "Text colour" / "Highlight colour" that open the panel; the `<input type="color">` inside the toolbar is gone (tests that looked for it should use `getByRole('button', { name: 'Text colour' })`).
- Tooltips don't switch to another button at once while one is showing (80 ms), so the pointer can cross a button on its way onto the tooltip.

## 1.3.0

Toolbar features from the 1.2.x review. Content saved with 1.2.x loads and looks the same.

### Added
- **Font size in px.** The size control is an editable field with a list (8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 72 by default; `fontSizes` prop / input). Any size from 8 to 96 px can be typed; invalid values are reverted. Saved as `<span style="font-size: 16px">`: the editor splits text at the selection edges, keeps bold / italic / colours / links, replaces sizes inside the selection and merges redundant spans. With only a caret, the size applies to the next typed text, including text from an input method (Japanese, Chinese, …). The field shows the size at the caret, and stays empty for a mixed selection. Core: `setFontSize(px)`.
- **Line height** per paragraph, heading, list item or code block (Default, 1, 1.15, 1.5, 2, 2.5, 3; `lineHeights`). Saved as `style="line-height: 1.5"`. Core: `setLineHeight(value | null)`.
- **Height limits:** `minHeight` / `maxHeight` (px number or CSS length, e.g. `"50vh"`); past the max the text scrolls and the toolbar stays. The max wins over the min, and changes after mount apply. CSS variables `--ae-content-min-height` / `--ae-content-max-height`.
- **`resizable`:** a handle under the text area, also operable from the keyboard ("Resize editor": ↑ / ↓, Shift for bigger steps, Page Up / Down, Home / End), within the limits.
- **List split buttons:** the bullet and numbered list buttons each get a ▾ menu that shows the styles as they look (1. a. A. i. I. / ● ○ ■), with the current one ticked. Bullet styles are saved as `style="list-style-type: circle"`. A list of the other kind is converted (only that list; parent and nested lists keep theirs). Core: `setListStyle(style)`; `state.bulletStyle`.
- **Tooltips:** styled, with shortcuts (⌘ on Mac, Ctrl elsewhere). Shown right away on keyboard focus and after a short hover; Escape hides them. Theme them with `--ae-tooltip-bg` / `--ae-tooltip-color`. `tooltips: false` keeps the browser's title boxes.
- Core exports `DEFAULT_FONT_SIZES`, `DEFAULT_LINE_HEIGHTS`, `parseFontSize`, `parseLineHeight`, `NUMBER_STYLES`, `BULLET_STYLES`.

### Changed: check these when upgrading
- **`state.fontSize` is now the size in px** ("15", "10.5"; "" for a mixed selection). Before, it was a legacy size "1"–"7". Old `<font size>` content still displays, and it is converted to px when the user changes that text's size. `execCmd('fontSize', '1'–'7')` still works. If your code read the old value:

  ```ts
  // before (1.2.x): '1'–'7'
  const isLarge = Number(state.fontSize) >= 5;
  // 1.3.0: px as a string; '' when the selection mixes sizes
  const px = state.fontSize === '' ? null : Number(state.fontSize);
  const isLarge = px !== null && px >= 24; // <font size="5"> was 24px
  // setting a size: editor.setFontSize(24) instead of execCmd('fontSize', '5')
  ```
- **The List style dropdown is gone.** Its styles are in the ▾ menu of the numbered-list button.
- **Toolbar controls no longer have `title` attributes** while tooltips are on: their accessible names are now the action ("Bold"), and the shortcut is their description. If your tests use `getByTitle('Bold (Ctrl+B)')`, use `getByRole('button', { name: 'Bold' })`, or set `tooltips={false}`.
- `execCmd('insertOrderedList', type)` restyles the nearest list the same way as `setListStyle`. An unknown type now returns `false` (before, it was written as-is).

### Fixed
- Turning a list off (or outdenting its last level) left its lines as bare text directly in the editor, not paragraphs. Each line is now a `<p>`.
- Font size field: after typing a size and then moving through the list, Enter applied the typed size instead of the highlighted one. Moving through the list now shows the highlighted size in the field, and Enter applies what the field shows.
- A list style menu closed by scrolling or resizing the page left keyboard focus on a hidden item; focus now returns to its ▾ button.
- **Paste from web pages:** the source page's own text colour, background, font and size (which browsers copy along with the text) are dropped; formatting on parts of the text (a red word, a highlight) is kept. Before, text copied from a light page kept a white background in a dark editor. Copying inside or between editors keeps the formatting exactly (the editor writes its own clean HTML to the clipboard).
- **Horizontal line:** it is now always its own element between blocks. Wherever the caret is (paragraph, heading, code block, quote, list item at any depth), that block is split at the caret and the line goes between the two parts. A numbered list continues its numbering after the line (`start`), and the caret goes below the line. Before, the line could end up inside a code block or list item, typing after it made bare text outside any paragraph, and choosing a list right after it put the line into the list. In a table cell the line stays in the cell.
- **Leaving a code block:** Enter on its empty last line moves to a new paragraph below (like an empty list item ends a list), and ↓ at the end of a code block or quote that is the last element adds a paragraph below it. Before, there was no way out of a code block at the end of the text.
- The space around a horizontal line in the editor is smaller, so it no longer looks like an empty line. The list style menus are more compact.
- **Code blocks** are readable in light and dark themes: they use the theme's text colour on a light neutral tint, instead of a dark box whose text could be invisible. Only the editor shows this look; the saved HTML is a plain `<pre>`, styled by your app (`--ae-code-bg` / `--ae-code-color` / `--ae-code-border` to match it).
- A height set with the resize handle is clamped when `minHeight` / `maxHeight` change, so removing a limit later doesn't bring back a size that was never shown.

### Known limitations
- A line height on a list item also applies to the lists nested inside it (CSS inheritance), unless they have their own.
- "Default" line height is 1.7 in the editor (`--ae-content-line-height`) but your app's own default in the output; set that variable to your app's value to match.

## 1.2.2

Engine release: fixes found while reviewing the 1.3.0 plan, and the base later features build on.

### Fixed
- **Undo could delete text.** Undo after making a numbered list with a style (e.g. "a") left an empty list. Changing a list's style or editing a link could not be undone at all. The editor now keeps its own undo history (content + selection before each change): one toolbar action or API call is one step, typing is grouped per word or pause, and Ctrl/⌘+Z, Ctrl+Y, ⌘+Shift+Z, the browser's Edit menu and the toolbar all use it. `canUndo` / `canRedo` now behave the same in every browser. `setHTML()` starts a new history; `historyLimit` option (default 100).
- Pasting or inserting HTML: Chrome added styles of its own (e.g. `<b>` became `<b style="font-size: 16px">`, slightly bigger than the text around it). Only styles that came with the content are kept.

### Security
- **Saved HTML is now limited to what rich text needs.** Before, any inline CSS was kept (`position: fixed` could cover the host app's page, `background-image: url(…)` could load tracking images), as were `<form>` / `<input>`, `class`, `id`, `data-*` attributes and `<svg>`. Now:
  - Tags: text formatting, headings, paragraphs, lists, links, quotes, code, horizontal lines, images and tables.
  - Attributes: link, image, list, `<font>`, table-span, `dir` and `style` attributes only.
  - CSS: an allow-list of properties with checked values (colours, font size/family/weight/style, text decoration, alignment, line height, list style, indentation margins/padding; border/width on `<hr>` only). No `url()`, `var()`, functions or `initial`/`inherit`-style keywords.
  - Images: `http(s)` and raster `data:image/*` only.
  - **If your app relied on `class`, `id` or `data-*` attributes inside editor content, they are now removed.**
- Paste goes through the same rules before it enters the editor, so the editor never shows something saving would remove. Ctrl/⌘+Shift+V pastes plain text.

### Added
- Core: `undo()`, `redo()`, `saveSelection()` / `restoreSelection(handle)` (for your own pop-ups; a handle is refused by other editors and once its text is gone), `historyLimit` option, `SelectionHandle` type.

## 1.2.1

Bug-fix release.

### Fixed
- Hidden formatting left by the browser: after removing subscript/superscript (or moving text in and out of lists), Chrome kept the look as `<span style="vertical-align: sub; font-size: 12.5px">`, so text stayed lowered and small while the toolbar said "not subscript", and headings wrapped around it could not change size. These styles are now removed where the user is working. Choosing a heading/paragraph format or a font size resets font sizes nested in the selection (as Google Docs does); sizes elsewhere, e.g. pasted text, are kept.
- Links made the Underline button look active (browsers report CSS-underlined links as "underlined"); only real underline counts now.
- Undo / Redo looked available and were clickable with nothing to undo or redo; they are now disabled (and dimmed) when not available.
- The toolbar now shows the formatting at the caret: font, size (was always "Tiny"), list style, text and highlight colour.
- Horizontal lines were drawn as a faint custom line in the editor but as the browser's normal rule in the saved output; the editor now shows the same rule.
- Link dialog: the selected text was not shown, and text typed into "Display text" was ignored when text was selected. The dialog now starts with the selected text, changing it replaces the selection, and with the caret in an existing link the dialog edits that link.
- Inserting a link left a non-breaking space (`&nbsp;`) next to it in the saved HTML (Chrome and WebKit). Saved HTML now has a normal space between a link and a word; deliberate `&nbsp;` elsewhere is kept.
- Safari/WebKit: inserted links got an empty `style="background-color:;"`; empty or invalid style attributes are removed from saved HTML.
- Angular: a disabled control could still be changed from the keyboard (the toolbar was only blocked for the mouse; Block format and colour handlers had no guard), and an open link dialog stayed open. All toolbar controls are now really disabled and the dialog closes.
- `placeholder` / `ariaLabel` changes after the editor was created were ignored (React and Angular).

### Changed
- Nested numbered lists are numbered per level like Word / Google Docs: 1. → a. → i. (stored as `type` on the nested list, so saved HTML looks the same). Styles picked by the user are kept.

### Added
- `EditorState` now includes `listType`, `fontName`, `fontSize`, `foreColor`, `backColor`, `canUndo`, `canRedo`; `DEFAULT_EDITOR_STATE` is exported.
- Core: `getLinkContext()`, `setPlaceholder()`, `setAriaLabel()`.

## 1.2.0

Bug fixes plus a few small, optional additions (hence a minor version).

### Security
- `execCmd()` (public core API) could bypass the link and HTML rules: `execCmd('createLink', 'javascript:…')` created a live unsafe link and `execCmd('insertHTML', …)` inserted unsanitized markup whose event handlers ran in the editor. Now `createLink` uses the same URL rules as `insertLink`, `insertHTML` is sanitized first, `insertImage` accepts only http(s) and raster `data:image/*`, and unsupported commands are refused. `execCmd` returns `false` when it refuses (it used to return nothing).

### Fixed
- Safari/WebKit: the editor's internal CSS variables were copied onto content (`style="font-family: var(--ae-content-font-family)"`) and saved with it. They are now removed from saved HTML and from the editor after commands.
- Safari/WebKit: making a list could nest it inside a paragraph (`<p><ol>…</ol></p>`, invalid HTML) and copy the editor's font styles into inline `<span>`s. List commands now repair this markup and keep the caret in place.
- Angular: the Close button was always shown. Like React's `onClose`, it now appears only when `(closed)` is bound.
- Angular: moving focus to the editor's own toolbar (a dropdown, colour picker) or link dialog marked the control *touched* and, with `updateOn: 'blur'`, committed the value mid-edit. Only leaving the whole editor counts now (core option `focusScope`).
- Links: `example.com:8080` and `localhost:3000` (host with port, no scheme) were rejected as unknown schemes; they now become `https://` links.
- `onChange` fired on every blur and after toolbar commands that changed nothing. In Angular this marked a form control *dirty* just by clicking into the editor and out again (breaking "unsaved changes" checks). It now fires only when the HTML actually changes; programmatic `setHTML` / `writeValue` is not reported as a change.

### Accessibility
- The text area always has an accessible name: `ariaLabel` (new optional prop/input/option), else the placeholder, else "Rich text editor".
- Link dialog is a proper modal: `aria-modal="true"`, focus moves into it (Angular too), Tab / Shift+Tab stay inside, Escape or Cancel returns focus to where it was (link button or text).

### Added (small, optional)
- `ariaLabel` prop (React), `[ariaLabel]` input (Angular), `ariaLabel` / `focusScope` options and `focus()` method (core).

### Docs
- Theming section: `--ae-*` variables must be overridden on `.editor-wrapper` (e.g. `.dark .editor-wrapper { … }`); the stylesheet comment wrongly said a parent element works. Dark theme example included.
- `onChange` is not called when `initialValue` changes: render/submit the value from `onChange`, not the raw HTML passed in.

### Tests
- Firefox Tab test now has a focusable element after the editor (Firefox has no Tab target otherwise).

## 1.1.2

Bug-fix release. No new features; no breaking API changes.

### Security
- Links: only `http:`, `https:`, `mailto:`, `tel:` and same-site links are written into the editor. `javascript:`, `data:`, `vbscript:` etc. were previously inserted into the live editor as clickable links (saved HTML was already sanitized). `insertLink()` now returns `false` for rejected URLs, and the link dialog shows a message.
- The editor uses a private DOMPurify instance, so its configuration never affects the host app's DOMPurify.

### Fixed
- Link dialog inserted the link at the start of the paragraph instead of on the selected text / caret (the selection was lost when the dialog took focus). The same fix applies to the colour pickers and dropdowns.
- Bare domains (`www.example.com`) became relative links to the host site; they now become `https://` links.
- Saved HTML dropped `target="_blank"` from links; it is kept now, always with `rel="noopener noreferrer"`.
- Toolbar buttons could not be used from the keyboard (they only reacted to mouse-down).
- Toolbar and link-dialog buttons submitted a surrounding `<form>` (missing `type="button"`; Enter in the dialog too).
- Tab trapped keyboard focus inside the editor (and wrapped plain text in a `<blockquote>`). Tab now only indents list items.
- After deleting all text the value was `"<br>"`, so required-field validation passed on empty content and the placeholder did not return. Empty content is now `""`.
- Choosing a numbered style for a bullet list nested inside a numbered list restyled the outer list instead of converting the nested one.
- Angular: the control was marked *touched* on every change instead of on blur, which made `updateOn: 'blur'` behave like `'change'`.
- Angular: word count did not update after `writeValue` / `setValue`.
- TypeScript 6+ (including Next.js 16 projects): `import '@srikarp/advanced_text_editor/styles'` failed type-checking; the stylesheet entry now ships a declaration.
- TypeScript `moduleResolution: node16 / nodenext`: declarations used extension-less relative imports and did not resolve. `node10` without `esModuleInterop`: a default React import in the declarations failed.
- Published JavaScript now uses fully specified relative imports (`./x.js`), as required for packages marked `"type": "module"` by strict ESM resolvers.

### Accessibility
- Content area is a labelled multi-line textbox; the toolbar has `role="toolbar"`; toggle buttons expose `aria-pressed`; link dialog inputs are labelled.

### Other
- `react.js` starts with `'use client'` for React Server Components frameworks.
- CI: Firefox and WebKit test job (non-blocking for now), Next.js / TypeScript consumer checks, Node 24 runners.
- README: Next.js usage, Jest configuration for this ESM-only package, keyboard behaviour, link rules.

## 1.1.1

### Fixed
- **React:** the caret no longer jumps to the start on every keystroke when `onChange` is fed back into `initialValue` (the pattern shown in the README). Content is replaced only when `initialValue` changes from outside the editor.
- **Angular:** published `.d.ts` files again include Ivy metadata (`ɵcmp` / `ɵmod`). In 1.1.0 a plain `tsc` step overwrote the compiler output, so `EditorComponent` / `EditorModule` could not be used in templates or `imports`.
- **Angular:** `setDisabledState` is implemented, so a disabled form control makes the editor read-only and dims the toolbar.
- **Angular:** the editor does not initialise during server-side rendering.
- Picking a list style while already inside a numbered list now restyles it instead of removing it, and the same style can be picked again.
- DOMPurify is no longer bundled into `core.js` / `react.js` (it was pinned at 3.3.0 there). It is imported from the `dompurify` dependency, so security updates arrive through normal installs.
- The package root (`import ... from '@srikarp/advanced_text_editor'`) resolves to the core entry instead of failing with `ERR_PACKAGE_PATH_NOT_EXPORTED`.
- Type declarations no longer reference `.scss` files that are not shipped.

### Changed
- Angular peer range is now `>=16.0.0`. The library is compiled with the Angular 21 compiler in partial mode, and its declarations need Angular 16+; the earlier `>=12` claim was not accurate. Angular 14–15 apps should stay on 1.0.6: they load 1.1.x but can't read its component inputs; Angular 12–13 never worked with any published version.
- Publishing uses npm trusted publishing (OIDC) from GitHub Actions, with an optional `NPM_TOKEN` fallback; the workflow refuses to republish an existing version.
- README: corrected install command; documented 1.1 features and props.

### Added
- Browser regression tests (Playwright, real Chrome) run against the built package: core sanitization and list styles (incl. nested lists and caret outside a list), React controlled typing, Angular forms (value/disabled set before init, ngModel, setValue) and server-platform init.
- Angular consumer compatibility check (`npm run test:angular-compat <major>`), and a CI workflow running both on every PR. The publish workflow now runs the browser tests before publishing.

### Removed
- `report_from_user.md` (internal evaluation notes) from the repository.

## 1.1.0
- Toolbar redesign and dark-theme fixes; undo/redo, block formats (headings, code block, blockquote), alignment, indent/outdent, links, horizontal rule, word count, `placeholder`, `showWordCount`.

## 1.0.x
- Initial releases and Angular build/packaging fixes.
