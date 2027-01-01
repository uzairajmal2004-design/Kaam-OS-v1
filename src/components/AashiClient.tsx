'use client';

import {
  IconAlert,
  IconMic,
  IconMoon,
  IconPower,
  IconSparkles,
  IconVolume,
  IconVolumeX,
  IconX,
} from './Icons';
import PageHeader from './PageHeader';
import AashiOrb from './aashi/AashiOrb';
import BackgroundListeningCard from './aashi/BackgroundListeningCard';
import { useAashiVoice } from './aashi/AashiVoiceProvider';

export default function AashiClient() {
  const {
    hydrated,
    supported,
    mode,
    activity,
    ttsEnabled,
    error,
    enableStandby,
    startConversation,
    disableMic,
    toggleTts,
    dismissError,
  } = useAashiVoice();

  const standby = mode === 'standby';
  const canTap = hydrated && supported;

  return (
    <div className="page aashi-page">
      <PageHeader
        title="Aashi"
        subtitle="Boliye bas — “Aashi” kahin bhi kaafi hai."
      />

      <section
        className={`aashi-stage${standby ? ' is-standby' : ''}`}
        aria-label="Aashi voice assistant"
      >
        <div className="aashi-stage-ambient" aria-hidden="true">
          <span className="aashi-stage-glow aashi-stage-glow-one" />
          <span className="aashi-stage-glow aashi-stage-glow-two" />
        </div>

        <div className={`aashi-stage-badge${standby ? ' is-live' : ''}`}>
          <i aria-hidden="true" />
          {standby ? 'Wake word ON' : 'Voice OFF'}
        </div>

        <button
          type="button"
          className="aashi-stage-orb-btn"
          onClick={standby ? startConversation : enableStandby}
          disabled={!canTap}
          aria-label={
            standby
              ? 'Aashi se abhi baat karein'
              : 'Aashi ko on karein aur wake word sunna shuru karein'
          }
        >
          <AashiOrb activity={standby ? activity : 'idle'} size="lg" />
        </button>

        <h2 className="aashi-stage-title">
          {standby ? 'Aashi sun rahi hai' : 'Aashi se bol kar baat karein'}
        </h2>
        <p className="aashi-stage-hint">
          {standby
            ? 'Jahan bhi hon, “Aashi” bolein — baat khud shuru ho jayegi. Khatam karne ke liye “Aashi so jao” bolein.'
            : 'Ek baar on karein aur mic ki permission dein. Phir “Aashi” bolte hi live baat shuru — koi mic dabane ki zaroorat nahi.'}
        </p>

        {!supported && hydrated ? (
          <p className="aashi-stage-note" role="status">
            <IconAlert />
            <span>Ye device voice input support nahi karta.</span>
          </p>
        ) : null}

        {error ? (
          <div className="aashi-error aashi-stage-error" role="alert">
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

        <div className="aashi-stage-actions">
          {standby ? (
            <>
              <button
                type="button"
                className="aashi-action-btn aashi-action-primary"
                onClick={startConversation}
                disabled={!canTap}
              >
                <IconMic />
                <span>Abhi baat karein</span>
              </button>
              <button
                type="button"
                className="aashi-action-btn aashi-action-ghost"
                onClick={disableMic}
              >
                <IconPower />
                <span>Mic band karein</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              className="aashi-action-btn aashi-action-primary"
              onClick={enableStandby}
              disabled={!canTap}
            >
              <IconSparkles />
              <span>Hey Aashi on karein</span>
            </button>
          )}
        </div>

        <div className="aashi-stage-settings">
          <button
            type="button"
            className={`aashi-setting-pill${ttsEnabled ? '' : ' is-muted'}`}
            onClick={toggleTts}
            aria-pressed={ttsEnabled}
            aria-label={ttsEnabled ? 'Awaaz jawab band karein' : 'Awaaz jawab on karein'}
          >
            {ttsEnabled ? <IconVolume /> : <IconVolumeX />}
            <span>Awaaz {ttsEnabled ? 'ON' : 'OFF'}</span>
          </button>
          <span className="aashi-stage-footnote">Urdu female voice</span>
        </div>
      </section>

      <BackgroundListeningCard />

      <div className="aashi-guide" aria-label="Aashi kaise kaam karti hai">
        <article className="aashi-guide-card">
          <span className="tone-tile tone-emerald">
            <IconMic />
          </span>
          <div>
            <h2>Sirf boliye</h2>
            <p>“Aashi, aaj mausam kaisa hai?” ya “Aashi, mere pending tasks batao.”</p>
          </div>
        </article>

        <article className="aashi-guide-card">
          <span className="tone-tile tone-amber">
            <IconMoon />
          </span>
          <div>
            <h2>“Aashi so jao”</h2>
            <p>Baat khatam karte hi Aashi chup ho jati hai aur phir wake word ka intezaar karti hai.</p>
          </div>
        </article>

        <article className="aashi-guide-card">
          <span className="tone-tile tone-slate">
            <IconVolume />
          </span>
          <div>
            <h2>Baat-cheet private</h2>
            <p>Transcript screen par nazar nahi aata; baatein sirf is device par background mein save hoti hain.</p>
          </div>
        </article>
      </div>
    </div>
  );
}
