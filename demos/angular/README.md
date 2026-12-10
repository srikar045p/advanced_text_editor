# Angular demo

Angular demo of [`@srikarp/advanced_text_editor`](https://www.npmjs.com/package/@srikarp/advanced_text_editor): the standalone `EditorComponent` with reactive forms, template-driven forms, validation, limits, preview mode and safe paste.

It installs the published package from npm (pinned version), so it works exactly as it would in your app.

```bash
npm install
npm start          # http://localhost:4200/
npm run build      # dist/angular/browser
```

Production builds are served under `/angular/` on the demo site (`baseHref` in the production configuration of `angular.json`). It has no server-side rendering: the editor edits a `contentEditable` element and runs in the browser only.

Part of the demo site in [`demos/`](../README.md). Not part of the npm package.
