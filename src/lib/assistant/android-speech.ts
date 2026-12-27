export type SpeechAlternativeLike = { transcript: string };

export type SpeechResultLike = {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechAlternativeLike;
};

export type SpeechResultEventLike = {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechResultLike;
  };
};

export type SpeechErrorEventLike = { error?: string };

export type SpeechRecognitionLike = {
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

export type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

type AndroidVoiceBridge = {
  startListening: (lang: string) => void;
  stopListening: () => void;
  abortListening: () => void;
  hasMicPermission: () => boolean;
};

type AndroidSpeechNativeHandler = {
  onStart: () => void;
  onPartial: (alternatives: string[]) => void;
  onFinal: (alternatives: string[]) => void;
  onError: (code: string) => void;
  onEnd: () => void;
};

type AndroidWindow = Window & {
  AndroidVoice?: AndroidVoiceBridge;
  __aashiSpeechNative?: AndroidSpeechNativeHandler;
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

export function hasAndroidSpeechBridge(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean((window as AndroidWindow).AndroidVoice?.startListening);
}

export function hasAndroidMicPermission(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (window as AndroidWindow).AndroidVoice?.hasMicPermission?.() === true;
  } catch {
    return false;
  }
}

export class AndroidSpeechRecognition implements SpeechRecognitionLike {
  lang = 'ur-PK';
  continuous = false;
  interimResults = true;
  maxAlternatives = 3;
  onstart: (() => void) | null = null;
  onresult: ((event: SpeechResultEventLike) => void) | null = null;
  onerror: ((event: SpeechErrorEventLike) => void) | null = null;
  onend: (() => void) | null = null;

  private active = false;

  constructor() {
    this.installHandler();
  }

  private getBridge(): AndroidVoiceBridge | null {
    if (typeof window === 'undefined') return null;
    return (window as AndroidWindow).AndroidVoice ?? null;
  }

  private installHandler(): void {
    const handler: AndroidSpeechNativeHandler = {
      onStart: () => {
        if (!this.active || !this.onstart) return;
        try {
          this.onstart();
        } catch {
          // Ignore site callback errors.
        }
      },
      onPartial: (alternatives) => {
        if (this.active) this.emit(alternatives, false);
      },
      onFinal: (alternatives) => {
        if (!this.active) return;
        this.emit(alternatives, true);
        this.finish();
      },
      onError: (code) => {
        if (!this.active || !this.onerror) return;
        try {
          this.onerror({ error: code });
        } catch {
          // Ignore site callback errors.
        }
      },
      onEnd: () => {
        this.finish();
      },
    };
    (window as AndroidWindow).__aashiSpeechNative = handler;
  }

  private emit(alternatives: string[], isFinal: boolean): void {
    if (!isFinal && !this.interimResults) return;
    const texts = (alternatives || [])
      .map((text) => String(text ?? '').trim())
      .filter(Boolean);
    if (texts.length === 0) return;

    const result = { isFinal, length: texts.length } as SpeechResultLike;
    texts.forEach((text, index) => {
      result[index] = { transcript: text };
    });
    const results: SpeechResultEventLike['results'] = { length: 1, 0: result };
    if (!this.onresult) return;
    try {
      this.onresult({ resultIndex: 0, results });
    } catch {
      // Ignore site callback errors.
    }
  }

  start(): void {
    const bridge = this.getBridge();
    if (!bridge) {
      this.emitError('audio-capture');
      this.finish();
      return;
    }
    if (this.active) {
      try {
        bridge.abortListening();
      } catch {
        // Ignore.
      }
    }
    this.active = true;
    this.installHandler();
    try {
      bridge.startListening(this.lang || 'ur-PK');
    } catch {
      this.emitError('audio-capture');
      this.finish();
    }
  }

  stop(): void {
    if (!this.active) return;
    const bridge = this.getBridge();
    if (!bridge) {
      this.finish();
      return;
    }
    try {
      bridge.stopListening();
    } catch {
      this.finish();
    }
  }

  abort(): void {
    this.active = false;
    const bridge = this.getBridge();
    if (!bridge) return;
    try {
      bridge.abortListening();
    } catch {
      // Ignore.
    }
  }

  private finish(): void {
    if (!this.active) return;
    this.active = false;
    const callback = this.onend;
    if (!callback) return;
    try {
      callback();
    } catch {
      // Ignore site callback errors.
    }
  }

  private emitError(code: string): void {
    if (!this.onerror) return;
    try {
      this.onerror({ error: code });
    } catch {
      // Ignore site callback errors.
    }
  }
}

export function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const w = window as AndroidWindow;
  if (w.AndroidVoice?.startListening) {
    return AndroidSpeechRecognition as unknown as SpeechRecognitionConstructor;
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}
