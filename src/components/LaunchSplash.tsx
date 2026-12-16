import { useEffect, useState } from 'react';

export function LaunchSplash() {
  const [visible, setVisible] = useState(true);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      setVisible(false);
      return;
    }

    const fadeTimer = setTimeout(() => setFading(true), 280);
    const removeTimer = setTimeout(() => setVisible(false), 580);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(removeTimer);
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-white transition-opacity duration-300 pointer-events-none ${
        fading ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <div className="flex flex-col items-center px-6">
        <div className="w-20 h-20 rounded-2xl bg-yellow-400 text-teal-950 flex items-center justify-center font-display font-extrabold text-4xl shadow-lg ring-4 ring-teal-700/10">
          C
        </div>
        <div className="mt-4 font-display font-extrabold text-2xl tracking-tight text-slate-900">
          ClickKart
        </div>
        <div className="mt-1 text-xs font-medium text-slate-500">
          Shop Smart. Shop Everything.
        </div>
        <div className="mt-6 w-32 h-1 rounded-full bg-slate-200 overflow-hidden">
          <div className="h-full w-1/2 rounded-full bg-teal-700 animate-pulse" />
        </div>
      </div>
    </div>
  );
}
