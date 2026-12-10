// Angular fixture. Uses the published, partially compiled library; @angular/compiler
// JIT-links it at runtime the same way a consumer's build links it.
import '@angular/compiler';
import 'zone.js';
import { Component, PLATFORM_ID, ApplicationRef, NgZone, ChangeDetectorRef, inject } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { NgIf } from '@angular/common';
import { EditorComponent } from '@srikarp/advanced_text_editor/angular';
// The class an app imports from the package root, to check `instanceof` on the component's errors.
import { ImageError } from '@srikarp/advanced_text_editor';

const w = window as any;
w.RootImageError = ImageError;

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [EditorComponent, FormsModule, ReactiveFormsModule, NgIf],
  template: `
    <section id="reactive"><advanced-editor [formControl]="ctrl"></advanced-editor></section>
    <section id="preview"><advanced-editor [formControl]="previewCtrl" previewOnClose [open]="previewOpen" (opened)="previewEvents.push('open'); previewOpen = previewControlled ? previewOpen : undefined" (closed)="previewEvents.push('close')"></advanced-editor></section>
    <section id="model"><advanced-editor [(ngModel)]="html" [placeholder]="modelPlaceholder" [fontSizes]="fontSizes" [tooltips]="tooltips" (closed)="closedCount = closedCount + 1" (imageError)="imageErrors.push($event)"></advanced-editor></section>
    <pre id="closed-count">{{ closedCount }}</pre>
    <pre id="model-value">{{ html }}</pre>
    <section id="blur"><advanced-editor [formControl]="blurCtrl" placeholder="Blur" resizable [maxHeight]="blurMax"></advanced-editor></section>
    <section id="limit"><advanced-editor [formControl]="limitCtrl" [maxLength]="limitMax" [showWordCount]="false" fullscreenButton (fullscreenChange)="fullscreenEvents.push($event)" (limitReached)="limitHits.push($event.limit)"></advanced-editor></section>
    <section id="fs-temp" *ngIf="showTempEditor"><advanced-editor fullscreenButton placeholder="Temporary"></advanced-editor></section>
    <button id="outside" type="button">outside</button>
  `,
})
class AppComponent {
  // Reactive control: Angular calls writeValue / setDisabledState BEFORE the editor's view exists.
  ctrl = new FormControl<string | null>(w.initialControl?.value ?? '<p>Initial <b>control</b> value</p>');
  html = '<p>From ngModel</p>';
  closedCount = 0;
  imageErrors: unknown[] = [];
  modelPlaceholder = 'Model';
  blurMax: number | string = 250;
  tooltips = true;
  fontSizes = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 72];
  // Angular 21+ is zoneless by default: plain property changes need markForCheck().
  cdr = inject(ChangeDetectorRef);
  // updateOn: 'blur' — value must only be committed when the editor loses focus.
  blurCtrl = new FormControl<string | null>('<p>Blur</p>', { updateOn: 'blur' });
  previewCtrl = new FormControl<string | null>('<p>Preview <a href="https://example.com/" target="_blank" rel="noopener noreferrer">link</a></p>');
  previewOpen: boolean | undefined = undefined;
  previewControlled = false;
  previewEvents: string[] = [];
  // maxLength (1.5.0): the starting value is over the limit, so the control starts invalid.
  limitCtrl = new FormControl<string | null>('<p>abcdefghijkl</p>');
  limitMax = 10;
  limitHits: string[] = [];
  fullscreenEvents: boolean[] = [];
  showTempEditor = true;
  constructor() {
    if (w.initialControl?.disabled) this.ctrl.disable();
    w.ctrl = this.ctrl;
    w.blurCtrl = this.blurCtrl;
    w.previewCtrl = this.previewCtrl;
    w.limitCtrl = this.limitCtrl;
    w.app = this;
  }
}

const params = new URLSearchParams(location.hash.slice(1));
w.initialControl = { disabled: params.get('disabled') === '1', value: params.has('value') ? params.get('value') : undefined };
const providers = params.get('platform') === 'server' ? [{ provide: PLATFORM_ID, useValue: 'server' }] : [];

bootstrapApplication(AppComponent, { providers })
  .then((ref) => {
    w.tick = () => ref.injector.get(ApplicationRef).tick();
    // Run a change inside Angular's zone, like an app event handler would.
    w.run = (fn: () => void) => ref.injector.get(NgZone).run(fn);
    w.ready = true;
  })
  .catch((err) => {
    w.bootError = String(err && err.stack || err);
    w.ready = true;
  });
