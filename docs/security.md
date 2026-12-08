# Security

[← Back to the README](../README.md)

- All HTML passing through `getHTML()` / `setHTML()` and paste is sanitized with [DOMPurify](https://github.com/cure53/DOMPurify) plus an allow-list (the editor's own DOMPurify instance; your app's settings are untouched):
  - tags: text formatting, headings, paragraphs, lists, links, quotes, code, horizontal lines, images, tables;
  - no `class`, `id`, `data-*`, forms or SVG;
  - inline CSS only from an allow-list with checked values (colours, fonts, alignment, line height, list style, indentation), never `url()`, `var()`, positioning or z-index;
  - images only `http(s)`, same-site paths (`/uploads/…`) or raster `data:image/*` (never SVG); `imageOrigins` limits which sites;
  - tables: `colspan` / `rowspan` capped at 100, `scope` only with its valid values.
- Links: only `http:`, `https:`, `mailto:`, `tel:` and same-site links (`/path`, `./page`, `#anchor`) are accepted; a host with a port (`localhost:3000`) becomes an `https://` link. `javascript:`, `data:` and other schemes are rejected (`insertLink()` returns `false`, and the link dialog shows a message). Bare domains such as `www.example.com` become `https://www.example.com/`. Links open in a new tab with `rel="noopener noreferrer"`.
- Still sanitize again on your server before storing or rendering content from untrusted users.
- Image files are checked in the browser (see [Images](images.md)); your upload endpoint must still check them: anyone can call it without the editor.
- Content Security Policy: saved content uses inline `style` attributes (`style-src-attr 'unsafe-inline'` or `style-src 'unsafe-inline'` where you render it), and embedded images need `img-src data:`.


### Rendering saved content

The HTML from `onChange` / `getHTML()` is sanitized. HTML that comes from anywhere else (your API, a database, another editor, an import) is not, until it passes through the editor or your own sanitizer. Before you render it with `dangerouslySetInnerHTML` (React) or `[innerHTML]` (Angular), sanitize it on the server (or with DOMPurify in the browser) — never render stored HTML as-is just because it was written with this editor: anyone can send a request to your API without the editor.
