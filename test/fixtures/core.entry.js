import { EditorCore, normalizeImageLimits, normalizeEmbeddedImageSize } from '@srikarp/advanced_text_editor';
window.normalizeImageLimits = normalizeImageLimits;
window.normalizeEmbeddedImageSize = normalizeEmbeddedImageSize;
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
    ...(window.editorOptions || {}), // set by a test before makeEditor (e.g. image upload)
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
/** Select the characters [start, end) of the editor's text (textContent order). */
window.selectChars = (start, end) => {
  const ed = document.getElementById('ed');
  const walker = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let pos = 0, startSet = false;
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    const len = t.data.length;
    if (!startSet && start <= pos + len && (start < pos + len || !t.nextSibling)) { range.setStart(t, start - pos); startSet = true; }
    if (startSet && end <= pos + len) { range.setEnd(t, end - pos); break; }
    pos += len;
  }
  ed.focus();
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  return sel.toString();
};
window.ready = true;
