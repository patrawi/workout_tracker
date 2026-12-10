import { useState, useEffect } from 'react';

export default function PWAInstallPrompt() {
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showBanner, setShowBanner] = useState(false);

  useEffect(() => {
    if (window.matchMedia('(display-mode: standalone)').matches) {
      return;
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
      setShowBanner(true);
    };

    const handleInstalled = () => {
      setShowBanner(false);
      setInstallPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const handleInstall = async () => {
    if (!installPrompt) return;

    await installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;

    if (outcome === 'accepted') {
      setShowBanner(false);
    }

    setInstallPrompt(null);
  };

  if (!showBanner) return null;

  return (
    <div className="fixed bottom-[calc(var(--mobile-tabbar-h)+0.5rem)] sm:bottom-[max(1rem,env(safe-area-inset-bottom,0px))] left-4 right-4 z-50 pointer-events-none">
      <div className="glass-card max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-3 pointer-events-auto border-[var(--accent-border)]">
        <p className="text-sm font-medium text-[var(--foreground)] flex-1">
          Install app on your device
        </p>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleInstall}
            className="min-h-11 px-4 rounded-xl bg-[var(--color-accent-500)] hover:bg-[var(--color-accent-400)] text-[var(--primary-foreground)] text-sm font-semibold transition-colors"
          >
            Install
          </button>
          <button
            type="button"
            onClick={() => setShowBanner(false)}
            className="grid place-items-center w-11 h-11 rounded-xl text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-white/5 transition-colors text-base"
            aria-label="Dismiss install prompt"
          >
            ✕
          </button>
        </div>
      </div>
    </div>
  );
}
