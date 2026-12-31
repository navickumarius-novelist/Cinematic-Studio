import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/400-italic.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import './styles/base.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './App';
import { startSaving } from './saving/useStudio';

const root = document.getElementById('root');
if (!root) throw new Error('The page has no #root element');

startSaving();
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
