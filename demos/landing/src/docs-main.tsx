import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './site.css';
import './docs.css';
import Docs from './Docs.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Docs />
  </StrictMode>,
);
