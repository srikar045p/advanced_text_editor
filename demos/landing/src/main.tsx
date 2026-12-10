import { StrictMode } from 'react';
import { hydrateRoot } from 'react-dom/client';
import '@srikarp/advanced_text_editor/styles';
import './site.css';
import './landing.css';
import App from './App.tsx';

// The HTML is prerendered at build time (scripts/prerender.mjs); React takes it over here.
hydrateRoot(
  document.getElementById('root')!,
  <StrictMode>
    <App />
  </StrictMode>,
);
