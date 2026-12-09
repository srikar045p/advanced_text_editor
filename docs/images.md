# Images

[← Back to the README](../README.md)

- Add images with the image button (choose files, or an address with alt text), by pasting (a screenshot, a copied image) or by dropping files. Hover an image for a delete button. Click it to select it: a compact bar under it (kept inside the visible text area while you scroll) sets alt text, size (25–100 % or 1:1 original), alignment (in line, left, centre, right; left / right let text wrap) and deletes it. Drag any of the eight handles to resize — the proportions are always kept, since only the width is saved — and drag the image itself to move it.
- **Every image file is checked before it is used:**
  1. The type is read from the file's bytes, not its name: PNG, JPEG, GIF and WebP only. SVG is refused (it can carry scripts).
  2. File size and pixel count are checked from the header before decoding, so an image that would decode to a huge bitmap is refused without freezing the page.
  3. The image is redrawn and saved again. Only the pixels are kept: metadata (EXIF, GPS location), comments and anything appended after the image data are removed; wide images are scaled down. Animated GIFs keep their first frame.
- Then it goes to `onImageUpload` (the URL it returns must be `https://…` or a `/path`; `http://…` only when the page itself is `http:`, e.g. local development — the same rule applies to addresses typed in the image dialog), or, without it, into the HTML as a `data:` URL when it is at most `maxEmbeddedImageSize` (1 MB). Images inside pasted or dropped HTML as `data:` URLs go through the same checks. When the clipboard holds both an image file and HTML with text (e.g. a copied web page section), the HTML is pasted; an image copied on its own uses the file. Several files at once are added one after the other at the caret.
- Your server must still validate uploads (type, size, decoding in a safe library) and should serve them with the right `Content-Type` and `X-Content-Type-Options: nosniff`.
- Embedded images make the saved HTML larger; for anything beyond a few small images, use `onImageUpload`. The undo history drops its oldest steps past about 40 MB.
- Saved HTML: `<img src="…" alt="…" style="width: 50%; float: left; margin-right: 1em; margin-bottom: 0.5em;">`. In your app, add `img { max-width: 100%; height: auto; }` and clear floats after the content if you use left / right alignment.
- Core: `insertImageFile(file, alt?)`, `insertImageFiles(files)`, `insertImage(src, alt?)`, `setImageAlt(text)`, `setImageWidth(% | null)`, `setImageAlign('inline' | 'left' | 'center' | 'right')`, `deleteImage()`, `setImageOptions({...})`; state `image`. `checkImage(blob, limits)` is exported for your own uploads.
