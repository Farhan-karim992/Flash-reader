import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<() => void>();
const swReadyListeners = new Set<() => void>();
let swIsReady = false;

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    promptListeners.forEach((cb) => cb());
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    promptListeners.forEach((cb) => cb());
  });
}

export function registerServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  if (!import.meta.env.PROD) {
    // Ensure stale dev service workers never intercept Vite HMR modules
    void navigator.serviceWorker
      .getRegistrations()
      .then((registrations) =>
        Promise.all(registrations.map((reg) => reg.unregister())),
      )
      .catch(() => {});
    if ('caches' in window) {
      void caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((k) => k === 'folio-offline-dev')
              .map((k) => caches.delete(k)),
          ),
        )
        .catch(() => {});
    }
    return;
  }

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js', { scope: './' })
      .then((registration) => {
        if (registration.active) {
          swIsReady = true;
          swReadyListeners.forEach((cb) => cb());
        }
        registration.update().catch(() => {});
        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'activated') {
              swIsReady = true;
              swReadyListeners.forEach((cb) => cb());
            }
          });
        });
      })
      .catch(() => {
        // Service worker registration skipped/unavailable
      });

    navigator.serviceWorker.ready
      .then(() => {
        swIsReady = true;
        swReadyListeners.forEach((cb) => cb());
      })
      .catch(() => {});
  });
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.storage &&
      typeof navigator.storage.persist === 'function'
    ) {
      return await navigator.storage.persist();
    }
  } catch {
    // Ignore storage persistence errors
  }
  return false;
}

function isStandaloneDisplay(): boolean {
  if (typeof window === 'undefined') return false;
  const matchStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone = Boolean(
    (window.navigator as unknown as { standalone?: boolean }).standalone,
  );
  return matchStandalone || iosStandalone;
}

function detectIosSafari(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
  return isIos && isSafari;
}

export function usePwaInstall() {
  const [canInstall, setCanInstall] = useState(() => Boolean(deferredPrompt));
  const [isInstalled, setIsInstalled] = useState(() => isStandaloneDisplay());
  const [offlineReady, setOfflineReady] = useState(() => swIsReady);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const syncPrompt = () => {
      setCanInstall(Boolean(deferredPrompt));
      setIsInstalled(isStandaloneDisplay());
    };
    const syncSw = () => setOfflineReady(swIsReady);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);

    promptListeners.add(syncPrompt);
    swReadyListeners.add(syncSw);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      promptListeners.delete(syncPrompt);
      swReadyListeners.delete(syncSw);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      deferredPrompt = null;
      setCanInstall(false);
      setIsInstalled(true);
      return true;
    }
    return false;
  }, []);

  const isIosInstallable = !isInstalled && detectIosSafari();

  return {
    canInstall: canInstall && !isInstalled,
    isInstalled,
    isIosInstallable,
    offlineReady,
    isOnline,
    promptInstall,
  };
}
