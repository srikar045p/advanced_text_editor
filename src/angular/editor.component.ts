import { Component, ElementRef, ViewChild, forwardRef, AfterViewInit, OnDestroy, OnChanges, SimpleChanges, Input, Output, EventEmitter, ChangeDetectorRef, Inject, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { trapTab } from '../core/dialogFocus.js';
import { FormsModule } from '@angular/forms';
import { ControlValueAccessor, NG_VALUE_ACCESSOR, NG_VALIDATORS, Validator, ValidationErrors, AbstractControl } from '@angular/forms';
import { EditorCore, EditorState, DEFAULT_EDITOR_STATE } from '../core/EditorCore.js';
import type { LimitInfo, PasteMode } from '../core/EditorCore.js';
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

@Component({
  selector: 'advanced-editor',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div #wrapper class="editor-wrapper" [class.ae-disabled]="disabled" [class.ae-closed]="!isOpen" [attr.aria-disabled]="disabled">
      <div #toolbar class="editor-toolbar" role="toolbar" aria-label="Formatting">

        <!-- Undo / Redo -->
        <div class="ae-btn-group">
          <button type="button" (mousedown)="keepEditorFocus($event)" (click)="run('undo')" [disabled]="disabled || !state.canUndo" title="Undo (Ctrl+Z)">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.undo"/></svg>
          </button>
          <button type="button" (mousedown)="keepEditorFocus($event)" (click)="run('redo')" [disabled]="disabled || !state.canRedo" title="Redo (Ctrl+Y)">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.redo"/></svg>
          </button>
        </div>

        <div class="ae-separator"></div>

        <!-- Heading / Block format -->
        <select [disabled]="disabled" [ngModel]="state.heading || 'p'" (ngModelChange)="execCmd('formatBlock', $event)" title="Block format">
          <option value="p">Paragraph</option>
          <option value="h1">Heading 1</option>
          <option value="h2">Heading 2</option>
          <option value="h3">Heading 3</option>
          <option value="h4">Heading 4</option>
          <option value="pre">Code Block</option>
          <option value="blockquote">Blockquote</option>
        </select>

        <div class="ae-separator"></div>

        <!-- Text formatting -->
        <div class="ae-btn-group">
          <button type="button" [disabled]="disabled" [class.active]="state.bold" [attr.aria-pressed]="state.bold" (mousedown)="keepEditorFocus($event)" (click)="run('bold')" title="Bold (Ctrl+B)">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.bold"/></svg>
          </button>
          <button type="button" [disabled]="disabled" [class.active]="state.italic" [attr.aria-pressed]="state.italic" (mousedown)="keepEditorFocus($event)" (click)="run('italic')" title="Italic (Ctrl+I)">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.italic"/></svg>
          </button>
          <button type="button" [disabled]="disabled" [class.active]="state.underline" [attr.aria-pressed]="state.underline" (mousedown)="keepEditorFocus($event)" (click)="run('underline')" title="Underline (Ctrl+U)">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.underline"/></svg>
          </button>
          <button type="button" [disabled]="disabled" [class.active]="state.strikethrough" [attr.aria-pressed]="state.strikethrough" (mousedown)="keepEditorFocus($event)" (click)="run('strikethrough')" title="Strikethrough">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.strikethrough"/></svg>
          </button>
        </div>

        <div class="ae-separator"></div>

        <!-- Subscript / Superscript -->
        <div class="ae-btn-group">
          <button type="button" [disabled]="disabled" [class.active]="state.subscript" [attr.aria-pressed]="state.subscript" (mousedown)="keepEditorFocus($event)" (click)="run('subscript')" title="Subscript">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.subscript"/></svg>
          </button>
          <button type="button" [disabled]="disabled" [class.active]="state.superscript" [attr.aria-pressed]="state.superscript" (mousedown)="keepEditorFocus($event)" (click)="run('superscript')" title="Superscript">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.superscript"/></svg>
          </button>
        </div>

        <div class="ae-separator"></div>

        <!-- Colors -->
        <div class="ae-btn-group">
          <span #textColorHost class="ae-color-host"></span>
          <span #highlightHost class="ae-color-host"></span>
        </div>

        <div class="ae-separator"></div>

        <!-- Font -->
        <select [disabled]="disabled" [value]="fontOptions.includes(state.fontName) ? state.fontName : ''" (change)="execSelect($event, 'fontName')" title="Font Family">
          <option value="" disabled>Font</option>
          <option value="sans-serif">Sans Serif</option>
          <option value="serif">Serif</option>
          <option value="monospace">Monospace</option>
          <option value="arial">Arial</option>
          <option value="georgia">Georgia</option>
          <option value="courier new">Courier New</option>
        </select>
        <span #sizeHost class="ae-size-host"></span>
        <!-- [selected] per option: a select's [value] is applied before *ngFor adds options. -->
        <select class="ae-line-height" [disabled]="disabled" aria-label="Line height" title="Line height" (change)="onLineHeight($event)">
          <option [value]="mixed" disabled hidden [selected]="state.lineHeight === null">Line height</option>
          <option value="" [selected]="state.lineHeight === ''">Default</option>
          <option *ngFor="let v of lineHeightOptions()" [value]="v" [selected]="v === state.lineHeight">{{ v }}</option>
        </select>

        <div class="ae-separator"></div>

        <!-- Alignment -->
        <div class="ae-btn-group">
          <button type="button" [disabled]="disabled" [class.active]="state.alignment === 'left'" [attr.aria-pressed]="state.alignment === 'left'" (mousedown)="keepEditorFocus($event)" (click)="run('justifyLeft')" title="Align Left">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.alignLeft"/></svg>
          </button>
          <button type="button" [disabled]="disabled" [class.active]="state.alignment === 'center'" [attr.aria-pressed]="state.alignment === 'center'" (mousedown)="keepEditorFocus($event)" (click)="run('justifyCenter')" title="Align Center">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.alignCenter"/></svg>
          </button>
          <button type="button" [disabled]="disabled" [class.active]="state.alignment === 'right'" [attr.aria-pressed]="state.alignment === 'right'" (mousedown)="keepEditorFocus($event)" (click)="run('justifyRight')" title="Align Right">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.alignRight"/></svg>
          </button>
          <button type="button" [disabled]="disabled" [class.active]="state.alignment === 'justify'" [attr.aria-pressed]="state.alignment === 'justify'" (mousedown)="keepEditorFocus($event)" (click)="run('justifyFull')" title="Justify">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.alignJustify"/></svg>
          </button>
        </div>

        <div class="ae-separator"></div>

        <!-- Indent -->
        <div class="ae-btn-group">
          <button type="button" [disabled]="disabled" (mousedown)="keepEditorFocus($event)" (click)="run('outdent')" title="Decrease Indent">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.outdent"/></svg>
          </button>
          <button type="button" [disabled]="disabled" (mousedown)="keepEditorFocus($event)" (click)="run('indent')" title="Increase Indent">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.indent"/></svg>
          </button>
        </div>

        <div class="ae-separator"></div>

        <!-- Lists: main part toggles, ▾ picks the style -->
        <div class="ae-btn-group">
          <span class="ae-split">
            <button type="button" [disabled]="disabled" [class.active]="state.list === 'unordered'" [attr.aria-pressed]="state.list === 'unordered'" (mousedown)="keepEditorFocus($event)" (click)="run('insertUnorderedList')" title="Bullet List">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.unorderedList"/></svg>
            </button>
            <span #bulletMenuHost class="ae-split-host"></span>
          </span>
          <span class="ae-split">
            <button type="button" [disabled]="disabled" [class.active]="state.list === 'ordered'" [attr.aria-pressed]="state.list === 'ordered'" (mousedown)="keepEditorFocus($event)" (click)="run('insertOrderedList')" title="Numbered List">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.orderedList"/></svg>
            </button>
            <span #numberMenuHost class="ae-split-host"></span>
          </span>
        </div>

        <div class="ae-separator"></div>

        <!-- Insert -->
        <div class="ae-btn-group">
          <button type="button" [disabled]="disabled" (mousedown)="keepEditorFocus($event)" (click)="openLinkDialog()" title="Insert Link">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.link"/></svg>
          </button>
          <button type="button" [disabled]="disabled" (mousedown)="keepEditorFocus($event)" (click)="run('unlink')" title="Remove Link">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.unlink"/></svg>
          </button>
          <span class="ae-split">
            <button type="button" [disabled]="disabled" (mousedown)="keepEditorFocus($event)" (click)="run('insertHorizontalRule')" title="Horizontal Rule">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.horizontalRule"/></svg>
            </button>
            <span #hrHost class="ae-split-host"></span>
          </span>
          <span #imageHost class="ae-image-host"></span>
          <span #tableHost class="ae-table-host"></span>
        </div>

        <!-- Table cells (only while the caret is in a table) -->
        <span #tableCellHost class="ae-table-cell-host"></span>

        <div class="ae-separator"></div>

        <!-- Misc -->
        <div class="ae-btn-group">
          <button type="button" [disabled]="disabled" (mousedown)="keepEditorFocus($event)" (click)="run('removeFormat')" title="Remove Formatting">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.removeFormat"/></svg>
          </button>
          <span #fullscreenHost class="ae-fullscreen-host"></span>
          <button type="button" [disabled]="disabled" *ngIf="hasCloseListener" (mousedown)="keepEditorFocus($event)" (click)="onClose()" title="Close Editor">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.close"/></svg>
          </button>
        </div>

      </div>

      <!-- Content area -->
      <div #editorContainer></div>
      <div #resizeHost class="ae-resize-host"></div>

      <!-- Status bar -->
      <!-- Preview (previewOnClose). Not a button: it holds links. Links open; any other click edits. -->
      <div #preview class="ae-preview" role="region" aria-label="Preview" [hidden]="isOpen" (click)="onPreviewClick($event)"></div>
      <button type="button" class="ae-reopen" [class.ae-visually-hidden-focusable]="!showReopenButton" [hidden]="isOpen" [disabled]="disabled" (click)="reopen()">Edit</button>

      <div class="ae-status-bar" *ngIf="showWordCount || maxLength || maxWords">
        <span class="ae-limit-message" role="status">{{ limitMessage }}</span>
        <span *ngIf="showWordCount || maxWords" [class]="limitClass(wordCount.words, maxWords)">Words: {{ wordCount.words }}{{ maxWords ? ' / ' + maxWords : '' }}</span>
        <span *ngIf="showWordCount || maxLength" [class]="limitClass(wordCount.characters, maxLength)">Characters: {{ wordCount.characters }}{{ maxLength ? ' / ' + maxLength : '' }}</span>
      </div>

      <!-- Link dialog -->
      <div class="ae-link-dialog-overlay" *ngIf="linkDialogOpen" (mousedown)="cancelLinkDialog()">
        <div #linkDialog class="ae-link-dialog" role="dialog" aria-modal="true" aria-label="Insert link"
             (mousedown)="$event.stopPropagation()" (keydown)="onDialogKeyDown($event)">
          <h4>Insert Link</h4>
          <input #linkUrlInput type="url" placeholder="https://example.com" aria-label="Link address"
                 [(ngModel)]="linkUrl" (ngModelChange)="linkError = ''" [attr.aria-invalid]="!!linkError"
                 (keydown.enter)="$event.preventDefault(); insertLink()">
          <input type="text" placeholder="Display text (optional)" aria-label="Link text"
                 [(ngModel)]="linkText"
                 (keydown.enter)="$event.preventDefault(); insertLink()">
          <div class="ae-link-error" role="alert" *ngIf="linkError">{{ linkError }}</div>
          <div class="ae-link-dialog-actions">
            <button type="button" class="ae-dialog-btn" (click)="cancelLinkDialog()">Cancel</button>
            <button type="button" class="ae-dialog-btn ae-dialog-btn-primary" (click)="insertLink()">Insert</button>
          </div>
        </div>
      </div>
    </div>
  `,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => EditorComponent),
      multi: true
    },
    // Content over maxLength / maxWords (only possible when set by the app) is invalid:
    // { maxlength: { requiredLength, actualLength } } / { maxwords: { requiredWords, actualWords } }.
    {
      provide: NG_VALIDATORS,
      useExisting: forwardRef(() => EditorComponent),
      multi: true
    }
  ]
})
export class EditorComponent implements AfterViewInit, OnChanges, OnDestroy, ControlValueAccessor, Validator {
  @ViewChild('editorContainer') editorContainer!: ElementRef<HTMLDivElement>;
  @Input() placeholder: string = 'Start typing...';
  @Input() showWordCount: boolean = true;
  /** Accessible name of the text area. Defaults to the placeholder. */
  @Input() ariaLabel?: string;
  /** Sizes (px, 8–96) in the font size list. Any size in that range can also be typed. */
  @Input() fontSizes: readonly number[] = DEFAULT_FONT_SIZES;
  /** Line heights in the list (unitless, 0.5–5); "Default" is always first. */
  @Input() lineHeights: readonly number[] = DEFAULT_LINE_HEIGHTS;
  /** Select value while the selected blocks have different line heights. */
  readonly mixed = '__mixed';
  /** Minimum height of the text area: px number or CSS length ("10rem"). Default 200px. */
  @Input() minHeight?: CssLength;
  /** Maximum height of the text area; past it the text scrolls (toolbar stays). Default: none. */
  @Input() maxHeight?: CssLength;
  /** Shows a handle (mouse and keyboard) to change the text area's height within the limits. */
  @Input() set resizable(value: boolean | string | null | undefined) {
    // A bare attribute (<advanced-editor resizable>) is "": on. (booleanAttribute needs Angular 16.1.)
    this._resizable = value === '' || value === true || value === 'true';
  }
  get resizable(): boolean { return this._resizable; }
  private _resizable = false;
  @ViewChild('resizeHost') resizeHost!: ElementRef<HTMLDivElement>;
  private resizeHandle?: ResizeHandle;
  @ViewChild('bulletMenuHost') bulletMenuHost!: ElementRef<HTMLSpanElement>;
  @ViewChild('numberMenuHost') numberMenuHost!: ElementRef<HTMLSpanElement>;
  private menus: StyleMenu[] = [];
  @ViewChild('toolbar') toolbar!: ElementRef<HTMLDivElement>;
  private tooltipController?: Tooltips;
  /**
   * Styled toolbar tooltips with keyboard shortcuts (default). false keeps the browser's
   * plain title boxes.
   */
  @Input() set tooltips(value: boolean | string | null | undefined) {
    this._tooltips = !(value === false || value === 'false');
  }
  get tooltips(): boolean { return this._tooltips; }
  private _tooltips = true;
  /** Text colours in the colour panel ({ value, name }). Default: 10 × 6 palette. */
  @Input() colors: readonly PaletteColor[] = DEFAULT_COLORS;
  /** Highlight colours in the panel. Default: 10 × 4 light palette. */
  @Input() highlightColors: readonly PaletteColor[] = DEFAULT_HIGHLIGHT_COLORS;
  /** Swatches per row in the colour panels. Default: 10. */
  @Input() colorColumns = 10;
  /** How many recently used colours the panels keep (per editor, in memory). 0 hides them. Default: 8. */
  @Input() recentColors = 8;
  @ViewChild('textColorHost') textColorHost!: ElementRef<HTMLSpanElement>;
  @ViewChild('highlightHost') highlightHost!: ElementRef<HTMLSpanElement>;
  private colorPanels: ColorPanel[] = [];
  /**
   * Closing shows a read-only preview of the content in the same place (no toolbar);
   * clicking it (not a link) or its Edit button opens the editor again. Default: false.
   */
  @Input() set previewOnClose(value: boolean | string | null | undefined) {
    this._previewOnClose = value === '' || value === true || value === 'true';
  }
  get previewOnClose(): boolean { return this._previewOnClose; }
  private _previewOnClose = false;
  /** Shows the preview's Edit button (otherwise visible only on keyboard focus). Default: true. */
  @Input() showReopenButton = true;
  /** Controls whether the editor is open (with previewOnClose). Leave unset to let the editor manage it. */
  @Input() open?: boolean;
  /** Emitted when the user asks to open the editor from its preview. */
  @Output() opened = new EventEmitter<void>();
  /**
   * Uploads an image the user added (already checked and re-encoded) and resolves with its
   * URL (https://… or /path on your site; http://… only on an http: page). Your server must still check the file. Without
   * it, images up to maxEmbeddedImageSize are kept in the HTML as data: URLs.
   */
  @Input() imageUpload?: (file: File) => Promise<string>;
  /** Without imageUpload: largest image kept in the HTML, in bytes. Default 1 MB; 0 refuses image files. */
  @Input() maxEmbeddedImageSize?: number;
  /** Image file limits: maxFileSize (10 MB), maxPixels (40 million), maxWidth (2000 px). */
  @Input() imageLimits?: Partial<ImageLimits>;
  /**
   * Sites images may come from besides your own (/paths) and embedded images, e.g.
   * ['https://cdn.example.com']. Others are removed from pasted content and refused.
   * Default: any http(s) address.
   */
  @Input() imageOrigins?: string[];
  /** An image was refused or its upload failed (the editor also shows the message). */
  @Output() imageError = new EventEmitter<ImageError>();
  /** Most characters. Edits that would go over it are undone; the counter shows "n / max". */
  @Input() maxLength?: number;
  /** Most words. Same rules as maxLength. */
  @Input() maxWords?: number;
  /** An edit was undone because of maxLength / maxWords. */
  @Output() limitReached = new EventEmitter<LimitInfo>();
  limitMessage = '';
  /**
   * Pasted formatting: 'clean' (default; without the source page's colours, background,
   * font and size), 'keep' (all allowed styles) or 'plain' (text only).
   * Ctrl/⌘+Shift+V always pastes plain text.
   */
  @Input() pasteMode: PasteMode = 'clean';
  /** After pasting formatted text, offer "Keep formatting / Clean / Plain text". Default true. */
  @Input() showPasteOptions = true;
  /** Shows a toolbar button that makes the editor fill the window (Escape leaves). Default false. */
  @Input() set fullscreenButton(value: boolean | string | null | undefined) {
    this.fullscreenEnabled = value !== false && value !== 'false' && value != null;
  }
  get fullscreenButton(): boolean { return this.fullscreenEnabled; }
  private fullscreenEnabled = false;
  /** Emits true / false when the editor enters or leaves fullscreen. */
  @Output() fullscreenChange = new EventEmitter<boolean>();
  @ViewChild('fullscreenHost') fullscreenHost?: ElementRef<HTMLSpanElement>;
  private fullscreen?: FullscreenToggle;
  private onValidatorChange?: () => void;
  @ViewChild('preview') preview!: ElementRef<HTMLDivElement>;
  private internalOpen = true;
  private focusOnOpen = false;
  // The preview only exists with previewOnClose: turning it off always shows the editor.
  get isOpen(): boolean { return !this.previewOnClose || (this.open ?? this.internalOpen); }
  @ViewChild('hrHost') hrHost!: ElementRef<HTMLSpanElement>;
  private hrPanel?: HrPanel;
  private lastHrKey = 'null';
  @ViewChild('tableHost') tableHost!: ElementRef<HTMLSpanElement>;
  private tablePanel?: TablePanel;
  @ViewChild('tableCellHost') tableCellHost!: ElementRef<HTMLSpanElement>;
  private tableCellBar?: TableCellBar;
  private lastTableKey = 'null';
  @ViewChild('imageHost') imageHost!: ElementRef<HTMLSpanElement>;
  private imagePanel?: ImagePanel;
  private lastImageKey = 'null';
  @ViewChild('wrapper') wrapper!: ElementRef<HTMLDivElement>;
  @ViewChild('sizeHost') sizeHost!: ElementRef<HTMLSpanElement>;
  private sizeField?: SizeField;
  @ViewChild('linkDialog') linkDialog?: ElementRef<HTMLDivElement>;
  @ViewChild('linkUrlInput') linkUrlInput?: ElementRef<HTMLInputElement>;
  /** Element focused when the link dialog opened; focus returns there on cancel. */
  private dialogOpener: Element | null = null;
  @Output() closed = new EventEmitter<void>();

  /** The Close button is shown only when the parent listens to (closed), like React's onClose. */
  get hasCloseListener(): boolean {
    return this.closed.observed || this.previewOnClose;
  }

  icons = Icons;
  editor?: EditorCore;
  private initialValue: string = '';

  state: EditorState = DEFAULT_EDITOR_STATE;

  wordCount = { words: 0, characters: 0 };
  linkDialogOpen = false;
  linkUrl = '';
  linkText = '';
  linkError = '';
  /** Font dropdown values (lower-case, matched against EditorState.fontName). */
  readonly fontOptions = ['sans-serif', 'serif', 'monospace', 'arial', 'georgia', 'courier new'];

  // ControlValueAccessor callbacks
  onChange: (value: string) => void = () => {};
  onTouched: () => void = () => {};

  disabled = false;
  private readonly isBrowser: boolean;

  constructor(private cdr: ChangeDetectorRef, @Inject(PLATFORM_ID) platformId: object) {
    this.isBrowser = isPlatformBrowser(platformId);
  }

  ngAfterViewInit() {
    // The editor relies on contentEditable/execCommand, which don't exist during SSR.
    if (!this.isBrowser) return;

    this.editor = new EditorCore(this.editorContainer.nativeElement, {
      ariaLabel: this.ariaLabel,
      focusScope: this.wrapper.nativeElement,
      placeholder: this.placeholder,
      onChange: (html) => {
        this.onChange(html);
        this.updateWordCount();
      },
      // "touched" means the control lost focus (needed for updateOn: 'blur'),
      // not that its value changed.
      onBlur: () => this.onTouched(),
      onImageUpload: this.imageUpload,
      maxLength: this.maxLength,
      maxWords: this.maxWords,
      pasteMode: this.pasteMode,
      showPasteOptions: this.showPasteOptions,
      onLimitReached: (info) => {
        this.limitMessage = info.limit === 'maxLength' ? `Character limit reached (${info.max}).` : `Word limit reached (${info.max}).`;
        this.limitReached.emit(info);
        this.cdr.detectChanges();
      },
      maxEmbeddedImageSize: this.maxEmbeddedImageSize,
      imageLimits: this.imageLimits,
      imageOrigins: this.imageOrigins,
      onImageError: (err) => { this.imagePanel?.showMessage(err.message); this.imageError.emit(err); },
      onStateChange: (newState) => {
        this.state = newState;
        this.sizeField?.setValue(newState.fontSize);
        this.menus[0]?.setValue(newState.bulletStyle);
        this.menus[1]?.setValue(newState.listType);
        this.colorPanels[0]?.setValue(newState.textColor, newState.foreColor);
        this.colorPanels[1]?.setValue(newState.highlightColor);
        const hrKey = JSON.stringify(newState.horizontalRule);
        if (hrKey !== this.lastHrKey) { this.lastHrKey = hrKey; this.hrPanel?.setTarget(newState.horizontalRule); }
        const tableKey = JSON.stringify(newState.table);
        if (tableKey !== this.lastTableKey) { this.lastTableKey = tableKey; this.tablePanel?.setTarget(newState.table); this.tableCellBar?.setTarget(newState.table); }
        const imageKey = JSON.stringify(newState.image);
        if (imageKey !== this.lastImageKey) { this.lastImageKey = imageKey; this.imagePanel?.setTarget(newState.image); }
        this.cdr.detectChanges();
      },
      onClose: () => {
          this.fullscreen?.set(false); // closing leaves fullscreen
          if (this.previewOnClose) {
            if (this.open === undefined) this.internalOpen = false;
            this.linkDialogOpen = false;
            this.updatePreview();
          }
          this.closed.emit();
      }
    });

    if (!this.isOpen) setTimeout(() => this.updatePreview());
    applyHeightLimits(this.editorContainer.nativeElement, this.minHeight, this.maxHeight);
    this.updateResizable();
    this.updateTooltips();
    const setListStyle = (v: string) => {
      if (this.disabled) return;
      this.editor?.setListStyle(v);
      this.updateWordCount();
    };
    const applyColor = (kind: 'text' | 'highlight') => (c: string | null) => {
      if (this.disabled || !this.editor?.setColor(kind, c)) return false;
      this.updateWordCount();
      return true;
    };
    this.colorPanels = [
      new ColorPanel(this.textColorHost.nativeElement, { kind: 'text', colors: this.colors, columns: this.colorColumns, recentCount: this.recentColors, icon: this.icons.textColor, onApply: applyColor('text') }),
      new ColorPanel(this.highlightHost.nativeElement, { kind: 'highlight', colors: this.highlightColors, columns: this.colorColumns, recentCount: this.recentColors, icon: this.icons.highlight, onApply: applyColor('highlight') }),
    ];
    const done = (ok: boolean) => { if (ok) this.updateWordCount(); return ok; };
    this.hrPanel = new HrPanel(this.hrHost.nativeElement, {
      onInsert: (o) => !this.disabled && done(!!this.editor?.insertHorizontalRule(o)),
      onStyle: (o) => !this.disabled && done(!!this.editor?.styleHorizontalRule(o)),
      onDelete: () => !this.disabled && done(!!this.editor?.deleteHorizontalRule()),
      lineRect: () => this.editor?.getHorizontalRuleRect() ?? null,
    });
    this.tablePanel = new TablePanel(this.tableHost.nativeElement, {
      icon: this.icons.table,
      onInsert: (o) => !this.disabled && done(!!this.editor?.insertTable(o)),
      onCommand: (c) => !this.disabled && !!this.editor && done(runTableCommand(this.editor, c)),
      onWidth: (w) => !this.disabled && done(!!this.editor?.setTableWidth(w)),
      tableRects: () => this.editor?.getTableRects() ?? [],
      focusTable: (i) => !this.disabled && !!this.editor?.focusTable(i),
      content: this.editorContainer.nativeElement,
    });
    this.tableCellBar = new TableCellBar(this.tableCellHost.nativeElement, {
      onCommand: (c) => !this.disabled && !!this.editor && done(runTableCommand(this.editor, c)),
      onBackground: (c) => !this.disabled && done(!!this.editor?.setTableCellBackground(c)),
      onVerticalAlign: (v) => !this.disabled && done(!!this.editor?.setTableCellAlignment(undefined, v)),
    });
    this.imagePanel = new ImagePanel(this.imageHost.nativeElement, {
      icon: this.icons.image,
      onFiles: async (files) => { if (!this.disabled && (await this.editor?.insertImageFiles(files))) this.updateWordCount(); },
      onUrl: (src, alt) => !this.disabled && done(!!this.editor?.insertImage(src, alt)),
      onAlt: (alt) => !this.disabled && done(!!this.editor?.setImageAlt(alt)),
      onWidth: (w) => !this.disabled && done(!!this.editor?.setImageWidth(w)),
      onAlign: (a) => !this.disabled && done(!!this.editor?.setImageAlign(a)),
      onDelete: () => !this.disabled && done(!!this.editor?.deleteImage()),
      onReturn: () => { this.editor?.focusSelectedImage(); },
      imageRect: () => this.editor?.getImageRect() ?? null,
      viewRect: () => this.editor?.getContentRect() ?? null,
      content: this.editorContainer.nativeElement,
    });
    this.menus = [
      new StyleMenu(this.bulletMenuHost.nativeElement, { label: 'Bullet list styles', items: BULLET_STYLE_ITEMS, onSelect: setListStyle }),
      new StyleMenu(this.numberMenuHost.nativeElement, { label: 'Numbered list styles', items: NUMBER_STYLE_ITEMS, onSelect: setListStyle }),
    ];
    this.sizeField = new SizeField(this.sizeHost.nativeElement, {
      sizes: this.fontSizes,
      onApply: (px) => {
        if (this.disabled || !this.editor?.setFontSize(px)) return false;
        this.updateWordCount();
        return true;
      },
      onCancel: () => this.editor?.focus(),
    });
    if (this.initialValue) {
        this.editor.setHTML(this.initialValue);
    }
    if (this.disabled) {
        this.editor.setEditable(false);
        this.sizeField.setDisabled(true);
        this.resizeHandle?.setDisabled(true);
        this.menus.forEach((m) => m.setDisabled(true));
        this.colorPanels.forEach((c) => c.setDisabled(true));
        this.hrPanel?.setDisabled(true);
        this.tablePanel?.setDisabled(true);
        this.tableCellBar?.setDisabled(true);
        this.imagePanel?.setDisabled(true);
    }
    this.updateFullscreen();
    this.updateWordCount();
    // Word count changed after the first check; re-run CD to avoid ExpressionChanged errors.
    this.cdr.detectChanges();
    // Validation ran before the editor existed: run it again now that content can be counted.
    if (this.maxLength || this.maxWords) Promise.resolve().then(() => this.onValidatorChange?.());
  }

  ngOnDestroy() {
    this.tooltipController?.destroy();
    this.menus.forEach((m) => m.destroy());
    this.colorPanels.forEach((c) => c.destroy());
    this.hrPanel?.destroy();
    this.tablePanel?.destroy();
    this.tableCellBar?.destroy();
    this.imagePanel?.destroy();
    this.fullscreen?.destroy();
    this.resizeHandle?.destroy();
    this.sizeField?.destroy();
    this.editor?.destroy();
  }

  // CVA Implementation
  writeValue(value: string): void {
    if (this.editor) {
      this.editor.setHTML(value || '');
      this.updateWordCount();
      if (!this.isOpen) this.updatePreview(); // the preview follows content updates
    } else {
        this.initialValue = value || '';
    }
  }

  registerOnChange(fn: any): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: any): void {
    this.onTouched = fn;
  }

  validate(_control: AbstractControl): ValidationErrors | null {
    const e = this.editor?.getLimitErrors();
    if (!e || (!e.maxLength && !e.maxWords)) return null;
    const out: ValidationErrors = {};
    if (e.maxLength) out['maxlength'] = { requiredLength: e.maxLength.max, actualLength: e.maxLength.actual };
    if (e.maxWords) out['maxwords'] = { requiredWords: e.maxWords.max, actualWords: e.maxWords.actual };
    return out;
  }

  registerOnValidatorChange(fn: () => void): void {
    this.onValidatorChange = fn;
  }

  /** Counter colour: near (90%) or at/over a limit. */
  limitClass(n: number, max?: number): string {
    return !max ? '' : n > max ? 'ae-limit-over' : n >= max * 0.9 ? 'ae-limit-near' : '';
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
    this.editor?.setEditable(!isDisabled);
    this.sizeField?.setDisabled(isDisabled);
    this.resizeHandle?.setDisabled(isDisabled);
    this.menus.forEach((m) => m.setDisabled(isDisabled));
    this.colorPanels.forEach((c) => c.setDisabled(isDisabled));
    this.hrPanel?.setDisabled(isDisabled);
    this.tablePanel?.setDisabled(isDisabled);
    this.tableCellBar?.setDisabled(isDisabled);
    this.imagePanel?.setDisabled(isDisabled);
    this.fullscreen?.setDisabled(isDisabled);
    if (isDisabled) this.linkDialogOpen = false; // an open dialog must not keep editing
    this.cdr.markForCheck();
  }

  ngOnChanges(changes: SimpleChanges): void {
    // placeholder / ariaLabel can change after the editor was created.
    if (changes['fontSizes']) this.sizeField?.setSizes(this.fontSizes);
    if (!this.editor) return;
    if (changes['minHeight'] || changes['maxHeight']) applyHeightLimits(this.editorContainer.nativeElement, this.minHeight, this.maxHeight);
    if (changes['resizable']) this.updateResizable();
    if (changes['open'] || changes['previewOnClose']) {
      if (changes['previewOnClose'] && !this.previewOnClose) this.internalOpen = true; // reopening later starts open
      if (!this.isOpen) this.updatePreview(); else this.focusIfOpened();
    }
    if (changes['colors'] || changes['colorColumns']) this.colorPanels[0]?.setColors(this.colors, this.colorColumns);
    if (changes['highlightColors'] || changes['colorColumns']) this.colorPanels[1]?.setColors(this.highlightColors, this.colorColumns);
    if (changes['recentColors']) this.colorPanels.forEach((c) => c.setRecentCount(this.recentColors));
    if (changes['tooltips']) this.updateTooltips();
    if (changes['placeholder']) this.editor.setPlaceholder(this.placeholder);
    if (changes['ariaLabel'] && this.ariaLabel !== undefined) this.editor.setAriaLabel(this.ariaLabel);
    if (changes['fullscreenButton']) this.updateFullscreen();
    if (changes['pasteMode'] || changes['showPasteOptions']) this.editor.setPasteMode(this.pasteMode, this.showPasteOptions);
    if (changes['maxLength'] || changes['maxWords']) {
      this.editor.setLimits({ maxLength: this.maxLength ?? null, maxWords: this.maxWords ?? null });
      this.updateWordCount();
      this.onValidatorChange?.();
    }
    if (changes['imageUpload'] || changes['maxEmbeddedImageSize'] || changes['imageLimits'] || changes['imageOrigins']) {
      this.editor.setImageOptions({ onImageUpload: this.imageUpload, maxEmbeddedImageSize: this.maxEmbeddedImageSize, imageLimits: this.imageLimits, imageOrigins: this.imageOrigins });
    }
  }

  private updateTooltips() {
    if (this.tooltips && !this.tooltipController) {
      this.tooltipController = new Tooltips(this.toolbar.nativeElement, this.wrapper.nativeElement);
    } else if (!this.tooltips && this.tooltipController) {
      this.tooltipController.destroy();
      this.tooltipController = undefined;
    }
  }

  private updateFullscreen() {
    if (this.fullscreenEnabled && !this.fullscreen && this.fullscreenHost) {
      this.fullscreen = new FullscreenToggle(this.fullscreenHost.nativeElement, this.wrapper.nativeElement, {
        onChange: (on) => this.fullscreenChange.emit(on),
      });
      this.fullscreen.setDisabled(this.disabled);
    } else if (!this.fullscreenEnabled && this.fullscreen) {
      this.fullscreen.destroy();
      this.fullscreen = undefined;
    }
  }

  private updateResizable() {
    if (this.resizable && !this.resizeHandle) {
      this.resizeHandle = new ResizeHandle(this.resizeHost.nativeElement, this.editorContainer.nativeElement);
      this.resizeHandle.setDisabled(this.disabled);
    } else if (!this.resizable && this.resizeHandle) {
      this.resizeHandle.destroy();
      this.resizeHandle = undefined;
    }
  }

  /** Mouse: keep focus (and selection) in the editor. Actions run on click, so Enter/Space work too. */
  keepEditorFocus(event: MouseEvent) {
    event.preventDefault();
  }

  run(cmd: string, value?: string) {
    if (this.disabled) return;
    this.editor?.execCmd(cmd, value);
    this.updateWordCount();
  }

  execCmd(cmd: string, value?: string) {
    if (this.disabled) return;
    this.editor?.execCmd(cmd, value);
    this.updateWordCount();
  }

  execSelect(event: Event, cmd: string) {
    if (this.disabled) return;
    const val = (event.target as HTMLSelectElement).value;
    this.editor?.execCmd(cmd, val);
    this.updateWordCount();
  }

  /** The configured line heights, plus the current one if it isn't among them (e.g. pasted). */
  lineHeightOptions(): string[] {
    const values = this.lineHeights.map(String);
    const current = this.state.lineHeight;
    return current && !values.includes(current) ? [...values, current] : values;
  }

  onLineHeight(event: Event) {
    if (this.disabled) return;
    this.editor?.setLineHeight((event.target as HTMLSelectElement).value);
  }

  openLinkDialog() {
    if (this.disabled) return;
    this.dialogOpener = document.activeElement;
    // Start from the selected text, or the link under the caret (to edit it).
    const ctx = this.editor?.getLinkContext() ?? { text: '', href: null };
    this.linkUrl = ctx.href || '';
    this.linkText = ctx.text;
    this.linkError = '';
    this.linkDialogOpen = true;
    // Render the dialog now, then move focus into it (works with and without zone.js).
    this.cdr.detectChanges();
    this.linkUrlInput?.nativeElement.focus();
  }

  /** Close without inserting and give focus back to where it was (toolbar button or text). */
  cancelLinkDialog() {
    this.linkDialogOpen = false;
    const opener = this.dialogOpener as HTMLElement | null;
    if (opener && opener !== this.editorContainer.nativeElement && this.wrapper.nativeElement.contains(opener)) {
      opener.focus();
    } else {
      this.editor?.focus();
    }
  }

  onDialogKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.cancelLinkDialog();
      return;
    }
    if (this.linkDialog) trapTab(event, this.linkDialog.nativeElement);
  }

  insertLink() {
    if (!this.linkUrl.trim()) {
      this.linkDialogOpen = false;
      return;
    }
    if (this.editor && !this.editor.insertLink(this.linkUrl, this.linkText || undefined)) {
      this.linkError = 'Enter a web address (https://…), or a mailto: or tel: link.';
      return;
    }
    this.updateWordCount();
    this.linkDialogOpen = false;
  }

  onClose() {
    this.editor?.close();
  }

  /** From the preview: open the editor again (or ask the app to, when it controls [open]). */
  reopen() {
    if (this.disabled) return;
    this.focusOnOpen = true;
    if (this.open === undefined) this.internalOpen = true;
    this.opened.emit();
    this.cdr.markForCheck();
    this.focusIfOpened();
  }

  onPreviewClick(e: MouseEvent) {
    if (this.disabled || (e.target as Element).closest('a')) return; // links open; read-only when disabled
    this.reopen();
  }

  private focusIfOpened() {
    if (!this.focusOnOpen || !this.isOpen) return;
    this.focusOnOpen = false;
    setTimeout(() => this.editor?.focusEnd()); // after the view shows the text again
  }

  /** The preview shows the saved HTML (same sanitizing as getHTML), or the placeholder. */
  private updatePreview() {
    const el = this.preview?.nativeElement;
    if (!el || !this.editor) return;
    const html = this.editor.getHTML();
    if (html) el.innerHTML = html; // set directly: Angular's [innerHTML] would strip style attributes
    else {
      const p = document.createElement('p');
      p.className = 'ae-preview-placeholder';
      p.textContent = this.placeholder;
      el.replaceChildren(p);
    }
  }

  private updateWordCount() {
    if (this.editor) {
      const next = this.editor.getWordCount();
      if (next.characters !== this.wordCount.characters) this.limitMessage = ''; // the last "limit reached" is old news
      this.wordCount = next;
    }
  }
}
