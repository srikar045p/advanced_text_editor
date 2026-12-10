import React, { useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { AdvancedEditor } from '@srikarp/advanced_text_editor/react';
// The class an app imports from the package root, to check `instanceof` on the component's errors.
import { ImageError } from '@srikarp/advanced_text_editor';
window.RootImageError = ImageError;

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
  // Ready once the app has rendered (the setters above exist), not when this module ran.
  useEffect(() => { window.ready = true; }, []);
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
