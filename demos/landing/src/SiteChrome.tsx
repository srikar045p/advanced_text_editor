import { useEffect, useState } from 'react';
import { EDITOR_PACKAGE, LINKS, isDark, setDark } from './demo-content';

type Page = 'home' | 'docs';

/** Header shared by the landing page and the docs page. */
export function SiteHeader({ page }: { page: Page }) {
  const [dark, setDarkState] = useState(false);
  // The page is prerendered without a theme; the real one (set before paint by index.html) is read here.
  useEffect(() => setDarkState(isDark()), []);
  const toggleTheme = () => {
    setDark(!dark);
    setDarkState(!dark);
  };
  const current = (p: Page) => (page === p ? ('page' as const) : undefined);

  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="site-header">
        <div className="site-header__inner">
          <a className="brand" href={LINKS.home} aria-current={current('home')}>
            <span className="brand__mark" aria-hidden="true">A</span> Advanced Text Editor
          </a>
          <nav className="nav" aria-label="Site">
            <a href={LINKS.angular}>Angular</a>
            <a href={LINKS.react}>React</a>
            <a href={LINKS.docs} aria-current={current('docs')}>Docs</a>
            <a href={LINKS.github}>GitHub</a>
            <a href={LINKS.npm}>npm</a>
          </nav>
          <button type="button" className="icon-btn" onClick={toggleTheme} aria-pressed={dark} aria-label="Dark theme">
            {dark ? '☀︎ Light' : '☾ Dark'}
          </button>
        </div>
      </header>
    </>
  );
}

export function SiteFooter() {
  return (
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
  );
}
