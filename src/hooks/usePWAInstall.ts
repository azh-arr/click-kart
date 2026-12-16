import { useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type InstallStatus = 'idle' | 'installing' | 'installed' | 'dismissed';

interface PWAStoreState {
  deferredPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
  isIOS: boolean;
  installStatus: InstallStatus;
}

const listeners = new Set<() => void>();

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: window-controls-overlay)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function detectIOS(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  const isIOSUA = /iphone|ipad|ipod/.test(ua);
  const isIPadOS = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return isIOSUA || isIPadOS;
}

let store: PWAStoreState = {
  deferredPrompt: null,
  isInstalled: detectStandalone(),
  isIOS: detectIOS(),
  installStatus: detectStandalone() ? 'installed' : 'idle',
};

let initialized = false;

function notify() {
  listeners.forEach((l) => l());
}

function initPWAListeners() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  const mediaQuery = window.matchMedia('(display-mode: standalone)');
  const syncStandalone = () => {
    const installed = detectStandalone();
    if (installed !== store.isInstalled) {
      store = {
        ...store,
        isInstalled: installed,
        installStatus: installed ? 'installed' : store.installStatus,
        deferredPrompt: installed ? null : store.deferredPrompt,
      };
      notify();
    }
  };

  const handleBeforeInstallPrompt = (e: Event) => {
    e.preventDefault();
    store = {
      ...store,
      deferredPrompt: e as BeforeInstallPromptEvent,
    };
    notify();
  };

  const handleAppInstalled = () => {
    store = {
      ...store,
      deferredPrompt: null,
      isInstalled: true,
      installStatus: 'installed',
    };
    notify();
  };

  window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  window.addEventListener('appinstalled', handleAppInstalled);
  mediaQuery.addEventListener?.('change', syncStandalone);
}

if (typeof window !== 'undefined') {
  initPWAListeners();
}

export function usePWAInstall() {
  const [state, setState] = useState<PWAStoreState>(store);

  useEffect(() => {
    initPWAListeners();
    const onChange = () => setState(store);
    listeners.add(onChange);
    setState(store);
    return () => {
      listeners.delete(onChange);
    };
  }, []);

  const install = async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const promptEvent = store.deferredPrompt;
    if (!promptEvent) return 'unavailable';
    store = { ...store, installStatus: 'installing' };
    notify();
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === 'accepted') {
        store = {
          ...store,
          deferredPrompt: null,
          isInstalled: true,
          installStatus: 'installed',
        };
      } else {
        store = {
          ...store,
          installStatus: 'dismissed',
        };
      }
      notify();
      return outcome;
    } catch {
      store = { ...store, installStatus: 'idle' };
      notify();
      return 'unavailable';
    }
  };

  return {
    isInstallable: !!state.deferredPrompt && !state.isInstalled,
    isInstalled: state.isInstalled,
    isIOS: state.isIOS,
    installStatus: state.installStatus,
    install,
  };
}
