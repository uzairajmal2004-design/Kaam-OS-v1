'use client';

import { useEffect } from 'react';

type AndroidAppBridge = {
  setSessionToken?: (token: string, expiresIn: number) => void;
};

type AndroidWindow = Window & {
  AndroidApp?: AndroidAppBridge;
};

export default function AndroidBridgeSync() {
  useEffect(() => {
    const bridge = (window as AndroidWindow).AndroidApp;
    if (!bridge?.setSessionToken) return;

    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch('/api/auth/mobile-token', {
          cache: 'no-store',
          credentials: 'same-origin',
        });
        if (!response.ok) return;
        const data = (await response.json()) as { token?: unknown; expires_in?: unknown };
        if (cancelled || typeof data.token !== 'string' || !data.token) return;
        bridge.setSessionToken?.(
          data.token,
          typeof data.expires_in === 'number' ? data.expires_in : 0,
        );
      } catch {
        // Native reminders keep their existing token; next page load retries.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return null;
}
