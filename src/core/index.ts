export * from './EditorCore.js';
export { DEFAULT_FONT_SIZES, FONT_SIZE_MIN, FONT_SIZE_MAX, parseFontSize } from './fontSize.js';
export { DEFAULT_LINE_HEIGHTS, parseLineHeight } from './lineHeight.js';
export { DEFAULT_COLORS, DEFAULT_HIGHLIGHT_COLORS, normalizeColor } from './colors.js';
export type { ColorKind, PaletteColor } from './colors.js';
export { HR_STYLES, HR_THICKNESSES, HR_WIDTHS } from './horizontalRule.js';
export type { HrOptions, HrLineStyle } from './horizontalRule.js';
export { MAX_TABLE_ROWS, MAX_TABLE_COLS } from './table.js';
export type { TableState, InsertTableOptions } from './table.js';
