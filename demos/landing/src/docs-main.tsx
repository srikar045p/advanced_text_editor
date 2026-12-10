import { StrictMode } from 'react';
import { hydrateRoot } from 'react-dom/client';
import './site.css';
import './docs.css';
import Docs from './Docs.tsx';

// The HTML is prerendered at build time (scripts/prerender.mjs); React takes it over here.
hydrateRoot(
  document.getElementById('root')!,
  <StrictMode>
    <Docs />
  </StrictMode>,
);
