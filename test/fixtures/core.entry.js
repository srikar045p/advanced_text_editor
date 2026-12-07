import { EditorCore } from '@srikarp/advanced_text_editor';
// Same DOMPurify module the package imports (it is not bundled), used to prove our hooks stay private.
import DOMPurify from 'dompurify';
window.__appDOMPurify = DOMPurify;

// Tests drive the core directly through these globals.
window.EditorCore = EditorCore;
window.changes = [];
window.makeEditor = (initialValue) => {
  document.getElementById('root').innerHTML = '<div id="ed"></div>';
  window.changes = [];
  window.editor = new EditorCore(document.getElementById('ed'), {
    initialValue,
    onChange: (html) => window.changes.push(html),
  });
  return true;
};
/** Put a collapsed caret at the start of the first text node inside `selector`. */
window.caretIn = (selector, offset = 0) => {
  const el = document.querySelector(selector);
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const text = walker.nextNode();
  document.getElementById('ed').focus();
  const range = document.createRange();
  range.setStart(text, offset);
  range.collapse(true);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  return true;
};
window.ready = true;
