# Contributing

Thanks for helping improve the editor. Bug reports, small fixes and documentation improvements are very welcome. For anything larger, please open an issue first so we can agree on the approach before you spend time on it.

## Reporting a bug

Open a [bug report](https://github.com/srikar045p/advanced_text_editor/issues/new?template=bug_report.yml) and include:

- the package version (`npm ls @srikarp/advanced_text_editor`) and whether you use React, Angular or the core;
- your browser and its version, and your React / Angular version;
- the smallest steps that show the problem, with the HTML you started from if it matters;
- what you expected, and what happened instead (the HTML from `onChange` / `getHTML()` helps a lot).

Please search [existing issues](https://github.com/srikar045p/advanced_text_editor/issues?q=is%3Aissue) first.

**Security problems:** don't open a public issue. See [SECURITY.md](SECURITY.md).

## Suggesting a feature

Open a [feature request](https://github.com/srikar045p/advanced_text_editor/issues/new?template=feature_request.yml) describing the problem you want to solve, not only the solution. The editor aims to stay small, safe and identical in React and Angular, so features that work the same in both wrappers and produce plain, sanitizable HTML are the easiest to accept.

## Pull requests

1. Fork the repository and create a branch from `main` (`fix/short-name` or `feat/short-name`).
2. Set up and run the tests:

   ```bash
   npm ci
   npm test                         # builds the package, runs browser tests in Chrome
   ALL_BROWSERS=1 npx playwright test   # also Firefox and WebKit (after `npx playwright install firefox webkit`)
   ```

   The tests need Google Chrome installed. They run against the built package in `dist/advanced_text_editor`, exactly as it is published.
3. Make your change:
   - Shared behaviour goes in `src/core/`; `src/react/` and `src/angular/` should only wire it up, so both frameworks behave the same.
   - Add a test for every fix (one that fails without it) and for every new feature, in `test/*.spec.mjs`.
   - New or changed options and behaviour go in the README or the guides in `docs/`, and in `CHANGELOG.md` under an "Unreleased" heading.
   - Keep content safe: anything that reaches the editor's HTML must pass the sanitizer rules in `src/core/contentPolicy.ts`.
   - Every control must work from the keyboard and have an accessible name.
4. Open the pull request against `main`, describe what changed and why, and link the issue (`Closes #123`). The GitHub Actions checks (Chrome, Firefox, WebKit, Angular 16–22 builds, React consumer builds) must pass.

By contributing, you agree that your contribution is licensed under the [ISC License](LICENSE).

## Releases

Releases are made by the maintainer: the version in `package.json` and the changelog are updated, and publishing a GitHub release for the tag `vX.Y.Z` builds, tests and publishes the package to npm.
