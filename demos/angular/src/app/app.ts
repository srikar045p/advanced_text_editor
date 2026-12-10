import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { EditorComponent } from '@srikarp/advanced_text_editor/angular';
import type { ImageError, LimitInfo, PasteMode } from '@srikarp/advanced_text_editor';
import pkg from '../../package.json';
import {
  EDITOR_PACKAGE,
  LINKS,
  NOTE_HTML,
  SAMPLE_HTML,
  UNSAFE_HTML,
  USAGE_SNIPPET,
  copyHtml,
  copyText,
  isDark,
  setDark,
} from './demo-content';

type OutputTab = 'rendered' | 'html';

@Component({
  selector: 'app-root',
  imports: [ReactiveFormsModule, FormsModule, EditorComponent],
  templateUrl: './app.html',
})
export class App {
  private readonly sanitizer = inject(DomSanitizer);

  protected readonly links = LINKS;
  protected readonly packageName = EDITOR_PACKAGE;
  protected readonly version = pkg.dependencies[EDITOR_PACKAGE];
  protected readonly unsafeHtml = UNSAFE_HTML;
  protected readonly usage = USAGE_SNIPPET;

  // Reactive form control: the editor's value is sanitized HTML, "" when empty.
  protected readonly body = new FormControl(SAMPLE_HTML, { nonNullable: true, validators: [Validators.required] });
  protected readonly value = toSignal(this.body.valueChanges, { initialValue: this.body.value });
  protected readonly status = toSignal(this.body.statusChanges, { initialValue: this.body.status });

  // Options shown in the controls row.
  protected readonly pasteMode = signal<PasteMode>('clean');
  protected readonly maxWords = signal<number | undefined>(undefined);
  protected readonly fullscreenButton = signal(true);
  protected readonly resizable = signal(true);
  protected readonly readOnly = signal(false);

  protected readonly tab = signal<OutputTab>('rendered');
  protected readonly message = signal('');
  protected readonly dark = signal(isDark());
  protected readonly copied = signal('');

  // Template-driven form example.
  protected note = NOTE_HTML;

  // Angular's [innerHTML] sanitizer strips style attributes (colours, table borders, image sizes).
  // The editor's output is already sanitized with DOMPurify, so it is safe to trust here.
  // HTML from your own API or database is not: sanitize it first (see the package's Recipes guide).
  protected readonly rendered = computed<SafeHtml>(() => this.sanitizer.bypassSecurityTrustHtml(this.value()));
  protected readonly words = computed(() => {
    const text = this.value().replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').trim();
    return text ? text.split(/\s+/).length : 0;
  });

  protected setMaxWords(value: string): void {
    this.maxWords.set(value ? Number(value) : undefined);
  }

  protected setReadOnly(on: boolean): void {
    this.readOnly.set(on);
    if (on) this.body.disable();
    else this.body.enable();
  }

  protected onLimit(info: LimitInfo): void {
    this.message.set(`Edit undone: the ${info.limit === 'maxWords' ? 'word' : 'character'} limit is ${info.max}.`);
  }

  protected onImageError(error: ImageError): void {
    this.message.set(`Image refused (${error.code}): ${error.message}`);
  }

  protected reset(): void {
    this.body.setValue(SAMPLE_HTML);
    this.message.set('');
  }

  protected toggleTheme(): void {
    const next = !this.dark();
    setDark(next);
    this.dark.set(next);
  }

  protected async copyUnsafe(): Promise<void> {
    this.flash((await copyHtml(UNSAFE_HTML)) ? 'unsafe' : 'unsafe-failed');
  }

  protected async copy(text: string, key: string): Promise<void> {
    this.flash((await copyText(text)) ? key : `${key}-failed`);
  }

  private flash(key: string): void {
    this.copied.set(key);
    setTimeout(() => this.copied() === key && this.copied.set(''), 2000);
  }
}
