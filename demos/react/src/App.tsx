import { useEffect, useRef, useState } from 'react';
import { AdvancedEditor } from '@srikarp/advanced_text_editor/react';
import type { ImageError, LimitInfo, PasteMode } from '@srikarp/advanced_text_editor';
import pkg from '../package.json';
import {
  EDITOR_PACKAGE,
  LINKS,
  NOTE_HTML,
  SAMPLE_HTML,
  UNSAFE_HTML,
  USAGE_SNIPPET,
  copyHtml,
  copyText,
  isDark,
  setDark,
} from './demo-content';

const VERSION = pkg.dependencies[EDITOR_PACKAGE];

function countWords(html: string): number {
  const text = html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').trim();
  return text ? text.split(/\s+/).length : 0;
}

function useFlash(): [string, (key: string) => void] {
  const [value, setValue] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return [
    value,
    (key: string) => {
      setValue(key);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setValue(''), 2000);
    },
  ];
}

export default function App() {
  // initialValue + onChange: feeding onChange output back in is safe (see the package README).
  const [html, setHtml] = useState(SAMPLE_HTML);
  const [note, setNote] = useState(NOTE_HTML);

  const [pasteMode, setPasteMode] = useState<PasteMode>('clean');
  const [maxWords, setMaxWords] = useState<number | undefined>(undefined);
  const [fullscreenButton, setFullscreenButton] = useState(true);
  const [resizable, setResizable] = useState(true);

  const [tab, setTab] = useState<'rendered' | 'html'>('rendered');
  const [message, setMessage] = useState('');
  const [dark, setDarkState] = useState(false);
  // The page is prerendered without a theme; the real one (set before paint by index.html) is read here.
  useEffect(() => setDarkState(isDark()), []);
  const [copied, flash] = useFlash();

  const toggleTheme = () => {
    setDark(!dark);
    setDarkState(!dark);
  };

  const onLimit = (info: LimitInfo) =>
    setMessage(`Edit undone: the ${info.limit === 'maxWords' ? 'word' : 'character'} limit is ${info.max}.`);
  const onImageError = (error: ImageError) => setMessage(`Image refused (${error.code}): ${error.message}`);

  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>

      <header className="site-header">
        <div className="site-header__inner">
          <a className="brand" href={LINKS.home}><span className="brand__mark" aria-hidden="true">A</span> Advanced Text Editor</a>
          <nav className="nav" aria-label="Site">
            <a href={LINKS.home}>Home</a>
            <a href={LINKS.angular}>Angular</a>
            <a href={LINKS.react} aria-current="page">React</a>
            <a href={LINKS.docs}>Docs</a>
            <a href={LINKS.github}>GitHub</a>
            <a href={LINKS.npm}>npm</a>
          </nav>
          <button type="button" className="icon-btn" onClick={toggleTheme} aria-pressed={dark} aria-label="Dark theme">
            {dark ? '☀︎ Light' : '☾ Dark'}
          </button>
        </div>
      </header>

      <main id="main">
        <div className="page-head">
          <span className="eyebrow">React demo · {EDITOR_PACKAGE}@{VERSION} from npm</span>
          <h1>React rich text editor: live demo</h1>
          <p className="lead">
            The <code>AdvancedEditor</code> component with <code>initialValue</code> and <code>onChange</code>, limits,
            paste modes, preview mode and safe paste. This page installs the published package, exactly as your app would.
          </p>
          <div className="actions">
            <a className="btn btn--primary" href={LINKS.stackblitz} target="_blank" rel="noopener">Open in StackBlitz</a>
            <a className="btn" href={LINKS.source} target="_blank" rel="noopener">View demo source</a>
            <a className="btn" href={LINKS.angular}>See the Angular demo</a>
          </div>
        </div>

        <section className="section" aria-labelledby="editor-title">
          <div className="section__head">
            <div>
              <h2 id="editor-title">Controlled editor</h2>
              <p className="muted small"><code>initialValue={'{html}'}</code> and <code>onChange={'{setHtml}'}</code>.</p>
            </div>
            <button type="button" className="btn" onClick={() => { setHtml(SAMPLE_HTML); setMessage(''); }}>Reset content</button>
          </div>

          <div className="grid-2">
            <div className="card">
              <div className="controls">
                <label>Paste{' '}
                  <select value={pasteMode} onChange={(e) => setPasteMode(e.target.value as PasteMode)}>
                    <option value="clean">Clean (default)</option>
                    <option value="keep">Keep formatting</option>
                    <option value="plain">Plain text</option>
                  </select>
                </label>
                <label>Word limit{' '}
                  <select value={maxWords ?? ''} onChange={(e) => setMaxWords(e.target.value ? Number(e.target.value) : undefined)}>
                    <option value="">None</option>
                    <option value="50">50 words</option>
                    <option value="200">200 words</option>
                  </select>
                </label>
                <label><input type="checkbox" checked={fullscreenButton} onChange={(e) => setFullscreenButton(e.target.checked)} /> Fullscreen button</label>
                <label><input type="checkbox" checked={resizable} onChange={(e) => setResizable(e.target.checked)} /> Resizable</label>
              </div>

              <AdvancedEditor
                initialValue={html}
                onChange={setHtml}
                placeholder="Write something…"
                ariaLabel="Demo editor"
                minHeight={260}
                maxHeight={560}
                resizable={resizable}
                fullscreenButton={fullscreenButton}
                pasteMode={pasteMode}
                maxWords={maxWords}
                onLimitReached={onLimit}
                onImageError={onImageError}
              />

              <div className="status" aria-live="polite">
                <span className={html ? 'pill pill--ok' : 'pill pill--warn'}>{html ? 'Has content' : 'Empty ("")'}</span>
                <span className="pill">{countWords(html)} words · {html.length} characters of HTML</span>
              </div>
              {message && <p className="notice" role="status">{message}</p>}
            </div>

            <div className="card">
              <div className="tabs" role="tablist" aria-label="Editor value">
                <button type="button" role="tab" className="tab" id="tab-rendered" aria-controls="panel-output"
                        aria-selected={tab === 'rendered'} onClick={() => setTab('rendered')}>Rendered</button>
                <button type="button" role="tab" className="tab" id="tab-html" aria-controls="panel-output"
                        aria-selected={tab === 'html'} onClick={() => setTab('html')}>Sanitized HTML</button>
              </div>
              <div id="panel-output" role="tabpanel" aria-labelledby={tab === 'html' ? 'tab-html' : 'tab-rendered'}>
                {tab === 'rendered' ? (
                  // html is either the demo's own sample or onChange output, which the editor has
                  // sanitized. HTML from your API or database is not: sanitize it before rendering
                  // (see the package's Recipes guide).
                  <div className="output-rendered" dangerouslySetInnerHTML={{ __html: html }} />
                ) : (
                  <pre className="code"><code>{html || '""  (empty)'}</code></pre>
                )}
              </div>
              <p className="muted small">This is the <code>html</code> state, set by <code>onChange</code> on every edit.</p>
            </div>
          </div>
        </section>

        <section className="section" aria-labelledby="paste-title">
          <div className="section__head">
            <div>
              <h2 id="paste-title">Safe paste</h2>
              <p className="muted small">
                Copy this HTML and paste it into the editor above. Scripts, event handlers and <code>javascript:</code> links
                are removed; bold text and normal links stay. Then check the Sanitized HTML tab.
              </p>
            </div>
            <button type="button" className="btn btn--primary" onClick={async () => flash((await copyHtml(UNSAFE_HTML)) ? 'unsafe' : 'unsafe-failed')}>
              {copied === 'unsafe' ? 'Copied: now paste it above' : copied === 'unsafe-failed' ? 'Copy blocked: select the text instead' : 'Copy unsafe HTML'}
            </button>
          </div>
          <pre className="code"><code>{UNSAFE_HTML}</code></pre>
        </section>

        <section className="section" aria-labelledby="preview-title">
          <div className="section__head">
            <div>
              <h2 id="preview-title">Preview on close</h2>
              <p className="muted small">
                <code>previewOnClose</code>: close the editor (X) to see the read-only preview, then click it or press Edit to reopen.
              </p>
            </div>
          </div>
          <div className="grid-2">
            <div className="card">
              <AdvancedEditor initialValue={note} onChange={setNote} previewOnClose showWordCount={false} minHeight={120} ariaLabel="Note editor" />
            </div>
            <div className="card">
              <pre className="code"><code>{note}</code></pre>
            </div>
          </div>
        </section>

        <section className="section" aria-labelledby="usage-title">
          <div className="section__head">
            <div>
              <h2 id="usage-title">Use it in your app</h2>
              <p className="muted small">React 16.8+. For Next.js, put the editor in a <code>'use client'</code> component.</p>
            </div>
          </div>
          <div className="code-box">
            <pre className="code"><code>npm install {EDITOR_PACKAGE}</code></pre>
          </div>
          <div className="code-box" style={{ marginTop: 10 }}>
            <button type="button" className="copy" onClick={async () => flash((await copyText(USAGE_SNIPPET)) ? 'usage' : 'usage-failed')}>
              {copied === 'usage' ? 'Copied' : 'Copy'}
            </button>
            <pre className="code"><code>{USAGE_SNIPPET}</code></pre>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="site-footer__inner">
          <span>{EDITOR_PACKAGE} · ISC license</span>
          <span>
            <a href={LINKS.github}>GitHub</a> · <a href={LINKS.npm}>npm</a> ·{' '}
            <a href={`${LINKS.github}/blob/main/CHANGELOG.md`}>Changelog</a> ·{' '}
            <a href={`${LINKS.github}/issues`}>Report an issue</a>
          </span>
        </div>
      </footer>
    </>
  );
}
