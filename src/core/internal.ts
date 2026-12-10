// Internal entry shared by the React and Angular components. Not part of the public API, and
// not in the package "exports": the components reach it by relative path.
//
// Both components import the core through this one module (the React build gets there through
// Rollup's shared chunks, the Angular build through scripts/build-angular.js), so an app that
// uses a component and also imports from the package root loads one copy of the core, and
// classes such as ImageError are the same class everywhere (instanceof works).
export * from './EditorCore.js';
export * from './colorPanel.js';
export * from './colors.js';
export * from './dialogFocus.js';
export * from './fontSize.js';
export * from './fullscreen.js';
export * from './height.js';
export * from './hrPanel.js';
export * from './icons.js';
export * from './imagePanel.js';
export * from './imageSafety.js';
export * from './lineHeight.js';
export * from './sizeField.js';
export * from './styleMenu.js';
export * from './tableCellBar.js';
export * from './tablePanel.js';
export * from './tooltips.js';
