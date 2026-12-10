// Build-time rendering of the React demo page (see ../../scripts/prerender.mjs).
import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import App from './App.tsx';

export const renderApp = () => renderToString(<StrictMode><App /></StrictMode>);
