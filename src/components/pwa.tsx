'use client';
import { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

export function PwaRegister() {
  useEffect(() => {
    if ('serviceWorker' in navigator && window.location.protocol === 'https:') {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
  }, []);
  return null;
}

/** "Install app" button. Chrome/Edge/Android use the install prompt; iPhone and iPad get the Add to Home Screen steps. */
export function InstallButton({ className = '' }: { className?: string }) {
  const [evt, setEvt] = useState<InstallEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [installed, setInstalled] = useState(true);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
    setInstalled(standalone);
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    const before = (e: Event) => { e.preventDefault(); setEvt(e as InstallEvent); };
    const done = () => { setInstalled(true); setEvt(null); };
    window.addEventListener('beforeinstallprompt', before);
    window.addEventListener('appinstalled', done);
    return () => { window.removeEventListener('beforeinstallprompt', before); window.removeEventListener('appinstalled', done); };
  }, []);

  if (installed || (!evt && !ios)) return null;
  const click = async () => {
    if (evt) {
      await evt.prompt();
      await evt.userChoice.catch(() => undefined);
      setEvt(null);
    } else setHelp(true);
  };
  return (
    <>
      <button type="button" onClick={click} className={`btn-secondary btn-sm ${className}`} title="Install the app on this device">
        <Download className="h-4 w-4" /> <span>Install app</span>
      </button>
      {help && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-4 pb-20 sm:items-center" onClick={() => setHelp(false)}>
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-semibold text-slate-900">Install on iPhone or iPad</h2>
              <button type="button" onClick={() => setHelp(false)} aria-label="Close"><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-700">
              <li>Open this page in <strong>Safari</strong>.</li>
              <li>Tap the <Share className="mx-1 inline h-4 w-4" /> <strong>Share</strong> button.</li>
              <li>Choose <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</li>
            </ol>
          </div>
        </div>
      )}
    </>
  );
}
