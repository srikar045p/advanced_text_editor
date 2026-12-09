import * as React from 'react';
import { useEffect, useRef, useState, useCallback } from 'react';
import { EditorCore, DEFAULT_EDITOR_STATE } from '../core/EditorCore.js';
import type { EditorState, LimitInfo, PasteMode } from '../core/EditorCore.js';
import { trapTab } from '../core/dialogFocus.js';
import { Icons } from '../core/icons.js';
import { SizeField } from '../core/sizeField.js';
import { DEFAULT_FONT_SIZES } from '../core/fontSize.js';
import { DEFAULT_LINE_HEIGHTS } from '../core/lineHeight.js';
import { applyHeightLimits, ResizeHandle } from '../core/height.js';
import { StyleMenu, NUMBER_STYLE_ITEMS, BULLET_STYLE_ITEMS } from '../core/styleMenu.js';
import { Tooltips } from '../core/tooltips.js';
import { ColorPanel } from '../core/colorPanel.js';
import { HrPanel } from '../core/hrPanel.js';
import { TablePanel, runTableCommand } from '../core/tablePanel.js';
import { TableCellBar } from '../core/tableCellBar.js';
import { ImagePanel } from '../core/imagePanel.js';
import { FullscreenToggle } from '../core/fullscreen.js';
import type { ImageError, ImageLimits } from '../core/imageSafety.js';
import { DEFAULT_COLORS, DEFAULT_HIGHLIGHT_COLORS } from '../core/colors.js';
import type { PaletteColor } from '../core/colors.js';
import type { CssLength } from '../core/height.js';
// Styles ship separately: import '@srikarp/advanced_text_editor/styles' in the app.

const Icon = ({ path }: { path: string }) => (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
        <path d={path} />
    </svg>
);

export interface AdvancedEditorProps {
  initialValue: string;
  onChange: (html: string) => void;
  onClose?: () => void;
  className?: string;
  placeholder?: string;
  showWordCount?: boolean;
  /** Accessible name of the text area. Defaults to the placeholder. */
  ariaLabel?: string;
  /** Sizes (px, 8–96) in the font size list. Any size in that range can also be typed. */
  fontSizes?: readonly number[];
  /** Line heights in the list (unitless, 0.5–5); "Default" is always first. */
  lineHeights?: readonly number[];
  /** Minimum height of the text area: px number or CSS length ("10rem"). Default 200px. */
  minHeight?: CssLength;
  /** Maximum height of the text area; past it the text scrolls (toolbar stays). Default: none. */
  maxHeight?: CssLength;
  /** Shows a handle (mouse and keyboard) to change the text area's height within the limits. */
  resizable?: boolean;
  /**
   * Styled toolbar tooltips with keyboard shortcuts (default). false keeps the browser's
   * plain title boxes.
   */
  tooltips?: boolean;
  /** Text colours in the colour panel ({ value, name }). Default: 10 × 6 palette. */
  colors?: readonly PaletteColor[];
  /** Highlight colours in the panel. Default: 10 × 4 light palette. */
  highlightColors?: readonly PaletteColor[];
  /** Swatches per row in the colour panels. Default: 10. */
  colorColumns?: number;
  /** How many recently used colours the panels keep (per editor, in memory). 0 hides them. Default: 8. */
  recentColors?: number;
  /**
   * Closing shows a read-only preview of the content in the same place (no toolbar);
   * clicking it (not a link) or its Edit button opens the editor again. Default: false.
   */
  previewOnClose?: boolean;
  /** Shows the preview's Edit button (otherwise visible only on keyboard focus). Default: true. */
  showReopenButton?: boolean;
  /** Controls whether the editor is open (with previewOnClose). Omit to let the editor manage it. */
  open?: boolean;
  /** Called when the user asks to open the editor from its preview. */
  onOpen?: () => void;
  /**
   * Uploads an image the user added (already checked and re-encoded) and resolves with its
   * URL (https://… or /path on your site; http://… only on an http: page). Your server must still check the file. Without
   * it, images up to maxEmbeddedImageSize are kept in the HTML as data: URLs.
   */
  onImageUpload?: (file: File) => Promise<string>;
  /** Without onImageUpload: largest image kept in the HTML, in bytes. Default 1 MB; 0 refuses image files. */
  maxEmbeddedImageSize?: number;
  /** Image file limits: maxFileSize (10 MB), maxPixels (40 million), maxWidth (2000 px). */
  imageLimits?: Partial<ImageLimits>;
  /** An image was refused or its upload failed (the editor also shows the message). */
  onImageError?: (error: ImageError) => void;
  /**
   * Sites images may come from besides your own (/paths) and embedded images, e.g.
   * ['https://cdn.example.com']. Others are removed from pasted content and refused.
   * Default: any http(s) address.
   */
  imageOrigins?: string[];
  /** Most characters. Edits that would go over it are undone; the counter shows "n / max". */
  maxLength?: number;
  /** Most words. Same rules as maxLength. */
  maxWords?: number;
  /** An edit was undone because of maxLength / maxWords. */
  onLimitReached?: (info: LimitInfo) => void;
  /**
   * Pasted formatting: 'clean' (default; without the source page's colours, background,
   * font and size), 'keep' (all allowed styles) or 'plain' (text only).
   * Ctrl/⌘+Shift+V always pastes plain text.
   */
  pasteMode?: PasteMode;
  /** After pasting formatted text, offer "Keep formatting / Clean / Plain text". Default true. */
  showPasteOptions?: boolean;
  /** Shows a toolbar button that makes the editor fill the window (Escape leaves). Default false. */
  fullscreenButton?: boolean;
  /** Called when the editor enters or leaves fullscreen. */
  onFullscreenChange?: (fullscreen: boolean) => void;
}

/** Counter colour: near (90%) or at/over a limit. */
const limitClass = (n: number, max?: number) => (!max ? undefined : n > max ? 'ae-limit-over' : n >= max * 0.9 ? 'ae-limit-near' : undefined);

const escapeHtml = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/** Select value while the selected blocks have different line heights. */
const MIXED = '__mixed';
/** The configured line heights, plus the current one if it isn't among them (e.g. pasted). */
const lineHeightOptions = (list: readonly number[], current: string | null): string[] => {
  const values = list.map(String);
  return current && !values.includes(current) ? [...values, current] : values;
};

/** Font dropdown values (lower-case, matched against EditorState.fontName). */
const FONT_OPTIONS = ['sans-serif', 'serif', 'monospace', 'arial', 'georgia', 'courier new'];

export const AdvancedEditor: React.FC<AdvancedEditorProps> = ({
  initialValue,
  onChange,
  onClose,
  className,
  placeholder = 'Start typing...',
  showWordCount = true,
  ariaLabel,
  fontSizes = DEFAULT_FONT_SIZES,
  lineHeights = DEFAULT_LINE_HEIGHTS,
  minHeight,
  maxHeight,
  resizable = false,
  tooltips = true,
  colors = DEFAULT_COLORS,
  highlightColors = DEFAULT_HIGHLIGHT_COLORS,
  colorColumns = 10,
  recentColors = 8,
  previewOnClose = false,
  showReopenButton = true,
  open,
  onOpen,
  onImageUpload,
  maxEmbeddedImageSize,
  imageLimits,
  onImageError,
  imageOrigins,
  maxLength,
  maxWords,
  onLimitReached,
  pasteMode = 'clean',
  showPasteOptions = true,
  fullscreenButton = false,
  onFullscreenChange,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  /** Element focused when the link dialog opened; focus returns there on cancel. */
  const dialogOpenerRef = useRef<Element | null>(null);
  const editorRef = useRef<EditorCore | null>(null);
  const sizeHostRef = useRef<HTMLSpanElement>(null);
  const sizeFieldRef = useRef<SizeField | null>(null);
  const resizeHostRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const textColorHostRef = useRef<HTMLSpanElement>(null);
  const highlightHostRef = useRef<HTMLSpanElement>(null);
  const textPanelRef = useRef<ColorPanel | null>(null);
  const highlightPanelRef = useRef<ColorPanel | null>(null);
  const hrHostRef = useRef<HTMLSpanElement>(null);
  const hrPanelRef = useRef<HrPanel | null>(null);
  const tableHostRef = useRef<HTMLSpanElement>(null);
  const tablePanelRef = useRef<TablePanel | null>(null);
  const tableCellHostRef = useRef<HTMLSpanElement>(null);
  const tableCellBarRef = useRef<TableCellBar | null>(null);
  const imageHostRef = useRef<HTMLSpanElement>(null);
  const imagePanelRef = useRef<ImagePanel | null>(null);
  const imageErrorRef = useRef(onImageError);
  imageErrorRef.current = onImageError;
  const limitRef = useRef(onLimitReached);
  limitRef.current = onLimitReached;
  const [limitMessage, setLimitMessage] = useState('');
  const fullscreenHostRef = useRef<HTMLSpanElement>(null);
  const fullscreenChangeRef = useRef(onFullscreenChange);
  const fullscreenRef = useRef<FullscreenToggle | null>(null);
  fullscreenChangeRef.current = onFullscreenChange;
  const bulletMenuHostRef = useRef<HTMLSpanElement>(null);
  const numberMenuHostRef = useRef<HTMLSpanElement>(null);
  const bulletMenuRef = useRef<StyleMenu | null>(null);
  const numberMenuRef = useRef<StyleMenu | null>(null);
  const [state, setState] = useState<EditorState>(DEFAULT_EDITOR_STATE);
  const [wordCount, setWordCount] = useState({ words: 0, characters: 0 });
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  // Open / closed (preview). Controlled when `open` is given.
  const [internalOpen, setInternalOpen] = useState(true);
  // The preview only exists with previewOnClose: turning it off always shows the editor.
  const isOpen = !previewOnClose || (open ?? internalOpen);
  const previewRef = useRef({ previewOnClose, open });
  previewRef.current = { previewOnClose, open };
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;
  const focusOnOpenRef = useRef(false);
  // Turning previewOnClose off ends any preview; turning it on again starts open.
  useEffect(() => { if (!previewOnClose) setInternalOpen(true); }, [previewOnClose]);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkText, setLinkText] = useState('');
  const [linkError, setLinkError] = useState('');

  // Refs for stable callbacks
  const onChangeRef = useRef(onChange);
  const onCloseRef = useRef(onClose);
  // Last HTML this editor emitted through onChange. When the parent feeds that
  // same value back in as initialValue (the common "controlled" pattern), we must
  // NOT rewrite the DOM — doing so resets the caret on every keystroke.
  const lastEmittedRef = useRef<string | null>(null);

  useEffect(() => {
      onChangeRef.current = onChange;
      onCloseRef.current = onClose;
  }, [onChange, onClose]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (initialValue === lastEmittedRef.current) return;
    if (initialValue === editor.getHTML()) return;
    // Genuine external change (e.g. loading another record): replace content.
    editor.setHTML(initialValue);
    lastEmittedRef.current = editor.getHTML();
    updateWordCount();
  }, [initialValue]);

  useEffect(() => {
    if (containerRef.current) {
      editorRef.current = new EditorCore(containerRef.current, {
        initialValue,
        placeholder,
        ariaLabel,
        focusScope: wrapperRef.current ?? undefined,
        onChange: (html) => {
          lastEmittedRef.current = html;
          onChangeRef.current?.(html);
          updateWordCount();
        },
        onStateChange: (newState) => setState(newState),
        maxLength,
        maxWords,
        pasteMode,
        showPasteOptions,
        onLimitReached: (info) => {
          setLimitMessage(info.limit === 'maxLength' ? `Character limit reached (${info.max}).` : `Word limit reached (${info.max}).`);
          limitRef.current?.(info);
        },
        onImageError: (err) => { imagePanelRef.current?.showMessage(err.message); imageErrorRef.current?.(err); },
        onClose: () => {
          fullscreenRef.current?.set(false); // closing leaves fullscreen
          const { previewOnClose: preview, open: controlled } = previewRef.current;
          if (preview && controlled === undefined) setInternalOpen(false);
          if (preview) setLinkDialogOpen(false);
          onCloseRef.current?.();
        },
      });
      updateWordCount();
    }
    if (sizeHostRef.current) {
      sizeFieldRef.current = new SizeField(sizeHostRef.current, {
        sizes: fontSizes,
        onApply: (px) => {
          const ok = !!editorRef.current?.setFontSize(px);
          if (ok) updateWordCount();
          return ok;
        },
        onCancel: () => editorRef.current?.focus(),
      });
    }
    const setListStyle = (v: string) => { editorRef.current?.setListStyle(v); updateWordCount(); };
    if (bulletMenuHostRef.current) {
      bulletMenuRef.current = new StyleMenu(bulletMenuHostRef.current, { label: 'Bullet list styles', items: BULLET_STYLE_ITEMS, onSelect: setListStyle });
    }
    if (numberMenuHostRef.current) {
      numberMenuRef.current = new StyleMenu(numberMenuHostRef.current, { label: 'Numbered list styles', items: NUMBER_STYLE_ITEMS, onSelect: setListStyle });
    }
    const applyColor = (kind: 'text' | 'highlight') => (c: string | null) => {
      const ok = !!editorRef.current?.setColor(kind, c);
      if (ok) updateWordCount();
      return ok;
    };
    if (textColorHostRef.current) {
      textPanelRef.current = new ColorPanel(textColorHostRef.current, {
        kind: 'text', colors, columns: colorColumns, recentCount: recentColors, icon: Icons.textColor, onApply: applyColor('text'),
      });
    }
    if (highlightHostRef.current) {
      highlightPanelRef.current = new ColorPanel(highlightHostRef.current, {
        kind: 'highlight', colors: highlightColors, columns: colorColumns, recentCount: recentColors, icon: Icons.highlight, onApply: applyColor('highlight'),
      });
    }
    if (hrHostRef.current) {
      const done = (ok: boolean) => { if (ok) updateWordCount(); return ok; };
      hrPanelRef.current = new HrPanel(hrHostRef.current, {
        onInsert: (o) => done(!!editorRef.current?.insertHorizontalRule(o)),
        onStyle: (o) => done(!!editorRef.current?.styleHorizontalRule(o)),
        onDelete: () => done(!!editorRef.current?.deleteHorizontalRule()),
        lineRect: () => editorRef.current?.getHorizontalRuleRect() ?? null,
      });
    }
    if (tableHostRef.current) {
      const done = (ok: boolean) => { if (ok) updateWordCount(); return ok; };
      const ed = () => editorRef.current;
      tablePanelRef.current = new TablePanel(tableHostRef.current, {
        icon: Icons.table,
        onInsert: (o) => done(!!ed()?.insertTable(o)),
        onCommand: (c) => done(!!ed() && runTableCommand(ed()!, c)),
        onWidth: (w) => done(!!ed()?.setTableWidth(w)),
        tableRects: () => ed()?.getTableRects() ?? [],
        focusTable: (i) => !!ed()?.focusTable(i),
        content: containerRef.current ?? undefined,
      });
    }
    if (tableCellHostRef.current) {
      const done = (ok: boolean) => { if (ok) updateWordCount(); return ok; };
      const ed = () => editorRef.current;
      tableCellBarRef.current = new TableCellBar(tableCellHostRef.current, {
        onCommand: (c) => done(!!ed() && runTableCommand(ed()!, c)),
        onBackground: (c) => done(!!ed()?.setTableCellBackground(c)),
        onVerticalAlign: (v) => done(!!ed()?.setTableCellAlignment(undefined, v)),
      });
    }
    if (imageHostRef.current) {
      const ed = () => editorRef.current;
      const done = (ok: boolean) => { if (ok) updateWordCount(); return ok; };
      imagePanelRef.current = new ImagePanel(imageHostRef.current, {
        icon: Icons.image,
        onFiles: async (files) => { const n = (await ed()?.insertImageFiles(files)) ?? 0; if (n) updateWordCount(); },
        onUrl: (src, alt) => done(!!ed()?.insertImage(src, alt)),
        onAlt: (alt) => done(!!ed()?.setImageAlt(alt)),
        onWidth: (w) => done(!!ed()?.setImageWidth(w)),
        onAlign: (a) => done(!!ed()?.setImageAlign(a)),
        onDelete: () => done(!!ed()?.deleteImage()),
        onReturn: () => { ed()?.focusSelectedImage(); },
        imageRect: () => ed()?.getImageRect() ?? null,
        viewRect: () => ed()?.getContentRect() ?? null,
        content: containerRef.current ?? undefined,
      });
    }
    return () => {
      imagePanelRef.current?.destroy();
      tablePanelRef.current?.destroy();
      tableCellBarRef.current?.destroy();
      hrPanelRef.current?.destroy();
      textPanelRef.current?.destroy();
      highlightPanelRef.current?.destroy();
      bulletMenuRef.current?.destroy();
      numberMenuRef.current?.destroy();
      sizeFieldRef.current?.destroy();
      sizeFieldRef.current = null;
      editorRef.current?.destroy();
    };
  }, []); // Run once on mount

  useEffect(() => { sizeFieldRef.current?.setValue(state.fontSize); }, [state.fontSize]);
  useEffect(() => { bulletMenuRef.current?.setValue(state.bulletStyle); }, [state.bulletStyle]);
  useEffect(() => { textPanelRef.current?.setValue(state.textColor, state.foreColor); }, [state.textColor, state.foreColor]);
  useEffect(() => { highlightPanelRef.current?.setValue(state.highlightColor); }, [state.highlightColor]);
  const hrKey = JSON.stringify(state.horizontalRule);
  useEffect(() => { hrPanelRef.current?.setTarget(state.horizontalRule); }, [hrKey]);
  const tableKey = JSON.stringify(state.table);
  useEffect(() => { tablePanelRef.current?.setTarget(state.table); tableCellBarRef.current?.setTarget(state.table); }, [tableKey]);
  const imageKey = JSON.stringify(state.image);
  useEffect(() => { imagePanelRef.current?.setTarget(state.image); }, [imageKey]);
  useEffect(() => {
    editorRef.current?.setLimits({ maxLength: maxLength ?? null, maxWords: maxWords ?? null });
    updateWordCount();
  }, [maxLength, maxWords]);
  useEffect(() => { editorRef.current?.setPasteMode(pasteMode, showPasteOptions); }, [pasteMode, showPasteOptions]);
  useEffect(() => {
    if (!fullscreenButton || !fullscreenHostRef.current || !wrapperRef.current) return;
    const toggle = new FullscreenToggle(fullscreenHostRef.current, wrapperRef.current, { onChange: (on) => fullscreenChangeRef.current?.(on) });
    fullscreenRef.current = toggle;
    return () => { toggle.destroy(); fullscreenRef.current = null; };
  }, [fullscreenButton]);
  // The "limit reached" message goes away after the next change.
  useEffect(() => { setLimitMessage(''); }, [wordCount.characters]);
  // Image options follow the props (the editor itself is created once).
  const imageLimitsKey = JSON.stringify([imageLimits ?? null, imageOrigins ?? null]);
  useEffect(() => {
    editorRef.current?.setImageOptions({ onImageUpload, maxEmbeddedImageSize, imageLimits, imageOrigins });
  }, [onImageUpload, maxEmbeddedImageSize, imageLimitsKey]);
  // Compared by value, so inline arrays don't rebuild the panels on every render.
  const colorsKey = JSON.stringify([colors, highlightColors, colorColumns]);
  useEffect(() => {
    textPanelRef.current?.setColors(colors, colorColumns);
    highlightPanelRef.current?.setColors(highlightColors, colorColumns);
  }, [colorsKey]);
  useEffect(() => {
    textPanelRef.current?.setRecentCount(recentColors);
    highlightPanelRef.current?.setRecentCount(recentColors);
  }, [recentColors]);
  useEffect(() => { numberMenuRef.current?.setValue(state.listType); }, [state.listType]);
  useEffect(() => {
    if (containerRef.current) applyHeightLimits(containerRef.current, minHeight, maxHeight);
  }, [minHeight, maxHeight]);
  useEffect(() => {
    if (!tooltips || !toolbarRef.current || !wrapperRef.current) return;
    const tips = new Tooltips(toolbarRef.current, wrapperRef.current);
    return () => tips.destroy();
  }, [tooltips]);
  useEffect(() => {
    if (!resizable || !resizeHostRef.current || !containerRef.current) return;
    const handle = new ResizeHandle(resizeHostRef.current, containerRef.current);
    return () => handle.destroy();
  }, [resizable]);
  // Compared by value: an inline array literal must not rebuild the list on every render.
  const fontSizesKey = fontSizes.join(',');
  useEffect(() => { sizeFieldRef.current?.setSizes(fontSizes); }, [fontSizesKey]);

  /** From the preview: open the editor again (or ask the app to, when it controls `open`). */
  const reopen = () => {
    focusOnOpenRef.current = true;
    if (open === undefined) setInternalOpen(true);
    onOpenRef.current?.();
  };
  useEffect(() => {
    if (isOpen && focusOnOpenRef.current) {
      focusOnOpenRef.current = false;
      editorRef.current?.focusEnd();
    }
  }, [isOpen]);

  // placeholder / ariaLabel can change after mount.
  useEffect(() => { editorRef.current?.setPlaceholder(placeholder); }, [placeholder]);
  useEffect(() => { if (ariaLabel !== undefined) editorRef.current?.setAriaLabel(ariaLabel); }, [ariaLabel]);

  const updateWordCount = useCallback(() => {
    if (editorRef.current) {
      setWordCount(editorRef.current.getWordCount());
    }
  }, []);

  const exec = (cmd: string, val?: string) => {
    editorRef.current?.execCmd(cmd, val);
    updateWordCount();
  };

  // Mouse: keep focus (and the selection) in the editor; the action runs on click,
  // which also fires for Enter/Space, so the toolbar works from the keyboard.
  const keepEditorFocus = (e: React.MouseEvent) => e.preventDefault();

  const openLinkDialog = () => {
    dialogOpenerRef.current = document.activeElement;
    // Start from the selected text, or the link under the caret (to edit it).
    const ctx = editorRef.current?.getLinkContext() ?? { text: '', href: null };
    setLinkUrl(ctx.href || '');
    setLinkText(ctx.text);
    setLinkError('');
    setLinkDialogOpen(true);
  };

  const insertLink = () => {
    if (!linkUrl.trim()) {
      setLinkDialogOpen(false);
      return;
    }
    if (editorRef.current && !editorRef.current.insertLink(linkUrl, linkText || undefined)) {
      setLinkError('Enter a web address (https://…), or a mailto: or tel: link.');
      return;
    }
    updateWordCount();
    setLinkDialogOpen(false);
  };

  /** Close without inserting and give focus back to where it was (toolbar button or text). */
  const cancelLinkDialog = () => {
    setLinkDialogOpen(false);
    const opener = dialogOpenerRef.current as HTMLElement | null;
    if (opener && opener !== containerRef.current && wrapperRef.current?.contains(opener)) {
      opener.focus();
    } else {
      editorRef.current?.focus();
    }
  };

  const onDialogKeyDown = (e: React.KeyboardEvent) => {
    // preventDefault so Enter never submits a surrounding <form>
    if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') { e.preventDefault(); insertLink(); }
    if (e.key === 'Escape') { e.preventDefault(); cancelLinkDialog(); }
    if (dialogRef.current) trapTab(e.nativeEvent, dialogRef.current);
  };

  return (
    <div ref={wrapperRef} className={`editor-wrapper ${isOpen ? '' : 'ae-closed '}${className || ''}`}>
      <div className="editor-toolbar" role="toolbar" aria-label="Formatting" ref={toolbarRef}>

        {/* ── Undo / Redo ── */}
        <div className="ae-btn-group">
          <button type="button" onMouseDown={keepEditorFocus} onClick={() => exec('undo')} disabled={!state.canUndo} title="Undo (Ctrl+Z)">
            <Icon path={Icons.undo} />
          </button>
          <button type="button" onMouseDown={keepEditorFocus} onClick={() => exec('redo')} disabled={!state.canRedo} title="Redo (Ctrl+Y)">
            <Icon path={Icons.redo} />
          </button>
        </div>

        <div className="ae-separator" />

        {/* ── Heading / Block format ── */}
        <select
          value={state.heading || 'p'}
          onChange={(e) => exec('formatBlock', e.target.value)}
          title="Block format"
        >
          <option value="p">Paragraph</option>
          <option value="h1">Heading 1</option>
          <option value="h2">Heading 2</option>
          <option value="h3">Heading 3</option>
          <option value="h4">Heading 4</option>
          <option value="pre">Code Block</option>
          <option value="blockquote">Blockquote</option>
        </select>

        <div className="ae-separator" />

        {/* ── Text formatting ── */}
        <div className="ae-btn-group">
          <button type="button" className={state.bold ? 'active' : ''} aria-pressed={state.bold} onMouseDown={keepEditorFocus} onClick={() => exec('bold')} title="Bold (Ctrl+B)">
            <Icon path={Icons.bold} />
          </button>
          <button type="button" className={state.italic ? 'active' : ''} aria-pressed={state.italic} onMouseDown={keepEditorFocus} onClick={() => exec('italic')} title="Italic (Ctrl+I)">
            <Icon path={Icons.italic} />
          </button>
          <button type="button" className={state.underline ? 'active' : ''} aria-pressed={state.underline} onMouseDown={keepEditorFocus} onClick={() => exec('underline')} title="Underline (Ctrl+U)">
            <Icon path={Icons.underline} />
          </button>
          <button type="button" className={state.strikethrough ? 'active' : ''} aria-pressed={state.strikethrough} onMouseDown={keepEditorFocus} onClick={() => exec('strikethrough')} title="Strikethrough">
            <Icon path={Icons.strikethrough} />
          </button>
        </div>

        <div className="ae-separator" />

        {/* ── Subscript / Superscript ── */}
        <div className="ae-btn-group">
          <button type="button" className={state.subscript ? 'active' : ''} aria-pressed={state.subscript} onMouseDown={keepEditorFocus} onClick={() => exec('subscript')} title="Subscript">
            <Icon path={Icons.subscript} />
          </button>
          <button type="button" className={state.superscript ? 'active' : ''} aria-pressed={state.superscript} onMouseDown={keepEditorFocus} onClick={() => exec('superscript')} title="Superscript">
            <Icon path={Icons.superscript} />
          </button>
        </div>

        <div className="ae-separator" />

        {/* ── Colors ── */}
        <div className="ae-btn-group">
          <span ref={textColorHostRef} className="ae-color-host" />
          <span ref={highlightHostRef} className="ae-color-host" />
        </div>

        <div className="ae-separator" />

        {/* ── Font ── */}
        <select value={FONT_OPTIONS.includes(state.fontName) ? state.fontName : ''}
                onChange={(e) => exec('fontName', e.target.value)} title="Font Family">
          <option value="" disabled>Font</option>
          <option value="sans-serif">Sans Serif</option>
          <option value="serif">Serif</option>
          <option value="monospace">Monospace</option>
          <option value="arial">Arial</option>
          <option value="georgia">Georgia</option>
          <option value="courier new">Courier New</option>
        </select>
        <span ref={sizeHostRef} className="ae-size-host" />
        <select className="ae-line-height" aria-label="Line height" title="Line height"
                value={state.lineHeight === null ? MIXED : state.lineHeight}
                onChange={(e) => { editorRef.current?.setLineHeight(e.target.value); }}>
          <option value={MIXED} disabled hidden>Line height</option>
          <option value="">Default</option>
          {lineHeightOptions(lineHeights, state.lineHeight).map((v) => <option key={v} value={v}>{v}</option>)}
        </select>

        <div className="ae-separator" />

        {/* ── Alignment ── */}
        <div className="ae-btn-group">
          <button type="button" className={state.alignment === 'left' ? 'active' : ''} aria-pressed={state.alignment === 'left'} onMouseDown={keepEditorFocus} onClick={() => exec('justifyLeft')} title="Align Left">
            <Icon path={Icons.alignLeft} />
          </button>
          <button type="button" className={state.alignment === 'center' ? 'active' : ''} aria-pressed={state.alignment === 'center'} onMouseDown={keepEditorFocus} onClick={() => exec('justifyCenter')} title="Align Center">
            <Icon path={Icons.alignCenter} />
          </button>
          <button type="button" className={state.alignment === 'right' ? 'active' : ''} aria-pressed={state.alignment === 'right'} onMouseDown={keepEditorFocus} onClick={() => exec('justifyRight')} title="Align Right">
            <Icon path={Icons.alignRight} />
          </button>
          <button type="button" className={state.alignment === 'justify' ? 'active' : ''} aria-pressed={state.alignment === 'justify'} onMouseDown={keepEditorFocus} onClick={() => exec('justifyFull')} title="Justify">
            <Icon path={Icons.alignJustify} />
          </button>
        </div>

        <div className="ae-separator" />

        {/* ── Indent ── */}
        <div className="ae-btn-group">
          <button type="button" onMouseDown={keepEditorFocus} onClick={() => exec('outdent')} title="Decrease Indent">
            <Icon path={Icons.outdent} />
          </button>
          <button type="button" onMouseDown={keepEditorFocus} onClick={() => exec('indent')} title="Increase Indent">
            <Icon path={Icons.indent} />
          </button>
        </div>

        <div className="ae-separator" />

        {/* ── Lists: main part toggles, ▾ picks the style ── */}
        <div className="ae-btn-group">
          <span className="ae-split">
            <button type="button" className={state.list === 'unordered' ? 'active' : ''} aria-pressed={state.list === 'unordered'} onMouseDown={keepEditorFocus} onClick={() => exec('insertUnorderedList')} title="Bullet List">
              <Icon path={Icons.unorderedList} />
            </button>
            <span ref={bulletMenuHostRef} className="ae-split-host" />
          </span>
          <span className="ae-split">
            <button type="button" className={state.list === 'ordered' ? 'active' : ''} aria-pressed={state.list === 'ordered'} onMouseDown={keepEditorFocus} onClick={() => exec('insertOrderedList')} title="Numbered List">
              <Icon path={Icons.orderedList} />
            </button>
            <span ref={numberMenuHostRef} className="ae-split-host" />
          </span>
        </div>

        <div className="ae-separator" />

        {/* ── Insert ── */}
        <div className="ae-btn-group">
          <button type="button" onMouseDown={keepEditorFocus} onClick={openLinkDialog} title="Insert Link">
            <Icon path={Icons.link} />
          </button>
          <button type="button" onMouseDown={keepEditorFocus} onClick={() => exec('unlink')} title="Remove Link">
            <Icon path={Icons.unlink} />
          </button>
          <span className="ae-split">
            <button type="button" onMouseDown={keepEditorFocus} onClick={() => exec('insertHorizontalRule')} title="Horizontal Rule">
              <Icon path={Icons.horizontalRule} />
            </button>
            <span ref={hrHostRef} className="ae-split-host" />
          </span>
          <span ref={imageHostRef} className="ae-image-host" />
          <span ref={tableHostRef} className="ae-table-host" />
        </div>

        {/* ── Table cells (only while the caret is in a table) ── */}
        <span ref={tableCellHostRef} className="ae-table-cell-host" />

        <div className="ae-separator" />

        {/* ── Misc ── */}
        <div className="ae-btn-group">
          <button type="button" onMouseDown={keepEditorFocus} onClick={() => exec('removeFormat')} title="Remove Formatting">
            <Icon path={Icons.removeFormat} />
          </button>
          {fullscreenButton && <span ref={fullscreenHostRef} className="ae-fullscreen-host" />}
          {(onClose || previewOnClose) && (
            <button type="button" onMouseDown={keepEditorFocus} onClick={() => editorRef.current?.close()} title="Close Editor">
              <Icon path={Icons.close} />
            </button>
          )}
        </div>

      </div>

      {/* ── Content area ── */}
      <div ref={containerRef} />
      <div ref={resizeHostRef} className="ae-resize-host" />

      {/* ── Status bar ── */}
      {!isOpen && (() => {
        const html = editorRef.current?.getHTML() ?? '';
        return (
          <>
            {/* Not a button: it holds links. Links open; any other click edits. */}
            <div
              className="ae-preview"
              role="region"
              aria-label="Preview"
              onClick={(e) => { if (!(e.target as Element).closest('a')) reopen(); }}
              dangerouslySetInnerHTML={{ __html: html || `<p class="ae-preview-placeholder">${escapeHtml(placeholder)}</p>` }}
            />
            <button type="button" className={`ae-reopen${showReopenButton ? '' : ' ae-visually-hidden-focusable'}`} onClick={reopen}>Edit</button>
          </>
        );
      })()}

      {(showWordCount || !!maxLength || !!maxWords) && (
        <div className="ae-status-bar">
          <span className="ae-limit-message" role="status">{limitMessage}</span>
          {(showWordCount || !!maxWords) && <span className={limitClass(wordCount.words, maxWords)}>Words: {wordCount.words}{maxWords ? ` / ${maxWords}` : ''}</span>}
          {(showWordCount || !!maxLength) && <span className={limitClass(wordCount.characters, maxLength)}>Characters: {wordCount.characters}{maxLength ? ` / ${maxLength}` : ''}</span>}
        </div>
      )}

      {/* ── Link dialog ── */}
      {linkDialogOpen && (
        <div className="ae-link-dialog-overlay" onMouseDown={cancelLinkDialog}>
          <div className="ae-link-dialog" ref={dialogRef} role="dialog" aria-modal="true" aria-label="Insert link"
               onMouseDown={(e) => e.stopPropagation()} onKeyDown={onDialogKeyDown}>
            <h4>Insert Link</h4>
            <input
              type="url"
              placeholder="https://example.com"
              value={linkUrl}
              onChange={(e) => { setLinkUrl(e.target.value); setLinkError(''); }}
              aria-label="Link address"
              aria-invalid={!!linkError}
              autoFocus
            />
            <input
              type="text"
              placeholder="Display text (optional)"
              value={linkText}
              onChange={(e) => setLinkText(e.target.value)}
              aria-label="Link text"
            />
            {linkError && <div className="ae-link-error" role="alert">{linkError}</div>}
            <div className="ae-link-dialog-actions">
              <button type="button" className="ae-dialog-btn" onClick={cancelLinkDialog}>Cancel</button>
              <button type="button" className="ae-dialog-btn ae-dialog-btn-primary" onClick={insertLink}>Insert</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
