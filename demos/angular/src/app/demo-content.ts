// Content shared by the demo sections. Kept in one place so the Angular and React demos
// show the same thing.

export const EDITOR_PACKAGE = '@srikarp/advanced_text_editor';

// On the demo site the pages link to each other with relative paths. When this app runs on its own
// (StackBlitz, `npm start` / `npm run dev`), those paths would point at the dev server, so they go to the
// live site instead.
const SITE = 'https://advancedtexteditor-demos.vercel.app';
const ORIGIN = typeof location === 'undefined' || /^\/(angular|react)\//.test(location.pathname) ? '' : SITE;

export const LINKS = {
  home: `${ORIGIN}/`,
  angular: `${ORIGIN}/angular/`,
  react: `${ORIGIN}/react/`,
  docs: `${ORIGIN}/docs/`,
  github: 'https://github.com/srikar045p/advanced_text_editor',
  npm: 'https://www.npmjs.com/package/@srikarp/advanced_text_editor',
  stackblitz: 'https://stackblitz.com/github/srikar045p/advanced_text_editor/tree/main/demos/angular?file=src/app/app.ts',
  source: 'https://github.com/srikar045p/advanced_text_editor/tree/main/demos/angular',
};

export const SAMPLE_HTML = `<h2>Welcome to Advanced Text Editor</h2>
<p>This is the <strong>real editor from npm</strong>, running in an <em>Angular</em> app with reactive forms. The form value below is the editor's sanitized HTML.</p>
<ul>
<li>Format text, headings, lists, links and colours</li>
<li>Insert a table from the toolbar, then drag its column borders</li>
<li>Paste, drop or pick an image (in this demo images are embedded, nothing is uploaded)</li>
</ul>
<table style="border-collapse: collapse; width: 100%;"><tbody>
<tr><th style="border: 1px solid #94a3b8; padding: 6px;">Feature</th><th style="border: 1px solid #94a3b8; padding: 6px;">Try it</th></tr>
<tr><td style="border: 1px solid #94a3b8; padding: 6px;">Tables</td><td style="border: 1px solid #94a3b8; padding: 6px;">Click inside this table and use the gear</td></tr>
<tr><td style="border: 1px solid #94a3b8; padding: 6px;">Safe paste</td><td style="border: 1px solid #94a3b8; padding: 6px;">Use the "Copy unsafe HTML" button, then paste here</td></tr>
</tbody></table>
<p>Read the <a href="https://github.com/srikar045p/advanced_text_editor#readme">documentation on GitHub</a>.</p>`;

export const NOTE_HTML = '<p>A short note bound with <code>[(ngModel)]</code>. Close the editor to see the read-only preview.</p>';

// Pasted into the editor to show sanitizing. Never rendered by the demo itself.
export const UNSAFE_HTML = `<p onclick="alert('xss')">A paragraph with an onclick handler</p>
<img src="x" onerror="alert('xss')" alt="broken image with onerror">
<p><a href="javascript:alert('xss')">A javascript: link</a></p>
<script>alert('xss')</script>
<p><strong>Bold text</strong> and a <a href="https://example.com">normal link</a> survive.</p>`;

export const USAGE_SNIPPET = `import { Component } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { EditorComponent } from '@srikarp/advanced_text_editor/angular';

@Component({
  selector: 'app-root',
  imports: [ReactiveFormsModule, EditorComponent],
  template: \`<advanced-editor [formControl]="body"></advanced-editor>\`,
})
export class App {
  body = new FormControl('<p>Hello</p>');
}

/* styles.css */
@import "@srikarp/advanced_text_editor/styles";`;

/**
 * Copies HTML to the clipboard as text/html, so pasting it into an editor pastes markup.
 * Uses the copy event rather than navigator.clipboard.write(): Chrome sanitizes HTML written
 * through the async clipboard API, which would hide what the editor's own sanitizer does.
 */
export async function copyHtml(html: string): Promise<boolean> {
  let written = false;
  const onCopy = (event: ClipboardEvent) => {
    if (!event.clipboardData) return;
    event.clipboardData.setData('text/html', html);
    event.clipboardData.setData('text/plain', html);
    event.preventDefault();
    written = true;
  };
  document.addEventListener('copy', onCopy);
  try {
    document.execCommand('copy');
  } catch {
    // ignored: checked below
  } finally {
    document.removeEventListener('copy', onCopy);
  }
  if (written) return true;
  try {
    // Fallback (the browser may clean the HTML first).
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([html], { type: 'text/plain' }),
      }),
    ]);
    return true;
  } catch {
    return false;
  }
}

/** Copies plain text (code snippets). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

const THEME_KEY = 'ate-demo-theme';

export function isDark(): boolean {
  return document.documentElement.classList.contains('dark');
}

export function setDark(dark: boolean): void {
  document.documentElement.classList.toggle('dark', dark);
  try {
    localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light');
  } catch {
    // storage blocked: the choice lasts for this page only
  }
}
