import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@srikarp/advanced_text_editor/styles';
import './site.css';
import './landing.css';
import App from './App.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
