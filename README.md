# Universal Advanced Text Editor

A powerful, framework-agnostic rich text editor library designed with a "Write Once, Wrap Twice" philosophy. It features a lightweight vanilla TypeScript core wrapped in native components for both **React** and **Angular**.

## Features

-   **Universal Core**: Logic shared across frameworks ensures consistent behavior.
-   **Rich Formatting**: Bold, Italic, Underline, Strikethrough, Sub/Superscript.
-   **Advanced Lists**: Ordered (1, a, A, i, I) and Unordered lists.
-   **Typography**: Font Family and Size selection.
-   **Colors**: Text and Background highlight colors.
-   **Sanitization**: Built-in XSS protection using `DOMPurify`.
-   **Native Wrappers**: First-class support for React refs/props and Angular Forms (ControlValueAccessor).

## Installation

Install the package via NPM:

```bash
npm install srikarp/advanced_text_editor
```

You will also need the peer dependencies if they are not already installed:

**Supported Versions:**
- **Angular:** >=12.0.0 (Supports Ivy and View Engine via proper ESM configuration)
- **React:** >=16.8.0
- **Node.js:** >=14 (Required for build tools in older Angular versions)

```bash
# For React
npm install react react-dom

# For Angular
npm install @angular/core @angular/common @angular/forms rxjs
```

## Styling

To ensure the editor renders correctly, you must import the CSS file.

**In your global CSS/SCSS or root component:**

```css
@import "@srikarp/advanced_text_editor/styles";
```

Or via a bundler (like Webpack/Vite):

```javascript
import "@srikarp/advanced_text_editor/styles";
```

---

## React Usage

Import the `AdvancedEditor` component from the React entry point.

```tsx
import React, { useState } from 'react';
import { AdvancedEditor } from '@srikarp/advanced_text_editor/react';
import '@srikarp/advanced_text_editor/styles'; // Don't forget the styles!

const App = () => {
  const [content, setContent] = useState('<p>Hello World</p>');

  const handleSave = () => {
    console.log('Saved content:', content);
  };

  return (
    <div style={{ padding: '20px' }}>
      <h1>React Editor Example</h1>

      <AdvancedEditor
        initialValue={content}
        onChange={(newHtml) => setContent(newHtml)}
        onClose={handleSave}
      />

      <div style={{ marginTop: '20px' }}>
        <h3>Preview:</h3>
        <div dangerouslySetInnerHTML={{ __html: content }} />
      </div>
    </div>
  );
};

export default App;
```

### React Props

| Prop | Type | Description |
|------|------|-------------|
| `initialValue` | `string` | The initial HTML content of the editor. |
| `onChange` | `(html: string) => void` | Callback fired whenever content changes. |
| `onClose` | `() => void` | Callback fired when the "Close" (X) button is clicked. |
| `className` | `string` | Optional CSS class for the wrapper. |

---

## Angular Usage

The library provides an `EditorModule` and `EditorComponent`. It fully supports Angular Forms (`ngModel` and `FormControl`).

**1. Import the Module**

You can import the `EditorModule` (for NgModule-based apps) or `EditorComponent` (for Standalone apps).

**Option A: Using NgModule**

In your `app.module.ts`:

```typescript
import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { EditorModule } from '@srikarp/advanced_text_editor/angular'; // Import

import { AppComponent } from './app.component';

@NgModule({
  declarations: [AppComponent],
  imports: [
    BrowserModule,
    FormsModule,
    ReactiveFormsModule,
    EditorModule // Add to imports
  ],
  bootstrap: [AppComponent]
})
export class AppModule { }
```

**Option B: Using Standalone Component**

In your standalone component:

```typescript
import { Component } from '@angular/core';
import { EditorComponent } from '@srikarp/advanced_text_editor/angular';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [EditorComponent],
  template: `...`
})
export class AppComponent {}
```

**2. Use in Template**

```html
<!-- app.component.html -->
<div class="container">
  <h1>Angular Editor Example</h1>

  <!-- Template-driven forms -->
  <advanced-editor
    [(ngModel)]="editorContent"
    (closed)="onEditorClosed()"
  ></advanced-editor>

  <h3>Preview:</h3>
  <div [innerHTML]="editorContent"></div>
</div>
```

**3. Component Logic**

```typescript
// app.component.ts
import { Component } from '@angular/core';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
})
export class AppComponent {
  editorContent = '<p>Initial content for Angular</p>';

  onEditorClosed() {
    console.log('Editor closed. Saving content:', this.editorContent);
  }
}
```

### Angular Inputs/Outputs

| Property | Type | Description |
|----------|------|-------------|
| `ngModel` | `string` | Two-way binding for the editor content. |
| `(closed)` | `EventEmitter<void>` | Event emitted when the "Close" (X) button is clicked. |

---

## License

ISC
