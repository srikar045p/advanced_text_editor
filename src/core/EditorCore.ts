import DOMPurify from 'dompurify';
import { UndoHistory, takeSnapshot, applySnapshot } from './history.js';
import { ALLOWED_TAGS, ALLOWED_ATTR, SAFE_IMAGE_SRC, checkAttribute, cleanStyle } from './contentPolicy.js';
import { applyFontSize, fontSizeOf, formatFontSize, parseFontSize, selectedTextNodes } from './fontSize.js';
import { applyLineHeight, blocksForLineHeight, lineHeightOf, parseLineHeight } from './lineHeight.js';
import { CLIPBOARD_MARKER, removeSourceDefaults } from './pasteStyles.js';
import { normalizeColor, ownColorAt, removeColorInRange } from './colors.js';
import { checkHrOptions, readHrOptions, writeHrOptions } from './horizontalRule.js';
import { alignBlocks, alignmentOf, blockFormatOf, formatBlocks, parseBlockFormat, unnestBlocks } from './blockFormat.js';
import {
  cellOf, columnWidths, createTable, deleteColumns, deleteRows, grid, insertColumn, insertRow, mergeCells,
  neighbourCell, rectOf, rowsOf, selectedCells, setBorders, setCellAlignment, setCellBackground, setColumnWidths,
  setRowHeight, setTableWidth, splitCell, tableOf, tableState, toggleCaption, toggleHeaderColumn, toggleHeaderRow,
} from './table.js';
import type { InsertTableOptions, TableState } from './table.js';
import { ImageError, checkImage, dataUrlToBlob, formatBytes, normalizeEmbeddedImageSize, normalizeImageLimits, readAsDataUrl } from './imageSafety.js';
import type { CheckedImage, ImageLimits } from './imageSafety.js';
import { Icons } from './icons.js';
import { containingWidth, readImageState, setImageAlign, setImageWidth } from './image.js';
import type { ImageAlign, ImageState } from './image.js';
import type { HrOptions } from './horizontalRule.js';
import type { ColorKind } from './colors.js';

export interface EditorState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  subscript: boolean;
  superscript: boolean;
  list: 'ordered' | 'unordered' | null;
  alignment: 'left' | 'center' | 'right' | 'justify' | null;
  heading: string | null; // 'h1'..'h6' | 'p' | 'pre' | 'blockquote' | null
  /** Numbering style of the nearest numbered list ('1', 'a', 'A', 'i', 'I'), or null. */
  listType: string | null;
  /** Bullet style of the nearest bullet list ('disc', 'circle', 'square'), or null. */
  bulletStyle: string | null;
  /** First font family at the caret, unquoted and lower-cased (e.g. "georgia"). */
  fontName: string;
  /**
   * Font size in px at the caret or of the selected text, e.g. "15" or "10.5"; "" when the
   * selection mixes sizes. (Before 1.3.0 this was a legacy size '1'–'7'.)
   */
  fontSize: string;
  /**
   * Line height of the block(s) at the caret / selection: their own value ("1.5"), "" when
   * they have none (Default), null when they differ.
   */
  lineHeight: string | null;
  /** Text and highlight colour at the caret as #rrggbb (highlight is null when none). */
  foreColor: string;
  backColor: string | null;
  /** The text's own colour at the caret (#rrggbb), or null when it uses the default. */
  textColor: string | null;
  /** The highlight at the caret (#rrggbb), or null. */
  highlightColor: string | null;
  /**
   * The horizontal line that line options apply to: the selected (clicked) line, or the
   * line right next to the caret. Its options, plus `selected`. null when there is none.
   */
  horizontalRule: (HrOptions & { selected: boolean }) | null;
  /** The table at the caret (size, position, headers, caption, borders, width, merge / split, cell styles), or null. */
  table: TableState | null;
  /** The selected (clicked) image: alt text, width, alignment, or null. */
  image: ImageState | null;
  canUndo: boolean;
  canRedo: boolean;
}

/** State before the editor has a selection (what wrappers render first). */
export const DEFAULT_EDITOR_STATE: EditorState = {
  bold: false, italic: false, underline: false, strikethrough: false, subscript: false, superscript: false,
  list: null, alignment: 'left', heading: null, listType: null, bulletStyle: null,
  fontName: '', fontSize: '', lineHeight: '', foreColor: '#000000', backColor: null, textColor: null, highlightColor: null, horizontalRule: null, table: null, image: null, canUndo: false, canRedo: false,
};

/** rgb()/rgba() or #rgb/#rrggbb → #rrggbb; null for transparent or unknown values. */
function toHex(value: string): string | null {
  const v = (value || '').trim();
  if (/^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(v)) return ('#' + v.slice(1).split('').map((c) => c + c).join('')).toLowerCase();
  const m = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+%?))?\s*\)$/i.exec(v);
  if (!m) return null;
  if (m[4] !== undefined && parseFloat(m[4]) === 0) return null;
  return '#' + [m[1], m[2], m[3]].map((n) => Math.min(255, +n).toString(16).padStart(2, '0')).join('');
}

/**
 * document.execCommand / queryCommand*: deprecated, missing in some environments (jsdom, so
 * Jest) and throwing for unsupported commands in some browsers. Never let that break the
 * editor: without them it still loads, shows and saves content.
 */
function execCommand(cmd: string, showUI = false, value?: string): boolean {
  if (typeof document.execCommand !== 'function') return false;
  try { return document.execCommand(cmd, showUI, value); } catch { return false; }
}
function safeState(cmd: string): boolean {
  if (typeof document.queryCommandState !== 'function') return false;
  try { return document.queryCommandState(cmd); } catch { return false; }
}
function safeValue(cmd: string): string {
  if (typeof document.queryCommandValue !== 'function') return '';
  try { return document.queryCommandValue(cmd) || ''; } catch { return ''; }
}

export interface EditorCoreOptions {
  initialValue?: string;
  placeholder?: string;
  onChange?: (html: string) => void;
  onStateChange?: (state: EditorState) => void;
  onClose?: () => void;
  /**
   * Called when focus leaves the editor (Angular uses this for "touched").
   * With `focusScope`, moving focus to another element inside that scope (e.g. the
   * editor's own toolbar or link dialog) does not count as leaving.
   */
  onBlur?: () => void;
  /** Element that counts as "inside the editor" for onBlur. Defaults to the content element. */
  focusScope?: HTMLElement;
  /** Accessible name of the text area. Defaults to the placeholder, else "Rich text editor". */
  ariaLabel?: string;
  /** Number of undo steps kept (default 100). */
  historyLimit?: number;
  /**
   * Uploads an image the user added (already checked and re-encoded, see imageSafety.ts) and
   * resolves with its URL: https://… or a path on your site (/uploads/…); http://… only on an http: page. Your server must
   * still check the file. Without it, small images are kept in the HTML (maxEmbeddedImageSize).
   */
  onImageUpload?: (file: File) => Promise<string>;
  /**
   * Without onImageUpload: largest image (bytes, after re-encoding) kept in the HTML as a
   * data: URL. Default 1 MB. 0 refuses image files.
   */
  maxEmbeddedImageSize?: number;
  /** Limits for image files: maxFileSize (10 MB), maxPixels (40 million), maxWidth (2000 px). */
  imageLimits?: Partial<ImageLimits>;
  /** An image file was refused, or its upload failed. */
  onImageError?: (error: ImageError) => void;
  /**
   * Sites images may come from, besides your own (/paths) and embedded images, e.g.
   * ['https://cdn.example.com']. Images from anywhere else are removed from pasted and dropped
   * content (no tracking pixels, no hot-linking) and refused by insertImage and as upload
   * URLs. Default: any http(s) address.
   */
  imageOrigins?: string[];
  /**
   * Most characters (as counted by getWordCount: text without leading / trailing spaces).
   * An edit that would go over it is undone. Content set by the app may be over it; then
   * only edits that don't add characters are allowed. Default: none.
   */
  maxLength?: number;
  /** Most words (as counted by getWordCount). Same rules as maxLength. Default: none. */
  maxWords?: number;
  /** An edit was undone because it would have gone over maxLength or maxWords. */
  onLimitReached?: (info: LimitInfo) => void;
  /**
   * How pasted formatting is handled (Ctrl/⌘+Shift+V always pastes plain text):
   * - 'clean' (default): keeps bold, lists, links, tables… without the source page's own
   *   colours, background, font and size;
   * - 'keep': keeps every style the content rules allow;
   * - 'plain': text only.
   */
  pasteMode?: PasteMode;
  /** After pasting formatted text, show "Keep formatting / Clean / Plain text" to redo it. Default true. */
  showPasteOptions?: boolean;
}

export type PasteMode = 'clean' | 'keep' | 'plain';
const PASTE_MODES: PasteMode[] = ['clean', 'keep', 'plain'];

/** Which limit an edit hit (onLimitReached). */
export interface LimitInfo {
  limit: 'maxLength' | 'maxWords';
  max: number;
  /** Count the edit would have made. */
  attempted: number;
}

/**
 * Commands execCmd accepts as-is. They take no markup or URL (values are colours, font
 * names, sizes or block tags). createLink, insertHTML and insertImage are handled separately
 * so a caller can't put unsafe links or markup into the live editor through execCmd.
 */
const PLAIN_COMMANDS = new Set([
  'bold', 'italic', 'underline', 'strikethrough', 'subscript', 'superscript',
  'foreColor', 'hiliteColor', 'backColor', 'fontName', 'fontSize', 'formatBlock', 'removeFormat',
  'insertOrderedList', 'insertUnorderedList', 'indent', 'outdent',
  'justifyLeft', 'justifyCenter', 'justifyRight', 'justifyFull',
  'insertHorizontalRule', 'insertParagraph', 'insertLineBreak', 'insertText',
  'unlink', 'undo', 'redo', 'selectAll', 'delete', 'forwardDelete',
]);


/**
 * A saved selection from saveSelection(). Opaque: pass it back to restoreSelection() of the
 * same editor. It is refused by other editors and once its text is no longer in the editor.
 */
export interface SelectionHandle {
  readonly __editor: unknown;
  // Fixed positions, not a live Range: a live Range silently moves to the editor root when
  // its text is replaced, which would make a stale handle look valid.
  readonly __start: Node; readonly __startOffset: number;
  readonly __end: Node; readonly __endOffset: number;
}

/** Commands that act on the caret's block: the caret must be inside one. */
const BLOCK_COMMANDS = new Set(['insertOrderedList', 'insertUnorderedList', 'formatBlock', 'justifyLeft', 'justifyCenter', 'justifyRight', 'justifyFull', 'indent', 'outdent', 'insertHorizontalRule']);
/** Inline formatting a copied selection may sit inside. */
const INLINE_FORMAT = /^(SPAN|FONT|B|STRONG|I|EM|U|S|STRIKE|DEL|INS|SUB|SUP|SMALL|MARK|CODE|A)$/;

/** Numbered-list styles (the <ol type> values) and bullet styles (list-style-type on <ul>). */
export const NUMBER_STYLES = ['1', 'a', 'A', 'i', 'I'];
export const BULLET_STYLES = ['disc', 'circle', 'square'];

/** Link schemes the editor will write into an href. Everything else is rejected. */
const SAFE_LINK_SCHEMES = ['http:', 'https:', 'mailto:', 'tel:'];

/**
 * An http: image address on an https: page (mixed content: browsers block or upgrade it, and
 * it can be read or changed in transit). New images must use https: there; an http: page
 * (e.g. local development) may use http:.
 */
function insecureOnSecurePage(url: string): boolean {
  return /^http:/i.test(url) && typeof location !== 'undefined' && location.protocol === 'https:';
}

/** Normalised origins ("https://cdn.example.com") for imageOrigins, or null for any. */
function originSet(list: string[] | undefined): Set<string> | null {
  if (!list) return null;
  const out = new Set<string>();
  for (const o of list) { try { out.add(new URL(o).origin); } catch { /* not a URL: ignored */ } }
  return out;
}

/** A positive whole-number limit, or null for none. */
function validLimit(n: number | null | undefined): number | null {
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : null;
}

/** The caret position under a point (standard caretPositionFromPoint, or WebKit's caretRangeFromPoint). */
function rangeFromPoint(x: number, y: number): Range | null {
  const d = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  if (typeof d.caretPositionFromPoint === 'function') {
    const p = d.caretPositionFromPoint(x, y);
    if (!p) return null;
    const r = document.createRange();
    r.setStart(p.offsetNode, p.offset);
    r.collapse(true);
    return r;
  }
  return typeof d.caretRangeFromPoint === 'function' ? d.caretRangeFromPoint(x, y) : null;
}

// Private DOMPurify instance so our hooks never affect the host app's DOMPurify.
// Created lazily: DOMPurify needs a window, which doesn't exist during SSR.
let purifier: ReturnType<typeof DOMPurify> | null = null;
function getPurifier() {
  if (!purifier) {
    purifier = DOMPurify(window);
    // Inline styles: only allowed properties with valid values (contentPolicy.ts).
    purifier.addHook('uponSanitizeAttribute', (node, data) => {
      if (data.attrName === 'style') {
        const cleaned = cleanStyle(data.attrValue, (node as Element).nodeName);
        if (cleaned) data.attrValue = cleaned; else data.keepAttr = false;
      }
      else if (!checkAttribute(data.attrName, data.attrValue, (node as Element).nodeName)) data.keepAttr = false;
    });
    purifier.addHook('afterSanitizeAttributes', (node) => {
      if (node.nodeName === 'IMG' && !SAFE_IMAGE_SRC.test((node as Element).getAttribute('src') || '')) {
        (node as Element).remove();
        return;
      }
      // Keep target="_blank" on links, but always pair it with a safe rel.
      if (node.nodeName === 'A' && (node as Element).hasAttribute('target')) {
        (node as Element).setAttribute('target', '_blank');
        (node as Element).setAttribute('rel', 'noopener noreferrer');
      }
    });
  }
  return purifier;
}
/**
 * Removes styles some engines (WebKit/Safari) copy from the editor's own CSS onto content,
 * e.g. style="font-family: var(--ae-content-font-family)". They only make sense inside the
 * editor, so they never belong in content. Spans left without attributes are unwrapped.
 * Returns true if anything changed.
 */
function stripEditorStyles(root: ParentNode): boolean {
  let changed = false;
  // Empty or invalid style attributes (WebKit writes e.g. style="background-color:;").
  root.querySelectorAll<HTMLElement>('[style]').forEach((el) => {
    if (el.style && el.style.length === 0) { el.removeAttribute('style'); changed = true; }
  });
  root.querySelectorAll<HTMLElement>('[style*="--ae-"]').forEach((el) => {
    const kept = (el.getAttribute('style') || '').split(';').map((d) => d.trim())
      .filter((d) => d && !d.includes('var(--ae-'));
    if (kept.length) el.setAttribute('style', kept.join('; ') + ';');
    else el.removeAttribute('style');
    changed = true;
  });
  root.querySelectorAll('span:not([class]):not([style]):not([id]):not([lang]):not([dir])').forEach((span) => {
    if (span.attributes.length === 0) {
      span.replaceWith(...Array.from(span.childNodes));
      changed = true;
    }
  });
  return changed;
}

/**
 * Browsers insert &nbsp; next to links they insert (Chrome right away, WebKit even after we
 * fix the live text). Between a link and a word a normal space is visible anyway, so saved
 * HTML gets a normal space (clean markup, normal line wrapping).
 */
function fixSpacesNextToLinks(root: ParentNode) {
  root.querySelectorAll('a').forEach((link) => {
    link.parentNode?.normalize();
    const next = link.nextSibling;
    if (next && next.nodeType === Node.TEXT_NODE && /^\u00a0\S/.test((next as Text).data)) (next as Text).replaceData(0, 1, ' ');
    const prev = link.previousSibling;
    if (prev && prev.nodeType === Node.TEXT_NODE && /\S\u00a0$/.test((prev as Text).data)) (prev as Text).replaceData((prev as Text).length - 1, 1, ' ');
  });
}

const sanitize = (html: string): string => {
  const fragment = getPurifier().sanitize(html, {
    ALLOWED_TAGS, ALLOWED_ATTR, ALLOW_DATA_ATTR: false, RETURN_DOM_FRAGMENT: true,
  }) as DocumentFragment;
  stripEditorStyles(fragment);
  fixSpacesNextToLinks(fragment);
  const holder = document.createElement('div');
  holder.appendChild(fragment);
  return holder.innerHTML;
};

export class EditorCore {
  private static defaultParagraphSet = false;
  private container: HTMLElement;
  private onChange?: (html: string) => void;
  private onStateChange?: (state: EditorState) => void;
  private onClose?: () => void;
  private onBlur?: () => void;
  private maxLength: number | null = null;
  private maxWords: number | null = null;
  private onLimitReached?: (info: LimitInfo) => void;
  /** Content and caret of the last state that kept the limits (to go back to). */
  private accepted: ReturnType<typeof takeSnapshot> | null = null;
  private acceptedCount = { words: 0, characters: 0 };
  private composing = false;
  private restoringHistory = false;
  private pasteMode: PasteMode = 'clean';
  private showPasteOptions = true;
  private onImageUpload?: (file: File) => Promise<string>;
  private onImageError?: (error: ImageError) => void;
  private maxEmbeddedImageSize: number;
  private imageLimits: ImageLimits;
  private imageOrigins: Set<string> | null = null;
  private focusScope: HTMLElement;
  /** True while a pointer press that started inside focusScope is held (it may move focus to the toolbar). */
  private pressInScope = false;
  /** Last selection inside the editor, restored when a toolbar control took focus. */
  private savedRange: Range | null = null;
  /** The editor's own undo / redo history (see history.ts for why). */
  private history: UndoHistory;
  /** Set by beforeinput, handled by the input event that follows. */
  private closeStepAfterInput = false;
  private dropStepIfNoop = false;
  /** Size chosen with only a caret: applies to the next typed text at that caret. */
  private pendingFontSize: { px: number; node: Node; offset: number } | null = null;
  /** The pending size, taken over by an input method composition (it moves the caret). */
  private composingFontSize: number | null = null;
  /** Set by Ctrl/⌘+Shift+V: the next paste is plain text. */
  private plainPasteNext = false;
  /** Last value reported through onChange (or set via setHTML); unchanged values are not re-reported. */
  private lastValue = '';
  /** True when the accessible name came from ariaLabel (then the placeholder doesn't change it). */
  private explicitAriaLabel = false;
  private boundHandleChange!: () => void;
  private boundHandleBlur!: () => void;
  private boundHandleSelectionChange!: () => void;
  private boundTrackSelection!: () => void;
  private boundHandleKeyDown!: (e: KeyboardEvent) => void;
  private boundFocusOut!: (e: FocusEvent) => void;
  private boundBeforeInput!: (e: InputEvent) => void;
  private boundInput!: () => void;
  private boundPointerClose!: () => void;
  private boundPaste!: (e: ClipboardEvent) => void;
  private boundPointerDown!: () => void;
  private boundPointerUp!: () => void;

  constructor(container: HTMLElement, options: EditorCoreOptions = {}) {
    this.container = container;
    this.onChange = options.onChange;
    this.onStateChange = options.onStateChange;
    this.onClose = options.onClose;
    this.onBlur = options.onBlur;
    this.onImageUpload = options.onImageUpload;
    this.onLimitReached = options.onLimitReached;
    if (options.pasteMode && PASTE_MODES.includes(options.pasteMode)) this.pasteMode = options.pasteMode;
    this.showPasteOptions = options.showPasteOptions ?? true;
    this.maxLength = validLimit(options.maxLength);
    this.maxWords = validLimit(options.maxWords);
    this.onImageError = options.onImageError;
    this.maxEmbeddedImageSize = normalizeEmbeddedImageSize(options.maxEmbeddedImageSize);
    this.imageLimits = normalizeImageLimits(options.imageLimits);
    this.imageOrigins = originSet(options.imageOrigins);
    this.focusScope = options.focusScope || container;
    this.history = new UndoHistory(options.historyLimit ?? 100);

    this.init(options.placeholder, options.ariaLabel);

    if (options.initialValue) {
      this.setHTML(options.initialValue);
    }
    this.acceptLimits();
    this.updateEmptyState();
  }

  /**
   * Returns a safe href for user input, or null if the link must be rejected.
   * Allows http(s), mailto and tel; adds https:// to bare domains ("www.example.com");
   * allows same-page and site-relative links ("#top", "/docs").
   */
  public static normalizeUrl(raw: string): string | null {
    const url = (raw || '').trim();
    if (!url) return null;
    // Browsers ignore control characters and whitespace inside a scheme ("java\nscript:"),
    // so decide the scheme on a copy with those removed (the URL itself keeps its spaces).
    const probe = url.replace(/[\u0000-\u0020\u007F]+/g, '');
    // Same-site links: fragment, query, absolute path or ./ ../ relative path.
    if (/^(#|\?|\.{1,2}\/|\/(?!\/))/.test(probe)) return url.replace(/[\u0000-\u001F\u007F]+/g, '').replace(/ /g, '%20');
    // "example.com:8080/x" or "localhost:3000" is a host and port, not a URL scheme.
    const hostPort = /^([a-z0-9-]+(?:\.[a-z0-9-]+)*):\d{1,5}(?:[/?#]|$)/i.exec(probe);
    const isHostPort = !!hostPort && (hostPort[1].includes('.') || hostPort[1].toLowerCase() === 'localhost');
    const scheme = isHostPort ? null : /^([a-z][a-z0-9+.-]*):/i.exec(probe);
    if (scheme) {
      const s = scheme[1].toLowerCase() + ':';
      if (!SAFE_LINK_SCHEMES.includes(s)) return null;
      if (s === 'http:' || s === 'https:') {
        try { return new URL(url).href; } catch { return null; }
      }
      return url.replace(/[\u0000-\u001F\u007F]+/g, '');
    }
    // No scheme: treat as a domain (example.com/path) or protocol-relative (//example.com).
    // A space in the host part means it is not an address (browsers would %-encode it).
    if (/\s/.test(url.replace(/^\/\//, '').split(/[/?#]/)[0])) return null;
    const candidate = url.startsWith('//') ? 'https:' + url : 'https://' + url;
    try {
      const parsed = new URL(candidate);
      return parsed.hostname.includes('.') || parsed.hostname === 'localhost' ? parsed.href : null;
    } catch {
      return null;
    }
  }

  private init(placeholder?: string, ariaLabel?: string) {
    this.container.contentEditable = 'true';
    this.container.classList.add('editor-content');
    this.container.setAttribute('role', 'textbox');
    this.container.setAttribute('aria-multiline', 'true');

    if (placeholder) {
      this.container.setAttribute('data-placeholder', placeholder);
    }
    // Always give the textbox an accessible name (an explicit aria-label on the element wins).
    if (!this.container.hasAttribute('aria-label') && !this.container.hasAttribute('aria-labelledby')) {
      this.container.setAttribute('aria-label', ariaLabel || placeholder || 'Rich text editor');
      this.explicitAriaLabel = !!ariaLabel;
    }

    // Ensure paragraphs on enter (global, only set once)
    if (!EditorCore.defaultParagraphSet) {
      execCommand('defaultParagraphSeparator', false, 'p');
      EditorCore.defaultParagraphSet = true;
    }

    // Bind handlers for later cleanup
    this.boundHandleChange = () => this.handleChange();
    this.boundHandleBlur = () => this.handleChange();
    this.boundBeforeInput = (e: InputEvent) => this.handleBeforeInput(e);
    this.boundInput = () => this.handleInput();
    this.boundPointerClose = () => { this.history.close(); this.hidePasteOptions(); };
    this.boundPaste = (e: ClipboardEvent) => this.handlePaste(e);
    this.boundFocusOut = (e: FocusEvent) => this.handleFocusOut(e);
    this.boundPointerDown = () => { this.pressInScope = true; };
    this.boundPointerUp = () => { this.pressInScope = false; };
    this.boundHandleSelectionChange = () => this.handleSelectionChange();
    this.boundTrackSelection = () => this.trackSelection();
    this.boundHandleKeyDown = (e: KeyboardEvent) => this.handleKeyDown(e);

    // Event Listeners
    this.container.addEventListener('compositionstart', this.handleCompositionStart);
    this.container.addEventListener('compositionend', this.handleCompositionEnd);
    this.container.addEventListener('beforeinput', this.boundBeforeInput);
    this.container.addEventListener('input', this.boundInput);
    this.container.addEventListener('mousedown', this.boundPointerClose);
    this.container.addEventListener('paste', this.boundPaste);
    this.container.addEventListener('copy', this.handleCopy);
    this.container.addEventListener('cut', this.handleCut);
    this.container.addEventListener('keyup', this.boundHandleSelectionChange);
    this.container.addEventListener('mouseup', this.boundHandleSelectionChange);
    this.container.addEventListener('click', this.boundHandleSelectionChange);
    this.container.addEventListener('mousedown', this.handleLineMouseDown);
    this.container.addEventListener('mousedown', this.handleTableMouseDown);
    this.container.addEventListener('mousemove', this.handleTableMouseMove);
    this.container.addEventListener('mousedown', this.handleImageMouseDown);
    this.container.addEventListener('mouseover', this.handleImageHover);
    this.container.addEventListener('mouseout', this.handleImageHoverOut);
    this.container.addEventListener('dragstart', this.handleDragStart);
    this.container.addEventListener('dragend', this.handleDragEnd);
    this.container.addEventListener('dragover', this.handleDragOver);
    this.container.addEventListener('drop', this.handleDrop);
    window.addEventListener('scroll', this.placeImageHandle, true);
    window.addEventListener('scroll', this.hidePasteOptionsOnScroll, true);
    this.container.addEventListener('scroll', this.placeImageHandle); // also directly (some engines skip capture for element scrolls)
    window.addEventListener('resize', this.placeImageHandle);
    this.container.addEventListener('keydown', this.boundHandleKeyDown);
    this.container.addEventListener('blur', this.boundHandleBlur);
    this.focusScope.addEventListener('focusout', this.boundFocusOut);
    this.focusScope.addEventListener('pointerdown', this.boundPointerDown);
    // Released anywhere (the pointer may leave the editor before release).
    document.addEventListener('pointerup', this.boundPointerUp, true);
    document.addEventListener('pointercancel', this.boundPointerUp, true);
    document.addEventListener('selectionchange', this.boundTrackSelection);
  }

  private handleChange() {
    if (!this.keepLimits()) return;
    this.updateEmptyState();
    // Only report real changes: blur, or a toolbar click that changes nothing, must not
    // fire onChange (that would mark Angular forms dirty without any edit).
    const html = this.getHTML();
    if (html === this.lastValue) return;
    this.lastValue = html;
    this.onChange?.(html);
  }

  /** onBlur only when focus really leaves focusScope (not when it moves to the toolbar). */
  private handleFocusOut(e: FocusEvent) {
    const next = e.relatedTarget as Node | null;
    if (next && this.focusScope.contains(next)) return;
    // A press inside the editor (e.g. on a toolbar select) moves focus during the press;
    // Safari reports no relatedTarget for it. Ignore focus loss only while that press is held.
    if (this.pressInScope) return;
    this.onBlur?.();
  }

  private handleSelectionChange() {
    if (this.onStateChange) {
      this.onStateChange(this.checkSelectionState());
    }
  }

  private trackSelection() {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      // Several ranges (Firefox's table cell selection) are kept as one, so restoring the
      // selection after a toolbar click keeps all the selected cells.
      const range = sel.rangeCount > 1 ? (this.currentRange() ?? sel.getRangeAt(0)) : sel.getRangeAt(0);
      if (this.container.contains(range.commonAncestorContainer)) {
        this.savedRange = range.cloneRange();
        if (this.selectedLine && !this.rangeIsLine(range, this.selectedLine)) this.clearLineSelection();
        if (this.selectedImage && !this.movingImage && !this.rangeIsLine(range, this.selectedImage)) this.clearImageSelection();
        // With limits, a refused edit puts the caret back where it is now, not where the last edit was.
        if ((this.maxLength !== null || this.maxWords !== null) && !this.composing && this.accepted
          && this.accepted.html === this.container.innerHTML) this.accepted = this.snapshot();
        const p = this.pendingFontSize;
        if (p && !(range.collapsed && range.startContainer === p.node && range.startOffset === p.offset)) {
          this.pendingFontSize = null;
          this.handleSelectionChange();
        }
      }
    }
  }

  /** Focus the editor and put back the user's last selection if a toolbar control took it. */
  private restoreLastSelection() {
    // Decide BEFORE focusing: focus() itself moves the caret to the start of the editor.
    const sel = window.getSelection();
    const wasInside = !!sel && sel.rangeCount > 0 && this.container.contains(sel.getRangeAt(0).commonAncestorContainer);
    const saved = this.savedRange;
    // Several ranges (Firefox's table cell selection) don't survive focus(): keep them as one.
    const multi = wasInside && !!sel && sel.rangeCount > 1 ? this.currentRange()?.cloneRange() ?? null : null;
    this.container.focus({ preventScroll: true });
    if (!wasInside && sel && saved && this.container.contains(saved.commonAncestorContainer)) {
      sel.removeAllRanges();
      sel.addRange(saved);
    } else if (multi && sel) {
      sel.removeAllRanges();
      sel.addRange(multi);
      this.savedRange = multi.cloneRange();
    }
  }

  /** True when there is nothing the user would call content (only empty blocks / <br>). */
  public isEmpty(): boolean {
    const text = (this.container.textContent || '').replace(/​/g, '').trim();
    return !text && !this.container.querySelector('img, hr, iframe, video, audio, table');
  }

  private updateEmptyState() {
    this.container.classList.toggle('ae-empty', this.isEmpty());
  }

  private snapshot() {
    return takeSnapshot(this.container, this.currentRange());
  }

  /**
   * Records the state before every change the browser is about to make from user input.
   * Typing and deleting are grouped per word / pause; paste, drop, cut, Enter and browser
   * formatting shortcuts are one step each. Undo/redo requests go to our history.
   */
  /**
   * An input method starts at the caret: a pending size is taken over before composing moves
   * the caret (which would otherwise cancel it).
   */
  private handleCompositionStart = () => {
    this.composing = true;
    const p = this.pendingFontSize;
    const range = this.currentRange();
    this.composingFontSize = p && range && range.collapsed && range.startContainer === p.node && range.startOffset === p.offset
      ? p.px : null;
    this.pendingFontSize = null;
  };

  /**
   * The input method committed its text (e.data), which ends at the caret: that text gets
   * the size, as typed text does. Part of the same undo step as the composition.
   */
  private handleCompositionEnd = (e: CompositionEvent) => {
    this.composing = false;
    // Some browsers send the last input event before compositionend: check the limits now.
    if (this.maxLength !== null || this.maxWords !== null) queueMicrotask(() => this.handleChange());
    const px = this.composingFontSize;
    this.composingFontSize = null;
    const text = e.data || '';
    const range = this.currentRange();
    if (px === null || !text || !range || !range.collapsed) return;
    const node = range.startContainer;
    const end = range.startOffset;
    if (node.nodeType !== Node.TEXT_NODE || end < text.length || (node as Text).data.slice(end - text.length, end) !== text) return;
    const committed = document.createRange();
    committed.setStart(node, end - text.length);
    committed.setEnd(node, end);
    const after = applyFontSize(this.container, committed, px);
    if (after) {
      after.collapse(false);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(after);
    }
    this.handleChange();
    this.handleSelectionChange();
  };

  private handleBeforeInput(e: InputEvent) {
    const t = e.inputType || '';
    if (t === 'historyUndo' || t === 'historyRedo') {
      e.preventDefault();
      if (t === 'historyUndo') this.undo(); else this.redo();
      return;
    }
    // At the character limit, typing does nothing (no flash of the character).
    if ((t === 'insertText' || t === 'insertReplacementText') && e.data && this.maxLength !== null && !this.composing
      && this.container.contentEditable === 'true') {
      const sel = window.getSelection();
      if (sel?.isCollapsed && this.getWordCount().characters >= this.maxLength) {
        e.preventDefault();
        this.onLimitReached?.({ limit: 'maxLength', max: this.maxLength, attempted: this.getWordCount().characters + e.data.length });
        return;
      }
    }
    if (t === 'insertText' && e.data && this.pendingFontSize && this.typeWithPendingSize(e.data)) {
      e.preventDefault();
      return;
    }
    if (t === 'insertText' || t === 'insertCompositionText' || t === 'insertReplacementText') {
      this.history.record(this.snapshot(), 'typing');
      this.ensureCaretInBlock();
      if (e.data && /\s/.test(e.data)) this.closeStepAfterInput = true; // a word ends here
    } else if (t.startsWith('delete') && t !== 'deleteByCut' && t !== 'deleteByDrag') {
      this.history.record(this.snapshot(), 'deleting');
    } else {
      this.history.record(this.snapshot(), 'action');
      this.dropStepIfNoop = true; // e.g. Ctrl+B on a caret changes nothing
    }
  }

  private handleInput() {
    // Typing after a paste ends the paste options (the paste can't be redone any more).
    if (!this.repasting && this.pasteBar && !this.pasteBar.hidden && this.lastPaste && this.container.innerHTML !== this.lastPaste.after) this.hidePasteOptions();
    if (this.closeStepAfterInput) { this.history.close(); this.closeStepAfterInput = false; }
    if (this.dropStepIfNoop) { this.history.dropIfUnchanged(this.container.innerHTML); this.dropStepIfNoop = false; }
    this.handleChange();
  }

  /**
   * Pasted HTML is cleaned with the same rules as saved HTML before it enters the editor,
   * so the editor never shows a style or element that saving would remove.
   * Ctrl/⌘+Shift+V (or a clipboard with no HTML) pastes plain text. One undo step.
   */
  private handlePaste(e: ClipboardEvent) {
    const data = e.clipboardData;
    if (!data) return; // nothing we can read: let the browser paste
    const html = data.getData('text/html');
    const text = data.getData('text/plain');
    const plain = this.plainPasteNext || !html;
    this.plainPasteNext = false;
    // Image files (a screenshot, a copied image): through the image checks.
    const files = Array.from(data.files || []).filter((f) => f.type.startsWith('image/'));
    const htmlHasText = !!html && !!(new DOMParser().parseFromString(html, 'text/html').body.textContent || '').trim();
    if (files.length && !htmlHasText) {
      e.preventDefault();
      void this.insertImageFiles(files);
      return;
    }
    if (!html && !text) return;
    e.preventDefault();
    const mode: PasteMode = plain ? 'plain' : this.pasteMode;
    if (mode !== 'plain' && /<img[^>]+src\s*=\s*["']?\s*data:/i.test(html)) {
      // Images inside the pasted HTML as data: URLs go through the same checks first.
      const range = this.currentRange()?.cloneRange() ?? null;
      void this.checkHtmlImages(html).then((checked) => {
        if (!this.placeRange(range)) return;
        this.pasteAs(checked, text, mode);
        this.handleChange();
      });
      return;
    }
    this.pasteAs(html, text, mode);
  }

  /**
   * One paste, one undo step. Remembered so the paste options can redo it another way
   * (keep formatting / clean / plain text) while nothing else has changed.
   */
  private pasteAs(html: string, text: string, mode: PasteMode) {
    this.hidePasteOptions();
    const before = this.snapshot();
    this.history.record(before);
    this.insertPasted(html, text, mode);
    this.history.dropIfUnchanged(this.container.innerHTML);
    // Offer the other ways only when they would differ: rich HTML that isn't our own, and
    // not when plain text was chosen (pasteMode 'plain', Ctrl/⌘+Shift+V).
    const offer = this.showPasteOptions && mode !== 'plain' && !!html && !!text && !html.includes(CLIPBOARD_MARKER)
      && this.container.innerHTML !== before.html;
    this.lastPaste = offer ? { html, text, mode, before, after: this.container.innerHTML } : null;
    if (offer) this.placePasteOptions();
  }

  private insertPasted(html: string, text: string, mode: PasteMode) {
    if (mode === 'plain' || !html) {
      if (text) execCommand('insertText', false, text);
      return;
    }
    // From an editor (ours): its saved HTML, kept as-is. "clean" (default) from another
    // page: without that page's own colours, background, font and size (see pasteStyles.ts).
    // "keep": everything the content rules allow.
    const source = mode === 'clean' && !html.includes(CLIPBOARD_MARKER) ? removeSourceDefaults(html) : html;
    const cleaned = this.removeForeignImages(sanitize(source));
    if (cleaned) this.insertHtmlExactly(cleaned);
  }

  /** imageOrigins: is this image address from an allowed site (or this site / embedded)? */
  private imageSrcAllowed(src: string): boolean {
    if (!this.imageOrigins || /^data:/i.test(src) || /^\/(?![\/\\])/.test(src)) return true;
    try { return this.imageOrigins.has(new URL(src).origin); } catch { return false; }
  }

  private removeForeignImages(html: string): string {
    if (!this.imageOrigins || !/<img/i.test(html)) return html;
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    tpl.content.querySelectorAll('img').forEach((img) => { if (!this.imageSrcAllowed(img.getAttribute('src') || '')) img.remove(); });
    return tpl.innerHTML;
  }

  /**
   * Redoes the last paste as keep formatting, clean or plain text (what the paste options
   * offer). Only while nothing has changed since the paste; still one undo step.
   */
  public repaste(mode: PasteMode): boolean {
    const last = this.lastPaste;
    if (!last || this.container.innerHTML !== last.after || this.container.contentEditable !== 'true') return false;
    if (mode === last.mode) return true;
    this.container.focus({ preventScroll: true });
    applySnapshot(this.container, last.before);
    this.repasting = true;
    try { this.insertPasted(last.html, last.text, mode); } finally { this.repasting = false; }
    last.mode = mode;
    last.after = this.container.innerHTML;
    this.renderPasteOptions();
    this.handleChange();
    this.handleSelectionChange();
    return true;
  }

  /** Changes the default paste mode after creation. */
  public setPasteMode(mode: PasteMode, showOptions?: boolean) {
    if (PASTE_MODES.includes(mode)) this.pasteMode = mode;
    if (showOptions !== undefined) { this.showPasteOptions = showOptions; if (!showOptions) this.hidePasteOptions(); }
  }

  // ── Paste options (1.5.0): a small bar after a paste ──
  private lastPaste: { html: string; text: string; mode: PasteMode; before: ReturnType<typeof takeSnapshot>; after: string } | null = null;
  private pasteBar: HTMLElement | null = null;
  private repasting = false;

  private placePasteOptions() {
    if (!this.pasteBar) {
      const bar = document.createElement('div');
      bar.className = 'ae-paste-options';
      bar.setAttribute('role', 'group');
      bar.setAttribute('aria-label', 'Paste options');
      bar.setAttribute('data-ae-no-tooltips', '');
      for (const [mode, label] of [['keep', 'Keep formatting'], ['clean', 'Clean'], ['plain', 'Plain text']] as const) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.dataset.mode = mode;
        b.setAttribute('aria-pressed', 'false');
        b.addEventListener('mousedown', (e) => e.preventDefault()); // the caret stays after the paste
        b.addEventListener('click', () => this.repaste(mode));
        bar.appendChild(b);
      }
      bar.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.preventDefault(); this.hidePasteOptions(); this.container.focus({ preventScroll: true }); }
      });
      (this.container.parentElement ?? document.body).appendChild(bar);
      this.pasteBar = bar;
    }
    this.renderPasteOptions();
    const r = this.currentRange();
    const rect = r ? (r.getClientRects()[0] ?? r.getBoundingClientRect()) : null;
    const c = this.container.getBoundingClientRect();
    const bar = this.pasteBar;
    bar.hidden = false;
    const top = rect && rect.bottom > 0 ? Math.min(rect.bottom + 6, c.bottom - bar.offsetHeight - 4) : c.bottom - bar.offsetHeight - 4;
    const left = rect && rect.left > 0 ? rect.left : c.left + 8;
    bar.style.top = `${Math.round(Math.max(c.top + 4, top))}px`;
    bar.style.left = `${Math.round(Math.max(4, Math.min(left, window.innerWidth - bar.offsetWidth - 4)))}px`;
  }

  private renderPasteOptions() {
    this.pasteBar?.querySelectorAll<HTMLButtonElement>('button').forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.mode === this.lastPaste?.mode)));
  }

  private hidePasteOptionsOnScroll = () => this.hidePasteOptions();

  private hidePasteOptions() {
    if (this.pasteBar) this.pasteBar.hidden = true;
  }

  /**
   * insertHTML, minus the styles the browser adds on its own: Chrome gives inserted content
   * inline styles to "preserve" how it would look elsewhere (e.g. <b> becomes
   * <b style="font-size: 16px">). Any style on a newly inserted element that is not in the
   * source HTML is removed; styles that came with the content are kept.
   */
  private insertHtmlExactly(html: string) {
    const existing = new Set<Element>(Array.from(this.container.querySelectorAll('*')));
    const allowed = new Set<string>();
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    tpl.content.querySelectorAll<HTMLElement>('[style]').forEach((el) => {
      for (let i = 0; i < el.style.length; i++) {
        const prop = el.style.item(i);
        allowed.add(prop + ':' + el.style.getPropertyValue(prop));
      }
    });
    execCommand('insertHTML', false, html);
    // Chrome puts pasted blocks inside an empty heading (<h2><p>…</p></h2>): take them out.
    unnestBlocks(this.container);
    this.container.querySelectorAll<HTMLElement>('[style]').forEach((el) => {
      if (existing.has(el)) return;
      for (let i = el.style.length - 1; i >= 0; i--) {
        const prop = el.style.item(i);
        if (!allowed.has(prop + ':' + el.style.getPropertyValue(prop))) el.style.removeProperty(prop);
      }
      // Re-check what is left: WebKit can write a declaration back with no value
      // (e.g. `background-color: ;`), which the saved HTML would not have.
      const kept = cleanStyle(el.getAttribute('style') || '', el.tagName);
      if (kept) el.setAttribute('style', kept); else el.removeAttribute('style');
    });
    stripEditorStyles(this.container); // drops emptied style attributes and bare spans
  }

  /** Undo the last step. Returns false when there is nothing to undo. */
  public undo(): boolean {
    const snap = this.history.undo(this.snapshot());
    if (!snap) return false;
    this.applyHistory(snap);
    return true;
  }

  /** Redo the last undone step. Returns false when there is nothing to redo. */
  public redo(): boolean {
    const snap = this.history.redo(this.snapshot());
    if (!snap) return false;
    this.applyHistory(snap);
    return true;
  }

  private applyHistory(snap: ReturnType<typeof takeSnapshot>) {
    // Undo / redo go back to states the editor already had: never refused by the length
    // limits (content set over a limit must be restorable).
    this.restoringHistory = true;
    try { this.applyHistoryState(snap); } finally { this.restoringHistory = false; }
  }

  private applyHistoryState(snap: ReturnType<typeof takeSnapshot>) {
    this.container.focus({ preventScroll: true });
    applySnapshot(this.container, snap);
    this.clearLineSelection(); // a restored snapshot may hold the outline class
    this.updateEmptyState();
    this.handleSelectionChange();
    this.handleChange();
  }

  private handleKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape' && this.pasteBar && !this.pasteBar.hidden) { this.hidePasteOptions(); e.preventDefault(); return; }
    // Undo / redo shortcuts use the editor's history, never the browser's.
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (mod && !e.altKey && key === 'z') {
      e.preventDefault();
      if (e.shiftKey) this.redo(); else this.undo();
      return;
    }
    if (mod && e.shiftKey && !e.altKey && key === 'v') {
      this.plainPasteNext = true; // the browser fires 'paste' next
      setTimeout(() => { this.plainPasteNext = false; }, 0);
    }
    if (mod && !e.altKey && !e.shiftKey && key === 'y') {
      e.preventDefault();
      this.redo();
      return;
    }
    // Moving the caret ends the current typing step.
    if (/^(Arrow|Home$|End$|Page)/.test(e.key)) this.history.close();

    if (this.selectedLine && this.handleKeyOnSelectedLine(e, mod)) return;

    // Leaving a code block: Enter on its empty last line, or ↓ at the end of a code block or
    // quote that is the last thing in the editor (there is nothing below it to click).
    if (e.key === 'Enter' && !e.shiftKey && !mod && !e.altKey && this.findAncestorInEditor(['PRE'])) {
      e.preventDefault();
      if (!this.exitCodeBlockOnEmptyLine()) {
        // A new line inside the code block, the same in every browser (Safari would start a
        // separate <pre> per line).
        this.history.record(this.snapshot(), 'typing');
        execCommand('insertLineBreak', false);
        this.history.close();
        this.handleSelectionChange();
        this.handleChange();
      }
      return;
    }
    if (e.key === 'ArrowDown' && !e.shiftKey && !mod && !e.altKey && this.addParagraphBelowLastBlock()) {
      e.preventDefault();
      return;
    }

    // Tab / Shift+Tab move between table cells; Tab in the last cell adds a row.
    if (e.key === 'Tab' && !e.altKey && !e.ctrlKey && !e.metaKey && !this.findAncestorInEditor(['LI'])) {
      const range = this.currentRange();
      const cell = range ? cellOf(range.startContainer, this.container, range.startOffset) : null;
      if (cell) {
        e.preventDefault();
        let next = neighbourCell(cell, e.shiftKey ? -1 : 1);
        if (!next && !e.shiftKey && this.container.contentEditable === 'true') {
          this.history.record(this.snapshot());
          const lastRow = rowsOf(tableOf(cell)).slice(-1)[0];
          next = insertRow(lastRow.firstElementChild as HTMLTableCellElement, 'below');
          this.history.dropIfUnchanged(this.container.innerHTML);
          this.handleChange();
        }
        if (next) this.placeCaretInCell(next);
        return;
      }
    }
    // Tab indents/outdents list items only. Everywhere else it moves focus as usual,
    // so keyboard users are never trapped in the editor.
    if (e.key === 'Tab' && !e.altKey && !e.ctrlKey && !e.metaKey && this.findAncestorInEditor(['LI'])) {
      e.preventDefault();
      this.history.record(this.snapshot());
      execCommand(e.shiftKey ? 'outdent' : 'indent');
      this.normalizeMarkup(e.shiftKey ? 'outdent' : 'indent');
      this.handleSelectionChange();
      this.handleChange();
    }
  }

  /**
   * Runs a formatting command at the current selection. Returns false (and does nothing)
   * for commands that aren't supported or values that aren't safe:
   * - createLink: the URL must pass normalizeUrl (same rules as insertLink);
   * - insertHTML: the markup is sanitized first;
   * - insertImage: only http(s) URLs and raster data: images;
   * - anything not in the supported list is rejected.
   */
  public execCmd(command: string, value: string | undefined = undefined): boolean {
    // A numbered-list style (the 1.2.x "List style" dropdown): same as setListStyle().
    if (command === 'insertOrderedList' && value) return this.setListStyle(value);
    if (command === 'undo') return this.undo();
    if (command === 'redo') return this.redo();
    if (command === 'createLink') {
      return value != null && this.insertLink(value);
    }
    if (command === 'insertImage' && !(value && SAFE_IMAGE_SRC.test(value.trim()))) {
      return false;
    }
    if (command === 'insertHTML') {
      if (value == null) return false;
      value = sanitize(value);
    } else if (command !== 'insertImage' && !PLAIN_COMMANDS.has(command)) {
      if (typeof console !== 'undefined') console.warn(`[advanced_text_editor] execCmd: unsupported command "${command}"`);
      return false;
    }

    this.restoreLastSelection();
    this.history.record(this.snapshot()); // one toolbar / API action = one undo step
    if (BLOCK_COMMANDS.has(command)) this.ensureCaretInBlock();

    if (command === 'insertOrderedList' && value) {
        // execCommand can't set the list type, so we set the `type` attribute ourselves.
        // insertOrderedList TOGGLES, so it must not run when the nearest list is already
        // an <ol>; otherwise picking a style would remove the list instead of restyling it.
        // Look at the NEAREST list (ol or ul): in "ol > li > ul", restyle/convert the inner ul.
        let list = this.findAncestorInEditor(['OL', 'UL']);
        if (!list || list.nodeName === 'UL') {
            execCommand('insertOrderedList', false);
            list = this.findAncestorInEditor(['OL']);
        }
        if (list) {
            list.setAttribute('type', value);
        }
    } else if (/^justify(Left|Center|Right|Full)$/.test(command)) {
        // Alignment by the editor itself (same output browsers make: text-align per block).
        const r = this.currentRange();
        const align = ({ justifyLeft: 'left', justifyCenter: 'center', justifyRight: 'right', justifyFull: 'justify' } as const)[command as 'justifyLeft'];
        if (r) alignBlocks(this.container, r, align);
    } else if (command === 'formatBlock') {
        const format = parseBlockFormat(value);
        const r = this.currentRange();
        if (!format || !r) {
          this.history.dropIfUnchanged(this.container.innerHTML);
          return false;
        }
        this.formatBlocksKeepingSelection(r, format);
    } else if (command === 'insertHorizontalRule' && this.insertHorizontalLine()) {
        // done: the line ends the current block (see insertHorizontalLine)
    } else {
        execCommand(command, false, value);
    }

    // Chrome leaves the caret after a new line directly in the editor, outside any paragraph:
    // typing there made bare text, and a list wrapped the line itself.
    if (command === 'insertHorizontalRule') this.ensureCaretInBlock();
    this.normalizeMarkup(command);
    this.history.dropIfUnchanged(this.container.innerHTML);

    this.handleSelectionChange();
    this.handleChange();
    return true;
  }

  /**
   * Inserts a horizontal line as its own element between blocks, wherever the caret is: the
   * block the caret is in (paragraph, heading, code block, quote, list at any depth) is split
   * at the caret and the line goes between the two parts; an empty part is dropped. A
   * numbered list continues its numbering after the line. The caret goes to the start of
   * the second part, or into a new paragraph after the line. Inside a table cell the line
   * stays in the cell (returns false: the browser inserts it there).
   */
  private insertHorizontalLine(): boolean {
    return this.insertBlockAtCaret(document.createElement('hr'));
  }

  /**
   * Inserts a block element (horizontal line, table) as its own element between blocks: the
   * block at the caret is split at the caret (an empty part is dropped). Not inside a table
   * cell (returns false). The caret goes to the next part, or a new paragraph after it.
   */
  private insertBlockAtCaret(hr: HTMLElement): boolean {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return false;
    if (!sel.getRangeAt(0).collapsed) execCommand('delete', false);
    const range = sel.getRangeAt(0);
    if (!this.container.contains(range.startContainer)) return false;
    for (let n: Node | null = range.startContainer; n && n !== this.container; n = n.parentNode) {
      if (n.nodeName === 'TD' || n.nodeName === 'TH') return false;
    }
    let continued: HTMLElement | null = null; // second part of a split block
    let top: Node | null = range.startContainer;
    while (top && top.parentNode !== this.container) top = top.parentNode;
    if (!top || range.startContainer === this.container) {
      // Caret between blocks: the line goes right there.
      this.container.insertBefore(hr, this.container.childNodes[range.startOffset] || null);
    } else if (top.nodeType !== Node.ELEMENT_NODE) {
      // Bare text directly in the editor: the line goes after it.
      this.container.insertBefore(hr, top.nextSibling);
    } else {
      const block = top as HTMLElement;
      const tail = document.createRange();
      tail.setStart(range.startContainer, range.startOffset);
      tail.setEnd(block, block.childNodes.length);
      const second = block.cloneNode(false) as HTMLElement;
      second.appendChild(tail.extractContents());
      const hasContent = (el: Element) => !!(el.textContent || '').trim() || !!el.querySelector('img');
      // Parts emptied by the split (e.g. the list item the caret was at the end of).
      const prune = (root: Element) => {
        Array.from(root.querySelectorAll('*')).reverse().forEach((el) => {
          if (!el.isConnected && root.isConnected) return;
          if (!/^(BR|IMG|HR)$/.test(el.nodeName) && !hasContent(el) && !el.querySelector('br')) el.remove();
        });
      };
      prune(second);
      prune(block);
      if (block.nodeName === 'OL' && second.nodeName === 'OL') {
        const start = Number(block.getAttribute('start')) || 1;
        second.setAttribute('start', String(start + block.querySelectorAll(':scope > li').length));
      }
      // Line break left at the end of the first part of a code block ("code<br>|").
      if (block.nodeName === 'PRE' && block.lastChild?.nodeName === 'BR') block.lastChild.remove();
      block.after(hr);
      if (hasContent(second)) { hr.after(second); continued = second; }
      if (!hasContent(block)) block.remove(); // the line replaces an empty first part
    }
    // Caret: start of the split's second part, else a new paragraph after the line.
    let next = continued;
    if (!next) {
      next = document.createElement('p');
      next.appendChild(document.createElement('br'));
      hr.after(next);
    }
    const caret = document.createRange();
    const walker = document.createTreeWalker(next, NodeFilter.SHOW_TEXT);
    const firstText = walker.nextNode();
    if (firstText) caret.setStart(firstText, 0);
    else {
      let deepest: Node = next;
      while (deepest.firstChild && deepest.firstChild.nodeType === Node.ELEMENT_NODE && deepest.firstChild.nodeName !== 'BR') deepest = deepest.firstChild;
      caret.setStart(deepest, 0);
    }
    caret.collapse(true);
    sel.removeAllRanges();
    sel.addRange(caret);
    this.savedRange = caret.cloneRange();
    return true;
  }

  // ── Tables (1.5.0) ────────────────────────────────────────────────────

  private placeCaretInCell(cell: Element) {
    const r = document.createRange();
    r.selectNodeContents(cell);
    // Start of the cell's text (inside its first paragraph, if any).
    let first: Node = cell;
    while (first.firstChild && first.firstChild.nodeType === Node.ELEMENT_NODE && !/^(BR|IMG|TABLE)$/.test(first.firstChild.nodeName)) first = first.firstChild;
    r.setStart(first, 0);
    r.collapse(true);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(r);
    this.savedRange = r.cloneRange();
    this.handleSelectionChange();
  }

  /** The cell at the caret (after restoring the selection), or null. */
  private currentCell(): HTMLTableCellElement | null {
    const r = this.currentRange();
    return r ? cellOf(r.startContainer, this.container, r.startOffset) : null;
  }

  /**
   * Runs a table change at the caret's cell as one undo step. `fn` returns the cell to put
   * the caret in (or true to keep the selection), or false if nothing changed.
   */
  private tableChange(fn: (cell: HTMLTableCellElement, range: Range) => HTMLElement | boolean): boolean {
    if (this.container.contentEditable !== 'true') return false;
    this.restoreLastSelection();
    const range = this.currentRange();
    const cell = range ? cellOf(range.startContainer, this.container, range.startOffset) : null;
    if (!range || !cell) return false;
    this.history.record(this.snapshot());
    const result = fn(cell, range);
    this.history.dropIfUnchanged(this.container.innerHTML);
    if (result instanceof HTMLElement) this.placeCaretInCell(result);
    else this.handleSelectionChange();
    if (result) this.handleChange();
    return !!result;
  }

  /**
   * Inserts a table (default 3 × 3 with a header row and borders; at most 50 × 20) as its own
   * block at the caret, with the caret in the first cell. Not inside another table.
   */
  public insertTable(options: InsertTableOptions = {}): boolean {
    if (this.container.contentEditable !== 'true') return false;
    this.restoreLastSelection();
    const range = this.currentRange();
    if (!range || cellOf(range.startContainer, this.container, range.startOffset)) return false;
    this.history.record(this.snapshot());
    const table = createTable(options);
    if (!this.insertBlockAtCaret(table)) { this.history.dropIfUnchanged(this.container.innerHTML); return false; }
    this.normalizeMarkup('insertTable');
    this.history.dropIfUnchanged(this.container.innerHTML);
    const first = table.querySelector('td, th');
    if (first) this.placeCaretInCell(first);
    this.handleChange();
    return true;
  }

  public insertTableRow(where: 'above' | 'below' = 'below'): boolean {
    return this.tableChange((cell) => insertRow(cell, where));
  }

  public insertTableColumn(where: 'left' | 'right' = 'right'): boolean {
    return this.tableChange((cell) => insertColumn(cell, where));
  }

  /** Deletes the caret's row (or the selected rows). The last row deletes the table. */
  public deleteTableRow(): boolean {
    return this.tableChange((cell, range) => {
      const g = grid(tableOf(cell));
      const sel = selectedCells(g, range, this.container);
      const { r0, r1, c0 } = sel ?? { ...rectOf(g, cell) };
      if (!deleteRows(g, r0, r1)) return this.removeTable(tableOf(cell));
      const target = g.slots[Math.min(r0, g.slots.length - 1)]?.[c0];
      return target ?? true;
    });
  }

  /** Deletes the caret's column (or the selected columns). The last column deletes the table. */
  public deleteTableColumn(): boolean {
    return this.tableChange((cell, range) => {
      const g = grid(tableOf(cell));
      const sel = selectedCells(g, range, this.container);
      const { c0, c1, r0 } = sel ?? { ...rectOf(g, cell) };
      if (!deleteColumns(g, c0, c1)) return this.removeTable(tableOf(cell));
      return g.slots[r0]?.[Math.min(c0, g.cols - 1)] ?? true;
    });
  }

  public deleteTable(): boolean {
    return this.tableChange((cell) => this.removeTable(tableOf(cell)));
  }

  /** Removes a table; the caret goes to what follows it (a new paragraph if nothing). */
  private removeTable(table: HTMLTableElement): boolean {
    let next = table.nextElementSibling as HTMLElement | null;
    if (!next || /^(TABLE|HR)$/.test(next.nodeName)) {
      next = document.createElement('p');
      next.appendChild(document.createElement('br'));
      table.after(next);
    }
    table.remove();
    const r = document.createRange();
    r.selectNodeContents(next);
    r.collapse(true);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(r);
    this.savedRange = r.cloneRange();
    return true;
  }

  /** Merges the selected cells (a rectangle; not across the header row) into one. */
  public mergeTableCells(): boolean {
    return this.tableChange((cell, range) => {
      const g = grid(tableOf(cell));
      const sel = selectedCells(g, range, this.container);
      return (sel && mergeCells(g, sel)) || false;
    });
  }

  /** Splits a merged cell back into single cells. */
  public splitTableCell(): boolean {
    return this.tableChange((cell) => splitCell(grid(tableOf(cell)), cell) ? cell : false);
  }

  public toggleTableHeaderRow(): boolean {
    return this.tableChange((cell) => { const t = tableOf(cell); return toggleHeaderRow(t) ? (t.querySelector('td, th') as HTMLElement) : false; });
  }

  public toggleTableHeaderColumn(): boolean {
    return this.tableChange((cell) => { const t = tableOf(cell); return toggleHeaderColumn(t) ? (t.querySelector('td, th') as HTMLElement) : false; });
  }

  /** Adds a caption (the caret goes into it) or removes it. */
  public toggleTableCaption(): boolean {
    return this.tableChange((cell) => {
      const cap = toggleCaption(tableOf(cell));
      if (cap) { const r = document.createRange(); r.setStart(cap, 0); const sel = window.getSelection(); sel?.removeAllRanges(); sel?.addRange(r); this.savedRange = r.cloneRange(); return true; }
      return cell.isConnected ? cell : true;
    });
  }

  public setTableBorders(on: boolean): boolean {
    return this.tableChange((cell) => { setBorders(tableOf(cell), on); return true; });
  }

  /** Table width in % (10–100), or null for automatic. */
  public setTableWidth(width: number | null): boolean {
    if (width !== null && !(Number.isFinite(width) && width >= 10 && width <= 100)) return false;
    return this.tableChange((cell) => { setTableWidth(tableOf(cell), width); return true; });
  }

  /** Background of the selected cells (any CSS colour), or null to remove it. */
  public setTableCellBackground(color: string | null): boolean {
    const hex = color === null ? null : normalizeColor(color);
    if (color !== null && !hex) return false;
    return this.tableChange((cell, range) => {
      const sel = selectedCells(grid(tableOf(cell)), range, this.container);
      setCellBackground(sel?.cells ?? [cell], hex);
      return true;
    });
  }

  /** Horizontal and / or vertical alignment of the selected cells (null removes it). */
  public setTableCellAlignment(align?: 'left' | 'center' | 'right' | null, valign?: 'top' | 'middle' | 'bottom' | null): boolean {
    if (align !== undefined && align !== null && !['left', 'center', 'right'].includes(align)) return false;
    if (valign !== undefined && valign !== null && !['top', 'middle', 'bottom'].includes(valign)) return false;
    return this.tableChange((cell, range) => {
      const sel = selectedCells(grid(tableOf(cell)), range, this.container);
      setCellAlignment(sel?.cells ?? [cell], align, valign);
      return true;
    });
  }

  /**
   * Makes the caret's column wider (positive) or narrower (negative) by `delta` % of the
   * table width, taking it from / giving it to the next column (the previous one for the last
   * column). Keyboard alternative to dragging a column edge.
   */
  public resizeTableColumn(delta: number): boolean {
    if (!Number.isFinite(delta) || delta === 0) return false;
    return this.tableChange((cell) => {
      const table = tableOf(cell);
      const g = grid(table);
      const { c1 } = rectOf(g, cell);
      const widths = columnWidths(table);
      const other = c1 + 1 < widths.length ? c1 + 1 : c1 - 1;
      if (other < 0) return false;
      const d = Math.max(-(widths[c1] - 3), Math.min(widths[other] - 3, delta));
      if (!d) return false;
      widths[c1] += d;
      widths[other] -= d;
      setColumnWidths(table, widths);
      return true;
    });
  }

  /** Height of the caret's row in px (null: automatic). */
  public setTableRowHeight(px: number | null): boolean {
    if (px !== null && !(Number.isFinite(px) && px >= 16 && px <= 2000)) return false;
    return this.tableChange((cell) => { setRowHeight(cell.parentElement as HTMLTableRowElement, px); return true; });
  }

  // Mouse resizing: near a column's right edge or a row's bottom edge (5px), drag to resize.
  private tableResize: { kind: 'col' | 'row'; table: HTMLTableElement; index: number; start: number; widths: number[]; tr: HTMLTableRowElement | null; height: number } | null = null;

  private edgeAt(e: MouseEvent): { kind: 'col' | 'row'; cell: HTMLTableCellElement } | null {
    const cell = (e.target as Element).closest?.('td, th') as HTMLTableCellElement | null;
    if (!cell || !this.container.contains(cell)) return null;
    const r = cell.getBoundingClientRect();
    if (Math.abs(e.clientX - r.right) <= 5) return { kind: 'col', cell };
    if (Math.abs(e.clientY - r.bottom) <= 4) return { kind: 'row', cell };
    return null;
  }

  private handleTableMouseMove = (e: MouseEvent) => {
    if (this.tableResize) {
      const t = this.tableResize;
      if (t.kind === 'col') {
        const total = t.table.getBoundingClientRect().width || 1;
        const d = ((e.clientX - t.start) / total) * 100;
        const widths = [...t.widths];
        const other = t.index + 1 < widths.length ? t.index + 1 : -1;
        if (other < 0) {
          // The last column's edge changes the table width.
          const parent = t.table.parentElement!.getBoundingClientRect().width || 1;
          const now = (t.widths.reduce((a, b) => a + b, 0) / 100) * (total / parent) * 100;
          setTableWidth(t.table, Math.max(10, Math.min(100, now + ((e.clientX - t.start) / parent) * 100)));
        } else {
          const dd = Math.max(-(widths[t.index] - 3), Math.min(widths[other] - 3, d));
          widths[t.index] += dd;
          widths[other] -= dd;
          setColumnWidths(t.table, widths);
        }
      } else if (t.tr) {
        setRowHeight(t.tr, t.height + (e.clientY - t.start));
      }
      return;
    }
    const edge = this.container.contentEditable === 'true' ? this.edgeAt(e) : null;
    this.container.style.cursor = edge ? (edge.kind === 'col' ? 'col-resize' : 'row-resize') : '';
  };

  private handleTableMouseDown = (e: MouseEvent) => {
    if (e.button !== 0 || this.container.contentEditable !== 'true') return;
    const edge = this.edgeAt(e);
    if (!edge) return;
    e.preventDefault();
    const table = tableOf(edge.cell);
    const g = grid(table);
    const { c1 } = rectOf(g, edge.cell);
    const tr = edge.cell.parentElement as HTMLTableRowElement;
    this.history.record(this.snapshot());
    this.tableResize = {
      kind: edge.kind, table, index: c1, start: edge.kind === 'col' ? e.clientX : e.clientY,
      widths: columnWidths(table), tr, height: tr.getBoundingClientRect().height,
    };
    document.addEventListener('mousemove', this.handleTableMouseMove);
    document.addEventListener('mouseup', this.handleTableMouseUp, { once: true });
  };

  private handleTableMouseUp = (e: MouseEvent) => {
    // The release position is the final size (a browser may not send a last mousemove).
    if (this.tableResize && e) this.handleTableMouseMove(e);
    document.removeEventListener('mousemove', this.handleTableMouseMove);
    this.tableResize = null;
    this.history.dropIfUnchanged(this.container.innerHTML);
    this.handleChange();
    this.handleSelectionChange();
  };

  private currentTableState(): TableState | null {
    const r = this.currentRange();
    const cell = r ? cellOf(r.startContainer, this.container, r.startOffset) : null;
    return cell && r ? tableState(cell, r, this.container) : null;
  }

  // ── Images (1.5.0) ─────────────────────────────────────────────────────

  /** The image selected by clicking it (outlined in the editor only; never saved). */
  private selectedImage: HTMLImageElement | null = null;
  /** Corner handle that resizes the selected image. */
  private imageHandle: HTMLElement | null = null;
  private movingImage = false;
  /** A drag that started inside the editor (the browser moves our own content). */
  private internalDrag = false;

  /**
   * Adds image files at the caret: each is checked and re-encoded (imageSafety.ts), then
   * uploaded with onImageUpload or kept in the HTML if small enough. Refused files are
   * reported to onImageError. Resolves with the number of images added.
   */
  public async insertImageFiles(files: Iterable<Blob>): Promise<number> {
    // One insertion point for the whole batch: each image goes right after the previous one.
    // (After an insert the new image is selected; taking the selection again would make the
    // next image replace it.)
    let at: Range | null = (this.currentRange() ?? this.endRange()).cloneRange();
    let added = 0;
    for (const file of Array.from(files)) {
      const img = await this.addImageFile(file, '', at);
      if (img) {
        added++;
        at = document.createRange();
        at.setStartAfter(img);
        at.collapse(true);
      }
    }
    return added;
  }

  /** Adds one image file at the caret (see insertImageFiles). */
  public async insertImageFile(file: Blob, alt = ''): Promise<boolean> {
    return !!(await this.addImageFile(file, alt, null));
  }

  private async addImageFile(file: Blob, alt: string, at: Range | null): Promise<HTMLImageElement | null> {
    if (this.container.contentEditable !== 'true') return null;
    const range = at && this.container.contains(at.startContainer) ? at : (this.currentRange() ?? this.endRange()).cloneRange();
    try {
      const checked = await checkImage(file, this.imageLimits);
      const src = await this.imageSource(checked);
      if (this.container.contentEditable !== 'true' || !this.placeRange(range)) return null;
      const wide = checked.width > containingWidth(this.blockAt(range), this.container);
      return this.insertImageElement(src, alt, wide);
    } catch (err) {
      this.reportImageError(err);
      return null;
    }
  }

  /** Adds an image by URL (https://, a path on your site, or a raster data: URL) at the caret. */
  public insertImage(src: string, alt = ''): boolean {
    if (this.container.contentEditable !== 'true') return false;
    const url = (src || '').trim();
    if (!SAFE_IMAGE_SRC.test(url) || !this.imageSrcAllowed(url) || insecureOnSecurePage(url)) {
      this.reportImageError(new ImageError('url', 'This image address is not allowed.'));
      return false;
    }
    this.restoreLastSelection();
    return !!this.insertImageElement(url, alt, false);
  }

  /** Alt text of the selected image. Leaves the selection where it is (e.g. in an input). */
  public setImageAlt(alt: string): boolean {
    return this.imageChange((img) => {
      const v = (alt || '').replace(/\s+/g, ' ').trim().slice(0, 500);
      if ((img.getAttribute('alt') || '') === v) return false;
      img.setAttribute('alt', v);
      return true;
    }, false);
  }

  /** Puts the focus back on the selected image (e.g. after typing its alt text). */
  public focusSelectedImage(): boolean {
    if (!this.selectedImage?.isConnected) return false;
    this.selectImage(this.selectedImage);
    return true;
  }

  /** Width in % of the surrounding block (5–100), or null for the natural size. */
  public setImageWidth(percent: number | null): boolean {
    if (percent != null && !Number.isFinite(percent)) return false;
    return this.imageChange((img) => { setImageWidth(img, percent); return true; });
  }

  public setImageAlign(align: ImageAlign): boolean {
    if (!['inline', 'left', 'center', 'right'].includes(align)) return false;
    return this.imageChange((img) => { setImageAlign(img, align); return true; });
  }

  public deleteImage(): boolean {
    const img = this.selectedImage;
    if (!img?.isConnected || this.container.contentEditable !== 'true') return false;
    this.history.record(this.snapshot());
    const r = document.createRange();
    r.setStartBefore(img);
    r.collapse(true);
    this.clearImageSelection();
    img.remove();
    this.placeRange(r);
    this.history.dropIfUnchanged(this.container.innerHTML);
    this.handleSelectionChange();
    this.handleChange();
    return true;
  }

  /**
   * Changes the image options after creation (the React and Angular wrappers keep them in
   * step with their props). Omitted keys are left as they are.
   */
  public setImageOptions(o: Pick<EditorCoreOptions, 'onImageUpload' | 'maxEmbeddedImageSize' | 'imageLimits' | 'onImageError' | 'imageOrigins'>) {
    if ('imageOrigins' in o) this.imageOrigins = originSet(o.imageOrigins);
    if ('onImageUpload' in o) this.onImageUpload = o.onImageUpload;
    if ('onImageError' in o) this.onImageError = o.onImageError;
    if ('maxEmbeddedImageSize' in o) this.maxEmbeddedImageSize = normalizeEmbeddedImageSize(o.maxEmbeddedImageSize);
    if ('imageLimits' in o) this.imageLimits = normalizeImageLimits(o.imageLimits);
  }

  /** The text area's box on screen (panels stay inside its visible part). */
  public getContentRect(): DOMRect {
    return this.container.getBoundingClientRect();
  }

  /** Where the selected image is on screen (to place its options next to it), or null. */
  public getImageRect(): DOMRect | null {
    return this.selectedImage?.isConnected ? this.selectedImage.getBoundingClientRect() : null;
  }

  private async imageSource(checked: CheckedImage): Promise<string> {
    if (this.onImageUpload) {
      let url: unknown;
      try { url = await this.onImageUpload(checked.file); }
      catch { throw new ImageError('upload', 'The image could not be uploaded.'); }
      if (typeof url !== 'string' || !SAFE_IMAGE_SRC.test(url.trim()) || /^data:/i.test(url.trim()) || !this.imageSrcAllowed(url.trim())
        || insecureOnSecurePage(url.trim())) {
        throw new ImageError('url', 'The upload returned an image address that is not allowed.');
      }
      return url.trim();
    }
    if (checked.file.size > this.maxEmbeddedImageSize) {
      throw new ImageError('embed-size', this.maxEmbeddedImageSize
        ? `Images up to ${formatBytes(this.maxEmbeddedImageSize)} can be added.`
        : 'Image files can’t be added here.');
    }
    return readAsDataUrl(checked.file);
  }

  private reportImageError(err: unknown) {
    const e = err instanceof ImageError ? err : new ImageError('decode', 'The image could not be read.');
    if (this.onImageError) this.onImageError(e);
    else if (typeof console !== 'undefined') console.warn(`[advanced_text_editor] ${e.message}`);
  }

  /** Data: images in pasted / dropped HTML, checked and re-encoded (or removed). */
  private async checkHtmlImages(html: string): Promise<string> {
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    for (const img of Array.from(tpl.content.querySelectorAll('img'))) {
      const src = (img.getAttribute('src') || '').trim();
      if (!/^data:/i.test(src)) continue;
      try {
        const blob = dataUrlToBlob(src);
        if (!blob) throw new ImageError('type', 'Only PNG, JPEG, GIF and WebP images can be added.');
        img.setAttribute('src', await this.imageSource(await checkImage(blob, this.imageLimits)));
      } catch (err) {
        this.reportImageError(err);
        img.remove();
      }
    }
    return tpl.innerHTML;
  }

  private insertImageElement(src: string, alt: string, fitWidth: boolean): HTMLImageElement | null {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || !this.container.contains(sel.getRangeAt(0).startContainer)) return null;
    this.history.record(this.snapshot());
    if (!sel.getRangeAt(0).collapsed) execCommand('delete', false);
    const img = document.createElement('img');
    img.setAttribute('src', src);
    img.setAttribute('alt', (alt || '').trim().slice(0, 500));
    if (fitWidth) setImageWidth(img, 100);
    this.insertInline(sel.getRangeAt(0), img);
    this.history.dropIfUnchanged(this.container.innerHTML);
    this.selectImage(img);
    this.handleChange();
    return img.isConnected ? img : null; // a length limit can undo the insert
  }

  /** Puts an inline node at a range; between blocks it gets its own paragraph. */
  private insertInline(range: Range, node: Node) {
    if (range.startContainer === this.container) {
      const p = document.createElement('p');
      p.appendChild(node);
      this.container.insertBefore(p, this.container.childNodes[range.startOffset] || null);
    } else {
      range.insertNode(node);
    }
    // A placeholder <br> in a now non-empty block would add an empty line.
    const next = node.nextSibling;
    if (next?.nodeName === 'BR' && !next.nextSibling && node.parentElement !== this.container) next.remove();
  }

  private imageChange(fn: (img: HTMLImageElement) => boolean, reselect = true): boolean {
    const img = this.selectedImage;
    if (!img?.isConnected || this.container.contentEditable !== 'true') return false;
    this.history.record(this.snapshot());
    const changed = fn(img);
    this.history.dropIfUnchanged(this.container.innerHTML);
    if (reselect) this.selectImage(img);
    else { this.placeImageHandle(); this.handleSelectionChange(); }
    if (changed) this.handleChange();
    return changed;
  }

  private selectImage(img: HTMLImageElement) {
    this.clearLineSelection();
    if (this.selectedImage !== img) this.clearImageSelection();
    this.selectedImage = img;
    img.classList.add('ae-img-selected');
    if (document.activeElement !== this.container) this.container.focus({ preventScroll: true });
    const r = document.createRange();
    r.selectNode(img);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(r);
    this.savedRange = r.cloneRange();
    this.placeImageHandle();
    this.handleSelectionChange();
  }

  private clearImageSelection() {
    this.container.querySelectorAll('.ae-img-selected').forEach((el) => {
      el.classList.remove('ae-img-selected');
      if (!el.getAttribute('class')) el.removeAttribute('class');
    });
    const had = !!this.selectedImage;
    this.selectedImage = null;
    this.placeImageHandle(); // still shown while the pointer is on an image
    if (had) this.handleSelectionChange();
  }

  /** The image under the pointer (shows its delete button), when it isn't the selected one. */
  private hoverImage: HTMLImageElement | null = null;

  /**
   * The frame drawn over an image (fixed, outside the content, never saved): eight resize
   * handles when the image is selected, and a delete button when it's selected or hovered.
   * It is clipped to the visible text area, so it never shows over the toolbar or the page.
   */
  private placeImageHandle = () => {
    const img = this.selectedImage?.isConnected ? this.selectedImage : this.hoverImage?.isConnected ? this.hoverImage : null;
    if (!img || this.container.contentEditable !== 'true') {
      if (this.imageHandle) this.imageHandle.hidden = true;
      return;
    }
    const frame = this.imageHandle ?? this.createImageFrame();
    // Not decoded yet (e.g. just inserted): no size; place again once it has one.
    if (!img.complete) img.addEventListener('load', this.placeImageHandle, { once: true });
    const r = img.getBoundingClientRect();
    const c = this.container.getBoundingClientRect();
    const visible = r.bottom > c.top && r.top < c.bottom && r.right > c.left && r.left < c.right && r.width > 0;
    frame.hidden = !visible;
    if (!visible) return;
    frame.classList.toggle('ae-img-frame-selected', img === this.selectedImage);
    Object.assign(frame.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    // Clip to the text area's visible part (the image may be partly scrolled out).
    // Where the image isn't cut off, the clip reaches past its edges for the handles (and,
    // on the right, the delete button placed outside small images).
    const inset = (cut: number, room: number) => `${cut > 0 ? Math.round(cut) : -room}px`;
    frame.style.clipPath = `inset(${inset(c.top - r.top, 8)} ${inset(r.right - c.right, 36)} ${inset(r.bottom - c.bottom, 8)} ${inset(c.left - r.left, 8)})`;
    // The delete button sits at the visible top-right corner.
    const del = frame.querySelector<HTMLElement>('.ae-img-delete')!;
    del.style.top = `${Math.max(0, c.top - r.top) + 4}px`;
    // On a small image the button goes outside its top-right corner, so the image stays clickable.
    del.classList.toggle('ae-img-delete-outside', r.width < 80 || r.height < 60);
  };

  private createImageFrame(): HTMLElement {
    const frame = document.createElement('div');
    frame.className = 'ae-img-frame';
    frame.setAttribute('data-ae-no-tooltips', '');
    for (const dir of ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']) {
      const h = document.createElement('div');
      h.className = `ae-img-handle ae-img-handle-${dir}`;
      h.dataset.dir = dir;
      h.setAttribute('aria-hidden', 'true');
      h.addEventListener('mousedown', this.handleImageResizeStart);
      frame.appendChild(h);
    }
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'ae-img-delete';
    del.title = 'Delete image';
    del.setAttribute('aria-label', 'Delete image');
    del.tabIndex = -1; // keyboard: Delete key, or the image options bar
    del.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="${Icons.trash}" fill="currentColor"/></svg>`;
    del.addEventListener('mousedown', (e) => e.preventDefault());
    del.addEventListener('click', () => {
      const img = this.selectedImage ?? this.hoverImage;
      if (!img) return;
      this.hoverImage = null;
      if (img !== this.selectedImage) this.selectImage(img);
      this.deleteImage();
    });
    frame.appendChild(del);
    frame.addEventListener('mouseleave', (e) => this.imageHoverEnd(e.relatedTarget));
    (this.container.parentElement ?? document.body).appendChild(frame);
    this.imageHandle = frame;
    return frame;
  }

  private handleImageHover = (e: MouseEvent) => {
    const t = e.target as Element;
    const img = t.nodeName === 'IMG' && this.container.contentEditable === 'true' ? t as HTMLImageElement : null;
    if (img === this.hoverImage) return;
    if (!img && this.hoverImage && e.type === 'mouseover') return; // left via mouseout
    this.hoverImage = img;
    this.placeImageHandle();
  };

  private handleImageHoverOut = (e: MouseEvent) => {
    if ((e.target as Element).nodeName === 'IMG') this.imageHoverEnd(e.relatedTarget);
  };

  /** The pointer left the hovered image: keep the frame while it's on the frame itself. */
  private imageHoverEnd(to: EventTarget | null) {
    if (to instanceof Node && (this.imageHandle?.contains(to) || to === this.hoverImage)) return;
    if (!this.hoverImage) return;
    this.hoverImage = null;
    this.placeImageHandle();
  }

  /**
   * Resizing from any of the eight handles keeps the picture's proportions (only the width is
   * stored, in % of the surrounding block): the side handles follow the pointer
   * horizontally, the top and bottom ones vertically, the corners both.
   */
  private handleImageResizeStart = (e: MouseEvent) => {
    const img = this.selectedImage;
    if (!img || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const dir = (e.currentTarget as HTMLElement).dataset.dir || 'se';
    const startX = e.clientX;
    const startY = e.clientY;
    const box = img.getBoundingClientRect();
    const ratio = box.width / Math.max(1, box.height);
    const total = containingWidth(img, this.container);
    const sx = dir.includes('e') ? 1 : dir.includes('w') ? -1 : 0;
    const sy = dir.includes('s') ? 1 : dir.includes('n') ? -1 : 0;
    this.history.record(this.snapshot());
    this.container.classList.add('ae-img-resizing');
    const move = (ev: MouseEvent) => {
      const dx = sx * (ev.clientX - startX);
      const dy = sy * (ev.clientY - startY) * ratio;
      // Corners: whichever direction moved more.
      const d = sx && sy ? (Math.abs(dx) > Math.abs(dy) ? dx : dy) : sx ? dx : dy;
      setImageWidth(img, ((box.width + d) / total) * 100);
      this.placeImageHandle();
    };
    const up = (ev: MouseEvent) => {
      move(ev); // the release position is the final size
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      this.container.classList.remove('ae-img-resizing');
      this.history.dropIfUnchanged(this.container.innerHTML);
      this.selectImage(img);
      this.handleChange();
    };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  };

  /**
   * Clicking an image selects it. Dragging it moves it: the caret shows where it will go, and
   * it is put there on release (one undo step).
   */
  private handleImageMouseDown = (e: MouseEvent) => {
    const img = e.target as HTMLImageElement;
    if (img.nodeName !== 'IMG' || e.button !== 0 || !this.container.contains(img) || this.container.contentEditable !== 'true') return;
    e.preventDefault(); // no native drag (it would go around the sanitizer and the undo history)
    // An input outside the text (e.g. the alt text of the image selected before) commits its
    // value now, to that image, before the selection changes.
    const active = document.activeElement as HTMLElement | null;
    if (active && active !== this.container && !this.container.contains(active)) active.blur();
    this.selectImage(img);
    const startX = e.clientX;
    const startY = e.clientY;
    let target: Range | null = null;
    const move = (ev: MouseEvent) => {
      if (!this.movingImage && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 5) return;
      this.movingImage = true;
      this.container.classList.add('ae-img-moving');
      const r = rangeFromPoint(ev.clientX, ev.clientY);
      target = r && this.container.contains(r.startContainer) && !img.contains(r.startContainer) && r.startContainer !== img ? r : null;
      if (target) { const sel = window.getSelection(); sel?.removeAllRanges(); sel?.addRange(target); }
    };
    const up = () => {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      const moved = this.movingImage;
      this.movingImage = false;
      this.container.classList.remove('ae-img-moving');
      if (moved && target) {
        this.history.record(this.snapshot());
        const oldParent = img.parentElement;
        this.insertInline(target, img);
        // The paragraph it came from, if it held only the image.
        if (oldParent && oldParent !== this.container && oldParent.isConnected && !oldParent.childNodes.length) {
          oldParent.appendChild(document.createElement('br'));
        }
        this.history.dropIfUnchanged(this.container.innerHTML);
        this.handleChange();
      }
      if (moved) this.selectImage(img);
    };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  };

  private handleDragStart = () => { this.internalDrag = true; };
  private handleDragEnd = () => { this.internalDrag = false; };

  private handleDragOver = (e: DragEvent) => {
    if (this.internalDrag || this.container.contentEditable !== 'true' || !e.dataTransfer) return;
    // Show where it will go: the caret follows the pointer.
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    const r = rangeFromPoint(e.clientX, e.clientY);
    if (r && this.container.contains(r.startContainer)) { const sel = window.getSelection(); sel?.removeAllRanges(); sel?.addRange(r); }
  };

  /**
   * Drops from outside the editor: image files go through the image checks; HTML is cleaned
   * like a paste (the browser would insert it unchecked). Drags inside the editor are left to
   * the browser.
   */
  private handleDrop = (e: DragEvent) => {
    const dt = e.dataTransfer;
    if (this.internalDrag || !dt || this.container.contentEditable !== 'true') return;
    e.preventDefault();
    const r = rangeFromPoint(e.clientX, e.clientY);
    if (r && this.container.contains(r.startContainer)) this.placeRange(r);
    else if (!this.currentRange()) this.placeRange(this.endRange());
    if (dt.files && dt.files.length) { void this.insertImageFiles(Array.from(dt.files)); return; }
    const html = dt.getData('text/html');
    const text = dt.getData('text/plain');
    if (!html && !text) return;
    const range = this.currentRange()?.cloneRange() ?? null;
    void (html ? this.checkHtmlImages(html) : Promise.resolve('')).then((checked) => {
      if (!this.placeRange(range)) return;
      this.history.record(this.snapshot());
      if (checked) { const cleaned = this.removeForeignImages(sanitize(removeSourceDefaults(checked))); if (cleaned) this.insertHtmlExactly(cleaned); }
      else execCommand('insertText', false, text);
      this.history.dropIfUnchanged(this.container.innerHTML);
      this.handleChange();
    });
  };

  /** Puts the selection at a range still inside the editor (focusing it). */
  private placeRange(range: Range | null): boolean {
    if (!range || !this.container.contains(range.startContainer)) return false;
    if (document.activeElement !== this.container) this.container.focus({ preventScroll: true });
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    this.savedRange = range.cloneRange();
    return true;
  }

  /** A caret at the end of the content (in the last block). */
  private endRange(): Range {
    const r = document.createRange();
    const last = this.container.lastElementChild;
    if (last && !/^(TABLE|HR|UL|OL)$/.test(last.nodeName)) r.selectNodeContents(last);
    else r.selectNodeContents(this.container);
    r.collapse(false);
    return r;
  }

  private blockAt(range: Range): HTMLElement {
    const n = range.startContainer;
    return (n.nodeType === Node.ELEMENT_NODE ? n as HTMLElement : n.parentElement) ?? this.container;
  }

  // ── Horizontal line styles (1.4.0) ─────────────────────────────────────

  /** The line selected by clicking it (outlined in the editor only; never saved). */
  private selectedLine: HTMLElement | null = null;

  private handleLineMouseDown = (e: MouseEvent) => {
    const t = e.target as HTMLElement;
    if (t.nodeName !== 'HR' || !this.container.contains(t) || this.container.contentEditable !== 'true') return;
    e.preventDefault(); // no caret inside or around it
    this.selectLine(t);
  };

  private selectLine(hr: HTMLElement) {
    this.clearLineSelection();
    this.selectedLine = hr;
    hr.classList.add('ae-hr-selected');
    if (document.activeElement !== this.container) this.container.focus({ preventScroll: true });
    const r = document.createRange();
    r.selectNode(hr);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(r);
    this.savedRange = r.cloneRange();
    this.handleSelectionChange();
  }

  private clearLineSelection() {
    this.container.querySelectorAll('.ae-hr-selected').forEach((el) => {
      el.classList.remove('ae-hr-selected');
      if (!el.getAttribute('class')) el.removeAttribute('class');
    });
    this.selectedLine = null;
  }

  private rangeIsLine(r: Range, hr: HTMLElement) {
    return r.startContainer === hr.parentNode && r.endContainer === hr.parentNode
      && r.endOffset - r.startOffset === 1 && r.startContainer.childNodes[r.startOffset] === hr;
  }

  /** Delete / Backspace remove a selected line; Escape, arrows and typing leave it. */
  private handleKeyOnSelectedLine(e: KeyboardEvent, mod: boolean): boolean {
    const hr = this.selectedLine!;
    if (!hr.isConnected) { this.clearLineSelection(); return false; }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      this.deleteHorizontalRule();
      return true;
    }
    if (mod || e.altKey) return false;
    const before = e.key === 'ArrowUp' || e.key === 'ArrowLeft';
    if (e.key === 'Escape' || e.key === 'Enter' || e.key.startsWith('Arrow') || e.key.length === 1) {
      // Caret next to the line: before it for ↑ / ←, else at the start of what follows
      // (a new paragraph if nothing does); a typed character goes there.
      this.clearLineSelection();
      let target = before ? hr.previousElementSibling : hr.nextElementSibling;
      if (!target || target.nodeName === 'HR') {
        target = document.createElement('p');
        target.appendChild(document.createElement('br'));
        if (before) hr.before(target); else hr.after(target);
      }
      const r = document.createRange();
      r.selectNodeContents(target);
      r.collapse(!before);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(r);
      this.savedRange = r.cloneRange();
      this.handleSelectionChange();
      if (e.key.length !== 1) e.preventDefault(); // a character still types at the new caret
      return e.key.length !== 1;
    }
    return false;
  }

  /** The line options apply to: the selected line, or the line right next to the caret. */
  private targetLine(): HTMLElement | null {
    if (this.selectedLine?.isConnected) return this.selectedLine;
    const r = this.currentRange();
    if (!r || !r.collapsed) return null;
    if (r.startContainer === this.container) {
      const at = this.container.childNodes[r.startOffset] as HTMLElement | undefined;
      const prev = this.container.childNodes[r.startOffset - 1] as HTMLElement | undefined;
      return prev?.nodeName === 'HR' ? prev : at?.nodeName === 'HR' ? at : null;
    }
    // At every level up from the caret (paragraph, list item, table cell, quote…): a line
    // right before / after that element, with no text between it and the caret.
    const skipBlank = (n: Node | null, back: boolean): Node | null => {
      while (n && n.nodeType === Node.TEXT_NODE && !/\S/.test((n as Text).data)) n = back ? n.previousSibling : n.nextSibling;
      return n;
    };
    if (r.startContainer.nodeType === Node.ELEMENT_NODE) {
      // Caret between an element's children: the line may be right beside it.
      const kids = r.startContainer.childNodes;
      const before = skipBlank(kids[r.startOffset - 1] ?? null, true);
      const after = skipBlank(kids[r.startOffset] ?? null, false);
      if (before?.nodeName === 'HR') return before as HTMLElement;
      if (after?.nodeName === 'HR') return after as HTMLElement;
    }
    for (let node: Node | null = r.startContainer; node && node !== this.container; node = node.parentNode) {
      const head = document.createRange();
      head.setStartBefore(node);
      head.setEnd(r.startContainer, r.startOffset);
      const tail = document.createRange();
      tail.setStart(r.startContainer, r.startOffset);
      tail.setEndAfter(node);
      const prev = skipBlank(node.previousSibling, true);
      const next = skipBlank(node.nextSibling, false);
      if (!head.toString() && prev?.nodeName === 'HR') return prev as HTMLElement;
      if (!tail.toString() && next?.nodeName === 'HR') return next as HTMLElement;
      if (head.toString() && tail.toString()) return null; // text on both sides: not next to a line
    }
    return null;
  }

  private horizontalRuleState(): (HrOptions & { selected: boolean }) | null {
    const hr = this.targetLine();
    return hr ? { ...readHrOptions(hr), selected: hr === this.selectedLine } : null;
  }

  /**
   * Inserts a horizontal line (as the toolbar's button does: it ends the current block) with
   * optional style, thickness (1–4 px), colour and width (100 / 75 / 50 %). One undo step.
   * Returns false for invalid options or when the editor is disabled.
   */
  public insertHorizontalRule(options: HrOptions = {}): boolean {
    const opts = checkHrOptions(options);
    if (!opts || this.container.contentEditable !== 'true') return false;
    const before = new Set<Element>(Array.from(this.container.querySelectorAll('hr')));
    this.restoreLastSelection();
    this.history.record(this.snapshot());
    if (!this.insertHorizontalLine()) execCommand('insertHorizontalRule', false);
    const added = Array.from(this.container.querySelectorAll<HTMLElement>('hr')).find((h) => !before.has(h));
    if (added && Object.keys(opts).length) writeHrOptions(added, opts);
    this.normalizeMarkup('insertHorizontalRule');
    this.history.dropIfUnchanged(this.container.innerHTML);
    this.handleSelectionChange();
    this.handleChange();
    return !!added;
  }

  /**
   * Changes the selected line, or the line right next to the caret; options not given are
   * kept (color: null goes back to the default grey). One undo step. Returns false when
   * there is no such line, for invalid options, or when the editor is disabled.
   */
  public styleHorizontalRule(options: HrOptions): boolean {
    const opts = checkHrOptions(options);
    const hr = this.targetLine();
    if (!opts || !hr || this.container.contentEditable !== 'true') return false;
    const keep = this.selectedLine === hr;
    this.history.record(this.snapshot());
    writeHrOptions(hr, opts);
    this.history.dropIfUnchanged(this.container.innerHTML);
    if (keep) this.selectLine(hr); else this.handleSelectionChange();
    this.handleChange();
    return true;
  }

  /** Removes the selected line, or the line right next to the caret. One undo step. */
  public deleteHorizontalRule(): boolean {
    const hr = this.targetLine();
    if (!hr || this.container.contentEditable !== 'true') return false;
    this.history.record(this.snapshot());
    this.clearLineSelection();
    const parent = hr.parentNode!;
    const index = Array.prototype.indexOf.call(parent.childNodes, hr);
    const next = hr.nextElementSibling;
    const prev = hr.previousElementSibling;
    hr.remove();
    const r = document.createRange();
    // A line inside a block (table cell, list item): the caret stays where it was.
    if (parent !== this.container) r.setStart(parent, index);
    else if (next) { r.selectNodeContents(next); r.collapse(true); }
    else if (prev) { r.selectNodeContents(prev); r.collapse(false); }
    else { const p = document.createElement('p'); p.appendChild(document.createElement('br')); this.container.appendChild(p); r.setStart(p, 0); }
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(r);
    this.savedRange = r.cloneRange();
    this.history.dropIfUnchanged(this.container.innerHTML);
    this.handleSelectionChange();
    this.handleChange();
    return true;
  }

  /**
   * Where each table is on screen (the part visible in the text area), in document order, or
   * null for a table scrolled out of view. Empty while the editor isn't editable. For the
   * table gears.
   */
  public getTableRects(): (DOMRect | null)[] {
    if (this.container.contentEditable !== 'true') return [];
    const c = this.container.getBoundingClientRect();
    return Array.from(this.container.querySelectorAll('table')).map((t) => {
      const r = t.getBoundingClientRect();
      const top = Math.max(r.top, c.top);
      const bottom = Math.min(r.bottom, c.bottom);
      return bottom > top && r.width > 0 ? new DOMRect(r.left, top, r.width, bottom - top) : null;
    });
  }

  /** Puts the caret in the first cell of table `index` (document order), unless it's already in it. */
  public focusTable(index: number): boolean {
    const table = this.container.querySelectorAll('table')[index];
    if (!table || this.container.contentEditable !== 'true') return false;
    const range = this.currentRange();
    const current = range ? cellOf(range.startContainer, this.container, range.startOffset) : null;
    if (current && tableOf(current) === table) return true;
    const first = table.querySelector<HTMLElement>('td, th');
    if (!first) return false;
    if (document.activeElement !== this.container) this.container.focus({ preventScroll: true });
    this.placeCaretInCell(first);
    this.handleSelectionChange();
    return true;
  }

  /** Where the caret's table is on screen (to place the table options next to it), or null. */
  public getTableRect(): DOMRect | null {
    const range = this.currentRange() ?? this.savedRange;
    const cell = range ? cellOf(range.startContainer, this.container, range.startOffset) : null;
    if (!cell) return null;
    // Only the part inside the visible text area (it may scroll inside a fixed height).
    const t = tableOf(cell).getBoundingClientRect();
    const c = this.container.getBoundingClientRect();
    const top = Math.max(t.top, c.top);
    const bottom = Math.min(t.bottom, c.bottom);
    return bottom > top ? new DOMRect(t.left, top, t.width, bottom - top) : null;
  }

  /** Where the selected / caret-adjacent line is on screen (to place its options next to it). */
  public getHorizontalRuleRect(): DOMRect | null {
    return this.targetLine()?.getBoundingClientRect() ?? null;
  }

  /** Enter on the empty last line of a code block: leave it for a new paragraph below. */
  private exitCodeBlockOnEmptyLine(): boolean {
    const range = this.currentRange();
    if (!range || !range.collapsed) return false;
    const pre = this.findAncestorInEditor(['PRE']);
    if (!pre) return false;
    if (!(pre.textContent || '').trim() && !pre.querySelector('img')) {
      // An empty code block: Enter turns it into a paragraph.
      this.history.record(this.snapshot());
      const p = document.createElement('p');
      p.appendChild(document.createElement('br'));
      pre.replaceWith(p);
      this.placeCaret(p);
      this.history.dropIfUnchanged(this.container.innerHTML);
      this.handleSelectionChange();
      this.handleChange();
      return true;
    }
    const after = document.createRange();
    after.setStart(range.startContainer, range.startOffset);
    after.setEnd(pre, pre.childNodes.length);
    const rest = after.cloneContents();
    // After the caret: nothing, or only a placeholder (WebKit keeps a "\n" or a no-break
    // space after the last line break so the empty line shows).
    if (!/^[\n\u00a0]?$/.test(rest.textContent || '') || rest.querySelectorAll('br').length > 1) return false;
    const before = document.createRange();
    before.setStart(pre, 0);
    before.setEnd(range.startContainer, range.startOffset);
    const text = before.toString();
    const frag = before.cloneContents();
    const endsWithBreak = frag.lastChild?.nodeName === 'BR' || text.endsWith('\n');
    if (!endsWithBreak || !text.replace(/\n$/, '').length && !frag.querySelector('br')) return false;

    this.history.record(this.snapshot());
    // Remove the empty last line (the break before the caret and any placeholder after it).
    after.deleteContents();
    // The line break before the caret: one <br> (Chrome), or trailing "\n" text that WebKit
    // may spread over several text nodes.
    for (let n: ChildNode | null = pre.lastChild; n;) {
      const prev: ChildNode | null = n.previousSibling;
      if (n.nodeName === 'BR') { n.remove(); break; }
      if (n.nodeType !== Node.TEXT_NODE) break;
      const t = n as Text;
      t.data = t.data.replace(/[\n\u00a0]+$/, '');
      if (t.data) break;
      t.remove();
      n = prev;
    }
    if (!pre.textContent && !pre.querySelector('br')) pre.appendChild(document.createElement('br'));
    const p = document.createElement('p');
    p.appendChild(document.createElement('br'));
    pre.after(p);
    this.placeCaret(p);
    this.history.dropIfUnchanged(this.container.innerHTML);
    this.handleSelectionChange();
    this.handleChange();
    return true;
  }

  /** ↓ at the very end of a code block or quote that is the editor's last element: new paragraph below. */
  private addParagraphBelowLastBlock(): boolean {
    const range = this.currentRange();
    if (!range || !range.collapsed) return false;
    const last = this.container.lastElementChild;
    if (!last || !/^(PRE|BLOCKQUOTE)$/.test(last.nodeName) || !last.contains(range.startContainer)) return false;
    const after = document.createRange();
    after.setStart(range.startContainer, range.startOffset);
    after.setEnd(last, last.childNodes.length);
    if ((after.toString() || '').trim()) return false;
    this.history.record(this.snapshot());
    const p = document.createElement('p');
    p.appendChild(document.createElement('br'));
    last.after(p);
    this.placeCaret(p);
    this.history.dropIfUnchanged(this.container.innerHTML);
    this.handleSelectionChange();
    this.handleChange();
    return true;
  }

  private placeCaret(el: Node) {
    const sel = window.getSelection();
    const r = document.createRange();
    r.setStart(el, 0);
    r.collapse(true);
    sel?.removeAllRanges();
    sel?.addRange(r);
    this.savedRange = r.cloneRange();
  }

  /** Block format by the editor itself; the selection stays on the same text. */
  private formatBlocksKeepingSelection(r: Range, format: ReturnType<typeof parseBlockFormat> & string) {
    const bounds: [Node, number, Node, number] = [r.startContainer, r.startOffset, r.endContainer, r.endOffset];
    const map = new Map<Node, Node>();
    if (!formatBlocks(this.container, r, format, map)) return;
    const fix = (n: Node, o: number): [Node, number] => {
      let node = n;
      while (map.has(node)) node = map.get(node)!;
      if (!node.isConnected) return [this.container, 0];
      return [node, Math.min(o, node.nodeType === Node.TEXT_NODE ? (node as Text).length : node.childNodes.length)];
    };
    const [sn, so] = fix(bounds[0], bounds[1]);
    const [en, eo] = fix(bounds[2], bounds[3]);
    try {
      const sel = window.getSelection();
      const nr = document.createRange();
      nr.setStart(sn, so);
      nr.setEnd(en, eo);
      sel?.removeAllRanges();
      sel?.addRange(nr);
      this.savedRange = nr.cloneRange();
    } catch { /* best effort */ }
  }

  /**
   * A caret directly in the editor (between blocks, e.g. next to a horizontal line) is put
   * into a new empty paragraph at that spot; bare text there is wrapped in a paragraph.
   * Returns true if it changed anything.
   */
  private ensureCaretInBlock(): boolean {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return false;
    let r = sel.getRangeAt(0);
    // Firefox selects a horizontal line when it is clicked (Chrome puts the caret next to
    // it): treat that as a caret right after the line.
    if (!r.collapsed && !r.toString().trim()) {
      const hr = Array.from(this.container.children).find((el) => el.nodeName === 'HR' && r.intersectsNode(el));
      if (hr) {
        r = document.createRange();
        r.setStartAfter(hr);
        r.collapse(true);
      }
    }
    if (!r.collapsed) return false;
    const node = r.startContainer;
    const caret = document.createRange();
    if (node === this.container) {
      const p = document.createElement('p');
      p.appendChild(document.createElement('br'));
      this.container.insertBefore(p, this.container.childNodes[r.startOffset] || null);
      caret.setStart(p, 0);
    } else if (node.nodeType === Node.TEXT_NODE && node.parentNode === this.container) {
      const offset = r.startOffset;
      const p = document.createElement('p');
      node.parentNode.insertBefore(p, node);
      p.appendChild(node);
      caret.setStart(node, offset);
    } else {
      return false;
    }
    caret.collapse(true);
    sel.removeAllRanges();
    sel.addRange(caret);
    this.savedRange = caret.cloneRange();
    return true;
  }

  /** Copy / cut: the clipboard gets the editor's own clean HTML, not the page's computed look. */
  private handleCopy = (e: ClipboardEvent) => { this.copySelection(e, false); };
  private handleCut = (e: ClipboardEvent) => { this.copySelection(e, true); };

  private copySelection(e: ClipboardEvent, cut: boolean) {
    const range = this.currentRange();
    if (!range || range.collapsed || !e.clipboardData) return; // let the browser do it
    let content: Node = range.cloneContents();
    // A selection inside formatting (e.g. part of a red, bold word) keeps that formatting.
    for (let a: Node | null = range.commonAncestorContainer; a && a !== this.container; a = a.parentNode) {
      if (a.nodeType === Node.ELEMENT_NODE && INLINE_FORMAT.test(a.nodeName)) {
        const wrap = a.cloneNode(false);
        wrap.appendChild(content);
        content = wrap;
      }
    }
    const holder = document.createElement('div');
    holder.appendChild(content);
    const html = sanitize(holder.innerHTML);
    e.preventDefault();
    e.clipboardData.setData('text/html', `<meta name="${CLIPBOARD_MARKER}" content="1">${html}`);
    e.clipboardData.setData('text/plain', window.getSelection()?.toString() || range.toString());
    if (cut && this.container.contentEditable === 'true') {
      this.history.record(this.snapshot());
      execCommand('delete', false);
      this.normalizeMarkup('delete');
      this.history.dropIfUnchanged(this.container.innerHTML);
      this.handleSelectionChange();
      this.handleChange();
    }
  }

  /**
   * Repairs markup that some engines produce after commands (seen in WebKit/Safari):
   * - a list nested inside a <p> or heading ("<p><ol>…</ol></p>", invalid HTML) is moved out;
   * - styles copied from the editor's own CSS variables are removed (bare spans unwrapped);
   * - a trailing <br> after text in a list item is removed.
   * Node identities are kept, so the caret is put back exactly where it was.
   */
  private normalizeMarkup(command = '') {
    const sel = window.getSelection();
    const saved = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
    const bounds = saved && this.container.contains(saved.commonAncestorContainer)
      ? [saved.startContainer, saved.startOffset, saved.endContainer, saved.endOffset] as const
      : null;
    let changed = false;

    if (saved && bounds) {
      // Styles the browser adds to "preserve" a look when it restructures content. The toolbar
      // never creates them (it uses <sub>/<sup> and <font size>), so near the selection they are
      // artifacts: e.g. after removing subscript inside a list, Chrome leaves
      // <span style="vertical-align: sub; font-size: 12.5px"> and the text still looks subscripted.
      // Choosing a block format or a font size defines the size, so nested sizes are reset then
      // (as Google Docs does); elsewhere sizes the user pasted are kept.
      const resetSizes = command === 'formatBlock' || command === 'fontSize';
      const scope = resetSizes ? this.blocksInRange(saved) : [saved.commonAncestorContainer];
      const touched = (el: Element) => saved.intersectsNode(el) || scope.some((b) => b !== el && b.contains(el));
      this.container.querySelectorAll<HTMLElement>('span[style], font[size]').forEach((el) => {
        if (!touched(el)) return;
        if (el.closest('sub, sup') === null && el.style.verticalAlign) {
          el.style.removeProperty('vertical-align');
          changed = true;
        }
        if (resetSizes) {
          // Span sizes would override the chosen block / <font size> (Chrome merges nested
          // <font size> itself). A heading also drops <font size> so its own size applies.
          if (el.nodeName === 'SPAN' && el.style.fontSize) { el.style.removeProperty('font-size'); changed = true; }
          if (el.nodeName === 'FONT' && command === 'formatBlock') { el.removeAttribute('size'); changed = true; }
        }
        if (el.getAttribute('style') === '') el.removeAttribute('style');
        if ((el.nodeName === 'SPAN' || el.nodeName === 'FONT') && el.attributes.length === 0) {
          el.replaceWith(...Array.from(el.childNodes));
          changed = true;
        }
      });

      // Word / Google Docs numbering per level: 1. → a. → i. for newly indented numbered lists.
      if (command === 'indent') {
        const LEVELS = ['1', 'a', 'i'];
        this.container.querySelectorAll('ol:not([type])').forEach((ol) => {
          if (!saved.intersectsNode(ol)) return;
          let depth = 0;
          for (let p = ol.parentElement; p && p !== this.container; p = p.parentElement) {
            if (p.nodeName === 'OL') depth++;
          }
          if (depth > 0) { ol.setAttribute('type', LEVELS[depth % LEVELS.length]); changed = true; }
        });
      }
    }

    this.container.querySelectorAll('ol, ul').forEach((list) => {
      const parent = list.parentElement;
      if (!parent || parent === this.container || !/^(P|H[1-6])$/.test(parent.nodeName)) return;
      // Split the block around the list: [before] <list> [after]
      const after = parent.cloneNode(false) as HTMLElement;
      while (list.nextSibling) after.appendChild(list.nextSibling);
      parent.after(list);
      list.after(after);
      [parent, after].forEach((block) => {
        if (!(block.textContent || '').trim() && !block.querySelector('img, hr')) block.remove();
      });
      changed = true;
    });

    if (/^(insertOrderedList|insertUnorderedList|setListStyle|outdent)$/.test(command)) {
      if (this.wrapLooseLines()) changed = true;
    }
    let emptiedItem: HTMLElement | null = null;
    if (/^(insertOrderedList|insertUnorderedList|setListStyle|indent)$/.test(command)) {
      const moved = this.moveLinesOutOfLists();
      if (moved) { changed = true; emptiedItem = moved.emptied; }
    }

    if (stripEditorStyles(this.container)) changed = true;

    this.container.querySelectorAll('li > br:last-child').forEach((br) => {
      const li = br.parentElement!;
      if ((li.textContent || '').trim()) { br.remove(); changed = true; }
    });

    if (changed && bounds && sel) {
      const [sc, so, ec, eo] = bounds;
      if (this.container.contains(sc) && this.container.contains(ec)) {
        try {
          const r = document.createRange();
          r.setStart(sc, Math.min(so, sc.nodeType === Node.TEXT_NODE ? (sc as Text).length : sc.childNodes.length));
          r.setEnd(ec, Math.min(eo, ec.nodeType === Node.TEXT_NODE ? (ec as Text).length : ec.childNodes.length));
          sel.removeAllRanges();
          sel.addRange(r);
        } catch { /* caret restore is best-effort */ }
      }
    }
    // A list item left empty by moving a line out is where the new text goes.
    if (emptiedItem && sel && (!sel.rangeCount || !emptiedItem.contains(sel.getRangeAt(0).startContainer))) {
      const r = document.createRange();
      r.setStart(emptiedItem, 0);
      sel.removeAllRanges();
      sel.addRange(r);
    }
  }

  /**
   * A horizontal line never belongs in a list item (a list command with the caret or a
   * selection on the line can wrap it into one): it is moved out, above the outermost list.
   * An item left empty keeps a <br> so it stays visible and can hold the caret.
   */
  private moveLinesOutOfLists(): { emptied: HTMLElement | null } | null {
    const lines = Array.from(this.container.querySelectorAll('li hr'));
    let emptied: HTMLElement | null = null;
    for (const hr of lines) {
      let top: Element = hr.closest('ol, ul')!;
      for (let up = top.parentElement?.closest('ol, ul'); up && this.container.contains(up); up = up.parentElement?.closest('ol, ul')) top = up;
      const li = hr.closest('li')!;
      top.before(hr);
      if (!li.textContent && !li.querySelector('img, ol, ul')) {
        if (!li.querySelector('br')) li.appendChild(document.createElement('br'));
        emptied = li as HTMLElement;
      }
    }
    return lines.length ? { emptied } : null;
  }

  /**
   * Turning a list off (or outdenting its last level) leaves its lines as bare text directly
   * in the editor ("one<br>two"), not paragraphs; Chrome may also wrap them in a span that
   * only repeats the size they already have. Each such line becomes a <p>.
   */
  private wrapLooseLines(): boolean {
    const INLINE_TAGS = /^(#text|SPAN|FONT|B|STRONG|I|EM|U|S|STRIKE|DEL|INS|SUB|SUP|SMALL|MARK|CODE|A|IMG|BR)$/;
    const loose = Array.from(this.container.childNodes).some((n) =>
      INLINE_TAGS.test(n.nodeName) && n.nodeName !== 'BR' && (n.nodeType !== Node.TEXT_NODE || /\S/.test((n as Text).data)));
    if (!loose) return false;

    let line: HTMLParagraphElement | null = null;
    const created: HTMLParagraphElement[] = [];
    for (const node of Array.from(this.container.childNodes)) {
      if (!INLINE_TAGS.test(node.nodeName)) { line = null; continue; }
      if (node.nodeName === 'BR') {
        // The <br> ends the line; an empty line keeps it so it stays visible.
        if (line) node.remove(); else { line = document.createElement('p'); node.before(line); line.appendChild(node); created.push(line); }
        line = null;
        continue;
      }
      if (node.nodeType === Node.TEXT_NODE && !/\S/.test((node as Text).data) && !line) { node.remove(); continue; }
      if (!line) { line = document.createElement('p'); node.before(line); created.push(line); }
      line.appendChild(node);
    }
    // A size that only repeats the size the text inherits anyway adds nothing.
    for (const p of created) {
      p.querySelectorAll<HTMLElement>('[style]').forEach((el) => {
        if (el.style.length === 1 && el.style.fontSize && el.parentElement
            && getComputedStyle(el).fontSize === getComputedStyle(el.parentElement).fontSize) {
          el.removeAttribute('style');
        }
      });
    }
    return true;
  }

  /** Top-level blocks (children of the editor) that the range touches. */
  private blocksInRange(range: Range): Element[] {
    return Array.from(this.container.children).filter((b) => range.intersectsNode(b));
  }

  /** Nearest ancestor of the caret with one of the given tags, limited to this editor's content. */
  private findAncestorInEditor(tagNames: string[]): HTMLElement | null {
    const selection = window.getSelection();
    let node: Node | null = selection ? selection.anchorNode : null;
    if (!node || !this.container.contains(node)) return null;
    while (node && node !== this.container) {
      if (tagNames.includes(node.nodeName)) return node as HTMLElement;
      node = node.parentNode;
    }
    return null;
  }

  /**
   * Sets the font size in px (8–96; numbers or strings like "15" / "15px") of the selected
   * text, as <span style="font-size: 15px">. With only a caret, the size applies to the
   * next text typed there. Bold, italic, colours and links are kept; sizes inside the
   * selection are replaced. One undo step. Returns false for an invalid size, when the
   * editor is disabled or has no selection.
   */
  public setFontSize(size: number | string): boolean {
    const px = parseFontSize(size);
    if (px === null || this.container.contentEditable !== 'true') return false;
    this.restoreLastSelection();
    const range = this.currentRange();
    if (!range) return false;
    if (range.collapsed) {
      this.pendingFontSize = { px, node: range.startContainer, offset: range.startOffset };
      this.handleSelectionChange();
      return true;
    }
    this.history.record(this.snapshot());
    const after = applyFontSize(this.container, range, px);
    if (after) {
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(after);
    }
    this.history.dropIfUnchanged(this.container.innerHTML);
    this.handleSelectionChange();
    this.handleChange();
    return true;
  }

  /**
   * Sets the line height (unitless, 0.5–5) of the innermost paragraphs, headings, list items
   * or code blocks the selection touches; null (or "") removes it (Default). One undo step.
   * Returns false for an invalid value, when the editor is disabled or has no selection.
   */
  public setLineHeight(value: number | string | null): boolean {
    const v = value === null || value === '' ? null : parseLineHeight(value);
    if ((v === null && value !== null && value !== '') || this.container.contentEditable !== 'true') return false;
    this.restoreLastSelection();
    const range = this.currentRange();
    if (!range) return false;
    const blocks = blocksForLineHeight(this.container, range);
    if (!blocks.length) return false;
    this.history.record(this.snapshot());
    applyLineHeight(blocks, v);
    this.history.dropIfUnchanged(this.container.innerHTML);
    this.handleSelectionChange();
    this.handleChange();
    return true;
  }

  private currentLineHeight(): string | null {
    const range = this.currentRange();
    return range ? lineHeightOf(blocksForLineHeight(this.container, range)) : '';
  }

  /**
   * Sets the style of the list at the caret, or of every list the selection touches:
   * '1' | 'a' | 'A' | 'i' | 'I' (numbered, <ol type>) or 'disc' | 'circle' | 'square'
   * (bullets, style="list-style-type"). A list of the other kind is converted (only that
   * list: parent and nested lists keep theirs); with no list, one is created. One undo step.
   */
  public setListStyle(style: string): boolean {
    const ordered = NUMBER_STYLES.includes(style);
    if ((!ordered && !BULLET_STYLES.includes(style)) || this.container.contentEditable !== 'true') return false;
    this.restoreLastSelection();
    const range = this.currentRange();
    if (!range) return false;
    this.history.record(this.snapshot());

    let lists = this.listsInRange(range);
    if (!lists.length) {
      this.ensureCaretInBlock();
      execCommand(ordered ? 'insertOrderedList' : 'insertUnorderedList', false);
      this.normalizeMarkup(ordered ? 'insertOrderedList' : 'insertUnorderedList');
      const r = this.currentRange();
      lists = r ? this.listsInRange(r) : [];
    }
    const sel = window.getSelection();
    const keep = sel && sel.rangeCount ? sel.getRangeAt(0) : null;
    const bounds = keep ? [keep.startContainer, keep.startOffset, keep.endContainer, keep.endOffset] as const : null;
    for (let list of lists) {
      const want = ordered ? 'OL' : 'UL';
      if (list.nodeName !== want) {
        // Same element contents, other tag: nesting and children are untouched.
        const other = document.createElement(want.toLowerCase());
        Array.from(list.attributes).forEach((a) => { if (a.name !== 'type') other.setAttribute(a.name, a.value); });
        while (list.firstChild) other.appendChild(list.firstChild);
        list.replaceWith(other);
        list = other;
      }
      if (ordered) {
        list.setAttribute('type', style);
        list.style.removeProperty('list-style-type');
      } else {
        list.style.setProperty('list-style-type', style);
      }
      if (list.getAttribute('style') === '') list.removeAttribute('style');
    }
    if (bounds && sel) {
      try {
        const r = document.createRange();
        r.setStart(bounds[0], bounds[1]); r.setEnd(bounds[2], bounds[3]);
        sel.removeAllRanges(); sel.addRange(r);
      } catch { /* best effort */ }
    }
    this.normalizeMarkup('setListStyle'); // e.g. a list WebKit nested inside a <p>
    this.history.dropIfUnchanged(this.container.innerHTML);
    this.handleSelectionChange();
    this.handleChange();
    return true;
  }

  /** Nearest list of each list item the range touches (the caret's list when collapsed). */
  private listsInRange(range: Range): HTMLElement[] {
    const lists: HTMLElement[] = [];
    const add = (n: Node | null) => {
      for (let p: Node | null = n; p && p !== this.container; p = p.parentNode) {
        if (p.nodeName === 'OL' || p.nodeName === 'UL') { if (!lists.includes(p as HTMLElement)) lists.push(p as HTMLElement); return; }
      }
    };
    if (range.collapsed) add(range.startContainer);
    else {
      this.container.querySelectorAll('li').forEach((li) => {
        // Items whose own text (not only a nested list) is selected.
        const own = Array.from(li.childNodes).some((c) => c.nodeName !== 'OL' && c.nodeName !== 'UL' && range.intersectsNode(c) && (c.textContent || '').trim());
        if (own) add(li);
      });
      if (!lists.length) add(range.startContainer);
    }
    return lists;
  }

  /**
   * Sets the text colour or highlight of the selection (or, with only a caret, of the next
   * typed text). Any CSS colour; null removes it (see removeColor). One undo step. Returns
   * false for an invalid colour, when the editor is disabled or has no selection.
   */
  public setColor(kind: ColorKind, color: string | null): boolean {
    if (color === null || color === '') return this.removeColor(kind);
    const hex = normalizeColor(color);
    if (!hex || this.container.contentEditable !== 'true') return false;
    return this.execCmd(kind === 'text' ? 'foreColor' : 'hiliteColor', hex);
  }

  /**
   * Removes the text colour ('text') or highlight ('highlight') from the selected text.
   * Coloured text the selection only partly covers is split at its edges, so the rest keeps
   * its colour; bold, italic and links stay. One undo step. Needs a selection (with only a
   * caret there is nothing to remove from: returns false).
   */
  public removeColor(kind: ColorKind): boolean {
    if (this.container.contentEditable !== 'true') return false;
    this.restoreLastSelection();
    const range = this.currentRange();
    if (!range || range.collapsed) return false;
    this.history.record(this.snapshot());
    const after = removeColorInRange(this.container, range, kind);
    if (after) {
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(after);
    }
    this.normalizeMarkup('removeColor');
    this.history.dropIfUnchanged(this.container.innerHTML);
    this.handleSelectionChange();
    this.handleChange();
    return true;
  }

  /** The text's own colour at the caret / start of the selection, not the theme's. */
  private ownColor(kind: ColorKind): string | null {
    const range = this.currentRange();
    if (!range) return null;
    const first = range.collapsed ? range.startContainer : selectedTextNodes(this.container, range, false)[0] || range.startContainer;
    return ownColorAt(this.container, first, kind);
  }

  /** Inserts typed text in a span with the pending size. False if the caret has moved. */
  private typeWithPendingSize(text: string): boolean {
    const p = this.pendingFontSize!;
    this.pendingFontSize = null;
    const range = this.currentRange();
    if (!range || !range.collapsed || range.startContainer !== p.node || range.startOffset !== p.offset) return false;
    this.history.record(this.snapshot(), 'typing');
    const span = document.createElement('span');
    span.style.setProperty('font-size', formatFontSize(p.px) + 'px');
    const node = document.createTextNode(text);
    span.appendChild(node);
    range.insertNode(span);
    // An empty line's placeholder <br> is no longer needed once it has text.
    const br = span.nextSibling;
    if (br && br.nodeName === 'BR' && !br.nextSibling && span.parentElement !== this.container) br.remove();
    const sel = window.getSelection();
    const caret = document.createRange();
    caret.setStart(node, node.length);
    sel?.removeAllRanges();
    sel?.addRange(caret);
    if (/\s/.test(text)) this.history.close();
    this.handleChange();
    this.handleSelectionChange();
    return true;
  }

  /** Size shown in the toolbar: pending size at the caret, else the size of the text. */
  private currentFontSize(): string {
    const range = this.currentRange();
    if (!range) return '';
    const p = this.pendingFontSize;
    if (p && range.collapsed && range.startContainer === p.node && range.startOffset === p.offset) return formatFontSize(p.px);
    const px = fontSizeOf(this.container, range);
    return px === null ? '' : formatFontSize(px);
  }

  /**
   * Saves the user's current selection in this editor (or the last one, if a toolbar control
   * or pop-up has focus now), for a pop-up to put back later. Null if there is none.
   */
  public saveSelection(): SelectionHandle | null {
    const r = this.currentRange();
    return r ? { __editor: this, __start: r.startContainer, __startOffset: r.startOffset,
                 __end: r.endContainer, __endOffset: r.endOffset } : null;
  }

  /**
   * Focuses the editor and puts a saved selection back. Returns false (and changes nothing) if
   * the handle came from another editor or its text is no longer in this editor.
   */
  public restoreSelection(handle: SelectionHandle | null): boolean {
    if (!handle || handle.__editor !== this) return false;
    const { __start: s, __end: e } = handle;
    const inside = (n: Node) => n !== this.container && this.container.contains(n);
    if (!inside(s) || !inside(e)) return false;
    const len = (n: Node) => (n.nodeType === Node.TEXT_NODE ? (n as Text).length : n.childNodes.length);
    const r = document.createRange();
    try {
      r.setStart(s, Math.min(handle.__startOffset, len(s)));
      r.setEnd(e, Math.min(handle.__endOffset, len(e)));
    } catch { return false; }
    this.container.focus({ preventScroll: true });
    const sel = window.getSelection();
    if (!sel) return false;
    sel.removeAllRanges();
    sel.addRange(r);
    this.savedRange = r.cloneRange();
    return true;
  }

  /** Focus the editor, putting back the user's last selection inside it. */
  public focus() {
    this.restoreLastSelection();
  }

  /** Focuses the text with the caret at the end (e.g. when reopening from a preview). */
  public focusEnd() {
    this.container.focus({ preventScroll: true });
    const r = document.createRange();
    let last: Node = this.container;
    while (last.lastChild && last.lastChild.nodeName !== 'BR') last = last.lastChild;
    if (last.nodeType === Node.TEXT_NODE) r.setStart(last, (last as Text).length);
    else r.setStart(last, last.childNodes.length);
    r.collapse(true);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(r);
    this.savedRange = r.cloneRange();
    this.handleSelectionChange();
  }

  /** Enable or disable editing (used by Angular's setDisabledState). */
  public setEditable(editable: boolean) {
    this.container.contentEditable = editable ? 'true' : 'false';
    this.container.classList.toggle('editor-disabled', !editable);
    this.container.setAttribute('aria-disabled', String(!editable));
  }

  public close() {
      if (this.onClose) {
          this.handleChange(); // Ensure save before close
          this.onClose();
      }
  }

  /**
   * What a link dialog should start with: the selected text, or the link under the caret
   * (its text and address) so it can be edited.
   */
  public getLinkContext(): { text: string; href: string | null } {
    const range = this.currentRange();
    if (!range) return { text: '', href: null };
    const anchor = this.anchorAround(range);
    if (anchor && range.collapsed) return { text: anchor.textContent || '', href: anchor.getAttribute('href') };
    return { text: range.toString(), href: anchor ? anchor.getAttribute('href') : null };
  }

  /**
   * Inserts or edits a link at the user's selection (or last caret position in the editor).
   * - Selected text: it becomes the link. If `text` differs from it, the selection is replaced by `text`.
   * - Caret (or selection) inside an existing link: that link's address (and text, if given) is updated.
   * - Nothing selected: inserts `text` (or the address itself) as a new link.
   * Returns false, and changes nothing, if the URL is not a safe link
   * (see normalizeUrl: javascript:, data:, etc. are rejected).
   */
  public insertLink(url: string, text?: string): boolean {
    const href = EditorCore.normalizeUrl(url);
    if (!href) return false;

    this.restoreLastSelection();
    this.history.record(this.snapshot());
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return false;
    const range = selection.getRangeAt(0);
    const escape = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const anchorHtml = (label: string) =>
      `<a href="${escape(href)}" target="_blank" rel="noopener noreferrer">${escape(label)}</a>`;

    const existing = this.anchorAround(range);
    if (existing) {
      // Edit the link in place.
      existing.setAttribute('href', href);
      existing.setAttribute('target', '_blank');
      existing.setAttribute('rel', 'noopener noreferrer');
      if (text && text !== existing.textContent) existing.textContent = text;
    } else if (range.collapsed || (text && text !== range.toString())) {
      // insertHTML (not DOM insertion) keeps the change on the browser's undo stack.
      this.insertHtmlExactly(anchorHtml(text || href));
      this.fixSpacesAroundLinks(href);
    } else {
      // Keeps any formatting inside the selection (bold, colours) as part of the link.
      execCommand('createLink', false, href);
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const r = sel.getRangeAt(0);
        this.container.querySelectorAll('a').forEach((a) => {
          if (r.intersectsNode(a) && a.getAttribute('href') === href) {
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
          }
        });
      }
    }
    this.history.dropIfUnchanged(this.container.innerHTML);
    this.handleChange();
    return true;
  }

  /**
   * insertHTML makes Chrome turn the space next to the inserted link into &nbsp; to keep it
   * visible. Between two words a normal space is visible anyway, so put it back (cleaner HTML,
   * normal line wrapping).
   */
  private fixSpacesAroundLinks(href: string) {
    // Live editor: fix the link just inserted (found by address: engines leave the caret in
    // different places). Saved HTML is fixed for every link in sanitize() as well.
    this.container.querySelectorAll('a').forEach((link) => {
      if (link.getAttribute('href') !== href) return;
      const holder = link.parentNode;
      if (holder) fixSpacesNextToLinks(holder as ParentNode);
    });
    stripEditorStyles(this.container); // e.g. WebKit adds style="background-color:;" to the new link
  }

  /** Selection inside the editor, or the last one saved before a toolbar control took focus. */
  private currentRange(): Range | null {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && this.container.contains(sel.getRangeAt(0).commonAncestorContainer)) {
      // Firefox selects table cells as one range per cell: treat them as one range.
      if (sel.rangeCount > 1) {
        const last = sel.getRangeAt(sel.rangeCount - 1);
        if (this.container.contains(last.commonAncestorContainer)) {
          const r = document.createRange();
          r.setStart(sel.getRangeAt(0).startContainer, sel.getRangeAt(0).startOffset);
          r.setEnd(last.endContainer, last.endOffset);
          return r;
        }
      }
      return sel.getRangeAt(0);
    }
    return this.savedRange && this.container.contains(this.savedRange.commonAncestorContainer) ? this.savedRange : null;
  }

  /** The <a> that contains the whole range, if any. */
  private anchorAround(range: Range): HTMLAnchorElement | null {
    let node: Node | null = range.commonAncestorContainer;
    while (node && node !== this.container) {
      if (node.nodeName === 'A') return node as HTMLAnchorElement;
      node = node.parentNode;
    }
    return null;
  }

  /** Change the placeholder after creation (also the accessible name, unless ariaLabel was given). */
  public setPlaceholder(placeholder: string) {
    if (placeholder) this.container.setAttribute('data-placeholder', placeholder);
    else this.container.removeAttribute('data-placeholder');
    if (!this.explicitAriaLabel) this.container.setAttribute('aria-label', placeholder || 'Rich text editor');
  }

  /** Change the accessible name after creation. Pass '' to fall back to the placeholder. */
  public setAriaLabel(label: string) {
    this.explicitAriaLabel = !!label;
    this.container.setAttribute('aria-label', label || this.container.getAttribute('data-placeholder') || 'Rich text editor');
  }

  /** Changes maxLength / maxWords after creation (null or 0 removes a limit). */
  public setLimits(limits: { maxLength?: number | null; maxWords?: number | null }) {
    if ('maxLength' in limits) this.maxLength = validLimit(limits.maxLength);
    if ('maxWords' in limits) this.maxWords = validLimit(limits.maxWords);
    this.acceptLimits();
  }

  /** The limits the current content goes over (e.g. content set by the app), if any. */
  public getLimitErrors(): { maxLength?: { max: number; actual: number }; maxWords?: { max: number; actual: number } } {
    const c = this.getWordCount();
    const out: ReturnType<EditorCore['getLimitErrors']> = {};
    if (this.maxLength !== null && c.characters > this.maxLength) out.maxLength = { max: this.maxLength, actual: c.characters };
    if (this.maxWords !== null && c.words > this.maxWords) out.maxWords = { max: this.maxWords, actual: c.words };
    return out;
  }

  /** Remembers the current content as within the limits (or the best we have). */
  private acceptLimits() {
    this.accepted = this.snapshot();
    this.acceptedCount = this.getWordCount();
  }

  /**
   * After an edit: if it went over a limit (and added to what was there), puts the last good
   * content and caret back and returns false.
   */
  private keepLimits(): boolean {
    if (this.maxLength === null && this.maxWords === null) return true;
    if (this.composing) return true; // checked when the composition ends
    if (this.restoringHistory) { this.acceptLimits(); return true; }
    const now = this.getWordCount();
    const before = this.acceptedCount;
    const over = this.maxLength !== null && now.characters > this.maxLength && now.characters > before.characters
      ? { limit: 'maxLength' as const, max: this.maxLength, attempted: now.characters }
      : this.maxWords !== null && now.words > this.maxWords && now.words > before.words
        ? { limit: 'maxWords' as const, max: this.maxWords, attempted: now.words }
        : null;
    if (!over || !this.accepted) {
      this.acceptLimits();
      return true;
    }
    applySnapshot(this.container, this.accepted);
    this.clearLineSelection();
    this.clearImageSelection();
    // The undo step recorded for the refused edit would now be a no-op.
    this.history.dropIfUnchanged(this.container.innerHTML);
    this.updateEmptyState();
    this.onLimitReached?.(over);
    return false;
  }

  public getWordCount(): { words: number; characters: number } {
    const text = this.container.innerText || '';
    const trimmed = text.trim();
    return {
      words: trimmed ? trimmed.split(/\s+/).length : 0,
      characters: trimmed.length,
    };
  }

  /** Sanitized HTML. Returns "" when the editor has no content (e.g. only "<br>" left). */
  public getHTML(): string {
    if (this.isEmpty()) return '';
    return sanitize(this.container.innerHTML);
  }

  public setHTML(html: string) {
    this.container.innerHTML = sanitize(html || '');
    this.updateEmptyState();
    this.lastValue = this.getHTML(); // programmatic values are not reported as user changes
    this.history.clear();           // a new document starts a new history
    this.acceptLimits();
  }

  public checkSelectionState(): EditorState {
    // Read from the content itself (not queryCommand*, which differs between browsers).
    const stateRange = this.currentRange();
    const getAlignment = (): EditorState['alignment'] => (stateRange ? alignmentOf(this.container, stateRange) : 'left');
    const getHeading = (): string | null => (stateRange ? blockFormatOf(this.container, stateRange.startContainer) : null);

    return {
      bold: safeState('bold'),
      italic: safeState('italic'),
      underline: this.hasRealUnderline(),
      strikethrough: safeState('strikethrough'),
      subscript: safeState('subscript'),
      superscript: safeState('superscript'),
      list: safeState('insertOrderedList')
        ? 'ordered'
        : safeState('insertUnorderedList')
        ? 'unordered'
        : null,
      alignment: getAlignment(),
      heading: getHeading(),
      listType: this.currentListType(),
      bulletStyle: this.currentBulletStyle(),
      fontName: safeValue('fontName').split(',')[0].trim().replace(/^["']|["']$/g, '').toLowerCase(),
      fontSize: this.currentFontSize(),
      lineHeight: this.currentLineHeight(),
      foreColor: toHex(safeValue('foreColor')) || '#000000',
      backColor: toHex(safeValue('backColor')),
      textColor: this.ownColor('text'),
      highlightColor: this.ownColor('highlight'),
      horizontalRule: this.horizontalRuleState(),
      table: this.currentTableState(),
      image: this.selectedImage?.isConnected ? readImageState(this.selectedImage) : null,
      canUndo: this.history.canUndo,
      canRedo: this.history.canRedo,
    };
  }

  /**
   * Underline that the user applied (<u>, <ins> or an inline text-decoration), not the
   * underline links get from CSS: Chrome reports any link as "underlined".
   */
  private hasRealUnderline(): boolean {
    const sel = window.getSelection();
    let node: Node | null = sel ? sel.anchorNode : null;
    if (!node || !this.container.contains(node)) return false;
    while (node && node !== this.container) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;
        if (el.nodeName === 'U' || el.nodeName === 'INS') return true;
        if (el.nodeName !== 'A' && /underline/.test(el.style.textDecoration || el.style.textDecorationLine || '')) return true;
      }
      node = node.parentNode;
    }
    return false;
  }

  /** Bullet style of the nearest list at the caret, if it is a bullet list (as displayed). */
  private currentBulletStyle(): string | null {
    const list = this.findAncestorInEditor(['OL', 'UL']);
    if (!list || list.nodeName !== 'UL') return null;
    const style = list.style.listStyleType || getComputedStyle(list).listStyleType;
    return BULLET_STYLES.includes(style) ? style : 'disc';
  }

  /** Numbering style of the nearest list at the caret, if it is a numbered list. */
  private currentListType(): string | null {
    const list = this.findAncestorInEditor(['OL', 'UL']);
    if (!list || list.nodeName !== 'OL') return null;
    return list.getAttribute('type') || '1';
  }

  public destroy() {
    this.container.removeEventListener('beforeinput', this.boundBeforeInput);
    this.container.removeEventListener('compositionstart', this.handleCompositionStart);
    this.container.removeEventListener('compositionend', this.handleCompositionEnd);
    this.container.removeEventListener('input', this.boundInput);
    this.container.removeEventListener('mousedown', this.boundPointerClose);
    this.container.removeEventListener('paste', this.boundPaste);
    this.container.removeEventListener('mousedown', this.handleLineMouseDown);
    this.container.removeEventListener('mousedown', this.handleTableMouseDown);
    this.container.removeEventListener('mousemove', this.handleTableMouseMove);
    document.removeEventListener('mousemove', this.handleTableMouseMove);
    this.container.removeEventListener('mousedown', this.handleImageMouseDown);
    this.container.removeEventListener('mouseover', this.handleImageHover);
    this.container.removeEventListener('mouseout', this.handleImageHoverOut);
    this.container.removeEventListener('dragstart', this.handleDragStart);
    this.container.removeEventListener('dragend', this.handleDragEnd);
    this.container.removeEventListener('dragover', this.handleDragOver);
    this.container.removeEventListener('drop', this.handleDrop);
    window.removeEventListener('scroll', this.placeImageHandle, true);
    this.container.removeEventListener('scroll', this.placeImageHandle);
    window.removeEventListener('scroll', this.hidePasteOptionsOnScroll, true);
    window.removeEventListener('resize', this.placeImageHandle);
    this.clearImageSelection();
    this.imageHandle?.remove();
    this.pasteBar?.remove();
    this.container.removeEventListener('copy', this.handleCopy);
    this.container.removeEventListener('cut', this.handleCut);
    this.history.clear();
    this.container.removeEventListener('keyup', this.boundHandleSelectionChange);
    this.container.removeEventListener('mouseup', this.boundHandleSelectionChange);
    this.container.removeEventListener('click', this.boundHandleSelectionChange);
    this.container.removeEventListener('keydown', this.boundHandleKeyDown);
    this.container.removeEventListener('blur', this.boundHandleBlur);
    this.focusScope.removeEventListener('focusout', this.boundFocusOut);
    this.focusScope.removeEventListener('pointerdown', this.boundPointerDown);
    document.removeEventListener('pointerup', this.boundPointerUp, true);
    document.removeEventListener('pointercancel', this.boundPointerUp, true);
    document.removeEventListener('selectionchange', this.boundTrackSelection);
    this.savedRange = null;
    this.container.contentEditable = 'false';
    this.container.classList.remove('editor-content', 'ae-empty');
  }
}
