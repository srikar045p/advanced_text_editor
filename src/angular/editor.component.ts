import { Component, ElementRef, ViewChild, forwardRef, AfterViewInit, OnDestroy, Input, Output, EventEmitter, ChangeDetectorRef, Inject, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { EditorCore, EditorState } from '../core/EditorCore';
import { Icons } from '../core/icons';

@Component({
  selector: 'advanced-editor',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="editor-wrapper" [class.ae-disabled]="disabled" [attr.aria-disabled]="disabled">
      <div class="editor-toolbar">

        <!-- Undo / Redo -->
        <div class="ae-btn-group">
          <button (mousedown)="exec($event, 'undo')" title="Undo (Ctrl+Z)">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.undo"/></svg>
          </button>
          <button (mousedown)="exec($event, 'redo')" title="Redo (Ctrl+Y)">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.redo"/></svg>
          </button>
        </div>

        <div class="ae-separator"></div>

        <!-- Heading / Block format -->
        <select [ngModel]="state.heading || 'p'" (ngModelChange)="execCmd('formatBlock', $event)" title="Block format">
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
          <button [class.active]="state.bold" (mousedown)="exec($event, 'bold')" title="Bold (Ctrl+B)">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.bold"/></svg>
          </button>
          <button [class.active]="state.italic" (mousedown)="exec($event, 'italic')" title="Italic (Ctrl+I)">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.italic"/></svg>
          </button>
          <button [class.active]="state.underline" (mousedown)="exec($event, 'underline')" title="Underline (Ctrl+U)">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.underline"/></svg>
          </button>
          <button [class.active]="state.strikethrough" (mousedown)="exec($event, 'strikethrough')" title="Strikethrough">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.strikethrough"/></svg>
          </button>
        </div>

        <div class="ae-separator"></div>

        <!-- Subscript / Superscript -->
        <div class="ae-btn-group">
          <button [class.active]="state.subscript" (mousedown)="exec($event, 'subscript')" title="Subscript">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.subscript"/></svg>
          </button>
          <button [class.active]="state.superscript" (mousedown)="exec($event, 'superscript')" title="Superscript">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.superscript"/></svg>
          </button>
        </div>

        <div class="ae-separator"></div>

        <!-- Colors -->
        <div class="ae-btn-group">
          <div class="ae-color-btn" title="Text Color">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.textColor"/></svg>
            <span class="ae-color-indicator" [style.background]="textColor"></span>
            <input type="color" [value]="textColor" (input)="onTextColor($event)">
          </div>
          <div class="ae-color-btn" title="Highlight Color">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.highlight"/></svg>
            <span class="ae-color-indicator" [style.background]="bgColor"></span>
            <input type="color" [value]="bgColor" (input)="onBgColor($event)">
          </div>
        </div>

        <div class="ae-separator"></div>

        <!-- Font -->
        <select (change)="execSelect($event, 'fontName')" title="Font Family">
          <option value="Sans-Serif">Sans Serif</option>
          <option value="Serif">Serif</option>
          <option value="Monospace">Monospace</option>
          <option value="Arial">Arial</option>
          <option value="Georgia">Georgia</option>
          <option value="Courier New">Courier New</option>
        </select>
        <select (change)="execSelect($event, 'fontSize')" title="Font Size">
          <option value="1">Tiny</option>
          <option value="2">Small</option>
          <option value="3">Normal</option>
          <option value="4">Medium</option>
          <option value="5">Large</option>
          <option value="6">X-Large</option>
          <option value="7">Huge</option>
        </select>

        <div class="ae-separator"></div>

        <!-- Alignment -->
        <div class="ae-btn-group">
          <button [class.active]="state.alignment === 'left'" (mousedown)="exec($event, 'justifyLeft')" title="Align Left">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.alignLeft"/></svg>
          </button>
          <button [class.active]="state.alignment === 'center'" (mousedown)="exec($event, 'justifyCenter')" title="Align Center">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.alignCenter"/></svg>
          </button>
          <button [class.active]="state.alignment === 'right'" (mousedown)="exec($event, 'justifyRight')" title="Align Right">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.alignRight"/></svg>
          </button>
          <button [class.active]="state.alignment === 'justify'" (mousedown)="exec($event, 'justifyFull')" title="Justify">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.alignJustify"/></svg>
          </button>
        </div>

        <div class="ae-separator"></div>

        <!-- Indent -->
        <div class="ae-btn-group">
          <button (mousedown)="exec($event, 'outdent')" title="Decrease Indent">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.outdent"/></svg>
          </button>
          <button (mousedown)="exec($event, 'indent')" title="Increase Indent">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.indent"/></svg>
          </button>
        </div>

        <div class="ae-separator"></div>

        <!-- Lists -->
        <div class="ae-btn-group">
          <button [class.active]="state.list === 'unordered'" (mousedown)="exec($event, 'insertUnorderedList')" title="Bullet List">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.unorderedList"/></svg>
          </button>
          <button [class.active]="state.list === 'ordered'" (mousedown)="exec($event, 'insertOrderedList')" title="Numbered List">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.orderedList"/></svg>
          </button>
        </div>

        <!-- List style -->
        <select (change)="execListStyle($event)" title="List Style">
          <option value="" disabled selected>List style</option>
          <option value="1">1, 2, 3</option>
          <option value="a">a, b, c</option>
          <option value="A">A, B, C</option>
          <option value="i">i, ii, iii</option>
          <option value="I">I, II, III</option>
        </select>

        <div class="ae-separator"></div>

        <!-- Insert -->
        <div class="ae-btn-group">
          <button (mousedown)="openLinkDialog($event)" title="Insert Link">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.link"/></svg>
          </button>
          <button (mousedown)="exec($event, 'unlink')" title="Remove Link">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.unlink"/></svg>
          </button>
          <button (mousedown)="exec($event, 'insertHorizontalRule')" title="Horizontal Rule">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.horizontalRule"/></svg>
          </button>
        </div>

        <div class="ae-separator"></div>

        <!-- Misc -->
        <div class="ae-btn-group">
          <button (mousedown)="exec($event, 'removeFormat')" title="Remove Formatting">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.removeFormat"/></svg>
          </button>
          <button (mousedown)="onClose($event)" title="Close Editor">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.close"/></svg>
          </button>
        </div>

      </div>

      <!-- Content area -->
      <div #editorContainer></div>

      <!-- Status bar -->
      <div class="ae-status-bar" *ngIf="showWordCount">
        <span>Words: {{ wordCount.words }}</span>
        <span>Characters: {{ wordCount.characters }}</span>
      </div>

      <!-- Link dialog -->
      <div class="ae-link-dialog-overlay" *ngIf="linkDialogOpen" (mousedown)="linkDialogOpen = false">
        <div class="ae-link-dialog" (mousedown)="$event.stopPropagation()">
          <h4>Insert Link</h4>
          <input type="url" placeholder="https://example.com"
                 [(ngModel)]="linkUrl"
                 (keydown.enter)="insertLink()" (keydown.escape)="linkDialogOpen = false">
          <input type="text" placeholder="Display text (optional)"
                 [(ngModel)]="linkText"
                 (keydown.enter)="insertLink()" (keydown.escape)="linkDialogOpen = false">
          <div class="ae-link-dialog-actions">
            <button class="ae-dialog-btn" (click)="linkDialogOpen = false">Cancel</button>
            <button class="ae-dialog-btn ae-dialog-btn-primary" (click)="insertLink()">Insert</button>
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
    }
  ]
})
export class EditorComponent implements AfterViewInit, OnDestroy, ControlValueAccessor {
  @ViewChild('editorContainer') editorContainer!: ElementRef<HTMLDivElement>;
  @Input() placeholder: string = 'Start typing...';
  @Input() showWordCount: boolean = true;
  @Output() closed = new EventEmitter<void>();

  icons = Icons;
  editor?: EditorCore;
  private initialValue: string = '';

  state: EditorState = {
    bold: false,
    italic: false,
    underline: false,
    strikethrough: false,
    subscript: false,
    superscript: false,
    list: null,
    alignment: 'left',
    heading: null,
  };

  wordCount = { words: 0, characters: 0 };
  linkDialogOpen = false;
  linkUrl = '';
  linkText = '';
  textColor = '#000000';
  bgColor = '#ffff00';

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
      placeholder: this.placeholder,
      onChange: (html) => {
        this.onChange(html);
        this.onTouched();
        this.updateWordCount();
      },
      onStateChange: (newState) => {
        this.state = newState;
        this.cdr.detectChanges();
      },
      onClose: () => {
          this.closed.emit();
      }
    });

    if (this.initialValue) {
        this.editor.setHTML(this.initialValue);
    }
    if (this.disabled) {
        this.editor.setEditable(false);
    }
    this.updateWordCount();
    // Word count changed after the first check; re-run CD to avoid ExpressionChanged errors.
    this.cdr.detectChanges();
  }

  ngOnDestroy() {
    this.editor?.destroy();
  }

  // CVA Implementation
  writeValue(value: string): void {
    if (this.editor) {
      this.editor.setHTML(value || '');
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

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
    this.editor?.setEditable(!isDisabled);
    this.cdr.markForCheck();
  }

  exec(event: MouseEvent, cmd: string, value?: string) {
    event.preventDefault();
    if (this.disabled) return;
    this.editor?.execCmd(cmd, value);
    this.updateWordCount();
  }

  execCmd(cmd: string, value?: string) {
    this.editor?.execCmd(cmd, value);
    this.updateWordCount();
  }

  execListStyle(event: Event) {
    const select = event.target as HTMLSelectElement;
    const val = select.value;
    select.value = ''; // reset so the same style can be picked again
    if (val && !this.disabled) {
      this.editor?.execCmd('insertOrderedList', val);
      this.updateWordCount();
    }
  }

  execSelect(event: Event, cmd: string) {
    if (this.disabled) return;
    const val = (event.target as HTMLSelectElement).value;
    this.editor?.execCmd(cmd, val);
    this.updateWordCount();
  }

  onTextColor(event: Event) {
    this.textColor = (event.target as HTMLInputElement).value;
    this.editor?.execCmd('foreColor', this.textColor);
  }

  onBgColor(event: Event) {
    this.bgColor = (event.target as HTMLInputElement).value;
    this.editor?.execCmd('hiliteColor', this.bgColor);
  }

  openLinkDialog(event: MouseEvent) {
    event.preventDefault();
    this.linkUrl = '';
    this.linkText = '';
    this.linkDialogOpen = true;
  }

  insertLink() {
    if (this.linkUrl) {
      this.editor?.insertLink(this.linkUrl, this.linkText || undefined);
    }
    this.linkDialogOpen = false;
  }

  onClose(event: MouseEvent) {
    event.preventDefault();
    this.editor?.close();
  }

  private updateWordCount() {
    if (this.editor) {
      this.wordCount = this.editor.getWordCount();
    }
  }
}
