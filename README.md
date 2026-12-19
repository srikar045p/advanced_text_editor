# Advanced Text Editor

**One rich text editor core in TypeScript, with native React and Angular components.** Write the editor once, use it in either framework with the same features, the same output and the same behaviour.

[![npm version](https://img.shields.io/npm/v/@srikarp/advanced_text_editor)](https://www.npmjs.com/package/@srikarp/advanced_text_editor)
[![Tests](https://github.com/srikar045p/advanced_text_editor/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/srikar045p/advanced_text_editor/actions/workflows/test.yml)
[![types](https://img.shields.io/npm/types/@srikarp/advanced_text_editor)](https://www.npmjs.com/package/@srikarp/advanced_text_editor)
[![license](https://img.shields.io/npm/l/@srikarp/advanced_text_editor)](https://github.com/srikar045p/advanced_text_editor/blob/main/LICENSE)

![The editor with a heading, formatted text, a list, an image aligned right and a table](https://raw.githubusercontent.com/srikar045p/advanced_text_editor/v1.5.3/docs/images/editor.png)

**[Live demo](https://advancedtexteditor-demos.vercel.app/)** · [Docs](https://advancedtexteditor-demos.vercel.app/docs/) · [npm](https://www.npmjs.com/package/@srikarp/advanced_text_editor) · [GitHub](https://github.com/srikar045p/advanced_text_editor) · [Changelog](https://github.com/srikar045p/advanced_text_editor/blob/main/CHANGELOG.md) · [Recipes](https://github.com/srikar045p/advanced_text_editor/blob/v1.5.3/docs/recipes.md)

## Quick start

```bash
npm install @srikarp/advanced_text_editor
```

**React** (16.8+)

```tsx
import { useState } from 'react';
import { AdvancedEditor } from '@srikarp/advanced_text_editor/react';
import '@srikarp/advanced_text_editor/styles';

export function App() {
  const [html, setHtml] = useState('<p>Hello</p>');
  return <AdvancedEditor initialValue={html} onChange={setHtml} />;
}
```

**Angular** (16+, standalone or NgModule)

```typescript
import { Component } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { EditorComponent } from '@srikarp/advanced_text_editor/angular';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [ReactiveFormsModule, EditorComponent],
  template: `<advanced-editor [formControl]="body"></advanced-editor>`,
})
export class AppComponent {
  body = new FormControl('<p>Hello</p>');
}
```

Add the stylesheet once, e.g. in `styles.css`: `@import "@srikarp/advanced_text_editor/styles";`

The value is sanitized HTML (`""` when empty). That's all you need for a working editor; everything below is optional.

## Why this editor

- **One core, two frameworks.** The editing logic, toolbar panels, sanitizing and keyboard handling live in a framework-agnostic TypeScript core. The React component and the Angular component (with Angular Forms support) are thin wrappers, so both behave identically.
- **Safe output by default.** Every value in and out is sanitized with DOMPurify and a strict allow-list; image files are checked by their bytes and re-encoded before they are used.
- **What you see is what you save.** Formatting is stored as plain HTML with inline styles, so your app shows the content the way the editor did.
- **Accessible.** Every control works from the keyboard, has a name, and closes with Escape.
- **Tested in real browsers:** Chrome, Firefox and WebKit, plus build checks for Angular 16, 18, 21 and 22, Next.js, TypeScript resolution modes and Jest.

## Features

-   **Formatting:** bold, italic, underline, strikethrough, sub/superscript, text and highlight colours (palette, recent, custom hex / picker / eyedropper), remove formatting.
-   **Blocks:** paragraph, headings 1–4, code block, quote, alignment, numbered (1, a, A, i, I) and bullet (●, ○, ■) lists, indent / outdent.
-   **Typography:** font family, font size in px (pick or type 8–96), line height.
-   **Links and horizontal lines** (style, thickness, colour, width).
-   **Tables:** size picker, row / column / cell buttons in the toolbar while in a table, a gear for table options (header row and column, caption, borders, width), merge / split, drag-to-resize columns and rows, cell colour and alignment, Tab navigation. [Guide](https://github.com/srikar045p/advanced_text_editor/blob/v1.5.3/docs/tables.md)
-   **Images:** from the computer, paste, drop or an address; checked and re-encoded, uploaded through your callback or embedded when small; resize from any side or corner, align, move, alt text, one-click delete. [Guide](https://github.com/srikar045p/advanced_text_editor/blob/v1.5.3/docs/images.md)
-   **Paste options:** clean (default), keep formatting or plain text, per editor and per paste. [Guide](https://github.com/srikar045p/advanced_text_editor/blob/v1.5.3/docs/paste-and-limits.md)
-   **Length limits** (optional): `maxLength` / `maxWords` with a counter and Angular form validation.
-   **Undo / redo** with the editor's own history, the same in every browser.
-   **Layout:** min / max height with a resize handle, fullscreen (optional), read-only preview when closed (optional), word and character count.
-   **Theming** with CSS variables (light and dark).

The core (`EditorCore`) gives you all of the editing behaviour; the toolbar, panels and dialogs come with the React and Angular components.

## Installation

```bash
npm install @srikarp/advanced_text_editor
```

| Framework | Supported | Notes |
|-----------|-----------|-------|
| React | 16.8+ | `react`, `react-dom` |
| Angular | 16+ (Ivy) | `@angular/core`, `@angular/common`, `@angular/forms`, `rxjs`. Partially compiled, standalone component plus `EditorModule`. |
| Angular 14–15 | `1.0.6` only | These versions can't read this package's component inputs: `npm install @srikarp/advanced_text_editor@1.0.6` (fewer features). |

The editor runs in the browser only (it edits a `contentEditable` element). During server-side rendering the Angular component renders its toolbar without initialising, and the React component initialises in an effect, which only runs on the client. Some formatting still uses the browser's `document.execCommand`, which is deprecated but supported by every current browser; the editor is moving those commands to its own code release by release, so behaviour doesn't depend on it.

| Import path | Contents |
|-------------|----------|
| `@srikarp/advanced_text_editor/react` | `AdvancedEditor` React component |
| `@srikarp/advanced_text_editor/angular` | `EditorComponent` (standalone) and `EditorModule` |
| `@srikarp/advanced_text_editor/core` | Framework-agnostic `EditorCore` class (also the package root) |
| `@srikarp/advanced_text_editor/styles` | Stylesheet (`editor.css`) |

## React

```tsx
import { useState } from 'react';
import DOMPurify from 'dompurify';
import { AdvancedEditor } from '@srikarp/advanced_text_editor/react';
import '@srikarp/advanced_text_editor/styles';

export function PostEditor({ saved }: { saved: string }) {
  const [html, setHtml] = useState(saved);
  return (
    <>
      <AdvancedEditor
        initialValue={html}
        onChange={setHtml}
        placeholder="Write your post…"
        maxHeight={400}
        resizable
      />
      {/* Output from onChange is sanitized. HTML loaded from your API or database is not:
          sanitize it before rendering it like this (npm install dompurify). */}
      <div dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(html) }} />
    </>
  );
}
```

**Next.js (App Router):** put the editor in a client component (`'use client'`) and import the stylesheet once in `app/layout.tsx`: `import '@srikarp/advanced_text_editor/styles';`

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
| `onImageUpload` | `(file: File) => Promise<string>` | Uploads an added image (already checked and re-encoded, see [Images](https://github.com/srikar045p/advanced_text_editor/blob/v1.5.3/docs/images.md)) and resolves with its URL (`https://…` or `/path`). Without it, small images are embedded. |
| `maxEmbeddedImageSize` | `number` | Without `onImageUpload`: largest image (bytes) kept in the HTML as a `data:` URL. Default: 1 MB. `0` refuses image files. NaN, Infinity or negative values use the default. |
| `imageLimits` | `{ maxFileSize?, maxPixels?, maxWidth? }` | Image file limits. Default: 10 MB, 40 million pixels, scaled down to 2000 px wide. Each value must be a finite number above 0; anything else (NaN, Infinity, 0, negative) uses the default, so a mistake can't turn a check off. |
| `imageOrigins` | `string[]` | Sites images may come from besides your own `/paths` and embedded images, e.g. `['https://cdn.example.com']`. Default: any http(s) address. |
| `onImageError` | `(error: ImageError) => void` | An image was refused or its upload failed (`error.code`: `type`, `file-size`, `dimensions`, `decode`, `embed-size`, `upload`, `url`). The editor also shows the message. |
| `maxLength` / `maxWords` | `number` | Most characters / words. Edits that would go over are undone; the counter shows `n / max`. Default: none. |
| `onLimitReached` | `(info) => void` | An edit was undone because of a limit (`{ limit, max, attempted }`). |
| `pasteMode` | `'clean' \| 'keep' \| 'plain'` | Pasted formatting. Default: `'clean'`. See [Paste and limits](https://github.com/srikar045p/advanced_text_editor/blob/v1.5.3/docs/paste-and-limits.md). |
| `showPasteOptions` | `boolean` | After pasting formatted text, offer Keep formatting / Clean / Plain text. Default: `true`. |
| `fullscreenButton` | `boolean` | Toolbar button that makes the editor fill the window (Escape leaves). Default: `false`. |
| `onFullscreenChange` | `(on: boolean) => void` | Called when the editor enters or leaves fullscreen. |

All of these can change after mount.

## Angular

Import `EditorComponent` in a standalone component (as in the quick start), or `EditorModule` in an NgModule. It works with reactive forms (`formControl`, `formControlName`) and template-driven forms (`ngModel`).

```typescript
import { Component } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { NgIf } from '@angular/common';
import { EditorComponent } from '@srikarp/advanced_text_editor/angular';

@Component({
  selector: 'app-post',
  standalone: true,
  imports: [ReactiveFormsModule, NgIf, EditorComponent],
  template: `
    <advanced-editor [formControl]="body" placeholder="Write your post…" [maxLength]="2000" resizable></advanced-editor>
    <p *ngIf="body.touched && body.hasError('required')">Please write something.</p>
  `,
})
export class PostComponent {
  body = new FormControl('', { validators: [Validators.required] });
}
```

```html
<!-- Template-driven, NgModule app (import EditorModule and FormsModule) -->
<advanced-editor [(ngModel)]="content" (closed)="save()"></advanced-editor>
```

Disabling the control makes the editor read-only. When you render saved HTML with `[innerHTML]`, Angular strips inline styles; bind it through a sanitizer you trust (see [Recipes](https://github.com/srikar045p/advanced_text_editor/blob/v1.5.3/docs/recipes.md#render-saved-content-safely)).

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
  --ae-dialog-bg: #1e293b;          /* link dialog */
  --ae-dialog-color: #e5e7eb;
  --ae-dialog-input-bg: #0f172a;
  --ae-dialog-input-color: #e5e7eb;
}
```

Other useful variables: `--ae-content-font-family`, `--ae-content-font-size`, `--ae-content-line-height`, `--ae-content-min-height`, `--ae-content-max-height`, `--ae-content-padding`, `--ae-border-radius`, `--ae-tooltip-bg`, `--ae-tooltip-color`, `--ae-code-bg`, `--ae-code-color`, `--ae-code-border` (code blocks in the editor; the saved `<pre>` is styled by your app), `--ae-quote-bg`, `--ae-quote-color`, `--ae-quote-border` (block quotes in the editor; the default background is a translucent grey that suits light and dark themes).

"Default" line height means `--ae-content-line-height` (1.7) inside the editor but your app's own default where you display the saved HTML. Set the variable to your app's value, or pick an explicit line height, to make them match. The full list is at the top of `editor.css`.

## Guides

| Guide | What's in it |
|-------|--------------|
| [Recipes](https://github.com/srikar045p/advanced_text_editor/blob/v1.5.3/docs/recipes.md) | Save to an API, load HTML, read-only, image uploads, Angular validation, rendering saved content, dark theme |
| [Tables](https://github.com/srikar045p/advanced_text_editor/blob/v1.5.3/docs/tables.md) | Table options, resizing, keyboard, saved HTML, core API |
| [Images](https://github.com/srikar045p/advanced_text_editor/blob/v1.5.3/docs/images.md) | How files are checked, uploads and embedding, sizing and alignment, saved HTML |
| [Paste and limits](https://github.com/srikar045p/advanced_text_editor/blob/v1.5.3/docs/paste-and-limits.md) | Undo, paste modes and options, `maxLength` / `maxWords` |
| [Security](https://github.com/srikar045p/advanced_text_editor/blob/v1.5.3/docs/security.md) | Sanitizing rules, links, images, CSP, rendering saved content |
| [Keyboard and accessibility](https://github.com/srikar045p/advanced_text_editor/blob/v1.5.3/docs/accessibility.md) | Every control's keyboard behaviour and ARIA roles |
| [Core API](https://github.com/srikar045p/advanced_text_editor/blob/v1.5.3/docs/core-api.md) | Using `EditorCore` without a framework, all methods and options |
| [Testing and development](https://github.com/srikar045p/advanced_text_editor/blob/v1.5.3/docs/testing.md) | Testing your app with Jest / jsdom, building and testing this package |

## Security in short

- Content is sanitized with [DOMPurify](https://github.com/cure53/DOMPurify) and an allow-list of tags, attributes and checked CSS values on the way in (paste, drop, `setHTML`) and out (`getHTML`, `onChange`). No scripts, event handlers, forms, SVG, `class` or `id`.
- Links: only `http(s)`, `mailto`, `tel` and same-site links; they open in a new tab with `rel="noopener noreferrer"`.
- Image files: type checked by their bytes (no SVG), size and pixel limits checked before decoding, re-encoded without metadata. `imageOrigins` limits which sites images load from.
- **Your server still has to check everything:** sanitize stored HTML, validate uploads, enforce limits. Anyone can call your API without the editor.

Details: [Security](https://github.com/srikar045p/advanced_text_editor/blob/v1.5.3/docs/security.md).

## Compatibility

- Browsers: current Chrome, Edge, Firefox and Safari (tested with Chrome, Firefox and WebKit).
- React 16.8+; Angular 16+ (checked with 16, 18, 21 and 22 on every change).
- ES modules everywhere; the core and React entries also ship as CommonJS with types, so Jest works without extra configuration ([Testing](https://github.com/srikar045p/advanced_text_editor/blob/v1.5.3/docs/testing.md)).

## Contributing and support

Bug reports, fixes and documentation improvements are welcome: see [CONTRIBUTING.md](https://github.com/srikar045p/advanced_text_editor/blob/main/CONTRIBUTING.md). For questions see [SUPPORT.md](https://github.com/srikar045p/advanced_text_editor/blob/main/SUPPORT.md); report security problems privately as described in [SECURITY.md](https://github.com/srikar045p/advanced_text_editor/blob/main/SECURITY.md).

## Author

Built by **Srikar Puligilla**: [LinkedIn](https://www.linkedin.com/in/srikarpuligilla) · [GitHub](https://github.com/srikar045p)

## License

[ISC](https://github.com/srikar045p/advanced_text_editor/blob/main/LICENSE)
