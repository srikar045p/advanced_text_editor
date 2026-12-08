# Testing and development

[← Back to the README](../README.md)

## Testing your app (Jest)


Since 1.4.1 the core and React entries also ship as CommonJS (`require`), with their own types, so Jest works with no `transformIgnorePatterns`:

```js
// jest.config.js
module.exports = {
  testEnvironment: 'jsdom',
  // Only if your components import the stylesheet:
  moduleNameMapper: { '\\.css$': '<rootDir>/test/styleStub.js' }, // styleStub.js: module.exports = {};
};
```

The editor loads, renders, sanitizes and returns `getHTML()` under jsdom. jsdom does not implement `document.execCommand`, so toolbar formatting (bold, lists…) can only be tested in a real browser (e.g. Playwright); the editor skips those calls instead of crashing. The Angular entry stays ES modules only (as the Angular CLI expects). Vitest and other ESM-native runners need no configuration. Find toolbar controls by role and name, e.g. `getByRole('button', { name: 'Bold' })` or `getByRole('combobox', { name: 'Font size' })`.



## Development


```bash
npm ci
npm test                        # builds the package, then runs browser tests in Chrome
npm run test:angular-compat 16  # compiles a sample Angular 16 app against the built package
npm run test:react-consumers    # Next.js build, TypeScript resolution modes, Jest (CommonJS), arethetypeswrong
ALL_BROWSERS=1 npx playwright test  # also Firefox + WebKit (after `npx playwright install firefox webkit`)
```

Browser tests (Playwright, `test/*.spec.mjs`) run against the built package in `dist/advanced_text_editor`, so they test exactly what gets published. They need Google Chrome installed.
