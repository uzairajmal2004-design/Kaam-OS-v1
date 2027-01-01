'use client';

import { useEffect, useRef, useState } from 'react';
import { IconAlert, IconMic } from '../Icons';

type BackgroundListeningState = {
  supported: boolean;
  enabled: boolean;
  running: boolean;
  listening: boolean;
  mode: string;
  appVisible: boolean;
  micPermission: boolean;
  notificationPermission: boolean;
  error: string;
  historyCount: number;
};

type AndroidAppBridge = {
  isBackgroundListeningSupported?: () => boolean;
  getBackgroundListeningState?: () => string;
  setBackgroundListeningEnabled?: (enabled: boolean) => void;
};

type AndroidWindow = Window & {
  AndroidApp?: AndroidAppBridge;
  __aashiBackgroundListeningState?: unknown;
};

function getBridge(): AndroidAppBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as AndroidWindow).AndroidApp;
  if (!bridge || typeof bridge.getBackgroundListeningState !== 'function') return null;
  return bridge;
}

function readBoolean(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function parseState(raw: unknown): BackgroundListeningState | null {
  try {
    const value = typeof raw === 'string' ? (JSON.parse(raw) as unknown) : raw;
    if (!value || typeof value !== 'object') return null;
    const data = value as Record<string, unknown>;
    return {
      supported: readBoolean(data.supported),
      enabled: readBoolean(data.enabled),
      running: readBoolean(data.running),
      listening: readBoolean(data.listening),
      mode: typeof data.mode === 'string' ? data.mode : 'off',
      appVisible: readBoolean(data.appVisible, true),
      micPermission: readBoolean(data.micPermission),
      notificationPermission: readBoolean(data.notificationPermission),
      error: typeof data.error === 'string' ? data.error : '',
      historyCount: typeof data.historyCount === 'number' ? data.historyCount : 0,
    };
  } catch {
    return null;
  }
}

function statusLabel(state: BackgroundListeningState): string {
  if (!state.supported) return 'Is phone par support nahi hai';
  if (!state.enabled) return 'Background listening OFF';
  if (!state.running) return 'On ho raha hai…';
  if (state.mode === 'wake') return 'Background mein sun raha hai';
  if (state.mode === 'command') return 'Command sun raha hai';
  if (state.mode === 'thinking') return 'Jawab soch raha hai';
  if (state.mode === 'speaking') return 'Jawab de raha hai';
  if (state.mode === 'paused' || state.appVisible) return 'App khule hue paused';
  return 'Background listening ON';
}

export default function BackgroundListeningCard() {
  const [inAndroidApp, setInAndroidApp] = useState(false);
  const [state, setState] = useState<BackgroundListeningState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const bridge = getBridge();
    if (!bridge) return;
    setInAndroidApp(true);

    const clearTimer = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const readState = () => {
      try {
        const next = parseState(bridge.getBackgroundListeningState?.());
        if (next) {
          setState(next);
          setLoadError(null);
        } else {
          setLoadError('Background listening ka status nahi mil raha. App dobara kholein.');
        }
      } catch {
        setLoadError('Background listening ka status nahi mil raha. App dobara kholein.');
      }
    };

    const applyState = (raw: unknown) => {
      const next = parseState(raw);
      if (!next) return;
      setState(next);
      setLoadError(null);
      setBusy(false);
      clearTimer();
    };

    const onStateChange = (event: Event) => {
      applyState((event as CustomEvent<unknown>).detail);
    };

    const onVisibilityChange = () => {
      if (!document.hidden) readState();
    };

    readState();
    const cached = (window as AndroidWindow).__aashiBackgroundListeningState;
    if (cached) applyState(cached);
    window.addEventListener('aashi-background-listening-change', onStateChange);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      clearTimer();
      window.removeEventListener('aashi-background-listening-change', onStateChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  if (!inAndroidApp) return null;

  const enabled = state?.enabled ?? false;
  const running = state?.running ?? false;
  const supported = state?.supported ?? true;
  const live =
    enabled && running && Boolean(state) && !state?.appVisible && state?.mode === 'wake' && state.listening;
  const errorText = loadError || state?.error || '';

  const toggle = () => {
    if (!state || busy || !state.supported) return;
    const bridge = getBridge();
    if (!bridge) return;
    setLoadError(null);
    setBusy(true);
    try {
      bridge.setBackgroundListeningEnabled?.(!state.enabled);
    } catch {
      setBusy(false);
      setLoadError('Setting change nahi ho saki. Dobara try karein.');
      return;
    }
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setBusy(false);
      try {
        const next = parseState(bridge.getBackgroundListeningState?.());
        if (next) setState(next);
      } catch {
        // The next native state event will refresh the card.
      }
    }, 1400);
  };

  return (
    <section className="card aashi-bg-card" aria-labelledby="aashi-bg-title">
      <div className="aashi-bg-head">
        <span className="tone-tile tone-emerald aashi-bg-icon" aria-hidden="true">
          <IconMic />
        </span>
        <div className="aashi-bg-copy">
          <span className="aashi-bg-eyebrow">Android app</span>
          <h2 id="aashi-bg-title">Background wake word</h2>
          <p>
            Screen band ho ya Kaam OS background mein ho, “Aashi” bolte hi baat shuru ho jayegi.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={enabled ? 'Background wake word band karein' : 'Background wake word on karein'}
          className={`aashi-bg-switch${enabled ? ' is-on' : ''}`}
          onClick={toggle}
          disabled={!state || busy || !supported}
        >
          <span className="aashi-bg-switch-thumb" aria-hidden="true" />
        </button>
      </div>

      <div
        className={`aashi-bg-status${enabled ? ' is-on' : ''}${live ? ' is-live' : ''}`}
        role="status"
      >
        <i aria-hidden="true" />
        <span className="aashi-bg-status-text">
          {state ? statusLabel(state) : 'Status load ho raha hai…'}
        </span>
        {busy ? <span className="aashi-bg-status-busy">Update ho raha hai…</span> : null}
      </div>

      {!supported && state ? (
        <p className="aashi-bg-support" role="status">
          <IconAlert />
          <span>Is phone par background voice input support nahi hai.</span>
        </p>
      ) : null}

      {errorText ? (
        <div className="aashi-error aashi-bg-error" role="alert">
          <IconAlert />
          <span>{errorText}</span>
        </div>
      ) : null}

      <ul className="aashi-bg-notes">
        <li>App khule hue listening pause rehti hai; screen lock ya background mein active hoti hai.</li>
        <li>Phone restart ke baad Kaam OS ek baar kholna hoga.</li>
        <li>
          Xiaomi/Redmi/Realme/Oppo/Vivo par Autostart aur Battery optimization allow karein, warna
          Android ise band kar sakta hai.
        </li>
        <li>
          Mic aur notification permission on karte waqt maangi jayegi. Notification ke “Stop” se
          kabhi bhi band karein.
        </li>
      </ul>
    </section>
  );
}
