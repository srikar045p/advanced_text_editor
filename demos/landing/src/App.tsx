import { useState } from 'react';
import { AdvancedEditor } from '@srikarp/advanced_text_editor/react';
import pkg from '../package.json';
import { EDITOR_PACKAGE, LINKS, copyText, isDark, setDark } from './demo-content';

const VERSION = pkg.dependencies[EDITOR_PACKAGE];
const INSTALL = `npm install ${EDITOR_PACKAGE}`;

const HERO_HTML = `<h2>Try it here</h2>
<p>This is the <strong>real editor</strong>, installed from npm. Select some text and use the toolbar: <em>headings</em>, <span style="color: #4f46e5;">colours</span>, lists, links, tables and images.</p>
<ul><li>Paste from a web page or Word: the formatting is cleaned and the HTML is sanitized.</li><li>Press <strong>Ctrl+Z</strong> to undo, in every browser.</li></ul>`;

const FEATURES: { title: string; text: string }[] = [
  { title: 'One core, two frameworks', text: 'A framework-agnostic TypeScript core with native React and Angular components. Same features, same output.' },
  { title: 'Safe output by default', text: 'Every value in and out is sanitized with DOMPurify and a strict allow-list. Images are checked by their bytes and re-encoded.' },
  { title: 'Tables', text: 'Size picker, header row and column, merge and split, drag-to-resize columns and rows, cell colour and alignment.' },
  { title: 'Images', text: 'Pick, paste, drop or link. Resize from any side, align, add alt text. Upload through your own callback or embed small images.' },
  { title: 'Forms and limits', text: 'Angular reactive and template-driven forms with validation. Optional character and word limits with a counter.' },
  { title: 'Accessible and themeable', text: 'Every control works from the keyboard. Colours, sizes and fonts are CSS variables, with a dark theme.' },
];

export default function App() {
  const [html, setHtml] = useState(HERO_HTML);
  const [dark, setDarkState] = useState(isDark);
  const [copied, setCopied] = useState(false);

  const toggleTheme = () => {
    setDark(!dark);
    setDarkState(!dark);
  };

  const copyInstall = async () => {
    if (await copyText(INSTALL)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>

      <header className="site-header">
        <div className="site-header__inner">
          <a className="brand" href={LINKS.home} aria-current="page"><span className="brand__mark" aria-hidden="true">A</span> Advanced Text Editor</a>
          <nav className="nav" aria-label="Site">
            <a href={LINKS.angular}>Angular</a>
            <a href={LINKS.react}>React</a>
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
        <div className="grid-2 landing-hero">
          <div>
            <span className="eyebrow">Open source · v{VERSION} · ISC license</span>
            <h1>One editor. Two frameworks.</h1>
            <p className="lead">
              A rich text editor with one TypeScript core and native <strong>Angular</strong> and <strong>React</strong>{' '}
              components: tables, images, safe paste and sanitized HTML.
            </p>
            <div className="code-box" style={{ marginTop: 20 }}>
              <button type="button" className="copy" onClick={copyInstall}>{copied ? 'Copied' : 'Copy'}</button>
              <pre className="code"><code>{INSTALL}</code></pre>
            </div>
            <div className="actions">
              <a className="btn btn--primary" href={LINKS.angular}>Angular demo</a>
              <a className="btn btn--primary" href={LINKS.react}>React demo</a>
              <a className="btn" href={LINKS.docs}>Documentation</a>
            </div>
          </div>
          <div className="card">
            <AdvancedEditor initialValue={html} onChange={setHtml} minHeight={240} maxHeight={420} ariaLabel="Try the editor" />
          </div>
        </div>

        <section className="section" aria-labelledby="frameworks-title">
          <h2 id="frameworks-title">Pick your framework</h2>
          <div className="framework-cards">
            <a className="card framework-card" href={LINKS.angular}>
              <strong>Angular 16+</strong>
              <span className="muted small">Standalone component or <code>EditorModule</code>. Reactive and template-driven forms, validation, disabled state.</span>
              <span className="framework-card__cta">Open the Angular demo →</span>
            </a>
            <a className="card framework-card" href={LINKS.react}>
              <strong>React 16.8+</strong>
              <span className="muted small"><code>AdvancedEditor</code> with <code>initialValue</code> and <code>onChange</code>. Works in Next.js client components.</span>
              <span className="framework-card__cta">Open the React demo →</span>
            </a>
          </div>
        </section>

        <section className="section" aria-labelledby="features-title">
          <h2 id="features-title">What's in the box</h2>
          <div className="feature-grid">
            {FEATURES.map((f) => (
              <div className="card" key={f.title}>
                <strong>{f.title}</strong>
                <p className="muted small" style={{ margin: '6px 0 0' }}>{f.text}</p>
              </div>
            ))}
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
