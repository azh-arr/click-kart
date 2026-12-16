import { useState } from 'react';
import { CheckCircle2, Download, Share, Smartphone, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'card' | 'footer';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, installStatus, install } = usePWAInstall();
  const { showToast } = useApp();
  const [guideOpen, setGuideOpen] = useState(false);

  const handleInstallClick = async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'dismissed') {
        showToast('Installation dismissed. You can install ClickKart anytime from the header or Account page.', 'info');
      }
      return;
    }
    setGuideOpen(true);
  };

  // Never display an install button in Header or Footer when already running as an installed PWA
  if (isInstalled && variant !== 'card') {
    return null;
  }

  if (variant === 'header') {
    if (!isInstallable && !isIOS) {
      return null;
    }

    return (
      <>
        <button
          type="button"
          onClick={handleInstallClick}
          disabled={installStatus === 'installing'}
          title="Install ClickKart App"
          aria-label="Install ClickKart App"
          className="flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg bg-teal-800/90 hover:bg-teal-900 border border-teal-500/40 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <Download className="w-4 h-4 text-yellow-300 shrink-0" />
          <span className="hidden sm:inline">{installStatus === 'installing' ? 'Installing...' : 'Install App'}</span>
        </button>

        {guideOpen && <InstallGuideModal isIOS={isIOS} onClose={() => setGuideOpen(false)} />}
      </>
    );
  }

  if (variant === 'footer') {
    return (
      <>
        <button
          type="button"
          onClick={handleInstallClick}
          className="inline-flex items-center gap-1.5 hover:text-white transition-colors text-left cursor-pointer"
        >
          <Smartphone className="w-3.5 h-3.5 text-yellow-400 shrink-0" />
          <span>{isInstallable ? 'Install ClickKart App' : 'Get ClickKart App'}</span>
        </button>
        {guideOpen && <InstallGuideModal isIOS={isIOS} onClose={() => setGuideOpen(false)} />}
      </>
    );
  }

  // AccountView / Card variant
  if (isInstalled) {
    return (
      <div className="bg-teal-50 border border-teal-200 rounded-2xl p-5 flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0">
          <CheckCircle2 className="w-5 h-5" />
        </div>
        <div>
          <div className="text-sm font-semibold text-teal-950">ClickKart App Installed</div>
          <p className="text-xs text-teal-800 mt-0.5">
            You are running ClickKart in standalone app mode with offline catalog support.
          </p>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-yellow-400 text-teal-950 flex items-center justify-center font-display font-extrabold text-lg shrink-0 shadow-xs">
            C
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Install ClickKart App</h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {isInstallable
                ? 'Add ClickKart to your home screen or desktop for faster launch and full-screen shopping.'
                : isIOS
                ? 'Add ClickKart to your iPhone or iPad Home Screen via Safari.'
                : 'Install ClickKart directly from supported browsers (Chrome, Edge, Android) for an app-like experience.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleInstallClick}
          disabled={installStatus === 'installing'}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer min-h-[44px]"
        >
          <Download className="w-4 h-4 text-yellow-300" />
          <span>
            {installStatus === 'installing'
              ? 'Installing...'
              : isInstallable
              ? 'Install ClickKart'
              : isIOS
              ? 'Install on iOS'
              : 'How to Install'}
          </span>
        </button>
      </div>
      {guideOpen && <InstallGuideModal isIOS={isIOS} onClose={() => setGuideOpen(false)} />}
    </>
  );
}

function InstallGuideModal({ isIOS, onClose }: { isIOS: boolean; onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-guide-title"
    >
      <div className="w-full max-w-sm rounded-2xl bg-white text-slate-900 p-6 shadow-2xl border border-slate-200">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-yellow-400 text-teal-950 flex items-center justify-center font-display font-extrabold text-lg shrink-0">
              C
            </span>
            <div>
              <h3 id="pwa-install-guide-title" className="text-base font-bold text-slate-900">
                {isIOS ? 'Install ClickKart on iPhone / iPad' : 'Install ClickKart App'}
              </h3>
              <p className="text-xs text-slate-500">Shop Smart. Shop Everything.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install instructions"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isIOS ? (
          <ol className="mt-4 space-y-2.5 text-sm text-slate-700">
            <li className="flex items-start gap-2.5">
              <span className="w-5 h-5 rounded-full bg-teal-50 text-teal-700 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                1
              </span>
              <span>
                Tap the <strong className="inline-flex items-center gap-1 text-slate-900">Share <Share className="w-3.5 h-3.5 text-teal-700" /></strong> button in Safari&apos;s toolbar.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="w-5 h-5 rounded-full bg-teal-50 text-teal-700 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                2
              </span>
              <span>
                Scroll down and tap <strong className="text-slate-900">Add to Home Screen</strong>.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="w-5 h-5 rounded-full bg-teal-50 text-teal-700 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                3
              </span>
              <span>
                Tap <strong className="text-slate-900">Add</strong> in the top corner to launch ClickKart like an app.
              </span>
            </li>
          </ol>
        ) : (
          <div className="mt-4 space-y-2.5 text-sm text-slate-700">
            <p className="text-xs leading-relaxed text-slate-600">
              Your current browser session did not trigger the automatic install prompt yet. You can still install ClickKart manually:
            </p>
            <ul className="space-y-2 text-xs text-slate-700 list-disc pl-4">
              <li>
                <strong>Android (Chrome / Edge):</strong> Open the browser menu (⋮) and tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
              </li>
              <li>
                <strong>Desktop (Chrome / Edge):</strong> Click the <strong>Install</strong> icon in the right side of the address bar.
              </li>
            </ul>
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="mt-5 w-full min-h-[44px] rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors cursor-pointer"
        >
          Got it
        </button>
      </div>
    </div>
  );
}
