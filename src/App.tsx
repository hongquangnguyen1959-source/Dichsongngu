import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  HAN_RE,
  HANGUL_RE,
  KANA_RE,
  LANGS,
  LangCode,
  VI_DIACRITIC_RE,
  VI_WORDS_RE,
  detectDirection,
  encodePcm16kBase64,
  encodeWav16kBase64,
  fam,
  fetchClients5,
  fetchGtx,
  formatElapsed,
  generateLocalRomanization,
  getCachedTranslation,
  isCorruptedTranscript,
  isNoiseOrForeignHallucination,
  isValidLangCode,
  prepareSpeechSegment,
  resampleTo16k,
  translatePair
} from "./translatorEngine";
import { OfflineIndicator, PWAInstallButton } from "./components/PWAInstallButton";

const ChineseLessons = React.lazy(() => import("./components/ChineseLessons"));

interface SpeechRecognitionAlt {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionRes {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlt;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionRes;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onaudiostart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface AndroidAudioBridge {
  playBase64: (base64: string, mimeType: string, playId: string) => void;
  stop: () => void;
  isPlaying: () => boolean;
}

interface AndroidTtsBridge {
  speak: (text: string, langTag: string, rate: number, uttId: string) => void;
  speakWithGender?: (text: string, langTag: string, rate: number, gender: string, uttId: string) => void;
  stop: () => void;
  isSpeaking: () => boolean;
  getVoicesJson: () => string;
}

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
    webkitAudioContext?: typeof AudioContext;
    AndroidAudio?: AndroidAudioBridge;
    AndroidTTS?: AndroidTtsBridge;
    __hcAudioEvent?: (type: string, playId: string) => void;
  }
}

interface UtteranceItem {
  id: string;
  speaker: 1 | 2;
  time: string;
  srcLang: LangCode;
  tgtLang: LangCode;
  original: string;
  srcPinyin: string;
  translated: string;
  pinyin: string;
  txMs?: number;
}

interface InterimDraft {
  speaker: 1 | 2;
  srcLang: LangCode;
  tgtLang: LangCode;
  original: string;
  srcPinyin: string;
  translated: string;
  pinyin: string;
}

const QUICK_PAIRS: Array<{ a: LangCode; b: LangCode; label: string; code: string }> = [
  { a: "vi", b: "zh-Hans", label: "🇻🇳 Tiếng Việt ⇄ 🇨🇳 Tiếng Trung (Giản thể)", code: "VI ⇄ ZH" },
  { a: "vi", b: "ja", label: "🇻🇳 Tiếng Việt ⇄ 🇯🇵 Tiếng Nhật", code: "VI ⇄ JA" },
  { a: "vi", b: "ko", label: "🇻🇳 Tiếng Việt ⇄ 🇰🇷 Tiếng Hàn", code: "VI ⇄ KO" },
  { a: "vi", b: "en", label: "🇻🇳 Tiếng Việt ⇄ 🇬🇧 Tiếng Anh", code: "VI ⇄ EN" },
  { a: "en", b: "zh-Hans", label: "🇬🇧 Tiếng Anh ⇄ 🇨🇳 Tiếng Trung (Giản thể)", code: "EN ⇄ ZH" },
  { a: "en", b: "ja", label: "🇬🇧 Tiếng Anh ⇄ 🇯🇵 Tiếng Nhật", code: "EN ⇄ JA" },
  { a: "en", b: "ko", label: "🇬🇧 Tiếng Anh ⇄ 🇰🇷 Tiếng Hàn", code: "EN ⇄ KO" }
];

// Dedicated real-time AudioWorklet processor (runs off the main UI thread so React re-renders
// on mobile phones never drop speech syllables during live streaming).
const PCM_WORKLET_CODE = `
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const targetSize = (options && options.processorOptions && options.processorOptions.chunkSamples) || 1024;
    this._chunkSize = Math.max(256, targetSize);
    this._buf = new Float32Array(this._chunkSize);
    this._offset = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const ch = input[0];
    let i = 0;
    while (i < ch.length) {
      const space = this._chunkSize - this._offset;
      const toCopy = Math.min(space, ch.length - i);
      this._buf.set(ch.subarray(i, i + toCopy), this._offset);
      this._offset += toCopy;
      i += toCopy;
      if (this._offset >= this._chunkSize) {
        const out = this._buf;
        this.port.postMessage(out, [out.buffer]);
        this._buf = new Float32Array(this._chunkSize);
        this._offset = 0;
      }
    }
    return true;
  }
}
registerProcessor("pcm-capture-processor", PcmCaptureProcessor);
`;

function safeGetStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetStorage(key: string, val: string): void {
  try {
    localStorage.setItem(key, val);
  } catch {
    // Ignore storage errors
  }
}

function isAndroidApkHost(): boolean {
  return typeof navigator !== "undefined" && /HaiChieuApp/i.test(navigator.userAgent || "");
}

function getMicAudioConstraints(): MediaTrackConstraints {
  // On Android WebView, echoCancellation: true forces AudioManager into MODE_IN_COMMUNICATION
  // (8kHz narrowband earpiece / muffled speakerphone). Disabling it inside our APK keeps
  // Android in MODE_NORMAL for full-range Hi-Fi loudspeaker output, while TTS playback
  // is already muted out of the mic capture pipeline via isTtsPlayingRef & ttsMuteUntilRef.
  return {
    channelCount: 1,
    echoCancellation: !isAndroidApkHost(),
    noiseSuppression: true,
    autoGainControl: true
  };
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

function pickBestBrowserVoice(
  voices: SpeechSynthesisVoice[],
  bcp: string,
  gender: "female" | "male"
): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  const targetFull = bcp.toLowerCase();
  const targetBase = targetFull.split("-")[0];

  const femaleHints = /hoaimy|linh|xiaoxiao|xiaoyi|hsiaochen|nanami|sunhi|ava|jenny|aria|samantha|female|woman|nu|nữ|gft|vic|wavenet-a|wavenet-c|neural2-a/i;
  const maleHints = /namminh|an\b|yunxi|yunjhe|keita|injoon|andrew|guy|davis|daniel|male|man|nam|vid|wavenet-b|wavenet-d|neural2-d/i;

  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -1000;

  for (const v of voices) {
    const vLang = (v.lang || "").toLowerCase();
    const vName = (v.name || "").toLowerCase();
    if (!vLang.startsWith(targetBase)) continue;

    let score = 0;
    if (vLang === targetFull || vLang.startsWith(targetFull)) score += 40;
    if (/natural|neural|wavenet|online|network|enhanced|premium|studio/i.test(vName)) score += 60;
    if (/google|microsoft|apple|siri/i.test(vName)) score += 25;
    if (!v.localService) score += 18;
    if (/espeak|pico|compact/i.test(vName)) score -= 80;

    if (gender === "female" && femaleHints.test(vName)) score += 15;
    if (gender === "male" && maleHints.test(vName)) score += 15;

    if (score > bestScore) {
      bestScore = score;
      best = v;
    }
  }
  return best;
}

function getInitialLangs(): { langA: LangCode; langB: LangCode } {
  const savedA = safeGetStorage("hc_lang_a");
  const savedB = safeGetStorage("hc_lang_b");
  let langA: LangCode = isValidLangCode(savedA) ? savedA : "zh-Hans";
  let langB: LangCode = isValidLangCode(savedB) ? savedB : "vi";
  if (fam(langA) === fam(langB)) {
    langA = "zh-Hans";
    langB = "vi";
  }
  return { langA, langB };
}

function computePreferredCloudSide(
  listenSide: "BOTH" | "A" | "B",
  langA: LangCode,
  langB: LangCode
): "A" | "B" {
  if (listenSide === "B") return "B";
  if (listenSide === "A") return "A";
  if (fam(langB) === "vi") return "B";
  if (fam(langA) === "vi") return "A";
  return "B";
}

function pickBestSpeechAlternative(
  result: SpeechRecognitionRes,
  listenLangCode: LangCode
): { transcript: string; confidence: number } {
  let bestTranscript = "";
  let bestConfidence = 0;
  let bestScore = -1;
  const expectedFam = fam(listenLangCode);

  for (let k = 0; k < result.length; k++) {
    const alt = result[k];
    const txt = (alt && alt.transcript ? alt.transcript : "").trim();
    if (!txt) continue;
    const conf = typeof alt.confidence === "number" && alt.confidence > 0 ? alt.confidence : 0.85;
    let bonus = 0;
    if (expectedFam === "vi" && VI_DIACRITIC_RE.test(txt)) bonus += 0.08;
    else if (expectedFam === "ko" && HANGUL_RE.test(txt)) bonus += 0.08;
    else if (expectedFam === "ja" && (KANA_RE.test(txt) || HAN_RE.test(txt))) bonus += 0.08;
    else if (expectedFam === "zh" && HAN_RE.test(txt)) bonus += 0.08;

    const score = conf + bonus;
    if (score > bestScore) {
      bestScore = score;
      bestTranscript = txt;
      bestConfidence = conf;
    }
  }
  return { transcript: bestTranscript, confidence: bestConfidence };
}

function smartJoinChunk(existing: string, incomingRaw: string): string {
  if (!incomingRaw) return existing;
  const incomingTrim = incomingRaw.trim();
  if (!incomingTrim) return existing;
  if (!existing) return incomingTrim;

  const existingLower = existing.toLowerCase();
  const incomingLower = incomingTrim.toLowerCase();

  // Cumulative replacement (case-insensitive) when backend revises capitalization or extends phrase
  if (incomingLower.startsWith(existingLower)) return incomingTrim;
  // Ignore exact duplicate tail already buffered
  if (existingLower.endsWith(incomingLower) || existingLower === incomingLower) return existing;

  // If the recognizer revised a short opening mis-guess into another script (e.g. CJK -> Vietnamese),
  // replace with the revised phrase instead of gluing two different scripts into one garbled line.
  const existingHasCjk = HAN_RE.test(existing) || KANA_RE.test(existing) || HANGUL_RE.test(existing);
  const incomingHasCjk =
    HAN_RE.test(incomingTrim) || KANA_RE.test(incomingTrim) || HANGUL_RE.test(incomingTrim);
  const existingHasLatin = /[A-Za-zÀ-ỹ]/.test(existing);
  const incomingHasLatin = /[A-Za-zÀ-ỹ]/.test(incomingTrim);
  if (
    (existingHasCjk && !existingHasLatin && incomingHasLatin && !incomingHasCjk && existing.length <= 14 && incomingTrim.length >= existing.length) ||
    (existingHasLatin && !existingHasCjk && incomingHasCjk && !incomingHasLatin && existing.length <= 14 && incomingTrim.length >= 3)
  ) {
    return incomingTrim;
  }

  // Handle mid-sentence recognizer revisions (e.g. "Đường Tăng Bắc Kinh" -> "Đường tới Bắc Kinh có gì vui?")
  // so updated wording replaces the earlier guess instead of duplicating the sentence.
  const exWords = existingLower.replace(/[.,!?。，！？]/g, "").split(/\s+/).filter(Boolean);
  const inWords = incomingLower.replace(/[.,!?。，！？]/g, "").split(/\s+/).filter(Boolean);
  if (!existingHasCjk && !incomingHasCjk && exWords.length >= 2 && inWords.length >= exWords.length) {
    const exSet = new Set(exWords);
    let sharedPrefixOrMatch = 0;
    for (let i = 0; i < exWords.length; i++) {
      if (inWords[i] === exWords[i] || exSet.has(inWords[i])) {
        sharedPrefixOrMatch++;
      }
    }
    if (sharedPrefixOrMatch / exWords.length >= 0.5 && inWords[0] === exWords[0]) {
      return incomingTrim;
    }
  }

  // Deduplicate overlapping suffix/prefix between consecutive chunks
  const maxOverlap = Math.min(existingLower.length, incomingLower.length);
  for (let len = maxOverlap; len >= 2; len--) {
    if (existingLower.endsWith(incomingLower.slice(0, len))) {
      const boundaryOk =
        existingHasCjk ||
        incomingHasCjk ||
        len >= 4 ||
        (len === existingLower.length || /\s/.test(existing[existing.length - len - 1])) &&
          (len === incomingLower.length || /\s/.test(incomingTrim[len]));
      if (boundaryOk) {
        return `${existing}${incomingTrim.slice(len)}`.replace(/\s+/g, " ").trim();
      }
    }
  }

  const lastChar = existing[existing.length - 1];
  const firstChar = incomingTrim[0];
  const isCjkOrPunct =
    /[\u3040-\u9FFF\uAC00-\uD7AF]/.test(lastChar) ||
    /[\u3040-\u9FFF\uAC00-\uD7AF.,!?;:。，！？、]/.test(firstChar);

  // Preserve subword continuations when incomingRaw has no leading space and isn't a separate word
  if (isCjkOrPunct) {
    return `${existing}${incomingTrim}`;
  }
  if (!/^\s/.test(incomingRaw) && /[A-Za-zÀ-ỹ]$/.test(lastChar) && /^[a-zà-ỹ]/.test(firstChar)) {
    return `${existing}${incomingTrim}`;
  }
  return `${existing} ${incomingTrim}`.replace(/\s+/g, " ").trim();
}

export default function App() {
  const initialLangs = getInitialLangs();
  const savedEngine = safeGetStorage("hc_rec_engine_v4");
  const savedVadSpeed = safeGetStorage("hc_vad_speed");
  const savedZh = safeGetStorage("hc_zh_script");
  const savedVoiceMode = safeGetStorage("hc_voice_mode");
  const savedVoiceGender = safeGetStorage("hc_voice_gender");

  const [screen, setScreen] = useState<"home" | "stream" | "lessons">("home");
  const [langA, setLangA] = useState<LangCode>(initialLangs.langA);
  const [langB, setLangB] = useState<LangCode>(initialLangs.langB);
  const [zhScript, setZhScript] = useState<"zh-Hans" | "zh-Hant">(
    savedZh === "zh-Hant" ? "zh-Hant" : "zh-Hans"
  );
  const [listenSide, setListenSide] = useState<"BOTH" | "A" | "B">("BOTH");
  const [cloudActiveSide, setCloudActiveSide] = useState<"A" | "B">(() =>
    computePreferredCloudSide("BOTH", initialLangs.langA, initialLangs.langB)
  );
  const [recEngine, setRecEngine] = useState<"hybrid" | "browser">(
    savedEngine === "browser" ? "browser" : "hybrid"
  );
  const [vadSpeed, setVadSpeed] = useState<"fast" | "natural">(
    savedVadSpeed === "natural" ? "natural" : "fast"
  );
  const [voiceMode, setVoiceMode] = useState<"ai" | "fast">(
    savedVoiceMode === "fast" ? "fast" : "ai"
  );
  const [voiceGender, setVoiceGender] = useState<"female" | "male">(
    savedVoiceGender === "male" ? "male" : "female"
  );

  const [showPinyin, setShowPinyin] = useState<boolean>(safeGetStorage("hc_pinyin") !== "false");
  const [autoSpeak, setAutoSpeak] = useState<boolean>(false);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [showKeyboard, setShowKeyboard] = useState<boolean>(true);
  const [largeFont, setLargeFont] = useState<boolean>(safeGetStorage("hc_font") === "large");
  const [theme, setTheme] = useState<"light" | "dark">(
    safeGetStorage("hc_theme") === "dark" ? "dark" : "light"
  );
  const [micShouldRun, setMicShouldRun] = useState<boolean>(false);
  const [isUserSpeaking, setIsUserSpeaking] = useState<boolean>(false);
  const [inFlightCount, setInFlightCount] = useState<number>(0);
  const [liveListeningLabel, setLiveListeningLabel] = useState<string | null>(null);

  const [utterances, setUtterances] = useState<UtteranceItem[]>([]);
  const [interimDraft, setInterimDraft] = useState<InterimDraft | null>(null);
  const [quickInputValue, setQuickInputValue] = useState<string>("");

  const [menuOpen, setMenuOpen] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string>("");
  const [toastShown, setToastShown] = useState<boolean>(false);

  const stateRef = useRef({
    screen,
    langA,
    langB,
    listenSide,
    cloudActiveSide,
    recEngine,
    vadSpeed,
    voiceMode,
    voiceGender,
    showPinyin,
    autoSpeak,
    isPaused,
    micShouldRun
  });
  stateRef.current = {
    screen,
    langA,
    langB,
    listenSide,
    cloudActiveSide,
    recEngine,
    vadSpeed,
    voiceMode,
    voiceGender,
    showPinyin,
    autoSpeak,
    isPaused,
    micShouldRun
  };

  const topPaneScrollRef = useRef<HTMLDivElement | null>(null);
  const bottomPaneScrollRef = useRef<HTMLDivElement | null>(null);
  const quickInputRef = useRef<HTMLInputElement | null>(null);
  const sessionStartedAtRef = useRef<number>(0);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const utteranceTxSeqRef = useRef<Map<string, number>>(new Map());
  const utteranceStoreRef = useRef<Map<string, UtteranceItem>>(new Map());

  const interimDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const interimDraftRef = useRef<InterimDraft | null>(null);
  const interimEpochRef = useRef<number>(0);
  const interimReqSeqRef = useRef<number>(0);
  const interimAppliedSeqRef = useRef<number>(0);
  const interimInFlightRef = useRef<number>(0);
  const interimLastSentTextRef = useRef<string>("");
  const interimLastSentAtRef = useRef<number>(0);
  const interimPendingRef = useRef<{ text: string; src: LangCode; tgt: LangCode } | null>(null);

  const quickPrewarmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const quickPrewarmAbortRef = useRef<AbortController | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const srRestartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const highPassNodeRef = useRef<BiquadFilterNode | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const workletUrlRef = useRef<string | null>(null);
  const processorNodeRef = useRef<ScriptProcessorNode | null>(null);
  const muteGainNodeRef = useRef<GainNode | null>(null);
  const isUserSpeakingRef = useRef<boolean>(false);
  const speakingDecayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCommittedLiveRef = useRef<{ text: string; at: number }>({ text: "", at: 0 });
  const liveWsRef = useRef<WebSocket | null>(null);
  const liveTransportRef = useRef<"ws-proxy" | "ephemeral-token" | null>(null);
  const liveTokenDisabledRef = useRef<boolean>(false);
  const liveCommitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const liveFinalBufferRef = useRef<string>("");
  const manualFlushRef = useRef<(() => void) | null>(null);
  const ttsMuteUntilRef = useRef<number>(0);
  const isTtsPlayingRef = useRef<boolean>(false);
  const ttsAudioElRef = useRef<HTMLAudioElement | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const ttsPlaySeqRef = useRef<number>(0);
  const ttsAudioCacheRef = useRef<Map<string, { url: string; b64: string; mime: string }>>(new Map());
  const activeSessionTokenRef = useRef<number>(0);
  const transcribeChainRef = useRef<Promise<void>>(Promise.resolve());
  const aiErrorCountRef = useRef<number>(0);

  const startCloudSpeechRecognizerRef = useRef<() => boolean>(() => false);
  const startAiVadCaptureRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    let active = true;
    fetch("/api/health", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { liveTransport?: string; missingKey?: boolean } | null) => {
        if (!active || !data) return;
        if (data.liveTransport === "ws-proxy" || data.liveTransport === "ephemeral-token") {
          liveTransportRef.current = data.liveTransport;
        }
      })
      .catch(() => {
        // Ignore transient health probe errors
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (screen === "stream") {
      if (topPaneScrollRef.current) {
        topPaneScrollRef.current.scrollTop = topPaneScrollRef.current.scrollHeight;
      }
      if (bottomPaneScrollRef.current) {
        bottomPaneScrollRef.current.scrollTop = bottomPaneScrollRef.current.scrollHeight;
      }
    }
  }, [utterances, interimDraft, isUserSpeaking, inFlightCount, screen]);

  const showToast = useCallback((msg: string, durationMs = 2600) => {
    setToastMsg(msg);
    setToastShown(true);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastShown(false), durationMs);
  }, []);

  const ensureSessionStarted = useCallback(() => {
    if (!sessionStartedAtRef.current) {
      sessionStartedAtRef.current = Date.now();
    }
  }, []);

  const stopActiveTts = useCallback(() => {
    ttsPlaySeqRef.current += 1;
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (ttsAudioElRef.current) {
      try {
        ttsAudioElRef.current.pause();
        ttsAudioElRef.current.onplay = null;
        ttsAudioElRef.current.onended = null;
        ttsAudioElRef.current.onerror = null;
      } catch {
        // Ignore
      }
      ttsAudioElRef.current = null;
    }
    if (typeof window !== "undefined") {
      try {
        window.AndroidAudio?.stop();
      } catch {
        // Ignore
      }
      if ("speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore
        }
      }
    }
    isTtsPlayingRef.current = false;
  }, []);

  const speakWithDeviceFallback = useCallback(
    (text: string, langCode: LangCode, gender: "female" | "male", playSeq: number) => {
      if (ttsPlaySeqRef.current !== playSeq) return;
      const bcp = LANGS[langCode]?.speech || "vi-VN";
      const rate = LANGS[langCode]?.hasRoman ? 0.96 : 0.99;

      if (typeof window !== "undefined" && window.AndroidTTS?.speakWithGender) {
        const uttId = `utt_${playSeq}_${Date.now()}`;
        isTtsPlayingRef.current = true;
        ttsMuteUntilRef.current = performance.now() + 900;
        window.__hcAudioEvent = (type: string, id: string) => {
          if (id !== uttId) return;
          if (type === "start") {
            isTtsPlayingRef.current = true;
          } else {
            isTtsPlayingRef.current = false;
            ttsMuteUntilRef.current = performance.now() + 550;
          }
        };
        window.AndroidTTS.speakWithGender(text, bcp, rate, gender, uttId);
        return;
      }

      if (!("speechSynthesis" in window)) {
        showToast("Trình duyệt không hỗ trợ phát âm");
        return;
      }
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = bcp;
      u.rate = rate;
      u.pitch = 1.0;
      const voices = window.speechSynthesis.getVoices();
      const matched = pickBestBrowserVoice(voices, bcp, gender);
      if (matched) u.voice = matched;
      isTtsPlayingRef.current = true;
      ttsMuteUntilRef.current = performance.now() + 900;
      u.onend = () => {
        isTtsPlayingRef.current = false;
        ttsMuteUntilRef.current = performance.now() + 550;
      };
      u.onerror = () => {
        isTtsPlayingRef.current = false;
        ttsMuteUntilRef.current = performance.now() + 350;
      };
      window.speechSynthesis.speak(u);
    },
    [showToast]
  );

  const speakText = useCallback(
    (
      text: string,
      langCode: LangCode,
      opts?: { mode?: "ai" | "fast"; gender?: "female" | "male" }
    ) => {
      const clean = (text || "").trim();
      if (!clean) return;

      stopActiveTts();
      const playSeq = ttsPlaySeqRef.current;
      const mode = opts?.mode ?? stateRef.current.voiceMode;
      const gender = opts?.gender ?? stateRef.current.voiceGender;

      const playEntry = (entry: { url: string; b64: string; mime: string }): Promise<boolean> => {
        if (ttsPlaySeqRef.current !== playSeq) return Promise.resolve(true);

        // Inside Android APK: use native MediaPlayer (USAGE_MEDIA + CONTENT_TYPE_SPEECH)
        // for crystal-clear full-range loudspeaker audio without WebView AudioTrack muffling.
        if (typeof window !== "undefined" && window.AndroidAudio?.playBase64 && entry.b64) {
          return new Promise<boolean>((resolve) => {
            const playId = `aud_${playSeq}_${Date.now()}`;
            isTtsPlayingRef.current = true;
            ttsMuteUntilRef.current = performance.now() + 1200;
            window.__hcAudioEvent = (type: string, id: string) => {
              if (id !== playId) return;
              if (type === "start") {
                isTtsPlayingRef.current = true;
              } else if (type === "end") {
                isTtsPlayingRef.current = false;
                ttsMuteUntilRef.current = performance.now() + 550;
                resolve(true);
              } else if (type === "error") {
                isTtsPlayingRef.current = false;
                ttsMuteUntilRef.current = performance.now() + 350;
                resolve(false);
              }
            };
            try {
              window.AndroidAudio!.playBase64(entry.b64, entry.mime, playId);
            } catch {
              isTtsPlayingRef.current = false;
              resolve(false);
            }
          });
        }

        // Standard Web Browser: play via HTML5 Audio element at full fidelity
        return new Promise<boolean>((resolve) => {
          try {
            const audio = new Audio(entry.url);
            audio.volume = 1.0;
            ttsAudioElRef.current = audio;
            isTtsPlayingRef.current = true;
            ttsMuteUntilRef.current = performance.now() + 1200;
            audio.onplay = () => {
              isTtsPlayingRef.current = true;
            };
            audio.onended = () => {
              if (ttsAudioElRef.current === audio) ttsAudioElRef.current = null;
              isTtsPlayingRef.current = false;
              ttsMuteUntilRef.current = performance.now() + 550;
              resolve(true);
            };
            audio.onerror = () => {
              if (ttsAudioElRef.current === audio) ttsAudioElRef.current = null;
              isTtsPlayingRef.current = false;
              ttsMuteUntilRef.current = performance.now() + 350;
              resolve(false);
            };
            const p = audio.play();
            if (p && typeof p.catch === "function") {
              p.catch(() => {
                if (ttsAudioElRef.current === audio) ttsAudioElRef.current = null;
                isTtsPlayingRef.current = false;
                resolve(false);
              });
            }
          } catch {
            isTtsPlayingRef.current = false;
            resolve(false);
          }
        });
      };

      // Offline: use smart device voice directly
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        speakWithDeviceFallback(clean, langCode, gender, playSeq);
        return;
      }

      const cacheKey = `${mode}|${gender}|${langCode}|${clean}`;
      const cached = ttsAudioCacheRef.current.get(cacheKey);
      if (cached) {
        ttsAudioCacheRef.current.delete(cacheKey);
        ttsAudioCacheRef.current.set(cacheKey, cached);
        playEntry(cached).then((ok) => {
          if (!ok && ttsPlaySeqRef.current === playSeq) {
            speakWithDeviceFallback(clean, langCode, gender, playSeq);
          }
        });
        return;
      }

      const ctrl = new AbortController();
      ttsAbortRef.current = ctrl;
      const timeoutMs = mode === "ai" ? 9500 : 5000;
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);

      fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          text: clean.slice(0, 800),
          lang: langCode,
          gender,
          mode
        }),
        signal: ctrl.signal
      })
        .then(async (res) => {
          clearTimeout(timer);
          if (!res.ok) throw new Error(`tts ${res.status}`);
          const mime = (res.headers.get("content-type") || "audio/mpeg").split(";")[0].trim();
          const buf = await res.arrayBuffer();
          if (buf.byteLength < 120) throw new Error("empty tts audio");
          return { buf, mime };
        })
        .then(async ({ buf, mime }) => {
          if (ttsPlaySeqRef.current !== playSeq) return;
          const blob = new Blob([buf], { type: mime });
          const url = URL.createObjectURL(blob);
          const b64 =
            typeof window !== "undefined" && window.AndroidAudio?.playBase64
              ? arrayBufferToBase64(buf)
              : "";
          const entry = { url, b64, mime };

          const cache = ttsAudioCacheRef.current;
          cache.set(cacheKey, entry);
          while (cache.size > 60) {
            const firstKey = cache.keys().next().value;
            if (firstKey !== undefined) {
              const evicted = cache.get(firstKey);
              cache.delete(firstKey);
              if (evicted?.url) {
                try {
                  URL.revokeObjectURL(evicted.url);
                } catch {
                  // Ignore
                }
              }
            }
          }

          const ok = await playEntry(entry);
          if (!ok && ttsPlaySeqRef.current === playSeq) {
            speakWithDeviceFallback(clean, langCode, gender, playSeq);
          }
        })
        .catch(() => {
          clearTimeout(timer);
          if (ttsPlaySeqRef.current === playSeq) {
            speakWithDeviceFallback(clean, langCode, gender, playSeq);
          }
        });
    },
    [speakWithDeviceFallback, stopActiveTts]
  );

  const copyText = useCallback(
    async (text: string) => {
      if (!text || !text.trim()) {
        showToast("Chưa có nội dung để sao chép");
        return;
      }
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        const t = document.createElement("textarea");
        t.value = text;
        document.body.appendChild(t);
        t.select();
        document.execCommand("copy");
        t.remove();
      }
      showToast("Đã sao chép");
    },
    [showToast]
  );

  const clearInterimCard = useCallback(() => {
    interimEpochRef.current += 1;
    if (interimDebounceTimerRef.current) {
      clearTimeout(interimDebounceTimerRef.current);
      interimDebounceTimerRef.current = null;
    }
    interimPendingRef.current = null;
    interimLastSentTextRef.current = "";
    interimDraftRef.current = null;
    setInterimDraft(null);
  }, []);

  // Non-aborting monotonic overlapping pipeline:
  // Never cancels in-flight translations while speaking, allowing up to 2 staggered
  // concurrent fastInterim requests so the bottom translation flows 1-to-1 with live speech!
  const pumpInterimPipeline = useCallback(() => {
    const pending = interimPendingRef.current;
    if (!pending) return;

    const now = performance.now();
    const elapsed = now - interimLastSentAtRef.current;
    const inFlight = interimInFlightRef.current;

    if (pending.text === interimLastSentTextRef.current) {
      interimPendingRef.current = null;
      return;
    }

    // Max 2 overlapping flights; allow 2nd slot after 95ms so responses stream continuously
    if (inFlight >= 2 || (inFlight === 1 && elapsed < 95)) {
      if (!interimDebounceTimerRef.current) {
        const waitMs = inFlight >= 2 ? 80 : Math.max(25, 95 - elapsed);
        interimDebounceTimerRef.current = setTimeout(() => {
          interimDebounceTimerRef.current = null;
          pumpInterimPipeline();
        }, waitMs);
      }
      return;
    }

    interimPendingRef.current = null;
    interimLastSentTextRef.current = pending.text;
    interimLastSentAtRef.current = now;
    interimInFlightRef.current += 1;

    const epoch = interimEpochRef.current;
    const seq = ++interimReqSeqRef.current;

    translatePair(pending.text, pending.src, pending.tgt, {
      fastInterim: true,
      showPinyin: stateRef.current.showPinyin
    })
      .then((res) => {
        if (epoch !== interimEpochRef.current) return;
        if (seq < interimAppliedSeqRef.current) return;
        if (!res.text) return;
        interimAppliedSeqRef.current = seq;
        setInterimDraft((prev) => {
          if (!prev) return prev;
          const nextTgtPinyin = LANGS[prev.tgtLang]?.hasRoman
            ? res.tRoman || generateLocalRomanization(res.text, prev.tgtLang) || prev.pinyin
            : "";
          const nextSrcPinyin = LANGS[prev.srcLang]?.hasRoman
            ? res.sRoman || generateLocalRomanization(prev.original, prev.srcLang) || prev.srcPinyin
            : "";
          const updated: InterimDraft = {
            ...prev,
            srcPinyin: nextSrcPinyin,
            translated: res.text,
            pinyin: nextTgtPinyin
          };
          interimDraftRef.current = updated;
          return updated;
        });
      })
      .catch(() => {
        // Ignore transient interim translation failures
      })
      .finally(() => {
        interimInFlightRef.current = Math.max(0, interimInFlightRef.current - 1);
        if (epoch === interimEpochRef.current && interimPendingRef.current) {
          pumpInterimPipeline();
        }
      });
  }, []);

  const updateInterimDraft = useCallback(
    (rawText: string, audioLangHint?: string | null) => {
      const text = rawText.trim();
      if (!text) return;
      ensureSessionStarted();

      const cur = stateRef.current;
      const dir = detectDirection(text, cur.langB, cur.langA, audioLangHint);

      const prevDraft = interimDraftRef.current;
      const sameDirection =
        prevDraft && prevDraft.srcLang === dir.src && prevDraft.tgtLang === dir.tgt;

      const instantSrcPinyin = LANGS[dir.src]?.hasRoman
        ? generateLocalRomanization(text, dir.src) || (sameDirection ? prevDraft.srcPinyin : "")
        : "";

      // Instant 0ms lookup from persistent cache (and offline phrasebook when offline)
      const isOfflineNow = typeof navigator !== "undefined" && navigator.onLine === false;
      const instantHit = getCachedTranslation(text, dir.src, dir.tgt, isOfflineNow);

      const nextDraft: InterimDraft = {
        speaker: dir.speaker,
        srcLang: dir.src,
        tgtLang: dir.tgt,
        original: text,
        srcPinyin:
          (instantHit?.sRoman && LANGS[dir.src]?.hasRoman ? instantHit.sRoman : "") ||
          instantSrcPinyin,
        translated: instantHit?.text
          ? instantHit.text
          : sameDirection &&
              prevDraft.translated &&
              prevDraft.translated !== "Đang dịch trực tiếp..."
            ? prevDraft.translated
            : isOfflineNow
              ? "Không có sẵn bản dịch ngoại tuyến"
              : "Đang dịch trực tiếp...",
        pinyin: instantHit?.text
          ? LANGS[dir.tgt]?.hasRoman
            ? instantHit.tRoman || generateLocalRomanization(instantHit.text, dir.tgt)
            : ""
          : sameDirection
            ? prevDraft.pinyin
            : ""
      };
      interimDraftRef.current = nextDraft;
      setInterimDraft(nextDraft);

      // Skip network pipeline if we already have an exact online cache hit or we're offline
      if ((instantHit && !instantHit.offline) || isOfflineNow) {
        interimPendingRef.current = null;
        return;
      }

      interimPendingRef.current = { text, src: dir.src, tgt: dir.tgt };
      pumpInterimPipeline();
    },
    [ensureSessionStarted, pumpInterimPipeline]
  );

  const runTranslationForUtterance = useCallback(
    async (item: UtteranceItem): Promise<UtteranceItem> => {
      const prevSeq = utteranceTxSeqRef.current.get(item.id) || 0;
      const seq = prevSeq + 1;
      utteranceTxSeqRef.current.set(item.id, seq);

      const txStart = performance.now();
      try {
        const res = await translatePair(item.original, item.srcLang, item.tgtLang, {
          showPinyin: stateRef.current.showPinyin,
          onFastText: (fastText, fastRoman) => {
            if (utteranceTxSeqRef.current.get(item.id) === seq) {
              const nextPinyin = LANGS[item.tgtLang]?.hasRoman
                ? fastRoman || generateLocalRomanization(fastText, item.tgtLang)
                : "";
              setUtterances((list) =>
                list.map((u) =>
                  u.id === item.id
                    ? { ...u, translated: fastText, pinyin: nextPinyin || u.pinyin }
                    : u
                )
              );
            }
          }
        });
        if (utteranceTxSeqRef.current.get(item.id) !== seq) return item;

        const txMs = Math.round(performance.now() - txStart);
        const offlineMissed = Boolean(res.offline && !res.text);
        const finalText = offlineMissed
          ? "Ngoại tuyến — chưa lưu bản dịch câu này."
          : res.text || item.original;
        const finalSrcPinyin = LANGS[item.srcLang]?.hasRoman
          ? res.sRoman || generateLocalRomanization(item.original, item.srcLang) || item.srcPinyin
          : "";
        const finalTgtPinyin =
          !offlineMissed && LANGS[item.tgtLang]?.hasRoman
            ? res.tRoman || generateLocalRomanization(finalText, item.tgtLang) || item.pinyin
            : "";

        const updated: UtteranceItem = {
          ...item,
          srcPinyin: finalSrcPinyin,
          translated: finalText,
          pinyin: finalTgtPinyin,
          txMs: txMs > 0 ? txMs : undefined
        };
        utteranceStoreRef.current.set(item.id, updated);
        setUtterances((list) => list.map((u) => (u.id === item.id ? updated : u)));

        if (!offlineMissed && stateRef.current.autoSpeak && updated.translated) {
          speakText(updated.translated, updated.tgtLang);
        }
        return updated;
      } catch {
        if (utteranceTxSeqRef.current.get(item.id) === seq) {
          const failed: UtteranceItem = {
            ...item,
            translated: "Không thể dịch câu này."
          };
          utteranceStoreRef.current.set(item.id, failed);
          setUtterances((list) => list.map((u) => (u.id === item.id ? failed : u)));
          return failed;
        }
        return item;
      }
    },
    [speakText]
  );

  const addUtterance = useCallback(
    async (
      rawText: string,
      customElapsedStr?: string | null,
      metaOpts?: {
        audioLangHint?: string | null;
        overrideLangA?: LangCode;
        overrideLangB?: LangCode;
      }
    ): Promise<UtteranceItem | null> => {
      const text = rawText.trim();
      if (!text || isCorruptedTranscript(text)) return null;
      ensureSessionStarted();

      // Snapshot already-computed live translation so committing feels instant with zero flicker
      const prevInterim = interimDraftRef.current;
      clearInterimCard();

      const cur = stateRef.current;
      const effLangA = metaOpts?.overrideLangA || cur.langA;
      const effLangB = metaOpts?.overrideLangB || cur.langB;
      const dir = detectDirection(text, effLangB, effLangA, metaOpts?.audioLangHint);
      const timeLabel = customElapsedStr || formatElapsed(Date.now() - sessionStartedAtRef.current);

      const reuseLiveTx =
        prevInterim &&
        prevInterim.srcLang === dir.src &&
        prevInterim.tgtLang === dir.tgt &&
        prevInterim.translated &&
        prevInterim.translated !== "Đang dịch trực tiếp...";

      const instantSrcPinyin = LANGS[dir.src]?.hasRoman
        ? generateLocalRomanization(text, dir.src) || (reuseLiveTx ? prevInterim.srcPinyin : "")
        : "";
      const initialTranslated = reuseLiveTx ? prevInterim.translated : "Đang dịch...";
      const instantTgtPinyin =
        reuseLiveTx && LANGS[dir.tgt]?.hasRoman
          ? prevInterim.pinyin || generateLocalRomanization(initialTranslated, dir.tgt)
          : "";

      const item: UtteranceItem = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        speaker: dir.speaker,
        time: timeLabel,
        srcLang: dir.src,
        tgtLang: dir.tgt,
        original: text,
        srcPinyin: instantSrcPinyin,
        translated: initialTranslated,
        pinyin: instantTgtPinyin
      };

      utteranceStoreRef.current.set(item.id, item);
      setUtterances((prev) => [...prev, item]);
      return runTranslationForUtterance(item);
    },
    [clearInterimCard, ensureSessionStarted, runTranslationForUtterance]
  );

  const stopVadAudioCapture = useCallback(() => {
    manualFlushRef.current = null;
    if (speakingDecayTimerRef.current) {
      clearTimeout(speakingDecayTimerRef.current);
      speakingDecayTimerRef.current = null;
    }
    isUserSpeakingRef.current = false;
    setIsUserSpeaking(false);
    if (liveCommitTimerRef.current) {
      clearTimeout(liveCommitTimerRef.current);
      liveCommitTimerRef.current = null;
    }
    liveFinalBufferRef.current = "";
    if (liveWsRef.current) {
      const ws = liveWsRef.current;
      liveWsRef.current = null;
      try {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        ws.close();
      } catch {
        // Ignore
      }
    }
    if (workletNodeRef.current) {
      try {
        workletNodeRef.current.port.onmessage = null;
        workletNodeRef.current.disconnect();
      } catch {
        // Ignore
      }
      workletNodeRef.current = null;
    }
    if (workletUrlRef.current) {
      try {
        URL.revokeObjectURL(workletUrlRef.current);
      } catch {
        // Ignore
      }
      workletUrlRef.current = null;
    }
    if (processorNodeRef.current) {
      try {
        processorNodeRef.current.onaudioprocess = null;
        processorNodeRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorNodeRef.current = null;
    }
    if (highPassNodeRef.current) {
      try {
        highPassNodeRef.current.disconnect();
      } catch {
        // Ignore
      }
      highPassNodeRef.current = null;
    }
    if (muteGainNodeRef.current) {
      try {
        muteGainNodeRef.current.disconnect();
      } catch {
        // Ignore
      }
      muteGainNodeRef.current = null;
    }
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.disconnect();
      } catch {
        // Ignore
      }
      sourceNodeRef.current = null;
    }
    if (audioCtxRef.current) {
      try {
        audioCtxRef.current.close();
      } catch {
        // Ignore
      }
      audioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const t of mediaStreamRef.current.getTracks()) {
        try {
          t.stop();
        } catch {
          // Ignore
        }
      }
      mediaStreamRef.current = null;
    }
  }, []);

  const stopMicrophoneInstance = useCallback(() => {
    activeSessionTokenRef.current += 1;
    stopVadAudioCapture();
    clearInterimCard();
    setLiveListeningLabel(null);
    setInFlightCount(0);
    if (srRestartTimerRef.current) {
      clearTimeout(srRestartTimerRef.current);
      srRestartTimerRef.current = null;
    }
    if (recognitionRef.current) {
      const r = recognitionRef.current;
      recognitionRef.current = null;
      try {
        r.onend = null;
        r.onerror = null;
        r.onresult = null;
        r.stop();
      } catch {
        // Ignore
      }
    }
  }, [clearInterimCard, stopVadAudioCapture]);

  const sendSegmentToCloudAI = useCallback(
    (prepared16k: Float32Array, sessionToken: number) => {
      const cur = stateRef.current;
      const langCodes: LangCode[] =
        cur.listenSide === "B"
          ? [cur.langB]
          : cur.listenSide === "A"
            ? [cur.langA]
            : [cur.langB, cur.langA];

      const audioBase64 = encodeWav16kBase64(prepared16k);
      setInFlightCount((c) => c + 1);

      const requestPromise = (async (): Promise<{ text: string; fatal?: boolean; errorMsg?: string }> => {
        let lastErrorMsg = "Không thể nhận diện giọng nói, vui lòng thử lại";
        for (let attempt = 0; attempt < 2; attempt++) {
          if (activeSessionTokenRef.current !== sessionToken) return { text: "" };
          const ctrl = new AbortController();
          const timeoutId = setTimeout(() => ctrl.abort(), 14000);
          try {
            const res = await fetch("/api/transcribe", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              cache: "no-store",
              body: JSON.stringify({
                audioBase64,
                mimeType: "audio/wav",
                langCodes
              }),
              signal: ctrl.signal
            });
            clearTimeout(timeoutId);

            if (res.ok) {
              const data = (await res.json()) as { text?: string };
              aiErrorCountRef.current = 0;
              return { text: typeof data.text === "string" ? data.text.trim() : "" };
            }

            const errData = (await res.json().catch(() => ({}))) as { error?: string };
            if (res.status === 503 || res.status === 429) {
              return {
                text: "",
                fatal: true,
                errorMsg:
                  errData.error ||
                  (res.status === 429
                    ? "Đã đạt giới hạn tốc độ AI — tự chuyển sang Google Chuẩn"
                    : "Chưa sẵn sàng AI nhận diện giọng nói")
              };
            }

            lastErrorMsg = errData.error || `Lỗi máy chủ (${res.status})`;
            const retryable = res.status >= 500;
            if (!retryable || attempt === 1) {
              return { text: "", errorMsg: lastErrorMsg };
            }
          } catch (err) {
            clearTimeout(timeoutId);
            const isAbort = err instanceof DOMException && err.name === "AbortError";
            lastErrorMsg = isAbort
              ? "Mạng hơi chậm, vui lòng nói lại"
              : "Kết nối mạng tạm gián đoạn, vui lòng nói lại";
            if (attempt === 1) {
              return { text: "", errorMsg: lastErrorMsg };
            }
          }
          await new Promise((resolve) => setTimeout(resolve, 400));
        }
        return { text: "", errorMsg: lastErrorMsg };
      })();

      // Preserve spoken utterance order when rendering into the transcript
      transcribeChainRef.current = transcribeChainRef.current.then(async () => {
        try {
          const outcome = await requestPromise;
          if (activeSessionTokenRef.current !== sessionToken) return;

          if (outcome.fatal) {
            const hasSR = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
            if (hasSR) {
              stopVadAudioCapture();
              stateRef.current.recEngine = "browser";
              setRecEngine("browser");
              showToast(
                outcome.errorMsg ||
                  "Tạm chuyển sang 1 ngôn ngữ — cần thêm GEMINI_API_KEY trong Vercel Settings → Environment Variables rồi Redeploy",
                6500
              );
              startCloudSpeechRecognizerRef.current();
            } else {
              showToast(outcome.errorMsg || "Chưa sẵn sàng AI nhận diện giọng nói", 5000);
            }
            return;
          }

          if (outcome.errorMsg) {
            aiErrorCountRef.current += 1;
            if (aiErrorCountRef.current <= 2) {
              showToast(outcome.errorMsg);
            }
            return;
          }

          if (outcome.text && !isCorruptedTranscript(outcome.text)) {
            await addUtterance(outcome.text);
          }
        } finally {
          setInFlightCount((c) => Math.max(0, c - 1));
        }
      });
    },
    [addUtterance, showToast, stopVadAudioCapture]
  );

  // Fast, mobile-tuned adaptive VAD -> 16kHz WAV -> /api/transcribe (zero mic conflict!)
  const startAiVadCapture = useCallback(async () => {
    if (mediaStreamRef.current) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const hasSR = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
      if (hasSR) {
        startCloudSpeechRecognizerRef.current();
        return;
      }
      stateRef.current.micShouldRun = false;
      setMicShouldRun(false);
      setShowKeyboard(true);
      showToast("Trình duyệt không hỗ trợ micro — bạn có thể gõ trực tiếp");
      return;
    }

    const sessionToken = activeSessionTokenRef.current;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: getMicAudioConstraints()
      });

      const cur = stateRef.current;
      if (
        activeSessionTokenRef.current !== sessionToken ||
        !cur.micShouldRun ||
        cur.isPaused ||
        cur.screen !== "stream"
      ) {
        for (const t of stream.getTracks()) {
          try {
            t.stop();
          } catch {
            // Ignore
          }
        }
        return;
      }

      mediaStreamRef.current = stream;
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) {
        stopVadAudioCapture();
        return;
      }

      let ctx: AudioContext;
      try {
        ctx = new Ctx({ sampleRate: 16000 });
      } catch {
        ctx = new Ctx();
      }
      audioCtxRef.current = ctx;
      if (ctx.state === "suspended") {
        await Promise.race([
          ctx.resume().catch(() => {}),
          new Promise<void>((resolve) => setTimeout(resolve, 600))
        ]);
      }

      const bufSize = ctx.sampleRate <= 24000 ? 2048 : 4096;
      const sourceNode = ctx.createMediaStreamSource(stream);
      const highPassNode = ctx.createBiquadFilter();
      highPassNode.type = "highpass";
      highPassNode.frequency.value = 85;
      highPassNode.Q.value = 0.707;
      const processorNode = ctx.createScriptProcessor(bufSize, 1, 1);
      const muteGainNode = ctx.createGain();
      muteGainNode.gain.value = 0;

      sourceNodeRef.current = sourceNode;
      highPassNodeRef.current = highPassNode;
      processorNodeRef.current = processorNode;
      muteGainNodeRef.current = muteGainNode;

      const RATE = 16000;
      const PRE_RING_MAX = Math.round(0.4 * RATE); // 400ms pre-roll so first syllable is never cut
      const MIN_SPEECH_SAMPLES = Math.round(0.26 * RATE); // 260ms catches short words like "Xin chào", "你好"
      const MAX_SEGMENT_SAMPLES = Math.round(8.0 * RATE); // Flush cleanly every 8s max

      let ringChunks: Float32Array[] = [];
      let ringLength = 0;
      let speechChunks: Float32Array[] = [];
      let speechSamples = 0;
      let silenceSamples = 0;
      let onsetFrames = 0;
      let speaking = false;
      let speechPeakRms = 0;
      let noiseFloor = 0.0028;

      const flattenChunks = (chunks: Float32Array[]): Float32Array => {
        let total = 0;
        for (const c of chunks) total += c.length;
        const out = new Float32Array(total);
        let off = 0;
        for (const c of chunks) {
          out.set(c, off);
          off += c.length;
        }
        return out;
      };

      const flushSegment = () => {
        if (!speaking || speechSamples === 0) return;
        const totalSamples = speechSamples;
        const rawCombined = flattenChunks(speechChunks);
        speechChunks = [];
        speechSamples = 0;
        silenceSamples = 0;
        onsetFrames = 0;
        speechPeakRms = 0;
        speaking = false;
        setIsUserSpeaking(false);

        if (totalSamples < MIN_SPEECH_SAMPLES) return;
        const prepared = prepareSpeechSegment(rawCombined);
        if (!prepared) return;

        sendSegmentToCloudAI(prepared, sessionToken);
      };

      manualFlushRef.current = flushSegment;

      processorNode.onaudioprocess = (e: AudioProcessingEvent) => {
        const latest = stateRef.current;
        if (
          activeSessionTokenRef.current !== sessionToken ||
          !latest.micShouldRun ||
          latest.isPaused ||
          latest.screen !== "stream"
        ) {
          return;
        }

        const ttsActive =
          isTtsPlayingRef.current ||
          ("speechSynthesis" in window &&
            (window.speechSynthesis.speaking || window.speechSynthesis.pending));
        if (ttsActive) {
          ttsMuteUntilRef.current = performance.now() + 550;
          if (speaking) {
            speechChunks = [];
            speechSamples = 0;
            silenceSamples = 0;
            speaking = false;
            setIsUserSpeaking(false);
          }
          return;
        }
        if (performance.now() < ttsMuteUntilRef.current) return;

        const raw = e.inputBuffer.getChannelData(0);
        const frame = resampleTo16k(raw, ctx.sampleRate);

        let sumSq = 0;
        for (let i = 0; i < frame.length; i++) {
          const v = frame[i];
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / frame.length);
        const threshold = Math.max(0.0065, Math.min(0.035, noiseFloor * 2.1));

        if (!speaking) {
          if (rms < threshold) {
            noiseFloor = noiseFloor * 0.94 + Math.min(rms, 0.018) * 0.06;
            noiseFloor = Math.max(0.0015, Math.min(0.02, noiseFloor));
            onsetFrames = 0;
          } else {
            onsetFrames += 1;
          }

          ringChunks.push(frame);
          ringLength += frame.length;
          while (ringLength > PRE_RING_MAX && ringChunks.length > 1) {
            const shifted = ringChunks.shift();
            if (shifted) ringLength -= shifted.length;
          }

          // Start capturing on 2 active frames OR 1 clear voice frame
          if (onsetFrames >= 2 || rms > threshold * 1.65) {
            speaking = true;
            setIsUserSpeaking(true);
            silenceSamples = 0;
            speechPeakRms = rms;
            speechChunks = [...ringChunks];
            speechSamples = ringLength;
            ringChunks = [];
            ringLength = 0;
          }
          return;
        }

        speechChunks.push(frame);
        speechSamples += frame.length;
        if (rms > speechPeakRms) {
          speechPeakRms = rms;
        } else {
          speechPeakRms = speechPeakRms * 0.992;
        }

        // Dynamic hysteresis so steady ambient noise never keeps VAD stuck open
        const silenceCutoff = Math.max(threshold * 0.85, speechPeakRms * 0.2);
        if (rms >= silenceCutoff) {
          silenceSamples = 0;
        } else {
          silenceSamples += frame.length;
        }

        const silenceFlushTarget =
          latest.vadSpeed === "natural" ? Math.round(0.88 * RATE) : Math.round(0.55 * RATE);

        if (speechSamples >= MAX_SEGMENT_SAMPLES || silenceSamples >= silenceFlushTarget) {
          flushSegment();
        }
      };

      sourceNode.connect(highPassNode);
      highPassNode.connect(processorNode);
      processorNode.connect(muteGainNode);
      muteGainNode.connect(ctx.destination);
    } catch (err) {
      stopVadAudioCapture();
      const errName = err instanceof Error ? err.name : "";
      if (errName === "NotAllowedError" || errName === "PermissionDeniedError") {
        stateRef.current.micShouldRun = false;
        setMicShouldRun(false);
        setShowKeyboard(true);
        setTimeout(() => quickInputRef.current?.focus(), 40);
        showToast("Chưa cấp quyền micro — bạn có thể gõ trực tiếp bên dưới");
      } else {
        const hasSR = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
        if (hasSR) {
          startCloudSpeechRecognizerRef.current();
        } else {
          stateRef.current.micShouldRun = false;
          setMicShouldRun(false);
          setShowKeyboard(true);
          showToast("Không mở được micro — bạn có thể gõ trực tiếp bên dưới");
        }
      }
    }
  }, [sendSegmentToCloudAI, showToast, stopVadAudioCapture]);

  startAiVadCaptureRef.current = startAiVadCapture;

  // Primary Song ngữ AI mode: 1 persistent WebSocket to /api/live-transcribe (gemini-3.5-transcribe-live)
  // Streams real-time word-by-word interim & final transcripts without hitting per-utterance RPM limits!
  const startAiLiveStream = useCallback(async () => {
    if (mediaStreamRef.current || liveWsRef.current) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const hasSR = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
      if (hasSR) {
        startCloudSpeechRecognizerRef.current();
        return;
      }
      stateRef.current.micShouldRun = false;
      setMicShouldRun(false);
      setShowKeyboard(true);
      showToast("Trình duyệt không hỗ trợ micro — bạn có thể gõ trực tiếp");
      return;
    }

    const sessionToken = activeSessionTokenRef.current;

    try {
      // Enable echoCancellation, noiseSuppression & autoGainControl so ambient room/fan noise
      // never corrupts speech syllables or triggers phantom language switches on mobile mics.
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: getMicAudioConstraints()
      });

      const cur = stateRef.current;
      if (
        activeSessionTokenRef.current !== sessionToken ||
        !cur.micShouldRun ||
        cur.isPaused ||
        cur.screen !== "stream"
      ) {
        for (const t of stream.getTracks()) {
          try {
            t.stop();
          } catch {
            // Ignore
          }
        }
        return;
      }

      mediaStreamRef.current = stream;
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) {
        stopVadAudioCapture();
        return;
      }

      let ctx: AudioContext;
      try {
        ctx = new Ctx({ sampleRate: 16000 });
      } catch {
        ctx = new Ctx();
      }
      audioCtxRef.current = ctx;
      if (ctx.state === "suspended") {
        await ctx.resume();
      }

      // Empty languageCodes enables unbiased automatic language detection in gemini-3.5-transcribe-live,
      // while livePairCodes guides systemInstruction to stay strictly within the user's 2 languages.
      const liveLanguageCodesArr =
        cur.listenSide === "BOTH"
          ? []
          : [LANGS[cur.listenSide === "B" ? cur.langB : cur.langA].speech];
      const livePairCodes: LangCode[] =
        cur.listenSide === "BOTH"
          ? [cur.langB, cur.langA]
          : [cur.listenSide === "B" ? cur.langB : cur.langA];
      const liveLanguageCodesQuery = liveLanguageCodesArr.join(",");
      const livePairQuery = livePairCodes.join(",");
      const liveSpeed = cur.vadSpeed;

      let fellBack = false;
      let directMode = false;
      let directSetupComplete = false;
      const pendingDirectPcm: string[] = [];

      const commitLiveBuffer = () => {
        if (liveCommitTimerRef.current) {
          clearTimeout(liveCommitTimerRef.current);
          liveCommitTimerRef.current = null;
        }
        const text = (
          liveFinalBufferRef.current.trim() ||
          interimDraftRef.current?.original?.trim() ||
          ""
        ).trim();
        liveFinalBufferRef.current = "";
        const latest = stateRef.current;
        if (
          !text ||
          isCorruptedTranscript(text) ||
          isNoiseOrForeignHallucination(text, latest.langB, latest.langA)
        ) {
          clearInterimCard();
          return;
        }
        const nowTs = performance.now();
        if (
          lastCommittedLiveRef.current.text === text &&
          nowTs - lastCommittedLiveRef.current.at < 900
        ) {
          clearInterimCard();
          return;
        }
        lastCommittedLiveRef.current = { text, at: nowTs };
        setLiveListeningLabel(null);
        addUtterance(text);
      };

      manualFlushRef.current = commitLiveBuffer;

      const fallbackFromLive = (reasonIsQuota: boolean, customToast?: string) => {
        if (fellBack || activeSessionTokenRef.current !== sessionToken) return;
        fellBack = true;
        if (speakingDecayTimerRef.current) {
          clearTimeout(speakingDecayTimerRef.current);
          speakingDecayTimerRef.current = null;
        }
        stopVadAudioCapture();
        const latest = stateRef.current;
        if (!latest.micShouldRun || latest.isPaused || latest.screen !== "stream") return;

        if (reasonIsQuota) {
          const hasSR = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
          if (hasSR) {
            stateRef.current.recEngine = "browser";
            setRecEngine("browser");
            showToast(
              customToast || "Tạm chuyển sang Google Chuẩn (1 ngôn ngữ) để nhận diện mượt",
              6500
            );
            startCloudSpeechRecognizerRef.current();
            return;
          }
        }
        // Keep BOTH languages active (Song ngữ 2 chiều) via /api/transcribe!
        liveTokenDisabledRef.current = true;
        startAiVadCaptureRef.current();
      };

      const handleNormalizedLiveEvent = (msg: {
        type?: string;
        text?: string;
        quota?: boolean;
        fatal?: boolean;
      }) => {
        if (activeSessionTokenRef.current !== sessionToken) return;
        const latest = stateRef.current;
        if (msg.type === "interim" && msg.text) {
          if (isNoiseOrForeignHallucination(msg.text, latest.langB, latest.langA)) return;
          const combined = smartJoinChunk(liveFinalBufferRef.current, msg.text);
          if (
            combined &&
            !isCorruptedTranscript(combined) &&
            !isNoiseOrForeignHallucination(combined, latest.langB, latest.langA)
          ) {
            updateInterimDraft(combined);
          }
        } else if (msg.type === "final" && msg.text) {
          if (isNoiseOrForeignHallucination(msg.text, latest.langB, latest.langA)) return;
          const merged = smartJoinChunk(liveFinalBufferRef.current, msg.text);
          if (merged && !isNoiseOrForeignHallucination(merged, latest.langB, latest.langA)) {
            liveFinalBufferRef.current = merged;
            if (!isCorruptedTranscript(merged)) {
              updateInterimDraft(merged);
            }
            if (liveCommitTimerRef.current) clearTimeout(liveCommitTimerRef.current);
            const commitWaitMs = latest.vadSpeed === "natural" ? 1350 : 900;
            if (/[.!?。！？]$/.test(merged)) {
              commitLiveBuffer();
            } else {
              liveCommitTimerRef.current = setTimeout(commitLiveBuffer, commitWaitMs);
            }
          }
        } else if (msg.type === "turnComplete") {
          if (liveFinalBufferRef.current.trim() || interimDraftRef.current?.original?.trim()) {
            commitLiveBuffer();
          }
        } else if (msg.type === "error") {
          fallbackFromLive(Boolean(msg.quota || msg.fatal));
        }
      };

      const sendPcmChunkToActiveSocket = (base64Audio: string) => {
        const activeWs = liveWsRef.current;
        if (!activeWs) return;
        if (directMode) {
          if (activeWs.readyState === WebSocket.OPEN && directSetupComplete) {
            try {
              activeWs.send(
                JSON.stringify({
                  realtimeInput: {
                    audio: { data: base64Audio, mimeType: "audio/pcm;rate=16000" }
                  }
                })
              );
            } catch {
              // Ignore send failure
            }
          } else if (pendingDirectPcm.length < 40) {
            pendingDirectPcm.push(base64Audio);
          }
          return;
        }
        if (activeWs.readyState === WebSocket.OPEN) {
          try {
            activeWs.send(JSON.stringify({ audio: base64Audio }));
          } catch {
            // Ignore send failure
          }
        }
      };

      let lastVoiceMs = 0;
      const processCapturedPcm = (raw: Float32Array) => {
        const latest = stateRef.current;
        if (
          activeSessionTokenRef.current !== sessionToken ||
          !latest.micShouldRun ||
          latest.isPaused ||
          latest.screen !== "stream"
        ) {
          return;
        }

        const nowMs = performance.now();
        const ttsActive =
          isTtsPlayingRef.current ||
          ("speechSynthesis" in window &&
            (window.speechSynthesis.speaking || window.speechSynthesis.pending));
        if (ttsActive) {
          ttsMuteUntilRef.current = nowMs + 550;
          return;
        }
        if (nowMs < ttsMuteUntilRef.current) return;

        const frame16k = resampleTo16k(raw, ctx.sampleRate);

        // Remove DC offset and measure frame energy
        let sum = 0;
        for (let i = 0; i < frame16k.length; i++) sum += frame16k[i];
        const mean = sum / frame16k.length;
        let sumSq = 0;
        for (let i = 0; i < frame16k.length; i++) {
          const v = frame16k[i] - mean;
          frame16k[i] = v;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / frame16k.length);

        if (rms > 0.0085) {
          lastVoiceMs = nowMs;
          if (!isUserSpeakingRef.current) {
            isUserSpeakingRef.current = true;
            setIsUserSpeaking(true);
          }
          if (speakingDecayTimerRef.current) clearTimeout(speakingDecayTimerRef.current);
          speakingDecayTimerRef.current = setTimeout(() => {
            if (activeSessionTokenRef.current === sessionToken) {
              isUserSpeakingRef.current = false;
              setIsUserSpeaking(false);
            }
          }, 650);
        } else if (rms < 0.0018 && nowMs - lastVoiceMs > 450) {
          // Soft ambient-hiss suppression when truly quiet so server VAD detects
          // crisp end-of-speech without hallucinating on steady room hiss
          frame16k.fill(0);
        }

        const audio = encodePcm16kBase64(frame16k);
        sendPcmChunkToActiveSocket(audio);
      };

      const sourceNode = ctx.createMediaStreamSource(stream);
      const highPassNode = ctx.createBiquadFilter();
      highPassNode.type = "highpass";
      highPassNode.frequency.value = 85;
      highPassNode.Q.value = 0.707;
      const muteGainNode = ctx.createGain();
      muteGainNode.gain.value = 0;

      sourceNodeRef.current = sourceNode;
      highPassNodeRef.current = highPassNode;
      muteGainNodeRef.current = muteGainNode;

      // Prefer real-time AudioWorkletNode (zero dropped frames on mobile during React renders),
      // falling back seamlessly to ScriptProcessorNode if AudioWorklet is unavailable.
      const chunkSamples = ctx.sampleRate <= 24000 ? 1024 : 2048;
      let workletAttached = false;
      if (ctx.audioWorklet && typeof AudioWorkletNode !== "undefined") {
        try {
          const blob = new Blob([PCM_WORKLET_CODE], { type: "application/javascript" });
          const workletUrl = URL.createObjectURL(blob);
          workletUrlRef.current = workletUrl;
          await ctx.audioWorklet.addModule(workletUrl);
          if (activeSessionTokenRef.current !== sessionToken || fellBack) {
            return;
          }
          const workletNode = new AudioWorkletNode(ctx, "pcm-capture-processor", {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            channelCount: 1,
            processorOptions: { chunkSamples }
          });
          workletNode.port.onmessage = (ev: MessageEvent<Float32Array>) => {
            if (ev.data && ev.data.length) {
              processCapturedPcm(ev.data);
            }
          };
          workletNodeRef.current = workletNode;
          sourceNode.connect(highPassNode);
          highPassNode.connect(workletNode);
          workletNode.connect(muteGainNode);
          muteGainNode.connect(ctx.destination);
          workletAttached = true;
        } catch {
          workletAttached = false;
        }
      }

      if (!workletAttached) {
        const processorNode = ctx.createScriptProcessor(chunkSamples, 1, 1);
        processorNodeRef.current = processorNode;
        processorNode.onaudioprocess = (e: AudioProcessingEvent) => {
          processCapturedPcm(e.inputBuffer.getChannelData(0));
        };
        sourceNode.connect(highPassNode);
        highPassNode.connect(processorNode);
        processorNode.connect(muteGainNode);
        muteGainNode.connect(ctx.destination);
      }

      const connectDirectEphemeralLive = async () => {
        if (fellBack || activeSessionTokenRef.current !== sessionToken) return;
        directMode = true;
        directSetupComplete = false;

        try {
          const ctrl = new AbortController();
          const tokenTimeout = setTimeout(() => ctrl.abort(), 8000);
          const tokenRes = await fetch("/api/live-token", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            cache: "no-store",
            body: JSON.stringify({
              languageCodes: liveLanguageCodesArr,
              pair: livePairCodes,
              speed: liveSpeed
            }),
            signal: ctrl.signal
          });
          clearTimeout(tokenTimeout);

          if (activeSessionTokenRef.current !== sessionToken || fellBack) return;
          if (!tokenRes.ok) {
            const errJson = (await tokenRes.json().catch(() => ({}))) as {
              error?: string;
              quota?: boolean;
              fatal?: boolean;
              missingKey?: boolean;
            };
            if (errJson.missingKey) {
              fallbackFromLive(
                true,
                "Chưa có GEMINI_API_KEY trên Vercel — tạm nghe 1 ngôn ngữ. Thêm GEMINI_API_KEY rồi Redeploy để bật Song ngữ 2 chiều."
              );
              return;
            }
            // For invalid key only, fall back to browser SR; for v1alpha/model errors, stay in 2-language Song ngữ AI via /api/transcribe!
            fallbackFromLive(Boolean(errJson.fatal), errJson.error);
            return;
          }

          const tokenData = (await tokenRes.json()) as {
            token?: string;
            model?: string;
            languageCodes?: string[];
            systemInstruction?: string;
            realtimeInputConfig?: Record<string, unknown>;
          };
          if (!tokenData.token) {
            fallbackFromLive(false);
            return;
          }

          const directUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(tokenData.token)}`;
          const ws = new WebSocket(directUrl);
          liveWsRef.current = ws;

          let wsOpened = false;
          const connectWatchdog = setTimeout(() => {
            if (!wsOpened && !fellBack && activeSessionTokenRef.current === sessionToken) {
              fallbackFromLive(false);
            }
          }, 7000);

          ws.onopen = () => {
            wsOpened = true;
            clearTimeout(connectWatchdog);
            if (activeSessionTokenRef.current !== sessionToken || fellBack) {
              ws.close();
              return;
            }
            const setupPayload: Record<string, unknown> = {
              model: tokenData.model || "models/gemini-3.5-transcribe-live",
              generationConfig: {
                responseModalities: ["TEXT"]
              },
              inputAudioTranscription: {
                languageCodes: Array.isArray(tokenData.languageCodes)
                  ? tokenData.languageCodes
                  : liveLanguageCodesArr
              }
            };
            if (tokenData.systemInstruction) {
              setupPayload.systemInstruction = {
                parts: [{ text: tokenData.systemInstruction }]
              };
            }
            if (tokenData.realtimeInputConfig) {
              setupPayload.realtimeInputConfig = tokenData.realtimeInputConfig;
            }
            ws.send(JSON.stringify({ setup: setupPayload }));
          };

          ws.onmessage = async (event) => {
            if (activeSessionTokenRef.current !== sessionToken) return;
            try {
              const rawText =
                event.data instanceof Blob
                  ? await event.data.text()
                  : event.data instanceof ArrayBuffer
                    ? new TextDecoder().decode(event.data)
                    : String(event.data || "{}");

              const parsed = JSON.parse(rawText) as {
                setupComplete?: unknown;
                serverContent?: {
                  interimInputTranscription?: { text?: string };
                  inputTranscription?: { text?: string };
                  turnComplete?: boolean;
                  generationComplete?: boolean;
                };
              };

              if (parsed.setupComplete !== undefined && !directSetupComplete) {
                directSetupComplete = true;
                while (pendingDirectPcm.length > 0 && ws.readyState === WebSocket.OPEN) {
                  const chunk = pendingDirectPcm.shift();
                  if (chunk) {
                    ws.send(
                      JSON.stringify({
                        realtimeInput: {
                          audio: { data: chunk, mimeType: "audio/pcm;rate=16000" }
                        }
                      })
                    );
                  }
                }
              }

              const content = parsed.serverContent;
              if (!content) return;

              const interimRaw = content.interimInputTranscription?.text;
              if (typeof interimRaw === "string" && interimRaw.length > 0) {
                if (!/^\[?(silence|noise|music|inaudible)\]?$/i.test(interimRaw.trim())) {
                  handleNormalizedLiveEvent({ type: "interim", text: interimRaw });
                }
              }

              const finalRaw = content.inputTranscription?.text;
              if (typeof finalRaw === "string" && finalRaw.length > 0) {
                if (!/^\[?(silence|noise|music|inaudible)\]?$/i.test(finalRaw.trim())) {
                  handleNormalizedLiveEvent({ type: "final", text: finalRaw });
                }
              }

              if (content.turnComplete || content.generationComplete) {
                handleNormalizedLiveEvent({ type: "turnComplete" });
              }
            } catch {
              // Ignore malformed frames
            }
          };

          ws.onerror = () => {
            clearTimeout(connectWatchdog);
            fallbackFromLive(false);
          };

          ws.onclose = () => {
            clearTimeout(connectWatchdog);
            if (liveFinalBufferRef.current.trim()) {
              commitLiveBuffer();
            }
            if (!fellBack && activeSessionTokenRef.current === sessionToken) {
              const latest = stateRef.current;
              if (latest.micShouldRun && !latest.isPaused && latest.screen === "stream") {
                fallbackFromLive(false);
              }
            }
          };
        } catch {
          fallbackFromLive(false);
        }
      };

      const connectProxyLive = () => {
        directMode = false;
        const wsProto = window.location.protocol === "https:" ? "wss:" : "ws:";
        const qs = new URLSearchParams();
        if (liveLanguageCodesQuery) qs.set("langs", liveLanguageCodesQuery);
        if (livePairQuery) qs.set("pair", livePairQuery);
        qs.set("speed", liveSpeed);
        const ws = new WebSocket(
          `${wsProto}//${window.location.host}/api/live-transcribe?${qs.toString()}`
        );
        liveWsRef.current = ws;

        let wsOpened = false;
        let triedDirectUpgrade = false;

        const switchToDirectOrFallback = (quotaOrFatal: boolean) => {
          if (quotaOrFatal) {
            fallbackFromLive(true);
            return;
          }
          if (!wsOpened && !triedDirectUpgrade) {
            triedDirectUpgrade = true;
            liveTransportRef.current = "ephemeral-token";
            try {
              ws.onopen = null;
              ws.onmessage = null;
              ws.onerror = null;
              ws.onclose = null;
              ws.close();
            } catch {
              // Ignore
            }
            liveWsRef.current = null;
            connectDirectEphemeralLive();
            return;
          }
          fallbackFromLive(false);
        };

        const connectWatchdog = setTimeout(() => {
          if (!wsOpened && !fellBack && activeSessionTokenRef.current === sessionToken) {
            switchToDirectOrFallback(false);
          }
        }, 4500);

        ws.onopen = () => {
          wsOpened = true;
          clearTimeout(connectWatchdog);
        };

        ws.onmessage = (event) => {
          if (activeSessionTokenRef.current !== sessionToken) return;
          try {
            const msg = JSON.parse(String(event.data || "{}")) as {
              type?: string;
              text?: string;
              quota?: boolean;
              fatal?: boolean;
            };
            if (msg.type === "error") {
              clearTimeout(connectWatchdog);
              switchToDirectOrFallback(Boolean(msg.quota || msg.fatal));
              return;
            }
            handleNormalizedLiveEvent(msg);
          } catch {
            // Ignore malformed WS frames
          }
        };

        ws.onerror = () => {
          clearTimeout(connectWatchdog);
          switchToDirectOrFallback(false);
        };

        ws.onclose = () => {
          clearTimeout(connectWatchdog);
          if (liveFinalBufferRef.current.trim()) {
            commitLiveBuffer();
          }
          if (!fellBack && !triedDirectUpgrade && activeSessionTokenRef.current === sessionToken) {
            const latest = stateRef.current;
            if (latest.micShouldRun && !latest.isPaused && latest.screen === "stream") {
              switchToDirectOrFallback(false);
            }
          }
        };
      };

      // Probe /api/health if transport hasn't been discovered yet (instant on Vercel -> ephemeral-token)
      let transport = liveTransportRef.current;
      if (!transport) {
        try {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 2500);
          const hRes = await fetch("/api/health", { cache: "no-store", signal: ctrl.signal });
          clearTimeout(t);
          if (hRes.ok) {
            const hData = (await hRes.json()) as { liveTransport?: string };
            if (hData.liveTransport === "ephemeral-token" || hData.liveTransport === "ws-proxy") {
              transport = hData.liveTransport;
              liveTransportRef.current = transport;
            }
          }
        } catch {
          // Default to ws-proxy with automatic ephemeral-token fallback
        }
      }

      if (activeSessionTokenRef.current !== sessionToken || fellBack) return;
      if (transport === "ephemeral-token") {
        await connectDirectEphemeralLive();
      } else {
        connectProxyLive();
      }
    } catch (err) {
      stopVadAudioCapture();
      const errName = err instanceof Error ? err.name : "";
      if (errName === "NotAllowedError" || errName === "PermissionDeniedError") {
        stateRef.current.micShouldRun = false;
        setMicShouldRun(false);
        setShowKeyboard(true);
        setTimeout(() => quickInputRef.current?.focus(), 40);
        showToast("Chưa cấp quyền micro — bạn có thể gõ trực tiếp bên dưới");
      } else {
        const hasSR = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
        if (hasSR) {
          startCloudSpeechRecognizerRef.current();
        } else {
          stateRef.current.micShouldRun = false;
          setMicShouldRun(false);
          setShowKeyboard(true);
          showToast("Không mở được micro — bạn có thể gõ trực tiếp bên dưới");
        }
      }
    }
  }, [addUtterance, clearInterimCard, showToast, stopVadAudioCapture, updateInterimDraft]);

  // Native Browser SpeechRecognition (Google Chuẩn — single-language streaming, zero mic conflict)
  const startCloudSpeechRecognizer = useCallback((): boolean => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return false;

    const sessionToken = activeSessionTokenRef.current;

    const launchRecognizer = () => {
      const cur = stateRef.current;
      if (
        activeSessionTokenRef.current !== sessionToken ||
        !cur.micShouldRun ||
        cur.isPaused ||
        cur.screen !== "stream"
      ) {
        return;
      }

      try {
        const rec = new SR();
        const activeSide = cur.listenSide === "BOTH" ? cur.cloudActiveSide : cur.listenSide;
        const listenLang = activeSide === "B" ? cur.langB : cur.langA;

        rec.lang = LANGS[listenLang]?.speech || "vi-VN";
        rec.interimResults = true;
        rec.continuous = true;
        rec.maxAlternatives = 3;
        recognitionRef.current = rec;

        rec.onresult = (event) => {
          if (activeSessionTokenRef.current !== sessionToken) return;
          let interim = "";
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const resItem = event.results[i];
            if (resItem.isFinal) {
              const picked = pickBestSpeechAlternative(resItem, listenLang);
              if (picked.transcript) {
                const latest = stateRef.current;
                const pairHasEn = fam(latest.langA) === "en" || fam(latest.langB) === "en";
                const looksEnglishInViMode =
                  listenLang === "vi" &&
                  pairHasEn &&
                  !VI_DIACRITIC_RE.test(picked.transcript) &&
                  !VI_WORDS_RE.test(picked.transcript);
                const effectiveFam = looksEnglishInViMode ? "en" : LANGS[listenLang].whisper;

                addUtterance(picked.transcript, null, {
                  audioLangHint: effectiveFam
                });
              }
              setLiveListeningLabel(null);
            } else {
              interim += resItem[0].transcript;
            }
          }
          if (interim.trim()) {
            updateInterimDraft(interim.trim(), LANGS[listenLang].whisper);
          }
        };

        rec.onerror = (e) => {
          if (activeSessionTokenRef.current !== sessionToken) return;
          if (e.error === "not-allowed" || e.error === "service-not-allowed") {
            stateRef.current.micShouldRun = false;
            setMicShouldRun(false);
            setShowKeyboard(true);
            showToast("Micro chưa được cấp quyền — bạn có thể gõ trực tiếp bên dưới");
            return;
          }
          if (e.error === "audio-capture") {
            stateRef.current.micShouldRun = false;
            setMicShouldRun(false);
            setShowKeyboard(true);
            showToast("Không truy cập được micro — bạn có thể gõ trực tiếp bên dưới");
          }
        };

        rec.onend = () => {
          if (recognitionRef.current === rec) {
            recognitionRef.current = null;
          }
          const latest = stateRef.current;
          if (
            activeSessionTokenRef.current === sessionToken &&
            latest.micShouldRun &&
            !latest.isPaused &&
            latest.screen === "stream"
          ) {
            if (srRestartTimerRef.current) clearTimeout(srRestartTimerRef.current);
            srRestartTimerRef.current = setTimeout(launchRecognizer, 40);
          }
        };

        rec.start();
      } catch {
        recognitionRef.current = null;
      }
    };

    launchRecognizer();
    return true;
  }, [addUtterance, showToast, updateInterimDraft]);

  startCloudSpeechRecognizerRef.current = startCloudSpeechRecognizer;

  const startMicrophone = useCallback(
    (overrides?: {
      recEngine?: "hybrid" | "browser";
      listenSide?: "BOTH" | "A" | "B";
      langA?: LangCode;
      langB?: LangCode;
    }) => {
      stopMicrophoneInstance();
      const nextEngine = overrides?.recEngine ?? stateRef.current.recEngine;
      const nextSide = overrides?.listenSide ?? stateRef.current.listenSide;
      const nextLangA = overrides?.langA ?? stateRef.current.langA;
      const nextLangB = overrides?.langB ?? stateRef.current.langB;
      const preferredCloud = computePreferredCloudSide(nextSide, nextLangA, nextLangB);

      stateRef.current.micShouldRun = true;
      stateRef.current.isPaused = false;
      stateRef.current.recEngine = nextEngine;
      stateRef.current.listenSide = nextSide;
      stateRef.current.langA = nextLangA;
      stateRef.current.langB = nextLangB;
      stateRef.current.cloudActiveSide = preferredCloud;

      setMicShouldRun(true);
      setIsPaused(false);
      setCloudActiveSide(preferredCloud);

      const hasSR = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

      // Single-language lock OR "Google Chuẩn" mode: pure browser SpeechRecognition (zero mic conflict!)
      if (nextEngine === "browser" || nextSide !== "BOTH") {
        if (hasSR) {
          startCloudSpeechRecognizer();
          return;
        }
        startAiVadCapture();
        return;
      }

      // Default "Song ngữ AI" mode: real-time persistent Live WebSocket (/api/live-transcribe or ephemeral token),
      // or direct 2-language VAD (/api/transcribe) if ephemeral live token isn't enabled on this key
      if (liveTokenDisabledRef.current && liveTransportRef.current === "ephemeral-token") {
        startAiVadCapture();
        return;
      }
      startAiLiveStream();
    },
    [startAiLiveStream, startAiVadCapture, startCloudSpeechRecognizer, stopMicrophoneInstance]
  );

  // Warm up translation endpoints on load & cleanup on unmount
  useEffect(() => {
    const warmupTimer = setTimeout(() => {
      if (navigator.onLine !== false) {
        fetchGtx("ok", "en", "vi").catch(() => {});
        fetchClients5("ok", "en", "vi").catch(() => {});
      }
    }, 1200);

    return () => {
      clearTimeout(warmupTimer);
      stopActiveTts();
      stopMicrophoneInstance();
    };
  }, [stopActiveTts, stopMicrophoneInstance]);

  // ========================================================================
  // USER ACTIONS
  // ========================================================================
  const enterLiveSession = (withMic: boolean) => {
    stateRef.current.screen = "stream";
    setScreen("stream");
    ensureSessionStarted();
    setIsPaused(false);
    if (withMic) {
      setShowKeyboard(false);
      startMicrophone();
    } else {
      stateRef.current.micShouldRun = false;
      setMicShouldRun(false);
      setShowKeyboard(true);
      setTimeout(() => quickInputRef.current?.focus(), 60);
    }
  };

  const stopLiveSession = () => {
    stateRef.current.micShouldRun = false;
    stateRef.current.isPaused = false;
    stateRef.current.screen = "home";
    setMicShouldRun(false);
    setIsPaused(false);
    stopActiveTts();
    stopMicrophoneInstance();
    setScreen("home");
  };

  const handleSelectLangA = (nextA: LangCode) => {
    let nextB = langB;
    if (fam(nextA) === fam(langB)) {
      nextB = langA;
    }
    setLangA(nextA);
    setLangB(nextB);
    setCloudActiveSide(computePreferredCloudSide(listenSide, nextA, nextB));
    safeSetStorage("hc_lang_a", nextA);
    safeSetStorage("hc_lang_b", nextB);
  };

  const handleSelectLangB = (nextB: LangCode) => {
    let nextA = langA;
    if (fam(nextB) === fam(langA)) {
      nextA = langB;
    }
    setLangA(nextA);
    setLangB(nextB);
    setCloudActiveSide(computePreferredCloudSide(listenSide, nextA, nextB));
    safeSetStorage("hc_lang_a", nextA);
    safeSetStorage("hc_lang_b", nextB);
  };

  const swapLanguages = () => {
    const nextA = langB;
    const nextB = langA;
    let nextSide = listenSide;
    if (listenSide === "A") nextSide = "B";
    else if (listenSide === "B") nextSide = "A";

    setLangA(nextA);
    setLangB(nextB);
    setListenSide(nextSide);
    setCloudActiveSide(computePreferredCloudSide(nextSide, nextA, nextB));
    safeSetStorage("hc_lang_a", nextA);
    safeSetStorage("hc_lang_b", nextB);

    if (micShouldRun && !isPaused) {
      startMicrophone({ langA: nextA, langB: nextB, listenSide: nextSide });
    }
  };

  const handleTapCodeLeft = () => {
    const nextSide: "BOTH" | "B" =
      recEngine === "browser" ? "B" : listenSide === "B" ? "BOTH" : "B";
    setListenSide(nextSide);
    setCloudActiveSide("B");
    if (micShouldRun && !isPaused) {
      startMicrophone({ listenSide: nextSide });
    }
    showToast(
      nextSide === "BOTH" && recEngine === "hybrid"
        ? `Nghe song ngữ ${LANGS[langB].code} ⇄ ${LANGS[langA].code}`
        : `Đang nghe chuẩn ${LANGS[langB].shortName}${recEngine === "hybrid" ? " (nhấn lại để mở song ngữ)" : ""}`
    );
  };

  const handleTapCodeRight = () => {
    const nextSide: "BOTH" | "A" =
      recEngine === "browser" ? "A" : listenSide === "A" ? "BOTH" : "A";
    setListenSide(nextSide);
    setCloudActiveSide("A");
    if (micShouldRun && !isPaused) {
      startMicrophone({ listenSide: nextSide });
    }
    showToast(
      nextSide === "BOTH" && recEngine === "hybrid"
        ? `Nghe song ngữ ${LANGS[langB].code} ⇄ ${LANGS[langA].code}`
        : `Đang nghe chuẩn ${LANGS[langA].shortName}${recEngine === "hybrid" ? " (nhấn lại để mở song ngữ)" : ""}`
    );
  };

  const handleTogglePinyin = () => {
    const next = !showPinyin;
    setShowPinyin(next);
    safeSetStorage("hc_pinyin", String(next));
    if (next) {
      // Immediately backfill local Pinyin/Korean romanization for any existing rows
      setUtterances((list) =>
        list.map((u) => ({
          ...u,
          srcPinyin:
            u.srcPinyin ||
            (LANGS[u.srcLang]?.hasRoman ? generateLocalRomanization(u.original, u.srcLang) : ""),
          pinyin:
            u.pinyin ||
            (LANGS[u.tgtLang]?.hasRoman ? generateLocalRomanization(u.translated, u.tgtLang) : "")
        }))
      );
    }
    showToast(next ? "Đã bật phiên âm Pinyin / Romaji / Hàn" : "Đã ẩn phiên âm");
  };

  const loadSampleConversation = async (
    sampleLangA: LangCode,
    sampleLangB: LangCode,
    turns: Array<{ text: string; time: string }>
  ) => {
    stopMicrophoneInstance();
    stateRef.current.langA = sampleLangA;
    stateRef.current.langB = sampleLangB;
    stateRef.current.listenSide = "BOTH";
    stateRef.current.screen = "stream";
    stateRef.current.micShouldRun = false;
    stateRef.current.isPaused = false;

    setLangA(sampleLangA);
    setLangB(sampleLangB);
    setListenSide("BOTH");
    setCloudActiveSide(computePreferredCloudSide("BOTH", sampleLangA, sampleLangB));
    safeSetStorage("hc_lang_a", sampleLangA);
    safeSetStorage("hc_lang_b", sampleLangB);

    utteranceStoreRef.current.clear();
    setUtterances([]);
    sessionStartedAtRef.current = Date.now();
    setScreen("stream");
    setMicShouldRun(false);
    setIsPaused(false);
    setShowKeyboard(true);

    for (const turn of turns) {
      await addUtterance(turn.text, turn.time, {
        overrideLangA: sampleLangA,
        overrideLangB: sampleLangB
      });
    }
  };

  const handleQuickInputChange = (val: string) => {
    setQuickInputValue(val);
    if (quickPrewarmTimerRef.current) clearTimeout(quickPrewarmTimerRef.current);
    const trimmed = val.trim();
    if (trimmed.length < 3) return;
    quickPrewarmTimerRef.current = setTimeout(() => {
      if (quickPrewarmAbortRef.current) quickPrewarmAbortRef.current.abort();
      quickPrewarmAbortRef.current = new AbortController();
      const dir = detectDirection(trimmed, stateRef.current.langB, stateRef.current.langA);
      translatePair(trimmed, dir.src, dir.tgt, {
        signal: quickPrewarmAbortRef.current.signal,
        showPinyin: stateRef.current.showPinyin
      }).catch(() => {});
    }, 150);
  };

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (quickPrewarmTimerRef.current) clearTimeout(quickPrewarmTimerRef.current);
    if (quickPrewarmAbortRef.current) {
      quickPrewarmAbortRef.current.abort();
      quickPrewarmAbortRef.current = null;
    }
    const val = quickInputValue.trim();
    if (!val) return;
    setQuickInputValue("");
    addUtterance(val);
  };

  const handleToggleAutoSpeak = () => {
    const next = !autoSpeak;
    setAutoSpeak(next);
    showToast(next ? "Tự động đọc bản dịch: Bật" : "Tự động đọc bản dịch: Tắt");
  };

  const handleTogglePause = () => {
    const nextPaused = !isPaused;
    setIsPaused(nextPaused);
    stateRef.current.isPaused = nextPaused;
    if (nextPaused) {
      stopMicrophoneInstance();
    } else if (micShouldRun) {
      startMicrophone();
    }
  };

  const handleToggleKeyboard = () => {
    const next = !showKeyboard;
    setShowKeyboard(next);
    if (next) {
      setTimeout(() => quickInputRef.current?.focus(), 40);
    }
  };

  const handlePickQuickPair = (aRaw: LangCode, bRaw: LangCode) => {
    const a: LangCode = aRaw.startsWith("zh") ? zhScript : aRaw;
    const b: LangCode = bRaw.startsWith("zh") ? zhScript : bRaw;
    setLangB(a);
    setLangA(b);
    setCloudActiveSide(computePreferredCloudSide(listenSide, b, a));
    safeSetStorage("hc_lang_a", b);
    safeSetStorage("hc_lang_b", a);
    setMenuOpen(false);
    if (micShouldRun && !isPaused) {
      startMicrophone({ langA: b, langB: a });
    }
    showToast(`Đã chọn ${LANGS[a].code} ⇄ ${LANGS[b].code}`);
  };

  const handleCopyAll = () => {
    setMenuOpen(false);
    if (!utterances.length) {
      showToast("Chưa có hội thoại nào để sao chép");
      return;
    }
    const full = utterances
      .map((u) => `[Người nói ${u.speaker} • ${u.time}]\n${u.original}\n${u.translated}`)
      .join("\n\n");
    copyText(full);
  };

  const handleClearAll = () => {
    setMenuOpen(false);
    if (liveCommitTimerRef.current) {
      clearTimeout(liveCommitTimerRef.current);
      liveCommitTimerRef.current = null;
    }
    if (quickPrewarmTimerRef.current) {
      clearTimeout(quickPrewarmTimerRef.current);
      quickPrewarmTimerRef.current = null;
    }
    if (quickPrewarmAbortRef.current) {
      quickPrewarmAbortRef.current.abort();
      quickPrewarmAbortRef.current = null;
    }
    liveFinalBufferRef.current = "";
    lastCommittedLiveRef.current = { text: "", at: 0 };
    utteranceTxSeqRef.current.clear();
    clearInterimCard();
    utteranceStoreRef.current.clear();
    setUtterances([]);
    sessionStartedAtRef.current = 0;
    showToast("Đã xóa lịch sử trò chuyện");
  };

  const handleSetChineseScript = (scriptCode: "zh-Hans" | "zh-Hant") => {
    setZhScript(scriptCode);
    safeSetStorage("hc_zh_script", scriptCode);
    let nextA = langA;
    let nextB = langB;
    if (langA.startsWith("zh")) nextA = scriptCode;
    if (langB.startsWith("zh")) nextB = scriptCode;
    setLangA(nextA);
    setLangB(nextB);
    safeSetStorage("hc_lang_a", nextA);
    safeSetStorage("hc_lang_b", nextB);
  };

  const openLessonsScreen = () => {
    stopActiveTts();
    stopMicrophoneInstance();
    stateRef.current.micShouldRun = false;
    stateRef.current.isPaused = false;
    stateRef.current.screen = "lessons";
    setMicShouldRun(false);
    setIsPaused(false);
    setMenuOpen(false);
    setSettingsOpen(false);
    setScreen("lessons");
  };

  const openTranslatorFromLessons = () => {
    const nextA: LangCode = zhScript;
    const nextB: LangCode = "vi";
    stateRef.current.langA = nextA;
    stateRef.current.langB = nextB;
    stateRef.current.screen = "home";
    setLangA(nextA);
    setLangB(nextB);
    setCloudActiveSide(computePreferredCloudSide("BOTH", nextA, nextB));
    safeSetStorage("hc_lang_a", nextA);
    safeSetStorage("hc_lang_b", nextB);
    setScreen("home");
    showToast("Đã chuyển sang Dịch Việt ⇄ Trung");
  };

  const isStream = screen === "stream";
  const isHome = screen === "home";
  const isLessons = screen === "lessons";
  const isDual = listenSide === "BOTH" && recEngine === "hybrid";
  const activeSingleSide = listenSide === "BOTH" ? cloudActiveSide : listenSide;
  const lastUtterance = utterances.length > 0 ? utterances[utterances.length - 1] : null;
  const activeSrcLang: LangCode =
    interimDraft?.srcLang ?? lastUtterance?.srcLang ?? (activeSingleSide === "B" ? langB : langA);
  const activeTgtLang: LangCode =
    interimDraft?.tgtLang ?? lastUtterance?.tgtLang ?? (activeSingleSide === "B" ? langA : langB);

  const waveBarsClass = [
    "wave-bars",
    isPaused || !micShouldRun ? "is-paused" : "",
    !isPaused && (isUserSpeaking || Boolean(interimDraft)) ? "is-speaking" : ""
  ]
    .filter(Boolean)
    .join(" ");

  const allInputText = [
    ...utterances.map((u) => u.original),
    ...(interimDraft?.original ? [interimDraft.original] : [])
  ]
    .filter(Boolean)
    .join("\n");

  const allTranslatedText = [
    ...utterances.map((u) => u.translated),
    ...(interimDraft?.translated && interimDraft.translated !== "Đang dịch trực tiếp..."
      ? [interimDraft.translated]
      : [])
  ]
    .filter(Boolean)
    .join("\n");

  const latestSpeakable =
    interimDraft?.translated && interimDraft.translated !== "Đang dịch trực tiếp..."
      ? { text: interimDraft.translated, lang: interimDraft.tgtLang }
      : lastUtterance
        ? { text: lastUtterance.translated, lang: lastUtterance.tgtLang }
        : null;

  const computedListeningText = (() => {
    if (liveListeningLabel) return liveListeningLabel;
    if (isPaused) return "Đã tạm dừng lắng nghe";
    if (!micShouldRun) {
      return `Nhập ${LANGS[langB].shortName} hoặc ${LANGS[langA].shortName} ở bên dưới...`;
    }
    if (isDual) {
      return `Đang nghe song ngữ ${LANGS[langB].shortName} ⇄ ${LANGS[langA].shortName} — hãy bắt đầu nói...`;
    }
    const activeListenLang = activeSingleSide === "B" ? langB : langA;
    return `Đang nghe ${LANGS[activeListenLang].shortName} — hãy bắt đầu nói...`;
  })();

  return (
    <div className="viewport-wrap">
      <div id="app-frame" className={`app-frame${largeFont ? " font-large" : ""}${isHome ? " is-home" : ""}${isLessons ? " is-wide is-lessons" : ""}`}>
        {/* TOP HEADER BAR */}
        <header className="top-nav">
          <div className="nav-left">
            <button
              id="btn-menu"
              className="circle-pill-btn"
              type="button"
              aria-label="Mở menu tùy chọn"
              title="Menu & Cặp ngôn ngữ nhanh"
              onClick={() => setMenuOpen(true)}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.3"
                strokeLinecap="round"
              >
                <line x1="4" y1="7" x2="20" y2="7" />
                <line x1="4" y1="12" x2="16" y2="12" />
                <line x1="4" y1="17" x2="12" y2="17" />
              </svg>
            </button>
            {isHome && (
              <h1 id="home-title" className="home-title">
                Hai chiều
              </h1>
            )}
          </div>

          {isLessons && (
            <div className="mode-switch-pill" role="tablist" aria-label="Chuyển màn hình">
              <button
                type="button"
                role="tab"
                aria-selected={false}
                className="mode-switch-btn"
                onClick={() => {
                  stateRef.current.screen = "home";
                  setScreen("home");
                }}
              >
                Dịch
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={true}
                className="mode-switch-btn is-active"
              >
                Bài giảng
              </button>
            </div>
          )}

          {isStream && (
            <div
              id="compact-pair-pill"
              className={`compact-pair-pill${isDual ? " is-dual-listening" : ""}`}
            >
              <button
                id="btn-code-left"
                className={`pair-code-btn${isDual || activeSingleSide === "B" ? " is-listening-lang" : ""}`}
                type="button"
                title="Đang nghe song song 2 ngôn ngữ — nhấn để chỉ định hoặc mở lại nghe kép"
                onClick={handleTapCodeLeft}
              >
                {LANGS[langB].code}
              </button>
              <button
                id="btn-compact-swap"
                className="compact-swap-btn"
                type="button"
                title="Đổi chiều cặp ngôn ngữ"
                aria-label="Đổi chiều ngôn ngữ"
                onClick={swapLanguages}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M7 10h14l-4-4" />
                  <path d="M17 14H3l4 4" />
                </svg>
              </button>
              <button
                id="btn-code-right"
                className={`pair-code-btn${isDual || activeSingleSide === "A" ? " is-listening-lang" : ""}`}
                type="button"
                title="Đang nghe song song 2 ngôn ngữ — nhấn để chỉ định hoặc mở lại nghe kép"
                onClick={handleTapCodeRight}
              >
                {LANGS[langA].code}
              </button>
            </div>
          )}

          <div className="right-action-pill">
            {isHome && (
              <button
                id="btn-open-lessons-nav"
                className="pill-icon-btn lessons-nav-icon-btn"
                type="button"
                title="Bài giảng tiếng Trung (HSK 1–6)"
                aria-label="Mở bài giảng tiếng Trung"
                onClick={openLessonsScreen}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
                </svg>
              </button>
            )}
            {isHome && <PWAInstallButton variant="icon" onNotify={showToast} />}
            {isStream && (
              <button
                id="btn-clear-history"
                className="pill-icon-btn"
                type="button"
                title="Xóa lịch sử trò chuyện"
                aria-label="Xóa lịch sử trò chuyện"
                onClick={handleClearAll}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                  <path d="M10 11v6" />
                  <path d="M14 11v6" />
                  <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                </svg>
              </button>
            )}
            {!isLessons && (
              <button
                id="btn-pinyin-sparkle"
                className={`pill-icon-btn sparkle-btn${!showPinyin ? " is-off" : ""}`}
                type="button"
                title="Bật / Tắt phiên âm (Pinyin · Romaji · Hàn)"
                aria-label="Bật tắt phiên âm"
                onClick={handleTogglePinyin}
              >
                <svg
                  width="19"
                  height="19"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M11 3 9.2 8.2 4 10l5.2 1.8L11 17l1.8-5.2L18 10l-5.2-1.8L11 3Z" />
                  <path d="M18.5 16v4" />
                  <path d="M16.5 18h4" />
                </svg>
              </button>
            )}
            <button
              id="btn-settings"
              className="pill-icon-btn"
              type="button"
              title="Cài đặt hiển thị & giọng đọc"
              aria-label="Cài đặt"
              onClick={() => setSettingsOpen(true)}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <line x1="4" y1="6" x2="20" y2="6" />
                <line x1="8" y1="4" x2="8" y2="8" />
                <line x1="4" y1="12" x2="20" y2="12" />
                <line x1="16" y1="10" x2="16" y2="14" />
                <line x1="4" y1="18" x2="20" y2="18" />
                <line x1="10" y1="16" x2="10" y2="20" />
              </svg>
            </button>
          </div>
        </header>

        {/* FULL LANGUAGE SELECTOR ROW */}
        {isHome && (
          <section
            id="lang-selector-row"
            className="lang-selector-row"
            aria-label="Chọn hai ngôn ngữ dịch trực tiếp"
          >
            <div className="lang-pill-box">
              <select
                id="select-lang-a"
                className="lang-pill-select"
                aria-label="Ngôn ngữ thứ nhất"
                value={langA}
                onChange={(e) => handleSelectLangA(e.target.value as LangCode)}
              >
                <option value="zh-Hans">Trung (Giản thể)</option>
                <option value="zh-Hant">Trung (Phồn thể)</option>
                <option value="ja">Tiếng Nhật</option>
                <option value="ko">Tiếng Hàn</option>
                <option value="vi">Tiếng Việt</option>
                <option value="en">Tiếng Anh</option>
              </select>
            </div>

            <button
              id="btn-home-swap"
              className="swap-mid-btn"
              type="button"
              title="Đổi chiều hai ngôn ngữ"
              aria-label="Đổi chiều hai ngôn ngữ"
              onClick={swapLanguages}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M7 10h14l-4-4" />
                <path d="M17 14H3l4 4" />
              </svg>
            </button>

            <div className="lang-pill-box">
              <select
                id="select-lang-b"
                className="lang-pill-select"
                aria-label="Ngôn ngữ thứ hai"
                value={langB}
                onChange={(e) => handleSelectLangB(e.target.value as LangCode)}
              >
                <option value="vi">Tiếng Việt</option>
                <option value="en">Tiếng Anh</option>
                <option value="zh-Hans">Trung (Giản thể)</option>
                <option value="zh-Hant">Trung (Phồn thể)</option>
                <option value="ja">Tiếng Nhật</option>
                <option value="ko">Tiếng Hàn</option>
              </select>
            </div>
          </section>
        )}

        {/* SCREEN 1: HOME READY STAGE */}
        {isHome && (
          <main id="screen-home" className="home-stage">
            <div className="mascot-wrap" aria-hidden="true">
              <svg
                width="184"
                height="164"
                viewBox="0 0 220 196"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M52 108C40 132 56 154 88 156"
                  stroke="#F5DFAD"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <path
                  d="M83 151L90 156L82 160"
                  stroke="#F5DFAD"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M168 96C180 68 164 42 124 40"
                  stroke="#F5DFAD"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <path
                  d="M129 35L122 40L129 45"
                  stroke="#F5DFAD"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                <ellipse cx="64" cy="48" rx="22" ry="18" fill="#F99639" />
                <path d="M68 64L74 71L77 62" fill="#F99639" />
                <text
                  x="64"
                  y="54"
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize="18"
                  fontWeight="700"
                  fontFamily="sans-serif"
                >
                  文
                </text>

                <path
                  d="M77 74C75 61 86 58 95 66L110 56L125 66C134 58 145 61 143 74C152 86 153 108 143 124C135 136 125 140 110 140C95 140 85 136 77 124C67 108 68 86 77 74Z"
                  fill="url(#mascotGrad)"
                />
                <rect x="93" y="136" width="11" height="16" rx="5.5" fill="#F15B32" />
                <ellipse cx="97" cy="151" rx="7.5" ry="4.5" fill="#F15B32" />
                <rect x="116" y="136" width="11" height="16" rx="5.5" fill="#F15B32" />
                <ellipse cx="122" cy="151" rx="7.5" ry="4.5" fill="#F15B32" />

                <rect
                  x="76"
                  y="83"
                  width="68"
                  height="31"
                  rx="15.5"
                  fill="#FFE6D4"
                  fillOpacity="0.65"
                  stroke="#FFD6BA"
                  strokeWidth="2"
                />
                <path
                  d="M93 99C94.5 93 101.5 93 103 99"
                  stroke="#3B231A"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
                <path
                  d="M117 99C118.5 93 125.5 93 127 99"
                  stroke="#3B231A"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
                <path d="M105 107C107 111 113 111 115 107" fill="#7A2E1D" />

                <ellipse
                  cx="70"
                  cy="102"
                  rx="9"
                  ry="13"
                  fill="#FFF3E0"
                  stroke="#F59B42"
                  strokeWidth="2.5"
                />
                <circle cx="68" cy="102" r="4" fill="#F58233" />
                <ellipse
                  cx="150"
                  cy="102"
                  rx="8"
                  ry="12"
                  fill="#FFF3E0"
                  stroke="#F59B42"
                  strokeWidth="2.5"
                />

                <g transform="rotate(11 124 126)">
                  <rect x="111" y="110" width="24" height="33" rx="5" fill="#32353E" />
                  <path d="M117 126H129" stroke="#7E8596" strokeWidth="2" strokeLinecap="round" />
                  <path d="M120 123V129" stroke="#7E8596" strokeWidth="2" strokeLinecap="round" />
                  <path d="M124 121V131" stroke="#7E8596" strokeWidth="2" strokeLinecap="round" />
                </g>
                <ellipse cx="106" cy="127" rx="8" ry="5.5" fill="#F05A30" />
                <ellipse cx="136" cy="125" rx="7" ry="5.5" fill="#F05A30" />

                <line
                  x1="145"
                  y1="56"
                  x2="148"
                  y2="48"
                  stroke="#F26739"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
                <line
                  x1="152"
                  y1="63"
                  x2="159"
                  y2="58"
                  stroke="#F26739"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />

                <ellipse cx="166" cy="108" rx="18" ry="15" fill="#F57931" />
                <path d="M153 117L147 122L156 121" fill="#F57931" />
                <text
                  x="166"
                  y="113"
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize="14"
                  fontWeight="700"
                  fontFamily="sans-serif"
                >
                  Aa
                </text>

                <defs>
                  <linearGradient
                    id="mascotGrad"
                    x1="110"
                    y1="56"
                    x2="110"
                    y2="142"
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop stopColor="#FF9848" />
                    <stop offset="1" stopColor="#F15F36" />
                  </linearGradient>
                </defs>
              </svg>
            </div>

            <h2 className="home-heading">Dịch trực tiếp</h2>
            <p className="home-desc">
              Chọn hai ngôn ngữ để dịch hai chiều theo thời gian thực bằng giọng nói hoặc gõ trực tiếp.
            </p>

            <div className="home-quick-chips">
              <button
                id="btn-demo-vi-zh"
                className="mini-sample-pill"
                type="button"
                onClick={() =>
                  loadSampleConversation(zhScript, "vi", [
                    { text: "Xin chào bạn, khỏe không?", time: "00:00" },
                    { text: "Ờ, ngày mai bạn có bận gì không?", time: "00:04" },
                    { text: "你是哪个人?", time: "00:08" }
                  ])
                }
              >
                ✨ Mẫu Việt ⇄ Trung
              </button>
              <button
                id="btn-demo-vi-ja"
                className="mini-sample-pill"
                type="button"
                onClick={() =>
                  loadSampleConversation("ja", "vi", [
                    { text: "Xin chào, rất vui được gặp bạn", time: "00:00" },
                    { text: "こんにちは、お元気ですか？", time: "00:04" },
                    { text: "Lịch họp hôm nay bắt đầu lúc mấy giờ?", time: "00:08" }
                  ])
                }
              >
                ✨ Mẫu Việt ⇄ Nhật
              </button>
              <button
                id="btn-demo-vi-ko"
                className="mini-sample-pill"
                type="button"
                onClick={() =>
                  loadSampleConversation("ko", "vi", [
                    { text: "Xin chào, rất vui được gặp bạn", time: "00:00" },
                    { text: "안녕하세요, 잘 지내세요?", time: "00:04" },
                    { text: "Ngày mai chúng ta họp lúc 9 giờ sáng nhé", time: "00:08" }
                  ])
                }
              >
                ✨ Mẫu Việt ⇄ Hàn
              </button>
              <button
                id="btn-demo-vi-en"
                className="mini-sample-pill"
                type="button"
                onClick={() =>
                  loadSampleConversation("en", "vi", [
                    { text: "Xin chào, ngày mai chúng ta họp lúc 9 giờ sáng nhé!", time: "00:00" },
                    { text: "Sounds great! Could you send me the agenda before Friday?", time: "00:05" },
                    { text: "Chắc chắn rồi, tôi sẽ gửi ngay chiều nay.", time: "00:09" }
                  ])
                }
              >
                ✨ Mẫu Việt ⇄ Anh
              </button>
            </div>

            <button
              id="btn-home-lessons-card"
              className="home-lessons-card"
              type="button"
              onClick={openLessonsScreen}
            >
              <span className="home-lessons-icon" aria-hidden="true">
                📚
              </span>
              <span className="home-lessons-copy">
                <strong>Bài giảng tiếng Trung</strong>
                <span>150 khóa · 2.668 bài · HSK 1–6</span>
              </span>
              <span className="home-lessons-arrow" aria-hidden="true">
                →
              </span>
            </button>
          </main>
        )}

        {/* SCREEN 3: CHINESE LESSONS LIBRARY & EMBEDDED PLAYER */}
        {isLessons && (
          <React.Suspense
            fallback={
              <main className="lessons-stage">
                <div className="lessons-loading">
                  <span className="lessons-spinner" aria-hidden="true" />
                  <p>Đang mở kho bài giảng tiếng Trung...</p>
                </div>
              </main>
            }
          >
            <ChineseLessons
              onOpenTranslator={openTranslatorFromLessons}
              onNotify={showToast}
            />
          </React.Suspense>
        )}

        {/* SCREEN 2: SPLIT-SCREEN LIVE 2-WAY INTERPRETER */}
        {isStream && (
          <main id="screen-stream" className="stream-stage">
            {/* TOP HALF: INPUT / SPOKEN LANGUAGE (CONTINUOUS FLOW) */}
            <section
              className={`split-pane split-pane-top${
                !isPaused && (isUserSpeaking || Boolean(interimDraft)) ? " is-active-speaking" : ""
              }`}
              aria-label="Ngôn ngữ đang nói"
            >
              <div className="split-pane-header">
                <div className="split-pane-title">
                  <span
                    className={`live-dot${isPaused || !micShouldRun ? " is-idle" : ""}`}
                    aria-hidden="true"
                  />
                  <span className="split-pane-label">Ngôn ngữ nhập</span>
                  <span className="split-pane-lang-pill">
                    {isDual
                      ? `${LANGS[langB].shortName.replace(/^Tiếng\s+/i, "")} ⇄ ${LANGS[langA].shortName.replace(/^Tiếng\s+/i, "")}`
                      : LANGS[activeSrcLang].shortName}
                  </span>
                </div>
                <div className="split-pane-actions">
                  {(isUserSpeaking || Boolean(interimDraft)) && !isPaused && manualFlushRef.current && (
                    <button
                      type="button"
                      className="listening-flush-btn"
                      onClick={() => manualFlushRef.current?.()}
                    >
                      Chốt câu
                    </button>
                  )}
                  <div className={waveBarsClass} aria-hidden="true">
                    <span />
                    <span />
                    <span />
                    <span />
                    <span />
                  </div>
                  <button
                    type="button"
                    className="mini-icon-action"
                    title="Sao chép phần ngôn ngữ nhập"
                    onClick={() => copyText(allInputText)}
                  >
                    📋
                  </button>
                </div>
              </div>

              <div ref={topPaneScrollRef} className="split-scroll-body">
                {utterances.length === 0 && !interimDraft ? (
                  <p className="split-placeholder">{computedListeningText}</p>
                ) : (
                  <>
                    {utterances.map((item) => (
                      <div key={item.id} className="split-turn">
                        <p className="split-turn-text-input">{item.original}</p>
                        {showPinyin && item.srcPinyin ? (
                          <p className="utterance-pinyin">{item.srcPinyin}</p>
                        ) : null}
                      </div>
                    ))}
                    {interimDraft && (
                      <div id="live-interim-row" className="split-turn is-live">
                        <p className="split-turn-text-input">
                          {interimDraft.original}
                          <span className="live-caret" aria-hidden="true" />
                        </p>
                        {showPinyin && interimDraft.srcPinyin ? (
                          <p className="utterance-pinyin">{interimDraft.srcPinyin}</p>
                        ) : null}
                      </div>
                    )}
                  </>
                )}
              </div>
            </section>

            {/* CENTER SPLIT DIVIDER */}
            <div className="split-divider-bar" aria-hidden="true">
              <span className="split-divider-line" />
              <span className="split-divider-badge">
                {inFlightCount > 0
                  ? "Đang nhận diện..."
                  : isDual && utterances.length === 0 && !interimDraft
                    ? `${LANGS[langB].code} ⇄ ${LANGS[langA].code}`
                    : `${LANGS[activeSrcLang].code} ↓ ${LANGS[activeTgtLang].code}`}
              </span>
            </div>

            {/* BOTTOM HALF: LIVE TRANSLATION (CONTINUOUS FLOW) */}
            <section
              className="split-pane split-pane-bottom"
              aria-label="Bản dịch trực tiếp"
            >
              <div className="split-pane-header">
                <div className="split-pane-title is-target">
                  <span>Bản dịch</span>
                  <span className="split-pane-lang-pill">
                    {isDual && utterances.length === 0 && !interimDraft
                      ? "Tự động 2 chiều"
                      : LANGS[activeTgtLang].shortName}
                  </span>
                </div>
                <div className="split-pane-actions">
                  <button
                    type="button"
                    className="mini-icon-action"
                    title="Đọc bản dịch mới nhất"
                    onClick={() => {
                      if (latestSpeakable) {
                        speakText(latestSpeakable.text, latestSpeakable.lang);
                      } else {
                        showToast("Chưa có bản dịch để đọc");
                      }
                    }}
                  >
                    🔊
                  </button>
                  <button
                    type="button"
                    className="mini-icon-action"
                    title="Sao chép toàn bộ bản dịch"
                    onClick={() => copyText(allTranslatedText)}
                  >
                    📋
                  </button>
                </div>
              </div>

              <div ref={bottomPaneScrollRef} className="split-scroll-body">
                {utterances.length === 0 && !interimDraft ? (
                  <p className="split-placeholder">
                    Bản dịch sẽ hiện và chạy trực tiếp theo giọng nói tại đây...
                  </p>
                ) : (
                  <>
                    {utterances.map((item) => (
                      <div
                        key={item.id}
                        className="split-turn split-turn-clickable"
                        title="Chạm để nghe câu dịch này"
                        onClick={() => speakText(item.translated, item.tgtLang)}
                      >
                        <p className="split-turn-text-output">{item.translated}</p>
                        {showPinyin && item.pinyin ? (
                          <p className="utterance-pinyin">{item.pinyin}</p>
                        ) : null}
                      </div>
                    ))}
                    {interimDraft && (
                      <div className="split-turn is-live">
                        <p className="split-turn-text-output">
                          {interimDraft.translated}
                          <span className="live-caret" aria-hidden="true" />
                        </p>
                        {showPinyin && interimDraft.pinyin ? (
                          <p className="utterance-pinyin">{interimDraft.pinyin}</p>
                        ) : null}
                      </div>
                    )}
                  </>
                )}
              </div>
            </section>
          </main>
        )}

        {/* HOME BOTTOM LAUNCH CONTROLS */}
        {isHome && (
          <footer id="home-bottom" className="home-bottom">
            <div id="mic-launch-group" className="mic-launch-group">
              <button
                id="btn-start-mic"
                className="mic-launch-ring"
                type="button"
                aria-label="Chạm để bắt đầu dịch trực tiếp"
                onClick={() => enterLiveSession(true)}
              >
                <span className="mic-launch-core">
                  <svg
                    width="26"
                    height="26"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                    <line x1="12" y1="19" x2="12" y2="22" />
                  </svg>
                </span>
              </button>
              <div className="mic-caption-row">
                <span>Chạm để bắt đầu</span>
                <button
                  id="btn-start-keyboard"
                  className="text-start-link"
                  type="button"
                  onClick={() => enterLiveSession(false)}
                >
                  hoặc Gõ chữ ⌨️
                </button>
              </div>
              <PWAInstallButton variant="pill" onNotify={showToast} />
            </div>
          </footer>
        )}

        {/* ACTIVE SESSION FLOATING DOCK */}
        {isStream && (
          <div id="session-dock" className="session-dock-wrap">
            {showKeyboard && (
              <form id="quick-composer" className="quick-composer" onSubmit={handleQuickSubmit}>
                <input
                  id="quick-input"
                  ref={quickInputRef}
                  className="quick-input"
                  type="text"
                  value={quickInputValue}
                  onChange={(e) => handleQuickInputChange(e.target.value)}
                  placeholder={`Nhập ${LANGS[langB].shortName.replace(/^Tiếng\s+/i, "")} hoặc ${LANGS[langA].shortName.replace(/^Tiếng\s+/i, "")} để dịch...`}
                  autoComplete="off"
                />
                <button className="quick-send-btn" type="submit">
                  Dịch
                </button>
              </form>
            )}

            <div className="dock-controls-row">
              <div className="control-capsule">
                <button
                  id="btn-dock-mute"
                  className="dock-mute-btn"
                  type="button"
                  title="Bật / Tắt tự động đọc to bản dịch"
                  aria-label="Bật tắt âm thanh"
                  onClick={handleToggleAutoSpeak}
                >
                  {!autoSpeak ? (
                    <svg
                      id="icon-speaker-off"
                      width="21"
                      height="21"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" />
                      <line x1="22" y1="9" x2="16" y2="15" />
                      <line x1="16" y1="9" x2="22" y2="15" />
                    </svg>
                  ) : (
                    <svg
                      id="icon-speaker-on"
                      width="21"
                      height="21"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" />
                      <path d="M15.5 8.5a5 5 0 0 1 0 7" />
                      <path d="M18.8 5.5a9.5 9.5 0 0 1 0 13" />
                    </svg>
                  )}
                </button>

                <button
                  id="btn-dock-pause"
                  className="dock-pause-btn"
                  type="button"
                  title="Tạm dừng / Tiếp tục nghe"
                  aria-label="Tạm dừng hoặc tiếp tục"
                  onClick={handleTogglePause}
                >
                  {!isPaused ? (
                    <svg id="icon-pause" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                      <rect x="6" y="5" width="4" height="14" rx="1.5" />
                      <rect x="14" y="5" width="4" height="14" rx="1.5" />
                    </svg>
                  ) : (
                    <svg id="icon-resume" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                      <polygon points="7 5 19 12 7 19 7 5" />
                    </svg>
                  )}
                </button>

                <button
                  id="btn-dock-stop"
                  className="dock-stop-btn"
                  type="button"
                  title="Kết thúc phiên và về màn hình chính"
                  aria-label="Dừng phiên dịch"
                  onClick={stopLiveSession}
                >
                  <span className="stop-square" />
                </button>
              </div>

              <button
                id="btn-toggle-keyboard"
                className={`assistant-fab${showKeyboard ? " is-active" : ""}`}
                type="button"
                title="Ẩn / Hiện khung gõ bàn phím nhanh"
                aria-label="Bàn phím nhập nhanh"
                onClick={handleToggleKeyboard}
              >
                <svg width="26" height="26" viewBox="0 0 36 36" fill="none">
                  <path
                    d="M18 5L22.5 9.5L28 8.5L27.5 14.5L31 19L27 23.5L25 28L18 29.5L11 28L9 23.5L5 19L8.5 14.5L8 8.5L13.5 9.5L18 5Z"
                    fill="url(#fabGrad)"
                  />
                  <circle cx="18" cy="18" r="6.5" fill="#FFFFFF" />
                  <line
                    x1="16"
                    y1="16.5"
                    x2="16"
                    y2="19.5"
                    stroke="#EE5A36"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  <line
                    x1="20"
                    y1="16.5"
                    x2="20"
                    y2="19.5"
                    stroke="#EE5A36"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  <defs>
                    <linearGradient
                      id="fabGrad"
                      x1="18"
                      y1="5"
                      x2="18"
                      y2="30"
                      gradientUnits="userSpaceOnUse"
                    >
                      <stop stopColor="#FF8C3B" />
                      <stop offset="1" stopColor="#EB5038" />
                    </linearGradient>
                  </defs>
                </svg>
              </button>
            </div>
          </div>
        )}

        {/* MENU BOTTOM SHEET */}
        {menuOpen && (
          <div
            id="menu-backdrop"
            className="overlay-backdrop"
            onClick={(e) => {
              if (e.target === e.currentTarget) setMenuOpen(false);
            }}
          >
            <div className="bottom-sheet" role="dialog" aria-label="Menu cặp ngôn ngữ và tiện ích">
              <div className="sheet-handle" />
              <div className="sheet-header">
                <h2>Cặp ngôn ngữ &amp; Phiên dịch</h2>
                <button
                  id="btn-close-menu"
                  className="mini-icon-action"
                  type="button"
                  aria-label="Đóng"
                  onClick={() => setMenuOpen(false)}
                >
                  ✕
                </button>
              </div>

              <div className="menu-list">
                <button
                  id="btn-menu-lessons"
                  className="menu-action-item menu-lessons-item"
                  type="button"
                  onClick={openLessonsScreen}
                >
                  <span>📚 Bài giảng tiếng Trung (HSK 1–6 &amp; Giao tiếp)</span>
                  <span className="menu-install-badge">150 khóa</span>
                </button>
                <PWAInstallButton
                  variant="menu"
                  onNotify={showToast}
                  onActionStart={() => setMenuOpen(false)}
                />
                {QUICK_PAIRS.map((pair) => (
                  <button
                    key={pair.code}
                    className="menu-action-item quick-pair-item"
                    type="button"
                    onClick={() => handlePickQuickPair(pair.a, pair.b)}
                  >
                    <span>{pair.label}</span>
                    <span>{pair.code}</span>
                  </button>
                ))}
                <button
                  id="btn-menu-sample"
                  className="menu-action-item"
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    loadSampleConversation(zhScript, "vi", [
                      { text: "Xin chào bạn, khỏe không?", time: "00:00" },
                      { text: "Ờ, ngày mai bạn có bận gì không?", time: "00:04" },
                      { text: "你是哪个人?", time: "00:08" }
                    ]);
                  }}
                >
                  <span>✨ Chèn hội thoại mẫu 2 chiều (Việt ⇄ Trung)</span>
                  <span>Thử ngay</span>
                </button>
                <button
                  id="btn-menu-copy-all"
                  className="menu-action-item"
                  type="button"
                  onClick={handleCopyAll}
                >
                  <span>📋 Sao chép toàn bộ bản ghi hội thoại</span>
                  <span>Copy</span>
                </button>
                <button
                  id="btn-menu-clear-all"
                  className="menu-action-item"
                  type="button"
                  onClick={handleClearAll}
                >
                  <span>🗑️ Xóa sạch hội thoại hiện tại</span>
                  <span>Xóa</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* SETTINGS BOTTOM SHEET */}
        {settingsOpen && (
          <div
            id="settings-backdrop"
            className="overlay-backdrop"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSettingsOpen(false);
            }}
          >
            <div className="bottom-sheet" role="dialog" aria-label="Cài đặt ứng dụng">
              <div className="sheet-handle" />
              <div className="sheet-header">
                <h2>Cài đặt ứng dụng</h2>
                <button
                  id="btn-close-settings"
                  className="mini-icon-action"
                  type="button"
                  aria-label="Đóng"
                  onClick={() => setSettingsOpen(false)}
                >
                  ✕
                </button>
              </div>

              <div>
                <div className="setting-row">
                  <div className="setting-label">
                    <strong>Nhận diện giọng nói</strong>
                    <span>Song ngữ AI tự nghe cả 2 chiều siêu nhanh</span>
                  </div>
                  <div className="pill-segment">
                    <button
                      id="set-rec-dual"
                      className={recEngine === "hybrid" ? "is-on" : ""}
                      type="button"
                      onClick={() => {
                        setRecEngine("hybrid");
                        setListenSide("BOTH");
                        safeSetStorage("hc_rec_engine_v4", "hybrid");
                        if (micShouldRun && !isPaused) {
                          startMicrophone({ recEngine: "hybrid", listenSide: "BOTH" });
                        }
                        showToast("Đã bật nhận diện Song ngữ AI tự động");
                      }}
                    >
                      Song ngữ
                    </button>
                    <button
                      id="set-rec-browser"
                      className={recEngine === "browser" ? "is-on" : ""}
                      type="button"
                      onClick={() => {
                        setRecEngine("browser");
                        setCloudActiveSide(computePreferredCloudSide(listenSide, langA, langB));
                        safeSetStorage("hc_rec_engine_v4", "browser");
                        if (micShouldRun && !isPaused) {
                          startMicrophone({ recEngine: "browser" });
                        }
                        showToast("Đã chọn Google Chuẩn (chạm mã ngôn ngữ trên cùng để đổi bên)");
                      }}
                    >
                      Google Chuẩn
                    </button>
                  </div>
                </div>

                <div className="setting-row">
                  <div className="setting-label">
                    <strong>Tốc độ ngắt câu</strong>
                    <span>Nhanh (0.55s) cho hội thoại ngắn, Tự nhiên (0.9s) cho câu dài</span>
                  </div>
                  <div className="pill-segment">
                    <button
                      id="set-vad-fast"
                      className={vadSpeed === "fast" ? "is-on" : ""}
                      type="button"
                      onClick={() => {
                        setVadSpeed("fast");
                        safeSetStorage("hc_vad_speed", "fast");
                        showToast("Ngắt câu nhanh (0.55 giây)");
                      }}
                    >
                      Nhanh
                    </button>
                    <button
                      id="set-vad-natural"
                      className={vadSpeed === "natural" ? "is-on" : ""}
                      type="button"
                      onClick={() => {
                        setVadSpeed("natural");
                        safeSetStorage("hc_vad_speed", "natural");
                        showToast("Ngắt câu tự nhiên (0.9 giây)");
                      }}
                    >
                      Tự nhiên
                    </button>
                  </div>
                </div>

                <div className="setting-row">
                  <div className="setting-label">
                    <strong>Chất lượng giọng đọc</strong>
                    <span>AI giống người thật (24kHz) hoặc Nhanh HD</span>
                  </div>
                  <div className="pill-segment">
                    <button
                      id="set-voice-ai"
                      className={voiceMode === "ai" ? "is-on" : ""}
                      type="button"
                      onClick={() => {
                        setVoiceMode("ai");
                        stateRef.current.voiceMode = "ai";
                        safeSetStorage("hc_voice_mode", "ai");
                        showToast("Giọng đọc AI tự nhiên như người thật");
                        speakText("Xin chào, đây là giọng đọc tự nhiên mới.", "vi", {
                          mode: "ai",
                          gender: stateRef.current.voiceGender
                        });
                      }}
                    >
                      AI Tự nhiên
                    </button>
                    <button
                      id="set-voice-fast"
                      className={voiceMode === "fast" ? "is-on" : ""}
                      type="button"
                      onClick={() => {
                        setVoiceMode("fast");
                        stateRef.current.voiceMode = "fast";
                        safeSetStorage("hc_voice_mode", "fast");
                        showToast("Giọng đọc Nhanh HD rõ nét");
                        speakText("Xin chào, đây là giọng đọc nhanh rõ nét.", "vi", {
                          mode: "fast",
                          gender: stateRef.current.voiceGender
                        });
                      }}
                    >
                      Nhanh HD
                    </button>
                  </div>
                </div>

                <div className="setting-row">
                  <div className="setting-label">
                    <strong>Giọng người đọc</strong>
                    <span>Chọn giọng Nữ ấm áp hoặc Nam trầm ấm</span>
                  </div>
                  <div className="pill-segment">
                    <button
                      id="set-gender-female"
                      className={voiceGender === "female" ? "is-on" : ""}
                      type="button"
                      onClick={() => {
                        setVoiceGender("female");
                        stateRef.current.voiceGender = "female";
                        safeSetStorage("hc_voice_gender", "female");
                        showToast("Đã chọn giọng Nữ ấm áp");
                        speakText("Xin chào, tôi sẽ đọc bản dịch bằng giọng nữ ấm áp.", "vi", {
                          mode: stateRef.current.voiceMode,
                          gender: "female"
                        });
                      }}
                    >
                      Nữ ấm áp
                    </button>
                    <button
                      id="set-gender-male"
                      className={voiceGender === "male" ? "is-on" : ""}
                      type="button"
                      onClick={() => {
                        setVoiceGender("male");
                        stateRef.current.voiceGender = "male";
                        safeSetStorage("hc_voice_gender", "male");
                        showToast("Đã chọn giọng Nam trầm ấm");
                        speakText("Xin chào, tôi sẽ đọc bản dịch bằng giọng nam trầm ấm.", "vi", {
                          mode: stateRef.current.voiceMode,
                          gender: "male"
                        });
                      }}
                    >
                      Nam trầm
                    </button>
                  </div>
                </div>

                <div className="setting-row">
                  <div className="setting-label">
                    <strong>Phiên âm (Pinyin / Romaji / Hàn)</strong>
                    <span>Hiển thị cách đọc cho tiếng Trung, Nhật, Hàn</span>
                  </div>
                  <div className="pill-segment">
                    <button
                      id="set-py-on"
                      className={showPinyin ? "is-on" : ""}
                      type="button"
                      onClick={() => {
                        setShowPinyin(true);
                        safeSetStorage("hc_pinyin", "true");
                      }}
                    >
                      Bật
                    </button>
                    <button
                      id="set-py-off"
                      className={!showPinyin ? "is-on" : ""}
                      type="button"
                      onClick={() => {
                        setShowPinyin(false);
                        safeSetStorage("hc_pinyin", "false");
                      }}
                    >
                      Tắt
                    </button>
                  </div>
                </div>

                <div className="setting-row">
                  <div className="setting-label">
                    <strong>Hệ chữ Tiếng Trung</strong>
                    <span>Áp dụng cho dịch và nhận diện</span>
                  </div>
                  <div className="pill-segment">
                    <button
                      id="set-zh-hans"
                      className={zhScript === "zh-Hans" ? "is-on" : ""}
                      type="button"
                      onClick={() => handleSetChineseScript("zh-Hans")}
                    >
                      Giản thể
                    </button>
                    <button
                      id="set-zh-hant"
                      className={zhScript === "zh-Hant" ? "is-on" : ""}
                      type="button"
                      onClick={() => handleSetChineseScript("zh-Hant")}
                    >
                      Phồn thể
                    </button>
                  </div>
                </div>

                <div className="setting-row">
                  <div className="setting-label">
                    <strong>Cỡ chữ hội thoại</strong>
                    <span>Tăng kích thước chữ để dễ nhìn từ xa</span>
                  </div>
                  <div className="pill-segment">
                    <button
                      id="set-font-normal"
                      className={!largeFont ? "is-on" : ""}
                      type="button"
                      onClick={() => {
                        setLargeFont(false);
                        safeSetStorage("hc_font", "normal");
                      }}
                    >
                      Vừa
                    </button>
                    <button
                      id="set-font-large"
                      className={largeFont ? "is-on" : ""}
                      type="button"
                      onClick={() => {
                        setLargeFont(true);
                        safeSetStorage("hc_font", "large");
                      }}
                    >
                      Lớn
                    </button>
                  </div>
                </div>

                <div className="setting-row setting-row-last">
                  <div className="setting-label">
                    <strong>Giao diện nền</strong>
                    <span>Nền kem dịu mắt hoặc chế độ ban đêm</span>
                  </div>
                  <div className="pill-segment">
                    <button
                      id="set-theme-light"
                      className={theme === "light" ? "is-on" : ""}
                      type="button"
                      onClick={() => {
                        setTheme("light");
                        safeSetStorage("hc_theme", "light");
                      }}
                    >
                      Kem sáng
                    </button>
                    <button
                      id="set-theme-dark"
                      className={theme === "dark" ? "is-on" : ""}
                      type="button"
                      onClick={() => {
                        setTheme("dark");
                        safeSetStorage("hc_theme", "dark");
                      }}
                    >
                      Tối
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Offline Connectivity Indicator */}
        <OfflineIndicator />

        {/* Toast Feedback Pill */}
        <div
          id="toast-pill"
          className={`toast-pill${toastShown ? " is-shown" : ""}`}
          role="status"
          aria-live="polite"
        >
          {toastMsg}
        </div>
      </div>
    </div>
  );
}
