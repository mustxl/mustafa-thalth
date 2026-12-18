import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import './index.css';

const PRELOAD_RELOAD_KEY = 'chem3_preload_reload_ts';

function showPreMountFallback(message?: string) {
  const rootEl = document.getElementById('root');
  if (!rootEl || rootEl.childElementCount > 0) return;

  const wrapper = document.createElement('div');
  wrapper.setAttribute('dir', 'rtl');
  wrapper.style.cssText =
    'min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#f0f9ff;color:#0f172a;font-family:system-ui,-apple-system,sans-serif;text-align:center;';

  const card = document.createElement('div');
  card.style.cssText =
    'max-width:420px;width:100%;background:#ffffff;border:1px solid #cbd5e1;border-radius:16px;padding:24px;box-shadow:0 10px 30px rgba(15,23,42,0.08);';

  const title = document.createElement('h1');
  title.textContent = 'تعذر تحميل الصفحة على هذا المتصفح';
  title.style.cssText = 'margin:0 0 8px;font-size:18px;font-weight:700;';

  const desc = document.createElement('p');
  desc.textContent =
    message || 'يرجى إعادة تحميل الصفحة. إذا استمرت المشكلة، حدّث متصفح التلفزيون أو امسح ذاكرة التخزين المؤقت.';
  desc.style.cssText = 'margin:0 0 16px;font-size:14px;color:#475569;line-height:1.6;';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'إعادة التحميل';
  btn.style.cssText =
    'min-height:44px;padding:10px 20px;border:none;border-radius:12px;background:#0284c7;color:#ffffff;font-size:14px;font-weight:700;cursor:pointer;';
  btn.onclick = () => window.location.reload();

  card.appendChild(title);
  card.appendChild(desc);
  card.appendChild(btn);
  wrapper.appendChild(card);
  rootEl.appendChild(wrapper);
}

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    try {
      const lastReload = Number(window.sessionStorage.getItem(PRELOAD_RELOAD_KEY) || '0');
      const now = Date.now();
      if (!Number.isFinite(lastReload) || now - lastReload > 15_000) {
        event.preventDefault();
        window.sessionStorage.setItem(PRELOAD_RELOAD_KEY, String(now));
        window.location.reload();
        return;
      }
    } catch {
      // Ignore storage restrictions
    }
    showPreMountFallback('تم تحديث التطبيق. اضغط إعادة التحميل لفتح أحدث نسخة.');
  });

  const scheduleFallbackCheck = () => {
    window.setTimeout(() => {
      showPreMountFallback();
    }, 150);
  };

  window.addEventListener('error', (event) => {
    if (event.target === window) {
      scheduleFallbackCheck();
    }
  });

  window.addEventListener('unhandledrejection', () => {
    scheduleFallbackCheck();
  });
}

try {
  registerSW({
    immediate: true,
    onRegisterError() {
      // Ignore restricted Service Worker environments (e.g. Smart TVs)
    },
  });
} catch {
  // Ignore unsupported Service Worker environments
}

const rootEl = document.getElementById('root');
if (rootEl) {
  try {
    createRoot(rootEl).render(
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    );
  } catch {
    showPreMountFallback();
  }
}

