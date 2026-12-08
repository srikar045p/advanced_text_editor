# Recipes

[← Back to the README](../README.md)

Short, complete answers to common integration questions. The React and Angular versions behave the same.

- [Save content to your API](#save-content-to-your-api)
- [Load existing HTML](#load-existing-html)
- [Show content read-only](#show-content-read-only)
- [Upload images to your backend](#upload-images-to-your-backend)
- [Validate content in Angular forms](#validate-content-in-angular-forms)
- [Render saved content safely](#render-saved-content-safely)
- [Dark theme](#dark-theme)

## Save content to your API

`onChange` fires on every edit with sanitized HTML (`""` when empty). Save after a pause rather than on every keystroke.

**React**

```tsx
import { useEffect, useState } from 'react';
import { AdvancedEditor } from '@srikarp/advanced_text_editor/react';

export function NoteEditor({ noteId, initialHtml }: { noteId: string; initialHtml: string }) {
  const [html, setHtml] = useState(initialHtml);

  useEffect(() => {
    if (html === initialHtml) return;
    const timer = setTimeout(() => {
      fetch(`/api/notes/${noteId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ html }),
      });
    }, 800);
    return () => clearTimeout(timer);
  }, [html]);

  return <AdvancedEditor initialValue={html} onChange={setHtml} />;
}
```

**Angular**

```typescript
import { Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpClient } from '@angular/common/http';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { debounceTime, switchMap } from 'rxjs';
import { EditorComponent } from '@srikarp/advanced_text_editor/angular';

@Component({
  selector: 'app-note',
  standalone: true,
  imports: [ReactiveFormsModule, EditorComponent],
  template: `<advanced-editor [formControl]="body"></advanced-editor>`,
})
export class NoteComponent {
  body = new FormControl('');
  private http = inject(HttpClient);

  constructor() {
    this.body.valueChanges
      .pipe(debounceTime(800), switchMap((html) => this.http.put('/api/notes/1', { html })), takeUntilDestroyed(inject(DestroyRef)))
      .subscribe();
  }
}
```

## Load existing HTML

The HTML is sanitized when it is loaded, so the editor only ever shows allowed content.

- **React:** pass it as `initialValue`. When `initialValue` changes from outside (another record was loaded), the editor replaces its content; feeding `onChange` output back in does not reset the caret.
- **Angular:** `control.setValue(html)` / `patchValue`, or assign the `ngModel` property. Setting a value does not mark the form dirty.

```tsx
const [html, setHtml] = useState('');
useEffect(() => { fetch('/api/notes/1').then((r) => r.json()).then((n) => setHtml(n.html)); }, []);
return <AdvancedEditor initialValue={html} onChange={setHtml} />;
```

## Show content read-only

- **Angular:** disable the form control (`control.disable()`, or `[disabled]` with `ngModel`). The text can still be selected and copied; every toolbar control is disabled.
- **React and Angular:** `previewOnClose` with `open={false}` / `[open]="false"` shows the formatted content in the editor's place without a toolbar (links still work).
- **Anywhere:** render the saved HTML yourself, after [sanitizing it](#render-saved-content-safely).

## Upload images to your backend

Give the editor an upload function. It receives the image **after** the editor has checked it (real PNG / JPEG / GIF / WebP, size and pixel limits) and re-encoded it (metadata removed), and must resolve with the image's URL: `https://…` or a path on your site (`/uploads/…`).

**React**

```tsx
async function uploadImage(file: File): Promise<string> {
  const body = new FormData();
  body.append('image', file);
  const res = await fetch('/api/images', { method: 'POST', body });
  if (!res.ok) throw new Error('Upload failed'); // the editor shows "The image could not be uploaded."
  return (await res.json()).url;
}

<AdvancedEditor
  initialValue={html}
  onChange={setHtml}
  onImageUpload={uploadImage}
  imageOrigins={['https://cdn.example.com']}
  onImageError={(e) => console.warn(e.code, e.message)}
/>
```

**Angular** (an arrow function, so `this` works inside it)

```typescript
import type { ImageError } from '@srikarp/advanced_text_editor/core';

@Component({
  template: `<advanced-editor [formControl]="body" [imageUpload]="upload" (imageError)="onImageError($event)"></advanced-editor>`,
})
export class PostComponent {
  body = new FormControl('');
  private http = inject(HttpClient);

  upload = (file: File) => {
    const form = new FormData();
    form.append('image', file);
    return firstValueFrom(this.http.post<{ url: string }>('/api/images', form)).then((r) => r.url);
  };

  onImageError(e: ImageError) { console.warn(e.code, e.message); }
}
```

On the server, check the upload again (type, size, decode it with a safe library), store it under a name you generate, and serve it with its real `Content-Type` and `X-Content-Type-Options: nosniff`. For S3 and similar storage, have your API return a pre-signed URL or upload the file itself, then return the public URL.

Without an upload function, images up to `maxEmbeddedImageSize` (1 MB) are kept in the HTML as `data:` URLs; set it to `0` to refuse image files.

## Validate content in Angular forms

```typescript
import { FormControl, Validators } from '@angular/forms';

body = new FormControl('', { validators: [Validators.required] });
```

```html
<advanced-editor [formControl]="body" [maxLength]="500"></advanced-editor>
<p *ngIf="body.touched && body.hasError('required')">Please write something.</p>
<p *ngIf="body.hasError('maxlength')">
  {{ body.getError('maxlength').actualLength }} / {{ body.getError('maxlength').requiredLength }} characters.
</p>
```

- `required` works because empty content is reported as `""` (not `<p><br></p>`).
- With `maxLength` / `maxWords`, edits that would go over are refused, so these errors only appear for content set by your app. They use Angular's own shape: `{ maxlength: { requiredLength, actualLength } }` and `{ maxwords: { requiredWords, actualWords } }`.
- The control becomes *touched* when focus leaves the editor (toolbar and dialogs count as inside), so `updateOn: 'blur'` works.

## Render saved content safely

HTML from `onChange` / `getHTML()` is sanitized, but HTML you read back from your database or API could have been sent by anyone. Sanitize before rendering it with `dangerouslySetInnerHTML` or `[innerHTML]`:

```ts
import DOMPurify from 'dompurify'; // npm install dompurify
const safe = DOMPurify.sanitize(htmlFromApi);
```

**Angular:** `[innerHTML]` runs Angular's own sanitizer, which removes `style` attributes, so colours, sizes, alignment, table borders and image widths would be lost. Sanitize with DOMPurify, then tell Angular the result is safe:

```typescript
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import DOMPurify from 'dompurify';

export class PostViewComponent {
  private sanitizer = inject(DomSanitizer);
  html: SafeHtml = '';
  show(fromApi: string) {
    this.html = this.sanitizer.bypassSecurityTrustHtml(DOMPurify.sanitize(fromApi));
  }
}
```

```html
<div class="post" [innerHTML]="html"></div>
```

Only bypass Angular's sanitizer for HTML that has just been through DOMPurify (or your server's sanitizer).

Better still, sanitize on the server when the content is saved. In your app's CSS, add `img { max-width: 100%; height: auto; }`, and clear floats after the content if you use left / right image alignment. If your site sends a Content Security Policy, see [Security](security.md).

## Dark theme

Override the `--ae-*` CSS variables on `.editor-wrapper` (a full dark example is in the README's [Theming](../README.md#theming) section):

```css
.dark .editor-wrapper {
  --ae-toolbar-bg: #1e293b;
  --ae-content-bg: #0f172a;
  --ae-content-color: #e5e7eb;
  --ae-color-icon: #cbd5e1;
}
```
