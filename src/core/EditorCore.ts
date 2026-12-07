import DOMPurify from 'dompurify';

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
}

export class EditorCore {
  private static defaultParagraphSet = false;
  private container: HTMLElement;
  private onChange?: (html: string) => void;
  private onStateChange?: (state: EditorState) => void;
  private onClose?: () => void;
  private boundHandleChange!: () => void;
  private boundHandleSelectionChange!: () => void;
  private boundHandleKeyDown!: (e: KeyboardEvent) => void;

  constructor(
    container: HTMLElement,
    options: {
      initialValue?: string;
      placeholder?: string;
      onChange?: (html: string) => void;
      onStateChange?: (state: EditorState) => void;
      onClose?: () => void;
    } = {}
  ) {
    this.container = container;
    this.onChange = options.onChange;
    this.onStateChange = options.onStateChange;
    this.onClose = options.onClose;

    this.init(options.placeholder);

    if (options.initialValue) {
      this.setHTML(options.initialValue);
    }
  }

  private init(placeholder?: string) {
    this.container.contentEditable = 'true';
    this.container.classList.add('editor-content');

    if (placeholder) {
      this.container.setAttribute('data-placeholder', placeholder);
    }

    // Ensure paragraphs on enter (global, only set once)
    if (!EditorCore.defaultParagraphSet) {
      document.execCommand('defaultParagraphSeparator', false, 'p');
      EditorCore.defaultParagraphSet = true;
    }

    // Bind handlers for later cleanup
    this.boundHandleChange = () => this.handleChange();
    this.boundHandleSelectionChange = () => this.handleSelectionChange();
    this.boundHandleKeyDown = (e: KeyboardEvent) => this.handleKeyDown(e);

    // Event Listeners
    this.container.addEventListener('input', this.boundHandleChange);
    this.container.addEventListener('keyup', this.boundHandleSelectionChange);
    this.container.addEventListener('mouseup', this.boundHandleSelectionChange);
    this.container.addEventListener('click', this.boundHandleSelectionChange);
    this.container.addEventListener('keydown', this.boundHandleKeyDown);
    this.container.addEventListener('blur', this.boundHandleChange);
  }

  private handleChange() {
    if (this.onChange) {
      this.onChange(this.getHTML());
    }
  }

  private handleSelectionChange() {
    if (this.onStateChange) {
      this.onStateChange(this.checkSelectionState());
    }
  }

  private handleKeyDown(e: KeyboardEvent) {
    if (e.key === 'Tab') {
      e.preventDefault();
      // Simple indent/outdent for lists
      if (e.shiftKey) {
        document.execCommand('outdent');
      } else {
        document.execCommand('indent');
      }
      this.handleSelectionChange();
    }
  }

  public execCmd(command: string, value: string | undefined = undefined) {
    // Focus back to editor before executing command to ensure it applies to selection
    // Note: This might be tricky if the click event on a toolbar button steals focus.
    // The Toolbar component should ideally use 'mousedown' with preventDefault()
    // or we programmatically refocus range.
    // For now, we assume the UI handles preventing focus loss or we restore it.
    this.container.focus();

    if (command === 'insertOrderedList' && value) {
        // execCommand can't set the list type, so we set the `type` attribute ourselves.
        // insertOrderedList TOGGLES, so only run it when the caret isn't already in an <ol>;
        // otherwise picking a style would remove the list instead of restyling it.
        let ol = this.findAncestorInEditor('OL');
        if (!ol) {
            document.execCommand('insertOrderedList', false);
            ol = this.findAncestorInEditor('OL');
        }
        if (ol) {
            ol.setAttribute('type', value);
        }
    } else {
        document.execCommand(command, false, value);
    }

    this.handleSelectionChange();
    this.handleChange();
  }

  /** Nearest ancestor of the caret with the given tag, limited to this editor's content. */
  private findAncestorInEditor(tagName: string): HTMLElement | null {
    const selection = window.getSelection();
    let node: Node | null = selection ? selection.anchorNode : null;
    while (node && node !== this.container) {
      if (node.nodeName === tagName) return node as HTMLElement;
      node = node.parentNode;
    }
    return null;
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

  public insertLink(url: string, text?: string) {
    this.container.focus();
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      if (text && range.collapsed) {
        // No selected text — insert a new anchor with the given text
        const anchor = document.createElement('a');
        anchor.href = DOMPurify.sanitize(url);
        anchor.textContent = text;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        range.insertNode(anchor);
        // Move cursor after the inserted link
        range.setStartAfter(anchor);
        range.collapse(true);
        selection.removeAllRanges();
        selection.addRange(range);
      } else {
        document.execCommand('createLink', false, DOMPurify.sanitize(url));
        // Set target on newly created link
        const sel = window.getSelection();
        if (sel && sel.anchorNode) {
          let node: Node | null = sel.anchorNode;
          while (node && node.nodeName !== 'A') {
            node = node.parentNode;
          }
          if (node) {
            (node as HTMLAnchorElement).target = '_blank';
            (node as HTMLAnchorElement).rel = 'noopener noreferrer';
          }
        }
      }
    }
    this.handleChange();
  }

  public getWordCount(): { words: number; characters: number } {
    const text = this.container.innerText || '';
    const trimmed = text.trim();
    return {
      words: trimmed ? trimmed.split(/\s+/).length : 0,
      characters: trimmed.length,
    };
  }

  public getHTML(): string {
    return DOMPurify.sanitize(this.container.innerHTML);
  }

  public setHTML(html: string) {
    this.container.innerHTML = DOMPurify.sanitize(html);
  }

  public checkSelectionState(): EditorState {
    const getAlignment = (): EditorState['alignment'] => {
      if (document.queryCommandState('justifyCenter')) return 'center';
      if (document.queryCommandState('justifyRight')) return 'right';
      if (document.queryCommandState('justifyFull')) return 'justify';
      return 'left';
    };

    const getHeading = (): string | null => {
      const val = document.queryCommandValue('formatBlock');
      return val || null;
    };

    return {
      bold: document.queryCommandState('bold'),
      italic: document.queryCommandState('italic'),
      underline: document.queryCommandState('underline'),
      strikethrough: document.queryCommandState('strikethrough'),
      subscript: document.queryCommandState('subscript'),
      superscript: document.queryCommandState('superscript'),
      list: document.queryCommandState('insertOrderedList')
        ? 'ordered'
        : document.queryCommandState('insertUnorderedList')
        ? 'unordered'
        : null,
      alignment: getAlignment(),
      heading: getHeading(),
    };
  }

  public destroy() {
    this.container.removeEventListener('input', this.boundHandleChange);
    this.container.removeEventListener('keyup', this.boundHandleSelectionChange);
    this.container.removeEventListener('mouseup', this.boundHandleSelectionChange);
    this.container.removeEventListener('click', this.boundHandleSelectionChange);
    this.container.removeEventListener('keydown', this.boundHandleKeyDown);
    this.container.removeEventListener('blur', this.boundHandleChange);
    this.container.contentEditable = 'false';
    this.container.classList.remove('editor-content');
  }
}
