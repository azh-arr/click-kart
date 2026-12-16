import { useEffect } from 'react';
import { RefreshCw, WifiOff, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useApp } from '../context/AppContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function PWAController() {
  const isOnline = useOnlineStatus();
  const { showToast } = useApp();
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      // Periodically check for safe background updates when online
      setInterval(() => {
        if (navigator.onLine) {
          registration.update().catch(() => {});
        }
      }, 60 * 60 * 1000);
    },
    onRegisterError(error) {
      console.error('ClickKart service worker registration failed:', error);
    },
  });

  useEffect(() => {
    const onInstalled = () => {
      showToast('ClickKart installed! Launch it anytime from your home screen.', 'success');
    };
    window.addEventListener('appinstalled', onInstalled);
    return () => window.removeEventListener('appinstalled', onInstalled);
  }, [showToast]);

  return (
    <>
      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[calc(4rem+env(safe-area-inset-bottom))] md:bottom-4 left-4 z-40 flex items-center gap-2 rounded-lg bg-slate-900 text-white px-3 py-2 text-xs font-medium shadow-lg border border-slate-700 max-w-[calc(100vw-2rem)]"
        >
          <WifiOff className="w-3.5 h-3.5 text-yellow-400 shrink-0" />
          <span className="truncate">Offline Mode — Showing cached ClickKart catalog</span>
        </div>
      )}

      {needRefresh && (
        <div
          role="alert"
          className="fixed top-[calc(4.5rem+env(safe-area-inset-top))] right-4 z-50 flex items-center gap-3 rounded-xl bg-white text-slate-900 px-4 py-3 shadow-xl border border-teal-200 max-w-sm"
        >
          <RefreshCw className="w-4 h-4 text-teal-700 shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="text-xs font-bold text-slate-900">Update available</div>
            <div className="text-[11px] text-slate-600">Refresh to load the latest ClickKart version.</div>
          </div>
          <button
            type="button"
            onClick={() => updateServiceWorker(true)}
            className="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold shrink-0 cursor-pointer"
          >
            Update
          </button>
          <button
            type="button"
            onClick={() => setNeedRefresh(false)}
            aria-label="Dismiss update notification"
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </>
  );
}
