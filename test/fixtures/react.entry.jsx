import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AdvancedEditor } from '@srikarp/advanced_text_editor/react';

function App() {
  // The "controlled" pattern from the README: onChange output fed back as initialValue.
  const [content, setContent] = useState('<p>Hello</p>');
  const [fontSizes, setFontSizes] = useState(undefined);
  const [height, setHeight] = useState({});
  const [tooltips, setTooltips] = useState(true);
  const [colorProps, setColorProps] = useState({});
  const [previewProps, setPreviewProps] = useState({});
  const [imageProps, setImageProps] = useState({});
  window.setImageProps = setImageProps;
  window.setPreview = setPreviewProps;
  window.events = window.events || [];
  window.setColorProps = setColorProps;
  window.setTooltips = setTooltips;
  window.setHeight = setHeight;
  window.setContent = setContent;
  window.setFontSizes = setFontSizes;
  return (
    <>
      <AdvancedEditor initialValue={content} onChange={setContent} fontSizes={fontSizes} tooltips={tooltips} {...height} {...colorProps} {...previewProps} {...imageProps}
        onOpen={previewProps.previewOnClose ? () => window.events.push('open') : undefined}
        onClose={previewProps.previewOnClose ? () => window.events.push('close') : undefined} />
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
