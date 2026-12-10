# Demo site

The live demo site for [`@srikarp/advanced_text_editor`](https://www.npmjs.com/package/@srikarp/advanced_text_editor), deployed on Vercel as one site:

| Path | App | Folder |
|------|-----|--------|
| `/` | Landing page with a 60-second video tour (Vite + React) | `landing/` |
| `/docs/` | Docs page: quick start, feature tour with screenshots, common options (Vite + React) | `landing/` |
| `/angular/` | Angular demo (Angular CLI, standalone, no SSR) | `angular/` |
| `/react/` | React demo (Vite + React) | `react/` |

**Nothing in this folder is published to npm.** The package is published from `dist/advanced_text_editor`, which `scripts/prepare-package.js` fills from an explicit list of build files. The root `package.json` is `"private": true`, so `npm publish` from the repository root fails, and `npm run check:package` (run in CI and before every publish) fails if the tarball contains a `demos/` path or grows past its size budget.

## How it is built

Each app is a standalone project with its own `package.json` and lockfile. Each one installs the **published** package from npm at a pinned version, exactly as a user's app would. None of them uses the library source in this repository, and none is an npm workspace of the root project.

```bash
cd demos
npm run build      # npm ci + build in each app, then assemble demos/out
npm run preview    # serve demos/out on http://localhost:4300 with the vercel.json redirects and rewrites
```

`node scripts/build.mjs --skip-install` rebuilds without reinstalling.

To work on one app, run it directly: `cd angular && npm install && npm start`, or `cd react && npm install && npm run dev`.

### Shared styles

`shared/site.css` holds the site's styles. Each app keeps a copy in `src/site.css`, so an app still builds when opened on its own (StackBlitz, a fork). Edit `shared/site.css`, then run `npm run sync:css` (the build also syncs it).

## Search engines and AI assistants

- **Real HTML on every page.** The landing, docs and React pages are rendered at build time (`src/entry-server.tsx` in each app, then `scripts/prerender.mjs`), and React hydrates that HTML in the browser. The Angular page carries a static copy of its content inside `<app-root>` (in `angular/src/index.html`), which Angular replaces when it starts. Crawlers that don't run JavaScript, which includes most AI crawlers, read the real headings and text. Keep the Angular copy in step with `app.html` when the page changes.
- **Per page:** title, description, canonical URL, Open Graph and Twitter tags with `landing/public/media/og-image-v1.png` (1200×630).
- **Structured data:** `SoftwareSourceCode` on the home page, `FAQPage` for the docs FAQ (built from the same `FAQ` list the page shows).
- **`robots.txt`** allows every crawler; **`sitemap.xml`** is written by `scripts/build.mjs`; **`llms.txt`** is a plain-text summary for AI tools.
- `npm run build` fails if a page has no `<h1>` or canonical link in its HTML, or if one of these files is missing.
- Vercel marks preview deployments `noindex`, so only production is indexed.

## Docs screenshots

The screenshots on `/docs/` (`landing/public/docs/*.webp`) are taken from the real editor by `scripts/capture-screenshots.mjs`. It opens `landing/capture.html`, a harness page that is never deployed, drives the editor into each state with Playwright, and writes the images plus their sizes (`landing/src/docs-shots.json`).

```bash
npm ci                                  # at the repository root, for Playwright
cd demos && node scripts/capture-screenshots.mjs
```

Run it after upgrading the editor version, so the pictures match what users install.

## Video tour

The landing page plays `landing/public/media/demo-v1.mp4` (1280x720, no sound, about 2 MB) with `preload="none"`, so it downloads only when someone presses play. The file name carries a version because `/media/*` is cached as immutable: for a new cut, add `demo-v2.mp4` (and a new poster) and update `App.tsx`, rather than replacing the file.

## Upgrading the editor version

The demos pin an exact version (no `^`), so a new release never changes the live site until you choose to. To move to a new version:

```bash
cd demos
for app in landing angular react; do (cd $app && npm install --save-exact @srikarp/advanced_text_editor@X.Y.Z); done
npm run build && npm run preview
```

Check the pages, regenerate the docs screenshots (see above), then commit the `package.json` and `package-lock.json` changes. The version shown on each page comes from the app's `package.json`.

## Vercel

The project settings live in `vercel.json` (build command, output directory, ignored build step, redirects, rewrites and security headers). In the Vercel dashboard, set only:

- **Root Directory:** `demos`. Leaving it at the repository root makes Vercel build the library instead of the site.
- **Node.js version:** 24.x (also set by `engines` in `package.json`).

Deployments:

- Every push to a branch with an open pull request gets a preview deployment, and Vercel comments its URL on the pull request.
- Merging to `main` deploys production.
- `scripts/ignore-build.sh` skips deployments when nothing under `demos/` changed since the branch's last deployment. The site installs the editor from npm, so changes to the library source can't change it.

### Credentials

- Connect the repository with the **Vercel GitHub App** (Git integration), with access to this repository only. Deployments then need no Vercel token in the repository or in GitHub Actions secrets.
- The site has no backend and needs **no environment variables**. Images added in the demos are embedded as `data:` URLs; nothing is uploaded. If you ever add a variable, remember that anything compiled into a front-end bundle is public: never put a secret in it.
- Keep **Deployment Protection** (Vercel Authentication) on for preview deployments, and keep fork protection on so pull requests from forks don't deploy without your approval.
- `.vercel/` (created by `vercel link`) and `.env*` files are in `.gitignore`.
