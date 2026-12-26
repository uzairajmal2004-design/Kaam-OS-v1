'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import BrandMark from '../BrandMark';
import { IconAlert, IconMoon, IconPower, IconVolume, IconVolumeX, IconX } from '../Icons';
import AashiOrb from './AashiOrb';
import { useAashiVoice, type AashiVoiceActivity } from './AashiVoiceProvider';

const ACTIVITY_COPY: Record<AashiVoiceActivity, { title: string; hint: string }> = {
  idle: {
    title: 'Aashi taiyar hai',
    hint: '“Aashi” bolein aur baat shuru karein.',
  },
  listening: {
    title: 'Boliye, sun rahi hoon…',
    hint: 'Baat khatam karne ke liye “Aashi so jao” bolein.',
  },
  thinking: {
    title: 'Soch rahi hoon…',
    hint: 'Aap ka kaam dekha ja raha hai.',
  },
  speaking: {
    title: 'Aashi bol rahi hai…',
    hint: 'Jawab poora hone dein, phir agla sawal poochhein.',
  },
};

function ActiveVoiceOverlay() {
  const {
    activity,
    ttsEnabled,
    error,
    interruptSpeaking,
    goToSleep,
    toggleTts,
    dismissError,
  } = useAashiVoice();
  const copy = ACTIVITY_COPY[activity];

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    <div className="aashi-overlay" role="dialog" aria-modal="true" aria-label="Aashi live voice">
      <div className="aashi-overlay-aura aashi-overlay-aura-one" aria-hidden="true" />
      <div className="aashi-overlay-aura aashi-overlay-aura-two" aria-hidden="true" />

      <div className="aashi-overlay-inner">
        <div className="aashi-overlay-brand">
          <BrandMark size={30} />
          <span className="aashi-overlay-brand-name">Aashi</span>
          <span className="aashi-overlay-live">
            <i aria-hidden="true" />
            Voice
          </span>
        </div>

        <div className="aashi-overlay-stage">
          <AashiOrb activity={activity} size="xl" />

          <h1 className="aashi-overlay-status" role="status" aria-live="polite">
            {copy.title}
          </h1>
          <p className="aashi-overlay-hint">{copy.hint}</p>
          {activity === 'speaking' ? (
            <button type="button" className="aashi-overlay-skip" onClick={interruptSpeaking}>
              Beech mein rok kar bolein
            </button>
          ) : null}
        </div>

        {error ? (
          <div className="aashi-error aashi-overlay-error" role="alert">
            <IconAlert />
            <span>{error}</span>
            <button
              type="button"
              className="aashi-error-close"
              onClick={dismissError}
              aria-label="Error band karein"
            >
              <IconX />
            </button>
          </div>
        ) : null}

        <div className="aashi-overlay-controls">
          <button
            type="button"
            className="aashi-overlay-btn aashi-overlay-btn-sleep"
            onClick={goToSleep}
            autoFocus
          >
            <IconMoon />
            <span>So jao</span>
          </button>

          <button
            type="button"
            className={`aashi-overlay-btn${ttsEnabled ? '' : ' is-muted'}`}
            onClick={toggleTts}
            aria-pressed={ttsEnabled}
          >
            {ttsEnabled ? <IconVolume /> : <IconVolumeX />}
            <span>Awaaz {ttsEnabled ? 'ON' : 'OFF'}</span>
          </button>
        </div>

        <p className="aashi-overlay-foot">
          “Aashi so jao” bolne par bhi conversation ruk jayegi.
        </p>
      </div>
    </div>
  );
}

function GlobalVoiceControls() {
  const {
    hydrated,
    mode,
    activity,
    error,
    enableStandby,
    startConversation,
    disableMic,
    dismissError,
  } = useAashiVoice();

  return (
    <div className="aashi-global-dock" aria-live="polite">
      {error ? (
        <div className="aashi-error aashi-global-error" role="alert">
          <IconAlert />
          <span>{error}</span>
          <button
            type="button"
            className="aashi-error-close"
            onClick={dismissError}
            aria-label="Error band karein"
          >
            <IconX />
          </button>
        </div>
      ) : null}

      {mode === 'standby' ? (
        <div className="aashi-global-bar">
          <button
            type="button"
            className="aashi-global-main"
            onClick={startConversation}
            aria-label="Aashi se baat shuru karein"
          >
            <AashiOrb activity={activity} size="sm" />
            <span className="aashi-global-copy">
              <strong>Aashi sun rahi hai</strong>
              <span>“Aashi” bolein ya tap karein</span>
            </span>
          </button>
          <button
            type="button"
            className="aashi-global-power"
            onClick={disableMic}
            aria-label="Aashi ka mic band karein"
            title="Mic band karein"
          >
            <IconPower />
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="aashi-global-enable"
          onClick={enableStandby}
          disabled={!hydrated}
          aria-label="Hey Aashi wake word on karein"
        >
          <AashiOrb activity="idle" size="sm" />
          <span className="aashi-global-copy">
            <strong>Hey Aashi on karein</strong>
            <span>Ek baar tap karein — phir “Aashi” kaafi hai</span>
          </span>
        </button>
      )}
    </div>
  );
}

export default function AashiGlobalVoice() {
  const pathname = usePathname();
  const { mode } = useAashiVoice();

  if (mode === 'active') {
    return <ActiveVoiceOverlay />;
  }

  const onAashiPage = pathname === '/aashi' || pathname.startsWith('/aashi/');
  if (onAashiPage) return null;

  return <GlobalVoiceControls />;
}
