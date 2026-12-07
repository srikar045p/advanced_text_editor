import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { EditorComponent } from './editor.component.js';

@NgModule({
  imports: [CommonModule, EditorComponent],
  exports: [EditorComponent]
})
export class EditorModule { }
