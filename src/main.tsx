import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { FirebaseErrorBoundary } from './components/FirebaseErrorBoundary';
import { AppSettingsProvider } from './context/AppSettingsContext';
import './index.css';

if (typeof window !== 'undefined') {
  const isInIframe = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();

  // Auto-recover once if a stale cached HTML tries to import a replaced asset chunk
  const trySingleReloadRecovery = () => {
    try {
      const key = 'alias_chunk_reload_at';
      const last = Number(sessionStorage.getItem(key) || '0');
      if (!last || Date.now() - last > 15000) {
        sessionStorage.setItem(key, String(Date.now()));
        window.location.reload();
      }
    } catch {
      // ignore sessionStorage errors
    }
  };

  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    trySingleReloadRecovery();
  });

  window.addEventListener('unhandledrejection', (event) => {
    const msg = String(event?.reason?.message || event?.reason || '');
    if (/dynamically imported module|loading chunk|failed to fetch/i.test(msg)) {
      trySingleReloadRecovery();
    }
  });

  const isPreviewRunApp = /(^|\.)run\.app$/i.test(window.location.hostname || '');

  if ('serviceWorker' in navigator) {
    if (import.meta.env.PROD && !isInIframe && !isPreviewRunApp) {
      registerSW({
        immediate: true,
        onRegisterError() {
          // Ignore silent SW registration issues
        },
      });
    } else {
      // Unregister service workers in dev, iframes, and *.run.app shared preview URLs
      // so Cloud Run Cookie-check proxies and fresh builds never collide with cached SW assets.
      navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => {
          if (registrations.length > 0) {
            return Promise.all(registrations.map((reg) => reg.unregister()));
          }
          return undefined;
        })
        .catch(() => {});

      if ('caches' in window) {
        caches
          .keys()
          .then((keys) =>
            Promise.all(
              keys
                .filter((k) => /workbox|precache|vite-pwa/i.test(k))
                .map((k) => caches.delete(k))
            )
          )
          .catch(() => {});
      }
    }
  }
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <FirebaseErrorBoundary>
      <AppSettingsProvider>
        <App />
      </AppSettingsProvider>
    </FirebaseErrorBoundary>
  );
}
