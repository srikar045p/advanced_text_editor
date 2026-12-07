# Changelog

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
- Angular peer range is now `>=16.0.0`. The library is compiled with the Angular 21 compiler in partial mode, and its declarations need Angular 16+; the earlier `>=12` claim was not accurate.
- README: corrected install command; documented 1.1 features and props.

### Removed
- `report_from_user.md` (internal evaluation notes) from the repository.

## 1.1.0
- Toolbar redesign and dark-theme fixes; undo/redo, block formats (headings, code block, blockquote), alignment, indent/outdent, links, horizontal rule, word count, `placeholder`, `showWordCount`.

## 1.0.x
- Initial releases and Angular build/packaging fixes.
