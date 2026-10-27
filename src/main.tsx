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

/**
 * เอาหน้าโหลดตัวแรกใน index.html ออกเมื่อ React ขึ้นแล้ว
 *
 * ระหว่างที่ยังรอข้อมูลห้อง App จะวาด SplashScreen ซึ่งหน้าตาเหมือนกันทับไว้ให้แทน
 * การสลับจึงมองไม่เห็น · รอหนึ่งเฟรมก่อน เพื่อให้ React วาดเสร็จก่อนที่อันนี้จะเริ่มจาง
 */
requestAnimationFrame(() => {
  const splash = document.getElementById('splash');
  if (!splash) return;
  splash.classList.add('is-done');
  setTimeout(() => splash.remove(), 600);
});

// PWA: ลงทะเบียน service worker เฉพาะ production (dev ใช้ Vite HMR)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('SW registration failed', err));
  });
}
