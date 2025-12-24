import { Component, ElementRef, ViewChild, forwardRef, AfterViewInit, OnDestroy, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { EditorCore, EditorState } from '../core/EditorCore';
import { Icons } from '../core/icons';

@Component({
  selector: 'advanced-editor',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="editor-wrapper">
      <div class="editor-toolbar">
        <button [class.active]="state.bold" (mousedown)="exec($event, 'bold')" title="Bold">
             <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.bold"/></svg>
        </button>
        <button [class.active]="state.italic" (mousedown)="exec($event, 'italic')" title="Italic">
             <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.italic"/></svg>
        </button>
        <button [class.active]="state.underline" (mousedown)="exec($event, 'underline')" title="Underline">
             <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.underline"/></svg>
        </button>
        <button [class.active]="state.strikethrough" (mousedown)="exec($event, 'strikethrough')" title="Strikethrough">
             <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.strikethrough"/></svg>
        </button>

        <div class="separator"></div>

        <button [class.active]="state.subscript" (mousedown)="exec($event, 'subscript')" title="Subscript">
             <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.subscript"/></svg>
        </button>
        <button [class.active]="state.superscript" (mousedown)="exec($event, 'superscript')" title="Superscript">
             <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.superscript"/></svg>
        </button>

        <div class="separator"></div>

        <button [class.active]="state.list === 'unordered'" (mousedown)="exec($event, 'insertUnorderedList')" title="Bullet List">
             <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.unorderedList"/></svg>
        </button>
        <button [class.active]="state.list === 'ordered'" (mousedown)="exec($event, 'insertOrderedList')" title="Numbered List">
             <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.orderedList"/></svg>
        </button>

        <div class="separator"></div>

        <label>
            T: <input type="color" (change)="execColor($event, 'foreColor')">
        </label>
        <label>
            Bg: <input type="color" (change)="execColor($event, 'hiliteColor')">
        </label>

        <div class="separator"></div>

        <select (change)="execSelect($event, 'fontName')" title="Font Family">
            <option value="Sans-Serif">Sans Serif</option>
            <option value="Serif">Serif</option>
            <option value="Monospace">Monospace</option>
        </select>
        <select (change)="execSelect($event, 'fontSize')" title="Font Size">
            <option value="1">Tiny</option>
            <option value="3">Normal</option>
            <option value="5">Large</option>
            <option value="7">Huge</option>
        </select>

        <div class="separator"></div>

        <select (change)="execSelect($event, 'insertOrderedList')" title="List Type">
             <option value="1">1, 2, 3</option>
             <option value="a">a, b, c</option>
             <option value="A">A, B, C</option>
             <option value="i">i, ii, iii</option>
             <option value="I">I, II, III</option>
        </select>

        <div class="separator"></div>
        <button (click)="close()" title="Close">
             <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path [attr.d]="icons.close"/></svg>
        </button>

      </div>
      <div #editorContainer></div>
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
  };

  // ControlValueAccessor callbacks
  onChange: (value: string) => void = () => {};
  onTouched: () => void = () => {};

  ngAfterViewInit() {
    this.editor = new EditorCore(this.editorContainer.nativeElement, {
      onChange: (html) => {
        this.onChange(html);
        this.onTouched(); // Mark as touched on change
      },
      onStateChange: (newState) => {
        this.state = newState;
        // Angular change detection will pick this up automatically if using Default strategy
        // otherwise might need ChangeDetectorRef
      },
      onClose: () => {
          this.closed.emit();
      }
    });

    if (this.initialValue) {
        this.editor.setHTML(this.initialValue);
    }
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

  setDisabledState?(isDisabled: boolean): void {
      // Could implement contentEditable = false here
  }

  exec(event: MouseEvent, cmd: string, value?: string) {
    event.preventDefault(); // Prevent focus loss
    this.editor?.execCmd(cmd, value);
  }

  execColor(event: Event, cmd: string) {
      const val = (event.target as HTMLInputElement).value;
      this.editor?.execCmd(cmd, val);
  }

  execSelect(event: Event, cmd: string) {
      const val = (event.target as HTMLSelectElement).value;
      this.editor?.execCmd(cmd, val);
  }

  close() {
      this.editor?.close();
  }
}
