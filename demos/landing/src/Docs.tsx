import { useEffect, useRef, useState } from 'react';
import pkg from '../package.json';
import shotSizes from './docs-shots.json';
import { EDITOR_PACKAGE, LINKS, copyText } from './demo-content';
import { SiteFooter, SiteHeader } from './SiteChrome';

const VERSION = pkg.dependencies[EDITOR_PACKAGE];
const SHOTS = shotSizes as Record<string, { width: number; height: number }>;
const GUIDE = (file: string) => `${LINKS.github}/blob/v${VERSION}/docs/${file}`;

type Framework = 'react' | 'angular';

const QUICK_START: Record<Framework, { styles: string; usage: string; value: string }> = {
  react: {
    styles: `// main.tsx (once)
import '@srikarp/advanced_text_editor/styles';`,
    usage: `import { useEffect, useRef, useState } from 'react';
import { AdvancedEditor } from '@srikarp/advanced_text_editor/react';

export function PostEditor() {
  const [html, setHtml] = useState('<p>Hello</p>');
  return <AdvancedEditor initialValue={html} onChange={setHtml} />;
}`,
    value:
      'onChange gives you sanitized HTML ("" when empty). Save that string; pass it back as initialValue to edit it again.',
  },
  angular: {
    styles: `/* styles.css (once) */
@import "@srikarp/advanced_text_editor/styles";`,
    usage: `import { Component } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { EditorComponent } from '@srikarp/advanced_text_editor/angular';

@Component({
  selector: 'app-post-editor',
  imports: [ReactiveFormsModule, EditorComponent],
  template: \`<advanced-editor [formControl]="body"></advanced-editor>\`,
})
export class PostEditor {
  body = new FormControl('<p>Hello</p>', { validators: Validators.required });
}`,
    value:
      'The control holds sanitized HTML ("" when empty, so Validators.required works). Disabling the control makes the editor read-only. ngModel works too.',
  },
};

interface Feature {
  id: string;
  title: string;
  text: string;
  goodFor: string[];
  options: string[];
  image: string;
  alt: string;
}

const FEATURES: Feature[] = [
  {
    id: 'formatting',
    title: 'Formatting that saves as plain HTML',
    text: 'Headings, lists, quotes, code blocks, fonts, sizes, line height, alignment and links. Optional fullscreen and a resize handle. What you see is what your app shows.',
    goodFor: ['Blog posts', 'Release notes', 'Product descriptions'],
    options: ['placeholder', 'minHeight / maxHeight', 'resizable', 'fullscreenButton'],
    image: 'overview',
    alt: 'The editor with a heading, bold and coloured text, a bullet list and a quote',
  },
  {
    id: 'colours',
    title: 'Text and highlight colours',
    text: 'A palette, recently used colours, and custom colours by hex code, picker or eyedropper.',
    goodFor: ['Brand colours', 'Status labels', 'Callouts'],
    options: ['colors', 'highlightColors', 'recentColors'],
    image: 'colours',
    alt: 'The text colour panel open, with a swatch grid and a custom colour field',
  },
  {
    id: 'tables',
    title: 'Tables',
    text: 'Pick a size, then add or delete rows and columns, merge and split cells, drag borders to resize, and set header rows, borders and width from the gear.',
    goodFor: ['Pricing tables', 'Spec sheets', 'Schedules'],
    options: ['Toolbar: Table', 'Tab moves between cells'],
    image: 'table',
    alt: 'A pricing table in the editor, with the table cell buttons in the toolbar and the table options gear',
  },
  {
    id: 'images',
    title: 'Images',
    text: 'Add from the computer, paste, drop or an address. Resize from any side, align, add alt text. Every file is checked and re-encoded, then uploaded through your callback or embedded when small.',
    goodFor: ['Help articles', 'Product pages', 'Reports'],
    options: ['onImageUpload / [imageUpload]', 'imageLimits', 'imageOrigins'],
    image: 'image',
    alt: 'A selected image with resize handles and a bar for alt text, size, alignment and delete',
  },
  {
    id: 'paste',
    title: 'Safe paste from Word, Google Docs and web pages',
    text: "Clean mode (the default) keeps bold, lists, links, a red word and a highlight, but drops the source page's font, size and colours. Scripts and event handlers never get in. A small bar lets users redo the paste another way.",
    goodFor: ['Content pasted from documents', 'Support replies', 'CMS editing'],
    options: ["pasteMode: 'clean' | 'keep' | 'plain'", 'showPasteOptions'],
    image: 'paste',
    alt: 'Pasted action items cleaned to the editor style, with the Keep formatting, Clean and Plain text bar',
  },
  {
    id: 'limits',
    title: 'Word and character limits',
    text: 'An edit that would go over the limit is undone, and the counter shows how much is left. In Angular, the form control reports it as a validation error.',
    goodFor: ['Reviews', 'Comments', 'Bios and form answers'],
    options: ['maxWords', 'maxLength', 'onLimitReached / (limitReached)'],
    image: 'limit',
    alt: 'A course review at its word limit, with the counter showing 30 of 30 words',
  },
  {
    id: 'preview',
    title: 'Read-only preview when closed',
    text: 'Closing the editor shows the content as it will look, with an Edit button to reopen it. Links work as links in the preview.',
    goodFor: ['Profile "About" sections', 'Inline editing in dashboards', 'Settings pages'],
    options: ['previewOnClose', 'open', 'onOpen / (opened)'],
    image: 'preview',
    alt: 'An About me section shown as a read-only preview with an Edit button',
  },
  {
    id: 'theming',
    title: 'Theming and dark mode',
    text: 'Colours, sizes and fonts are CSS variables on the editor wrapper, so it can match your app, light or dark.',
    goodFor: ['Apps with a dark theme', 'Matching your brand'],
    options: ['--ae-* CSS variables'],
    image: 'dark',
    alt: 'The editor in a dark theme',
  },
];

const OPTIONS: [string, string, string][] = [
  ['initialValue + onChange', '[formControl] or [(ngModel)]', 'The content, as sanitized HTML'],
  ['placeholder', '[placeholder]', 'Text shown while empty'],
  ['minHeight, maxHeight, resizable', '[minHeight], [maxHeight], resizable', 'Height limits and a resize handle'],
  ['maxWords, maxLength', '[maxWords], [maxLength]', 'Limits with a counter'],
  ['pasteMode', '[pasteMode]', "'clean' (default), 'keep' or 'plain'"],
  ['onImageUpload', '[imageUpload]', 'Upload images to your server and return their URL'],
  ['previewOnClose', 'previewOnClose', 'Show a read-only preview when closed'],
  ['fullscreenButton', 'fullscreenButton', 'Toolbar button to fill the window'],
];

const GUIDES: [string, string, string][] = [
  ['Recipes', 'Save to an API, load HTML, read-only, uploads, validation, rendering saved content', 'recipes.md'],
  ['Tables', 'Table options, resizing, keyboard, saved HTML', 'tables.md'],
  ['Images', 'How files are checked, uploads and embedding, sizing', 'images.md'],
  ['Paste and limits', 'Undo, paste modes, maxLength and maxWords', 'paste-and-limits.md'],
  ['Security', 'Sanitizing rules, links, images, CSP', 'security.md'],
  ['Keyboard and accessibility', 'Every control from the keyboard, ARIA roles', 'accessibility.md'],
  ['Core API', 'Use EditorCore without a framework', 'core-api.md'],
];

function CodeBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="code-box">
      <button
        type="button"
        className="copy"
        onClick={async () => {
          if (await copyText(code)) {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }
        }}
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
      <pre className="code"><code>{code}</code></pre>
    </div>
  );
}

function QuickStart() {
  const [fw, setFw] = useState<Framework>('react');
  const qs = QUICK_START[fw];
  const tab = (id: Framework, label: string) => (
    <button
      type="button"
      role="tab"
      className="tab"
      id={`qs-tab-${id}`}
      aria-controls="qs-panel"
      aria-selected={fw === id}
      onClick={() => setFw(id)}
    >
      {label}
    </button>
  );
  return (
    <div className="card">
      <div className="tabs" role="tablist" aria-label="Framework">
        {tab('react', 'React 16.8+')}
        {tab('angular', 'Angular 16+')}
      </div>
      <ol className="steps" id="qs-panel" role="tabpanel" aria-labelledby={`qs-tab-${fw}`}>
        <li>
          <strong>Install</strong>
          <CodeBlock code={`npm install ${EDITOR_PACKAGE}`} />
        </li>
        <li>
          <strong>Add the stylesheet</strong>
          <CodeBlock code={qs.styles} />
        </li>
        <li>
          <strong>Use the component</strong>
          <CodeBlock code={qs.usage} />
        </li>
        <li>
          <strong>Save the value</strong>
          <p className="muted small">{qs.value}</p>
        </li>
      </ol>
      <p className="small" style={{ margin: '4px 0 0' }}>
        See it running: <a href={fw === 'react' ? LINKS.react : LINKS.angular}>{fw === 'react' ? 'React' : 'Angular'} demo</a>
      </p>
    </div>
  );
}

const TOC: [string, string][] = [
  ['quick-start', 'Quick start'],
  ['features', 'Features'],
  ['options', 'Common options'],
  ['security', 'Safe by default'],
  ['guides', 'Guides'],
];

export default function Docs() {
  const [zoom, setZoom] = useState<Feature | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (zoom && !dialog.current?.open) dialog.current?.showModal();
  }, [zoom]);

  return (
    <>
      <SiteHeader page="docs" />
      <main id="main" className="docs">
        <aside className="docs-toc" aria-label="On this page">
          <p className="docs-toc__title">On this page</p>
          <ul>
            {TOC.map(([id, label]) => (
              <li key={id}><a href={`#${id}`}>{label}</a></li>
            ))}
          </ul>
        </aside>

        <div className="docs-body">
          <div className="page-head">
            <span className="eyebrow">Documentation · v{VERSION}</span>
            <h1>Add a rich text editor in minutes</h1>
            <p className="lead">
              One editor for Angular and React that saves sanitized HTML. Start with the quick start, then look through
              the features to see what you can turn on.
            </p>
          </div>

          <section className="section" id="quick-start" aria-labelledby="quick-start-title">
            <h2 id="quick-start-title">Quick start</h2>
            <QuickStart />
          </section>

          <section className="section" id="features" aria-labelledby="features-title">
            <h2 id="features-title">Features</h2>
            <p className="muted small">What each one does, where it helps, and the options that control it.</p>
            <div className="feature-list">
              {FEATURES.map((f) => (
                <article className="feature" id={f.id} key={f.id}>
                  <div className="feature__text">
                    <h3>{f.title}</h3>
                    <p>{f.text}</p>
                    <p className="feature__label">Good for</p>
                    <ul className="chips">
                      {f.goodFor.map((g) => <li key={g}>{g}</li>)}
                    </ul>
                    <p className="feature__label">Options</p>
                    <ul className="chips chips--code">
                      {f.options.map((o) => <li key={o}><code>{o}</code></li>)}
                    </ul>
                  </div>
                  <figure className="feature__shot">
                    <button type="button" className="shot-button" onClick={() => setZoom(f)} aria-label={`Enlarge screenshot: ${f.title}`}>
                      <img src={`/docs/${f.image}.webp`} alt={f.alt} {...SHOTS[f.image]} loading="lazy" decoding="async" />
                      <span className="shot-zoom" aria-hidden="true">Enlarge</span>
                    </button>
                  </figure>
                </article>
              ))}
            </div>
          </section>

          <section className="section" id="options" aria-labelledby="options-title">
            <h2 id="options-title">Common options</h2>
            <p className="muted small">
              The ones most apps need. Every option and its default is in the{' '}
              <a href={`${LINKS.github}#react-props`}>README</a>.
            </p>
            <div className="card table-wrap">
              <table className="options-table">
                <thead>
                  <tr><th scope="col">React</th><th scope="col">Angular</th><th scope="col">What it does</th></tr>
                </thead>
                <tbody>
                  {OPTIONS.map(([react, angular, what]) => (
                    <tr key={react}><td><code>{react}</code></td><td><code>{angular}</code></td><td>{what}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="section" id="security" aria-labelledby="security-title">
            <h2 id="security-title">Safe by default</h2>
            <div className="card">
              <ul className="plain-list">
                <li>Everything going in and out is sanitized with DOMPurify and a strict allow-list: no scripts, event handlers or <code>javascript:</code> links.</li>
                <li>Image files are checked by their bytes and re-encoded before they are used.</li>
                <li><strong>Your server still has to check.</strong> Sanitize stored HTML and validate uploads there too: anyone can call your API without the editor.</li>
              </ul>
              <p className="small" style={{ margin: '10px 0 0' }}><a href={GUIDE('security.md')}>Security guide</a></p>
            </div>
          </section>

          <section className="section" id="guides" aria-labelledby="guides-title">
            <h2 id="guides-title">Guides</h2>
            <div className="guide-grid">
              {GUIDES.map(([title, text, file]) => (
                <a className="card guide-card" key={file} href={GUIDE(file)}>
                  <strong>{title}</strong>
                  <span className="muted small">{text}</span>
                </a>
              ))}
            </div>
          </section>
        </div>
      </main>

      <dialog
        ref={dialog}
        className="lightbox"
        aria-label={zoom ? `Screenshot: ${zoom.title}` : 'Screenshot'}
        onClose={() => setZoom(null)}
        onClick={(e) => e.target === dialog.current && dialog.current.close()}
      >
        {zoom && (
          <>
            <img src={`/docs/${zoom.image}.webp`} alt={zoom.alt} {...SHOTS[zoom.image]} />
            <div className="lightbox__bar">
              <span className="small">{zoom.alt}</span>
              <form method="dialog"><button className="btn" autoFocus>Close</button></form>
            </div>
          </>
        )}
      </dialog>
      <SiteFooter />
    </>
  );
}
