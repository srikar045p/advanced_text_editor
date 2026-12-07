import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AdvancedEditor } from '@srikarp/advanced_text_editor/react';

function App() {
  // The "controlled" pattern from the README: onChange output fed back as initialValue.
  const [content, setContent] = useState('<p>Hello</p>');
  window.setContent = setContent;
  return (
    <>
      <AdvancedEditor initialValue={content} onChange={setContent} />
      <pre id="value">{content}</pre>
    </>
  );
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
window.ready = true;
