import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../aviary-kit/fonts';
import { App } from './App.js';
import './index.css';

// A page chunk that is gone: the console was upgraded while this tab was open. The page itself is
// never cached, so a reload gets the new chunks. Once a minute at most, in case they really fail.
window.addEventListener('vite:preloadError', (event) => {
  const key = 'telescope:chunk-reload';
  try {
    if (Date.now() - Number(sessionStorage.getItem(key)) < 60_000) return;
    sessionStorage.setItem(key, String(Date.now()));
  } catch {
    return; // Nowhere to remember the attempt: show the error rather than risk a reload loop.
  }
  event.preventDefault();
  window.location.reload();
});

const root = document.getElementById('root');
if (root)
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
