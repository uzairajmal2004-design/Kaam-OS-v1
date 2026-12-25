'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  IconAlert,
  IconMic,
  IconSend,
  IconTrash,
  IconVolume,
  IconVolumeX,
  IconX,
} from './Icons';
import PageHeader from './PageHeader';

type ChatItem = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
};

type AssistantStatus = 'idle' | 'listening' | 'thinking' | 'speaking';

type AssistantAction = {
  type: 'navigate';
  href: string;
};

type SpeechAlternativeLike = { transcript: string };

type SpeechResultLike = {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechAlternativeLike;
};

type SpeechResultEventLike = {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechResultLike;
  };
};

type SpeechErrorEventLike = { error?: string };

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onresult: ((event: SpeechResultEventLike) => void) | null;
  onerror: ((event: SpeechErrorEventLike) => void) | null;
  onend: (() => void) | null;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

type WindowWithSpeech = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

const STORAGE_MESSAGES = 'aashi-chat-v1';
const STORAGE_PREFS = 'aashi-prefs-v1';
const MAX_STORED_MESSAGES = 30;

const VOICE_LANGUAGES = [
  { value: 'ur-PK', label: 'اردو' },
  { value: 'en-US', label: 'English' },
] as const;

const SUGGESTIONS = [
  'Aaj mausam kaisa hai?',
  'Mere pending tasks batao',
  'Aaj ki tareekh aur waqt batao',
  'Ravaluxe ke aaj ke orders batao',
  'Mujhe ek chhota joke sunao',
];

function makeId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function speechErrorMessage(code: string | undefined): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone ki ijazat nahi mili. Browser ke address bar se mic allow karein, ya neeche likh kar bhejein.';
    case 'no-speech':
      return 'Kuch sunai nahi diya. Mic dabayen aur dobara bolein.';
    case 'audio-capture':
      return 'Microphone nahi mila. Check karein ke mic connected aur on hai.';
    case 'network':
      return 'Voice pehchanne ke liye internet chahiye. Connection check karein ya likh kar bhejein.';
    case 'language-not-supported':
      return 'Ye voice language is browser mein support nahi hai. English select karein ya likh kar bhejein.';
    case 'aborted':
      return '';
    default:
      return 'Awaaz nahi pehchan saki. Mic dabayen aur dobara koshish karein, ya likh kar bhejein.';
  }
}

function pickVoice(text: string, preferredLang: string): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return null;

  const hasUrduScript = /[\u0600-\u06FF]/.test(text);
  const candidates = hasUrduScript
    ? ['ur', 'hi', 'en-in', 'en']
    : preferredLang.startsWith('ur')
      ? ['ur', 'hi', 'en-in', 'en']
      : ['en-us', 'en-gb', 'en-in', 'en', 'ur', 'hi'];

  for (const prefix of candidates) {
    const matches = voices.filter((voice) => {
      const lang = voice.lang.toLowerCase().replace('_', '-');
      return lang === prefix || lang.startsWith(`${prefix}-`) || lang.startsWith(prefix);
    });
    if (matches.length > 0) {
      const feminine = matches.find((voice) =>
        /female|zira|heera|swara|samantha|aria|jenny|kalpana|veena|natural/i.test(voice.name),
      );
      return feminine ?? matches[0];
    }
  }

  return voices.find((voice) => voice.default) ?? voices[0] ?? null;
}

export default function AashiClient() {
  const router = useRouter();

  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [status, setStatus] = useState<AssistantStatus>('idle');
  const [input, setInput] = useState('');
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [voiceLang, setVoiceLang] = useState<string>('ur-PK');
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [speechSupported, setSpeechSupported] = useState(true);
  const [ttsSupported, setTtsSupported] = useState(true);
  const [hydrated, setHydrated] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recSessionRef = useRef(0);
  const transcriptRef = useRef('');
  const suppressSendRef = useRef(false);
  const sendRef = useRef<(text: string) => void>(() => {});
  const thinkingRef = useRef(false);
  const endRef = useRef<HTMLDivElement>(null);
  const speechRef = useRef<SpeechSynthesisUtterance | null>(null);
  const speechGenRef = useRef(0);
  const speakTimerRef = useRef<number | null>(null);
  const safetyTimerRef = useRef<number | null>(null);
  const navigateTimerRef = useRef<number | null>(null);

  const busy = status === 'thinking';
  const listening = status === 'listening';
  const hasMessages = messages.length > 0;

  // Load saved chat + preferences after hydration.
  useEffect(() => {
    try {
      const rawMessages = window.localStorage.getItem(STORAGE_MESSAGES);
      if (rawMessages) {
        const parsed: unknown = JSON.parse(rawMessages);
        if (Array.isArray(parsed)) {
          const restored: ChatItem[] = [];
          for (const item of parsed) {
            if (!item || typeof item !== 'object') continue;
            const role = (item as { role?: unknown }).role;
            const content = (item as { content?: unknown }).content;
            const id = (item as { id?: unknown }).id;
            if ((role === 'user' || role === 'assistant') && typeof content === 'string' && content.trim()) {
              restored.push({
                id: typeof id === 'string' && id ? id : makeId(),
                role,
                content: content.trim().slice(0, 4000),
              });
            }
          }
          setMessages(restored.slice(-MAX_STORED_MESSAGES));
        }
      }

      const rawPrefs = window.localStorage.getItem(STORAGE_PREFS);
      if (rawPrefs) {
        const prefs = JSON.parse(rawPrefs) as { voiceLang?: unknown; ttsEnabled?: unknown };
        if (prefs.voiceLang === 'ur-PK' || prefs.voiceLang === 'en-US') {
          setVoiceLang(prefs.voiceLang);
        }
        if (typeof prefs.ttsEnabled === 'boolean') {
          setTtsEnabled(prefs.ttsEnabled);
        }
      }
    } catch {
      // Ignore broken localStorage data.
    }

    const speechWindow = window as WindowWithSpeech;
    setSpeechSupported(Boolean(speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition));
    const hasSynthesis = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
    setTtsSupported(hasSynthesis);
    if (hasSynthesis) {
      try {
        window.speechSynthesis.getVoices();
      } catch {
        // Voices will load on demand.
      }
    }
    setHydrated(true);
  }, []);

  // Persist chat + preferences.
  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_MESSAGES, JSON.stringify(messages.slice(-MAX_STORED_MESSAGES)));
    } catch {
      // Storage may be full or blocked; chat still works this session.
    }
  }, [messages, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_PREFS, JSON.stringify({ voiceLang, ttsEnabled }));
    } catch {
      // Ignore storage errors.
    }
  }, [voiceLang, ttsEnabled, hydrated]);

  // Keep latest transcript in view.
  useEffect(() => {
    if (!hydrated) return;
    if (messages.length === 0 && status !== 'thinking') return;
    const target = endRef.current;
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, status, hydrated]);

  // Cleanup on unmount.
  useEffect(() => {
    return () => {
      recSessionRef.current += 1;
      suppressSendRef.current = true;
      try {
        recognitionRef.current?.abort();
      } catch {
        // Ignore.
      }
      speechGenRef.current += 1;
      if (speakTimerRef.current !== null) window.clearTimeout(speakTimerRef.current);
      if (safetyTimerRef.current !== null) window.clearTimeout(safetyTimerRef.current);
      if (navigateTimerRef.current !== null) window.clearTimeout(navigateTimerRef.current);
      try {
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      } catch {
        // Ignore.
      }
    };
  }, []);

  function clearSpeakTimers(): void {
    if (speakTimerRef.current !== null) {
      window.clearTimeout(speakTimerRef.current);
      speakTimerRef.current = null;
    }
    if (safetyTimerRef.current !== null) {
      window.clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
  }

  function stopSpeech(updateStatus = true): void {
    speechGenRef.current += 1;
    clearSpeakTimers();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore.
      }
    }
    speechRef.current = null;
    if (updateStatus) {
      setStatus((current) => (current === 'speaking' ? 'idle' : current));
    }
  }

  function speakReply(text: string, force = false): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
      if (!force) setStatus('idle');
      return;
    }
    if (!force && !ttsEnabled) {
      setStatus('idle');
      return;
    }

    speechGenRef.current += 1;
    const generation = speechGenRef.current;
    clearSpeakTimers();

    const synth = window.speechSynthesis;
    try {
      synth.cancel();
    } catch {
      // Ignore.
    }

    const utterance = new SpeechSynthesisUtterance(text);
    const voice = pickVoice(text, voiceLang);
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    } else {
      utterance.lang = /[\u0600-\u06FF]/.test(text) ? 'ur-PK' : voiceLang;
    }
    utterance.rate = 1.02;
    utterance.pitch = 1.05;
    utterance.volume = 1;
    speechRef.current = utterance;

    const finish = () => {
      if (speechGenRef.current !== generation) return;
      clearSpeakTimers();
      speechRef.current = null;
      setStatus((current) => (current === 'speaking' ? 'idle' : current));
    };

    utterance.onstart = () => {
      if (speechGenRef.current !== generation) return;
      if (!force) setStatus('speaking');
    };
    utterance.onend = finish;
    utterance.onerror = finish;

    if (!force) {
      setStatus('speaking');
    } else {
      setStatus((current) => (current === 'speaking' ? 'idle' : current));
    }

    // Small delay after cancel() makes Chrome/Android speech more reliable.
    speakTimerRef.current = window.setTimeout(() => {
      if (speechGenRef.current !== generation) return;
      try {
        synth.speak(utterance);
      } catch {
        finish();
      }
    }, 40);

    const safetyMs = Math.min(90000, Math.max(9000, text.length * 110 + 4000));
    safetyTimerRef.current = window.setTimeout(finish, safetyMs);
  }

  function cancelActiveRecognition(): void {
    recSessionRef.current += 1;
    suppressSendRef.current = true;
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      try {
        rec.abort();
      } catch {
        // Ignore.
      }
    }
    transcriptRef.current = '';
    setInterim('');
    setStatus((current) => (current === 'listening' ? 'idle' : current));
  }

  function startListening(): void {
    if (thinkingRef.current || status === 'thinking') return;

    if (!speechSupported) {
      setError('Is browser mein voice input support nahi hai. Chrome use karein ya neeche likh kar bhejein.');
      return;
    }

    const speechWindow = window as WindowWithSpeech;
    const Recognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      setSpeechSupported(false);
      setError('Is browser mein voice input support nahi hai. Chrome use karein ya neeche likh kar bhejein.');
      return;
    }

    if (recognitionRef.current) {
      cancelActiveRecognition();
    }

    stopSpeech();
    if (navigateTimerRef.current !== null) {
      window.clearTimeout(navigateTimerRef.current);
      navigateTimerRef.current = null;
    }

    recSessionRef.current += 1;
    const session = recSessionRef.current;
    suppressSendRef.current = false;
    transcriptRef.current = '';
    setInterim('');
    setError(null);

    let recognition: SpeechRecognitionLike;
    try {
      recognition = new Recognition();
    } catch {
      setError('Voice input shuru nahi ho saka. Dobara mic dabayen ya likh kar bhejein.');
      return;
    }

    recognition.lang = voiceLang;
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      if (recSessionRef.current !== session) return;
      let finalPart = '';
      let interimPart = '';
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const text = result?.[0]?.transcript ?? '';
        if (result?.isFinal) finalPart += `${text} `;
        else interimPart += text;
      }
      if (finalPart) transcriptRef.current = `${transcriptRef.current}${finalPart}`;
      setInterim(`${transcriptRef.current}${interimPart}`.trim());
    };

    recognition.onerror = (event) => {
      if (recSessionRef.current !== session) return;
      if (event.error === 'aborted') return;
      const message = speechErrorMessage(event.error);
      if (message) setError(message);
      suppressSendRef.current = true;
      setInterim('');
    };

    recognition.onend = () => {
      if (recSessionRef.current !== session) return;
      recognitionRef.current = null;
      setStatus((current) => (current === 'listening' ? 'idle' : current));
      const text = transcriptRef.current.trim();
      transcriptRef.current = '';
      setInterim('');
      if (suppressSendRef.current) {
        suppressSendRef.current = false;
        return;
      }
      if (text) {
        sendRef.current(text);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setStatus('listening');
    } catch {
      recognitionRef.current = null;
      setStatus((current) => (current === 'listening' ? 'idle' : current));
      setError('Voice input shuru nahi ho saka. Dobara mic dabayen ya likh kar bhejein.');
    }
  }

  function handleMicClick(): void {
    if (thinkingRef.current || status === 'thinking') return;
    if (status === 'listening') {
      const rec = recognitionRef.current;
      if (!rec) {
        cancelActiveRecognition();
        return;
      }
      try {
        rec.stop();
      } catch {
        cancelActiveRecognition();
      }
      return;
    }
    startListening();
  }

  async function sendMessage(rawText?: string): Promise<void> {
    const text = (rawText ?? input).trim();
    if (!text || thinkingRef.current) return;
    if (text.length > 2000) {
      setError('Message bohat lamba hai. Chhota likh kar bhejein.');
      return;
    }

    if (status === 'listening' || recognitionRef.current) {
      cancelActiveRecognition();
    }

    thinkingRef.current = true;
    stopSpeech();
    if (navigateTimerRef.current !== null) {
      window.clearTimeout(navigateTimerRef.current);
      navigateTimerRef.current = null;
    }

    const userItem: ChatItem = { id: makeId(), role: 'user', content: text };
    const nextMessages = [...messages, userItem].slice(-MAX_STORED_MESSAGES);
    setMessages(nextMessages);
    setInput('');
    setInterim('');
    setError(null);
    setStatus('thinking');

    try {
      const response = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextMessages.map(({ role, content }) => ({ role, content })),
        }),
      });

      let data: { reply?: unknown; actions?: unknown; error?: unknown } = {};
      try {
        data = (await response.json()) as typeof data;
      } catch {
        // Non-JSON error response.
      }

      if (!response.ok) {
        const message =
          typeof data.error === 'string' && data.error
            ? data.error
            : 'Aashi se baat nahi ho rahi. Dobara try karein.';
        setError(message);
        setStatus('idle');
        if (response.status === 401) {
          router.refresh();
        }
        return;
      }

      const reply = typeof data.reply === 'string' ? data.reply.trim() : '';
      if (!reply) {
        throw new Error('Empty reply');
      }

      const assistantItem: ChatItem = { id: makeId(), role: 'assistant', content: reply };
      setMessages((previous) => [...previous, assistantItem].slice(-MAX_STORED_MESSAGES));

      const rawActions: unknown[] = Array.isArray(data.actions) ? data.actions : [];
      const navigate = rawActions
        .filter((action): action is AssistantAction => {
          if (!action || typeof action !== 'object') return false;
          const candidate = action as { type?: unknown; href?: unknown };
          return (
            candidate.type === 'navigate' &&
            typeof candidate.href === 'string' &&
            candidate.href.startsWith('/')
          );
        })
        .pop();

      if (ttsEnabled && ttsSupported) {
        speakReply(reply);
      } else {
        setStatus('idle');
      }

      if (navigate) {
        navigateTimerRef.current = window.setTimeout(() => {
          router.push(navigate.href);
        }, 1400);
      }
    } catch (caught) {
      console.error('Aashi send failed:', caught instanceof Error ? caught.message : 'unknown error');
      setError('Aashi se baat nahi ho rahi. Internet check karein aur dobara try karein.');
      setStatus('idle');
    } finally {
      thinkingRef.current = false;
    }
  }

  useEffect(() => {
    sendRef.current = (text: string) => {
      void sendMessage(text);
    };
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (thinkingRef.current) return;
    void sendMessage();
  }

  function handleVoiceLangChange(next: string): void {
    setVoiceLang(next);
    if (status === 'listening' || recognitionRef.current) {
      cancelActiveRecognition();
    }
    setError(null);
  }

  function handleTtsToggle(): void {
    const next = !ttsEnabled;
    setTtsEnabled(next);
    if (!next) {
      stopSpeech(true);
    }
  }

  function handleClearChat(): void {
    cancelActiveRecognition();
    stopSpeech(true);
    if (navigateTimerRef.current !== null) {
      window.clearTimeout(navigateTimerRef.current);
      navigateTimerRef.current = null;
    }
    setMessages([]);
    setError(null);
    setInput('');
    try {
      window.localStorage.removeItem(STORAGE_MESSAGES);
    } catch {
      // Ignore storage errors.
    }
  }

  const statusTitle =
    status === 'listening'
      ? 'Sun rahi hoon…'
      : status === 'thinking'
        ? 'Soch rahi hoon…'
        : status === 'speaking'
          ? 'Aashi bol rahi hai…'
          : 'Assalam-o-Alaikum Uzair!';

  const statusHint =
    status === 'listening'
      ? interim || 'Boliye, main sun rahi hoon…'
      : status === 'thinking'
        ? 'Aap ka sawal samajh rahi hoon…'
        : status === 'speaking'
          ? 'Jawab suniye, ya beech mein mic dabayen.'
          : 'Mic dabayen aur boliye, ya neeche likh kar bhejein.';

  return (
    <div className="page aashi-page">
      <PageHeader title="Aashi" subtitle="Boliye ya likhiye — main kaam kar doon gi." />

      <section
        className={`aashi-voice-card status-${status}`}
        aria-label="Aashi voice assistant"
      >
        <div className="aashi-voice-orbs" aria-hidden="true">
          <span />
          <span />
        </div>

        <button
          type="button"
          className="aashi-orb-btn"
          onClick={handleMicClick}
          disabled={!speechSupported || busy}
          aria-label={
            listening
              ? 'Sunna band karein aur bhejein'
              : 'Aashi se bol kar poochein'
          }
          aria-pressed={listening}
        >
          <span className="aashi-orb" aria-hidden="true">
            <span className="aashi-orb-ring aashi-orb-ring-one" />
            <span className="aashi-orb-ring aashi-orb-ring-two" />
            <span className="aashi-orb-core">
              {listening || status === 'speaking' ? (
                <span className="aashi-wave">
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
              ) : busy ? (
                <span className="aashi-orb-dots">
                  <i />
                  <i />
                  <i />
                </span>
              ) : (
                <IconMic />
              )}
            </span>
          </span>
        </button>

        <p className="aashi-status" role="status" aria-live="polite">
          {statusTitle}
        </p>
        <p className="aashi-status-hint">
          {status === 'listening' && interim ? (
            <span className="aashi-interim">“{interim}”</span>
          ) : (
            statusHint
          )}
        </p>

        {!speechSupported ? (
          <p className="aashi-support-note">
            Voice input is browser mein nahi hai. Chrome kholein ya neeche likh kar bhejein.
          </p>
        ) : null}

        <div className="aashi-controls">
          <select
            className="aashi-select"
            value={voiceLang}
            onChange={(event) => handleVoiceLangChange(event.target.value)}
            aria-label="Voice ki zubaan"
            title="Voice language"
          >
            {VOICE_LANGUAGES.map((language) => (
              <option key={language.value} value={language.value}>
                {language.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="aashi-control-pill"
            onClick={handleTtsToggle}
            disabled={!ttsSupported}
            aria-pressed={ttsEnabled}
            aria-label={ttsEnabled ? 'Awaaz mein jawab band karein' : 'Awaaz mein jawab on karein'}
            title={ttsEnabled ? 'Awaaz jawab ON' : 'Awaaz jawab OFF'}
          >
            {ttsEnabled ? <IconVolume /> : <IconVolumeX />}
            <span>Awaaz {ttsEnabled ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            className="aashi-control-pill aashi-clear-btn"
            onClick={handleClearChat}
            disabled={!hasMessages}
            aria-label="Chat saaf karein"
            title="Chat saaf karein"
          >
            <IconTrash />
          </button>
        </div>
      </section>

      <div className="aashi-suggestions" aria-label="Quick prompts">
        {SUGGESTIONS.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            className="aashi-chip"
            onClick={() => {
              void sendMessage(suggestion);
            }}
            disabled={busy}
          >
            {suggestion}
          </button>
        ))}
      </div>

      <section className="aashi-chat" aria-label="Aashi ke saath baat-cheet">
        {!hasMessages ? (
          <div className="aashi-welcome card">
            <span className="aashi-welcome-avatar" aria-hidden="true">
              A
            </span>
            <div>
              <p className="aashi-welcome-name">Aashi</p>
              <p className="aashi-welcome-text">
                Assalam-o-Alaikum Uzair! Main Aashi hoon. Mausam, tasks, web search ya
                ravaluxe.com ke stats — kuch bhi poochein, awaaz ya text mein.
              </p>
            </div>
          </div>
        ) : null}

        <ol className="aashi-messages">
          {messages.map((message) => (
            <li key={message.id} className={`aashi-msg aashi-msg-${message.role}`}>
              {message.role === 'assistant' ? (
                <span className="aashi-msg-avatar" aria-hidden="true">
                  A
                </span>
              ) : null}
              <div className={`aashi-bubble${message.role === 'assistant' ? '' : ' aashi-bubble-user'}`}>
                <p>{message.content}</p>
                {message.role === 'assistant' ? (
                  <button
                    type="button"
                    className="aashi-replay"
                    onClick={() => speakReply(message.content, true)}
                    disabled={!ttsSupported}
                    aria-label="Jawab dobara sunein"
                    title="Dobara sunein"
                  >
                    <IconVolume />
                  </button>
                ) : null}
              </div>
            </li>
          ))}

          {busy ? (
            <li className="aashi-msg aashi-msg-assistant" aria-label="Aashi soch rahi hai">
              <span className="aashi-msg-avatar" aria-hidden="true">
                A
              </span>
              <div className="aashi-bubble aashi-bubble-typing" aria-hidden="true">
                <span className="typing-dot" />
                <span className="typing-dot" />
                <span className="typing-dot" />
              </div>
            </li>
          ) : null}
        </ol>

        <div className="aashi-end" ref={endRef} />
      </section>

      <div className="aashi-dock">
        {error ? (
          <div className="aashi-error" role="alert">
            <IconAlert />
            <span>{error}</span>
            <button
              type="button"
              className="aashi-error-close"
              onClick={() => setError(null)}
              aria-label="Error band karein"
            >
              <IconX />
            </button>
          </div>
        ) : null}

        <form className="aashi-composer" onSubmit={handleSubmit}>
          <label htmlFor="aashi-input" className="sr-only">
            Aashi ko message likhein
          </label>
          <input
            id="aashi-input"
            name="message"
            type="text"
            className="aashi-input"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={listening ? 'Sun rahi hoon… ya yahan likhein' : 'Aashi se kuch poochein…'}
            autoComplete="off"
            enterKeyHint="send"
            maxLength={2000}
          />

          <button
            type="submit"
            className="aashi-send-btn"
            disabled={busy || input.trim().length === 0}
            aria-label="Message bhejein"
            title="Bhejein"
          >
            {busy ? <span className="spinner" aria-hidden="true" /> : <IconSend />}
          </button>

          <button
            type="button"
            className={`aashi-mic-btn${listening ? ' is-listening' : ''}`}
            onClick={handleMicClick}
            disabled={!speechSupported || busy}
            aria-label={listening ? 'Sunna band karein aur bhejein' : 'Bol kar poochein'}
            aria-pressed={listening}
            title={listening ? 'Ruk kar bhejein' : 'Bol kar poochein'}
          >
            <IconMic />
          </button>
        </form>
      </div>
    </div>
  );
}
