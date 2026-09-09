import { BrowserRouter } from 'react-router-dom';
import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { LangProvider } from './i18n';
import './index.css';

const originalError = console.error;
console.error = (...args) => {
  if (typeof args[0] === 'string' && args[0].includes('two children with the same key')) {
    originalError("DUPLICATE KEY ERROR ARGS:", ...args);
    originalError(new Error("Duplicate key stack trace").stack);
  } else {
    originalError(...args);
  }
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter><LangProvider><App /></LangProvider></BrowserRouter>
  </StrictMode>,
);

// PWA: ลงทะเบียน service worker เฉพาะ production (dev ใช้ Vite HMR)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('SW registration failed', err));
  });
}
