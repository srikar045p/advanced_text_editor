// Build-time rendering of the landing and docs pages (see ../../scripts/prerender.mjs).
import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import App from './App.tsx';
import Docs from './Docs.tsx';

export const renderHome = () => renderToString(<StrictMode><App /></StrictMode>);
export const renderDocs = () => renderToString(<StrictMode><Docs /></StrictMode>);
