'use client';

import { useRouter } from 'next/navigation';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  cleanTextForSpeech,
  findWakeWord,
  isSleepCommand,
  normalizeSpeechText,
} from '@/lib/assistant/voice';
import {
  getSpeechRecognitionConstructor,
  hasAndroidMicPermission,
  hasAndroidSpeechBridge,
  type SpeechRecognitionLike,
} from '@/lib/assistant/android-speech';

export type AashiVoiceMode = 'off' | 'standby' | 'active';
export type AashiVoiceActivity = 'idle' | 'listening' | 'thinking' | 'speaking';

export type AashiVoiceContextValue = {
  hydrated: boolean;
  supported: boolean;
  mode: AashiVoiceMode;
  activity: AashiVoiceActivity;
  overlayOpen: boolean;
  ttsEnabled: boolean;
  error: string | null;
  enableStandby: () => void;
  startConversation: () => void;
  interruptSpeaking: () => void;
  goToSleep: () => void;
  disableMic: () => void;
  toggleTts: () => void;
  dismissError: () => void;
};

type ChatItem = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
};

type AssistantResponse = {
  reply?: unknown;
  actions?: unknown;
  error?: unknown;
};

const CHAT_STORAGE_KEY = 'aashi-chat-v1';
const PREFS_STORAGE_KEY = 'aashi-voice-prefs-v1';
const MAX_STORED_MESSAGES = 30;
const MAX_SPEECH_CHARS = 1500;
const TTS_CHUNK_CHARS = 280;
const TTS_WARM_INTERVAL_MS = 60 * 1000;
const API_ERROR_SPEECH =
  'معاف کیجیے عزیر، ابھی جواب نہیں مل رہا۔ تھوڑی دیر بعد دوبارہ کوشش کریں۔';
const RECOGNITION_LANGUAGES = ['ur-PK', 'hi-IN'];
const SILENT_WAV =
  'data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YVAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

const AashiVoiceContext = createContext<AashiVoiceContextValue | null>(null);

export function useAashiVoice(): AashiVoiceContextValue {
  const value = useContext(AashiVoiceContext);
  if (!value) {
    throw new Error('useAashiVoice must be used inside AashiVoiceProvider');
  }
  return value;
}

function makeId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function splitSpeechChunks(text: string, maxChars = TTS_CHUNK_CHARS): string[] {
  const sentenceParts = text.match(/[^۔؟?!.!?]+[۔؟?!.!?]*/gu) ?? [text];
  const pieces: string[] = [];

  for (const raw of sentenceParts) {
    let remaining = raw.trim();
    while (remaining.length > maxChars) {
      let cut = remaining.lastIndexOf(' ', maxChars);
      if (cut < Math.floor(maxChars / 2)) cut = maxChars;
      const piece = remaining.slice(0, cut).trim();
      if (piece) pieces.push(piece);
      remaining = remaining.slice(cut).trim();
    }
    if (remaining) pieces.push(remaining);
  }

  const chunks: string[] = [];
  let current = '';
  for (const piece of pieces) {
    if (!current) {
      current = piece;
    } else if (current.length + 1 + piece.length <= maxChars) {
      current = `${current} ${piece}`;
    } else {
      chunks.push(current);
      current = piece;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function readStoredMessages(): ChatItem[] {
  try {
    const raw = window.localStorage.getItem(CHAT_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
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
    return restored.slice(-MAX_STORED_MESSAGES);
  } catch {
    return [];
  }
}

function readStoredPrefs(): { autoListen: boolean; ttsEnabled: boolean } {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { autoListen: false, ttsEnabled: true };
    const parsed = JSON.parse(raw) as { autoListen?: unknown; ttsEnabled?: unknown };
    return {
      autoListen: parsed.autoListen === true,
      ttsEnabled: parsed.ttsEnabled !== false,
    };
  } catch {
    return { autoListen: false, ttsEnabled: true };
  }
}

function isNavigateAction(action: unknown): action is { type: 'navigate'; href: string } {
  if (!action || typeof action !== 'object') return false;
  const candidate = action as { type?: unknown; href?: unknown };
  return (
    candidate.type === 'navigate' &&
    typeof candidate.href === 'string' &&
    candidate.href.startsWith('/')
  );
}

export function AashiVoiceProvider({ children }: { children: ReactNode }) {
  const router = useRouter();

  const [hydrated, setHydrated] = useState(false);
  const [supported, setSupported] = useState(true);
  const [mode, setMode] = useState<AashiVoiceMode>('off');
  const [activity, setActivity] = useState<AashiVoiceActivity>('idle');
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const modeRef = useRef<AashiVoiceMode>('off');
  const activityRef = useRef<AashiVoiceActivity>('idle');
  const supportedRef = useRef(true);
  const ttsEnabledRef = useRef(true);
  const autoListenRef = useRef(false);
  const hydratedRef = useRef(false);
  const mountedRef = useRef(false);
  const hiddenRef = useRef(false);
  const nativeAppVisibleRef = useRef(true);
  const thinkingRef = useRef(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recognitionRunRef = useRef(0);
  const restartTimerRef = useRef<number | null>(null);
  const langIndexRef = useRef(0);
  const messagesRef = useRef<ChatItem[]>([]);
  const apiAbortRef = useRef<AbortController | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const speechGenRef = useRef(0);
  const audioPrimedRef = useRef(false);
  const ttsWarmedAtRef = useRef(0);

  const setModeSafe = (next: AashiVoiceMode) => {
    modeRef.current = next;
    if (mountedRef.current) setMode(next);
  };

  const setActivitySafe = (next: AashiVoiceActivity) => {
    activityRef.current = next;
    if (mountedRef.current) setActivity(next);
  };

  const setErrorSafe = (message: string | null) => {
    if (mountedRef.current) setError(message);
  };

  const persistPrefs = () => {
    try {
      window.localStorage.setItem(
        PREFS_STORAGE_KEY,
        JSON.stringify({ autoListen: autoListenRef.current, ttsEnabled: ttsEnabledRef.current }),
      );
    } catch {
      // Ignore storage errors.
    }
  };

  const persistMessages = (items: ChatItem[]) => {
    try {
      window.localStorage.setItem(
        CHAT_STORAGE_KEY,
        JSON.stringify(items.slice(-MAX_STORED_MESSAGES)),
      );
    } catch {
      // Ignore storage errors.
    }
  };

  const getAudio = (): HTMLAudioElement => {
    if (!audioRef.current) {
      const audio = new Audio();
      audio.preload = 'auto';
      audio.setAttribute('playsinline', '');
      audioRef.current = audio;
    }
    return audioRef.current;
  };

  const invalidateSpeech = (): number => {
    speechGenRef.current += 1;
    const audio = audioRef.current;
    if (audio) {
      try {
        audio.onended = null;
        audio.onerror = null;
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      } catch {
        // Ignore.
      }
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore.
      }
    }
    return speechGenRef.current;
  };

  const primeAudio = () => {
    if (audioPrimedRef.current || typeof window === 'undefined') return;
    audioPrimedRef.current = true;
    try {
      const audio = getAudio();
      audio.muted = true;
      audio.src = SILENT_WAV;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            try {
              audio.pause();
              audio.removeAttribute('src');
              audio.load();
            } catch {
              // Ignore.
            }
            audio.muted = false;
          })
          .catch(() => {
            audio.muted = false;
            audioPrimedRef.current = false;
          });
      } else {
        audio.muted = false;
      }
    } catch {
      audioPrimedRef.current = false;
    }
  };

  const warmTts = (): void => {
    if (typeof window === 'undefined') return;
    const now = Date.now();
    if (now - ttsWarmedAtRef.current < TTS_WARM_INTERVAL_MS) return;
    ttsWarmedAtRef.current = now;
    void fetch('/api/tts?warm=1', {
      method: 'GET',
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    }).catch(() => {
      // Warm-up is best effort; the real TTS request will surface errors if needed.
    });
  };

  const speakWithBrowser = (
    text: string,
    generation: number,
    finish: () => void,
  ): boolean => {
    if (
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      !('SpeechSynthesisUtterance' in window)
    ) {
      return false;
    }
    const voices = window.speechSynthesis.getVoices();
    const urduVoice = voices.find(
      (voice) =>
        /^ur(?:-|_|$)/i.test(voice.lang) ||
        /urdu|uzma|asad/i.test(voice.name),
    );
    if (!urduVoice) return false;

    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.voice = urduVoice;
      utterance.lang = urduVoice.lang;
      utterance.rate = 1;
      utterance.pitch = 1;
      utterance.volume = 1;

      let done = false;
      const complete = () => {
        if (done) return;
        done = true;
        if (generation === speechGenRef.current) finish();
      };
      utterance.onend = complete;
      utterance.onerror = complete;
      window.setTimeout(
        () => {
          if (done) return;
          try {
            window.speechSynthesis.cancel();
          } catch {
            // Ignore.
          }
          complete();
        },
        Math.min(90000, Math.max(8000, text.length * 150 + 4000)),
      );
      window.speechSynthesis.speak(utterance);
      return true;
    } catch {
      return false;
    }
  };

  const speakText = (rawText: string, onDone?: () => void): void => {
    const generation = invalidateSpeech();
    const text = cleanTextForSpeech(rawText).slice(0, MAX_SPEECH_CHARS);
    const chunks = splitSpeechChunks(text);
    if (chunks.length === 0) {
      if (generation === speechGenRef.current) onDone?.();
      return;
    }

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      if (generation !== speechGenRef.current) return;
      onDone?.();
    };

    const detachAudioHandlers = () => {
      const audio = audioRef.current;
      if (!audio) return;
      audio.onended = null;
      audio.onerror = null;
    };

    const fallbackToBrowser = (fromIndex: number) => {
      if (generation !== speechGenRef.current) return;
      const remaining = chunks.slice(fromIndex).join(' ');
      if (!speakWithBrowser(remaining, generation, finish)) {
        setErrorSafe('Urdu awaaz abhi chal nahi rahi. Internet check karein.');
        finish();
      }
    };

    const playChunk = (index: number): void => {
      if (generation !== speechGenRef.current) return;
      if (index >= chunks.length) {
        finish();
        return;
      }

      const audio = getAudio();
      audio.muted = false;
      audio.volume = 1;
      let settled = false;

      const handleEnded = () => {
        if (settled || generation !== speechGenRef.current) return;
        settled = true;
        detachAudioHandlers();
        playChunk(index + 1);
      };
      const handleFailure = () => {
        if (settled || generation !== speechGenRef.current) return;
        settled = true;
        detachAudioHandlers();
        fallbackToBrowser(index);
      };

      audio.onended = handleEnded;
      audio.onerror = handleFailure;
      audio.src = `/api/tts?text=${encodeURIComponent(chunks[index] ?? '')}`;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise.catch((error: unknown) => {
          if (generation !== speechGenRef.current) return;
          if (error instanceof Error && error.name === 'AbortError') return;
          handleFailure();
        });
      }
    };

    playChunk(0);
  };

  const scheduleRecognitionRestart = (target: 'standby' | 'active', delay = 250): void => {
    if (typeof window === 'undefined') return;
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    restartTimerRef.current = window.setTimeout(() => {
      restartTimerRef.current = null;
      if (!mountedRef.current || hiddenRef.current || !nativeAppVisibleRef.current) return;
      if (modeRef.current !== target) return;
      if (activityRef.current !== 'listening') return;
      startRecognition(target);
    }, delay);
  };

  const cancelRecognitionInternal = (): void => {
    if (typeof window !== 'undefined' && restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    recognitionRunRef.current += 1;
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      try {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.onstart = null;
        rec.abort();
      } catch {
        try {
          rec.stop();
        } catch {
          // Ignore.
        }
      }
    }
  };

  const resumeActiveListening = (): void => {
    if (!mountedRef.current) return;
    if (modeRef.current !== 'active') return;
    if (thinkingRef.current) return;
    setActivitySafe('listening');
    if (!hiddenRef.current && nativeAppVisibleRef.current) startRecognition('active');
  };

  const failMic = (message: string): void => {
    if (apiAbortRef.current) {
      apiAbortRef.current.abort();
      apiAbortRef.current = null;
    }
    thinkingRef.current = false;
    invalidateSpeech();
    cancelRecognitionInternal();
    if (mountedRef.current) {
      setModeSafe('off');
      setActivitySafe('idle');
      setErrorSafe(message);
    }
  };

  const handleActiveTranscript = (rawText: string): void => {
    const text = normalizeSpeechText(rawText);
    if (!text) {
      resumeActiveListening();
      return;
    }
    if (isSleepCommand(text)) {
      goToSleep();
      return;
    }
    const wake = findWakeWord(text);
    if (wake) {
      if (!wake.command) {
        resumeActiveListening();
        return;
      }
      void processCommand(wake.command);
      return;
    }
    void processCommand(text);
  };

  const handleWake = (wake: ReturnType<typeof findWakeWord>): void => {
    if (!wake) return;
    if (wake.command && isSleepCommand(wake.command)) {
      // Already in standby and asked to sleep: stay quiet, keep standby listening.
      if (activityRef.current !== 'listening') setActivitySafe('listening');
      scheduleRecognitionRestart('standby', 150);
      return;
    }

    setErrorSafe(null);
    setModeSafe('active');
    warmTts();
    if (wake.command) {
      void processCommand(wake.command);
      return;
    }
    setActivitySafe('listening');
    startRecognition('active');
  };

  const startRecognition = (target: 'standby' | 'active'): void => {
    if (typeof window === 'undefined') return;
    if (!supportedRef.current || !mountedRef.current) return;
    if (hiddenRef.current || !nativeAppVisibleRef.current) return;
    if (modeRef.current !== target || activityRef.current !== 'listening') return;

    const Recognition = getSpeechRecognitionConstructor();
    if (!Recognition) {
      supportedRef.current = false;
      setSupported(false);
      failMic('Is device par voice input support nahi hai.');
      return;
    }

    cancelRecognitionInternal();

    let recognition: SpeechRecognitionLike;
    try {
      recognition = new Recognition();
    } catch {
      scheduleRecognitionRestart(target, 300);
      return;
    }

    recognitionRunRef.current += 1;
    const runId = recognitionRunRef.current;
    recognitionRef.current = recognition;

    recognition.lang = RECOGNITION_LANGUAGES[langIndexRef.current] ?? RECOGNITION_LANGUAGES[0];
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 3;

    let done = false;
    let lastInterim = '';

    const consumeTranscript = (text: string, alternatives: string[]) => {
      if (done) return;
      if (!text.trim()) return;
      if (runId !== recognitionRunRef.current) return;
      done = true;
      recognitionRunRef.current += 1;
      if (recognitionRef.current === recognition) recognitionRef.current = null;
      try {
        recognition.onresult = null;
        recognition.onerror = null;
        recognition.onend = null;
        recognition.onstart = null;
        recognition.abort();
      } catch {
        // Ignore.
      }
      if (!mountedRef.current) return;
      setErrorSafe(null);

      if (modeRef.current === 'standby') {
        let wake = findWakeWord(text);
        if (!wake) {
          for (const alternative of alternatives) {
            wake = findWakeWord(alternative);
            if (wake) break;
          }
        }
        if (wake) {
          handleWake(wake);
        } else if (modeRef.current === 'standby' && activityRef.current === 'listening') {
          scheduleRecognitionRestart('standby', 150);
        }
      } else if (modeRef.current === 'active') {
        handleActiveTranscript(text);
      }
    };

    recognition.onresult = (event) => {
      if (runId !== recognitionRunRef.current) return;
      let finalText = '';
      let interimText = '';
      const alternatives: string[] = [];

      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (!result) continue;
        const text = result[0]?.transcript?.trim() ?? '';
        if (!text) continue;
        if (result.isFinal) {
          finalText += `${finalText ? ' ' : ''}${text}`;
          for (let alt = 1; alt < result.length; alt += 1) {
            const altText = result[alt]?.transcript?.trim();
            if (altText) alternatives.push(altText);
          }
        } else {
          interimText += `${interimText ? ' ' : ''}${text}`;
        }
      }

      if (interimText) lastInterim = interimText;
      if (finalText.trim()) {
        consumeTranscript(finalText.trim(), alternatives);
      }
    };

    recognition.onerror = (event) => {
      if (runId !== recognitionRunRef.current) return;
      const code = event.error ?? '';
      if (code === 'aborted') return;

      if (code === 'language-not-supported') {
        if (langIndexRef.current + 1 < RECOGNITION_LANGUAGES.length) {
          recognitionRunRef.current += 1;
          if (recognitionRef.current === recognition) recognitionRef.current = null;
          try {
            recognition.onresult = null;
            recognition.onerror = null;
            recognition.onend = null;
            recognition.abort();
          } catch {
            // Ignore.
          }
          langIndexRef.current += 1;
          scheduleRecognitionRestart(target, 120);
        } else {
          failMic('Urdu voice input is device par support nahi hai.');
        }
        return;
      }

      if (code === 'not-allowed') {
        failMic('Microphone ki ijazat nahi mili. Mic allow karein, phir Aashi ko on karein.');
        return;
      }
      if (code === 'service-not-allowed') {
        failMic('Voice input service is device par available nahi hai. Mic permission aur voice settings check karein.');
        return;
      }
      if (code === 'audio-capture') {
        failMic('Microphone nahi mila. Check karein ke mic connected aur on hai.');
        return;
      }
      if (code === 'network') {
        setErrorSafe('Voice pehchanne ke liye internet chahiye. Dobara koshish ho rahi hai…');
      }
    };

    recognition.onend = () => {
      if (runId !== recognitionRunRef.current) return;
      if (recognitionRef.current === recognition) recognitionRef.current = null;
      if (done) return;
      if (lastInterim.trim()) {
        consumeTranscript(lastInterim.trim(), []);
        return;
      }
      if (
        mountedRef.current &&
        !hiddenRef.current &&
        modeRef.current === target &&
        activityRef.current === 'listening'
      ) {
        scheduleRecognitionRestart(target, 200);
      }
    };

    try {
      recognition.start();
    } catch (caught) {
      if (recognitionRef.current === recognition) recognitionRef.current = null;
      const name = caught instanceof Error ? caught.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        failMic('Microphone ki ijazat nahi mili. Mic allow karein, phir Aashi ko on karein.');
        return;
      }
      scheduleRecognitionRestart(target, 300);
    }
  };

  const processCommand = async (rawText: string): Promise<void> => {
    const text = normalizeSpeechText(rawText).slice(0, 2000);
    if (!text || thinkingRef.current) return;
    if (modeRef.current !== 'active') return;

    thinkingRef.current = true;
    cancelRecognitionInternal();
    invalidateSpeech();
    if (mountedRef.current) setActivitySafe('thinking');
    setErrorSafe(null);
    warmTts();

    const userItem: ChatItem = { id: makeId(), role: 'user', content: text };
    const nextMessages = [...messagesRef.current, userItem].slice(-MAX_STORED_MESSAGES);
    messagesRef.current = nextMessages;
    persistMessages(nextMessages);

    const controller = new AbortController();
    if (apiAbortRef.current) apiAbortRef.current.abort();
    apiAbortRef.current = controller;
    const timeoutId = window.setTimeout(() => controller.abort(), 65000);
    let failedMessage: string | null = null;

    try {
      const response = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextMessages
            .slice(-16)
            .map(({ role, content }) => ({ role, content })),
        }),
        signal: controller.signal,
      });

      let data: AssistantResponse = {};
      try {
        data = (await response.json()) as AssistantResponse;
      } catch {
        // Non-JSON response.
      }

      if (apiAbortRef.current !== controller || !mountedRef.current) return;
      if (modeRef.current !== 'active') return;

      if (!response.ok) {
        if (response.status === 401) {
          failedMessage = 'Session khatam ho gaya. Dobara login karein.';
          failMic(failedMessage);
          router.refresh();
          return;
        }
        failedMessage =
          typeof data.error === 'string' && data.error
            ? data.error
            : 'Aashi se baat nahi ho rahi. Dobara koshish karein.';
      } else {
        const reply = typeof data.reply === 'string' ? data.reply.trim() : '';
        if (!reply) {
          failedMessage = 'Aashi se khali jawab aaya. Dobara poochein.';
        } else {
          const assistantItem: ChatItem = { id: makeId(), role: 'assistant', content: reply };
          const withReply = [...messagesRef.current, assistantItem].slice(-MAX_STORED_MESSAGES);
          messagesRef.current = withReply;
          persistMessages(withReply);

          if (Array.isArray(data.actions)) {
            const navigate = data.actions.filter(isNavigateAction).pop();
            if (navigate) router.push(navigate.href);
          }

          if (!ttsEnabledRef.current) {
            setActivitySafe('listening');
            startRecognition('active');
            return;
          }
          setActivitySafe('speaking');
          speakText(reply, () => {
            resumeActiveListening();
          });
          return;
        }
      }
    } catch (caught) {
      if (apiAbortRef.current !== controller || !mountedRef.current || modeRef.current !== 'active') {
        return;
      }
      const timedOut = caught instanceof Error && caught.name !== 'AbortError';
      failedMessage = timedOut
        ? 'Internet ya AI se rabta nahi ho raha. Dobara koshish karein.'
        : 'Jawab aane mein waqt lag gaya. Dobara koshish karein.';
    } finally {
      window.clearTimeout(timeoutId);
      if (apiAbortRef.current === controller) {
        apiAbortRef.current = null;
        thinkingRef.current = false;
      }
    }

    if (!mountedRef.current || modeRef.current !== 'active') return;
    const message = failedMessage ?? 'Aashi se baat nahi ho rahi. Dobara koshish karein.';
    setErrorSafe(message);
    if (ttsEnabledRef.current) {
      setActivitySafe('speaking');
      speakText(API_ERROR_SPEECH, () => {
        resumeActiveListening();
      });
    } else if (activityRef.current === 'thinking' || activityRef.current === 'idle') {
      resumeActiveListening();
    }
  };

  const enableStandby = (): void => {
    if (!hydratedRef.current) return;
    if (!supportedRef.current) {
      setErrorSafe('Is device par voice input support nahi hai.');
      return;
    }
    if (modeRef.current === 'active') return;

    primeAudio();
    warmTts();
    autoListenRef.current = true;
    persistPrefs();
    if (apiAbortRef.current) {
      apiAbortRef.current.abort();
      apiAbortRef.current = null;
    }
    thinkingRef.current = false;
    invalidateSpeech();
    cancelRecognitionInternal();
    setErrorSafe(null);
    setModeSafe('standby');
    setActivitySafe('listening');
    startRecognition('standby');
  };

  const startConversation = (): void => {
    if (!hydratedRef.current) return;
    if (!supportedRef.current) {
      setErrorSafe('Is device par voice input support nahi hai.');
      return;
    }
    if (modeRef.current === 'active') {
      if (activityRef.current === 'speaking') {
        invalidateSpeech();
        resumeActiveListening();
      }
      return;
    }

    primeAudio();
    warmTts();
    autoListenRef.current = true;
    persistPrefs();
    if (apiAbortRef.current) {
      apiAbortRef.current.abort();
      apiAbortRef.current = null;
    }
    thinkingRef.current = false;
    invalidateSpeech();
    cancelRecognitionInternal();
    setErrorSafe(null);
    setModeSafe('active');
    setActivitySafe('listening');
    startRecognition('active');
  };

  const interruptSpeaking = (): void => {
    if (modeRef.current !== 'active') return;
    if (activityRef.current !== 'speaking') return;
    invalidateSpeech();
    resumeActiveListening();
  };

  const goToSleep = (): void => {
    if (apiAbortRef.current) {
      apiAbortRef.current.abort();
      apiAbortRef.current = null;
    }
    thinkingRef.current = false;
    invalidateSpeech();
    cancelRecognitionInternal();
    setErrorSafe(null);

    if (modeRef.current === 'active') {
      autoListenRef.current = true;
      persistPrefs();
      setModeSafe('standby');
      setActivitySafe('listening');
      scheduleRecognitionRestart('standby', 100);
      if (hiddenRef.current) {
        // Will start again when the tab is visible.
        setActivitySafe('listening');
      }
    } else if (modeRef.current === 'standby') {
      setActivitySafe('listening');
      scheduleRecognitionRestart('standby', 100);
    } else {
      setActivitySafe('idle');
    }
  };

  const disableMic = (): void => {
    autoListenRef.current = false;
    persistPrefs();
    if (apiAbortRef.current) {
      apiAbortRef.current.abort();
      apiAbortRef.current = null;
    }
    thinkingRef.current = false;
    invalidateSpeech();
    cancelRecognitionInternal();
    setModeSafe('off');
    setActivitySafe('idle');
    setErrorSafe(null);
  };

  const toggleTts = (): void => {
    const next = !ttsEnabledRef.current;
    ttsEnabledRef.current = next;
    if (mountedRef.current) setTtsEnabled(next);
    persistPrefs();
    if (!next) {
      const wasSpeaking = activityRef.current === 'speaking';
      invalidateSpeech();
      if (wasSpeaking && modeRef.current === 'active') {
        resumeActiveListening();
      }
    }
  };

  const dismissError = (): void => {
    setErrorSafe(null);
  };

  // Hydrate saved chat/prefs and restore standby if mic permission is already granted.
  useEffect(() => {
    mountedRef.current = true;
    hydratedRef.current = true;
    hiddenRef.current = document.hidden;

    const isSupported = Boolean(getSpeechRecognitionConstructor());
    supportedRef.current = isSupported;
    setSupported(isSupported);

    messagesRef.current = readStoredMessages();
    const prefs = readStoredPrefs();
    autoListenRef.current = prefs.autoListen;
    ttsEnabledRef.current = prefs.ttsEnabled;
    setTtsEnabled(prefs.ttsEnabled);
    setHydrated(true);

    if (isSupported && prefs.autoListen) {
      void (async () => {
        try {
          if (hasAndroidSpeechBridge()) {
            if (!hasAndroidMicPermission()) return;
          } else {
            const permissions = navigator.permissions;
            if (!permissions?.query) return;
            const status = await permissions.query({ name: 'microphone' as PermissionName });
            if (status.state !== 'granted') return;
          }
          if (!mountedRef.current || !autoListenRef.current || modeRef.current !== 'off') return;
          setModeSafe('standby');
          setActivitySafe('listening');
          startRecognition('standby');
        } catch {
          // Permissions API may be unavailable; user can tap the Aashi orb.
        }
      })();
    }

    return () => {
      mountedRef.current = false;
      hydratedRef.current = false;
      modeRef.current = 'off';
      activityRef.current = 'idle';
      if (apiAbortRef.current) {
        apiAbortRef.current.abort();
        apiAbortRef.current = null;
      }
      if (restartTimerRef.current !== null) {
        window.clearTimeout(restartTimerRef.current);
        restartTimerRef.current = null;
      }
      cancelRecognitionInternal();
      invalidateSpeech();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pause mic work while hidden; resume when the app is visible again.
  useEffect(() => {
    if (!hydrated) return;
    const onVisibilityChange = () => {
      hiddenRef.current = document.hidden;
      if (document.hidden) {
        cancelRecognitionInternal();
        return;
      }
      if (
        mountedRef.current &&
        nativeAppVisibleRef.current &&
        modeRef.current !== 'off' &&
        activityRef.current === 'listening'
      ) {
        startRecognition(modeRef.current === 'active' ? 'active' : 'standby');
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  // Android WebView can stay "visible" while the Activity is backgrounded.
  useEffect(() => {
    if (!hydrated) return;
    const onNativeAppVisibility = (event: Event) => {
      const detail = (event as CustomEvent<{ appVisible?: unknown }>).detail;
      if (!detail || typeof detail.appVisible !== 'boolean') return;
      const appVisible = detail.appVisible;
      const wasVisible = nativeAppVisibleRef.current;
      nativeAppVisibleRef.current = appVisible;
      if (!appVisible) {
        if (wasVisible) {
          if (apiAbortRef.current) {
            apiAbortRef.current.abort();
            apiAbortRef.current = null;
          }
          thinkingRef.current = false;
          invalidateSpeech();
          cancelRecognitionInternal();
          if (modeRef.current !== 'off') setActivitySafe('listening');
        }
        return;
      }
      if (
        !wasVisible &&
        mountedRef.current &&
        !hiddenRef.current &&
        modeRef.current !== 'off' &&
        activityRef.current === 'listening'
      ) {
        startRecognition(modeRef.current === 'active' ? 'active' : 'standby');
      }
    };
    window.addEventListener('aashi-background-listening-change', onNativeAppVisibility);
    return () =>
      window.removeEventListener('aashi-background-listening-change', onNativeAppVisibility);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  const value = useMemo<AashiVoiceContextValue>(
    () => ({
      hydrated,
      supported,
      mode,
      activity,
      overlayOpen: mode === 'active',
      ttsEnabled,
      error,
      enableStandby,
      startConversation,
      interruptSpeaking,
      goToSleep,
      disableMic,
      toggleTts,
      dismissError,
    }),
    // Functions use refs, so state values are the only reactive inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hydrated, supported, mode, activity, ttsEnabled, error],
  );

  return <AashiVoiceContext.Provider value={value}>{children}</AashiVoiceContext.Provider>;
}
