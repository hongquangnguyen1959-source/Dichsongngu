export type LangCode = "vi" | "en" | "zh-Hans" | "zh-Hant" | "ja" | "ko";

export interface LangInfo {
  code: string;
  whisper: string;
  gtx: string;
  name: string;
  shortName: string;
  speech: string;
  hasRoman: boolean;
}

export const LANGS: Record<LangCode, LangInfo> = {
  vi: {
    code: "VI",
    whisper: "vi",
    gtx: "vi",
    name: "Tiếng Việt",
    shortName: "Tiếng Việt",
    speech: "vi-VN",
    hasRoman: false
  },
  en: {
    code: "EN",
    whisper: "en",
    gtx: "en",
    name: "Tiếng Anh",
    shortName: "Tiếng Anh",
    speech: "en-US",
    hasRoman: false
  },
  "zh-Hans": {
    code: "ZH",
    whisper: "zh",
    gtx: "zh-CN",
    name: "Tiếng Trung (Giản thể)",
    shortName: "Tiếng Trung",
    speech: "zh-CN",
    hasRoman: true
  },
  "zh-Hant": {
    code: "ZH",
    whisper: "zh",
    gtx: "zh-TW",
    name: "Tiếng Trung (Phồn thể)",
    shortName: "Tiếng Trung (Phồn)",
    speech: "zh-TW",
    hasRoman: true
  },
  ja: {
    code: "JA",
    whisper: "ja",
    gtx: "ja",
    name: "Tiếng Nhật",
    shortName: "Tiếng Nhật",
    speech: "ja-JP",
    hasRoman: true
  },
  ko: {
    code: "KO",
    whisper: "ko",
    gtx: "ko",
    name: "Tiếng Hàn",
    shortName: "Tiếng Hàn",
    speech: "ko-KR",
    hasRoman: true
  }
};

export function isValidLangCode(code: string | null | undefined): code is LangCode {
  return Boolean(code && code in LANGS);
}

interface OfflinePhrase {
  vi: string;
  en: string;
  zhS: string;
  zhT: string;
  py: string;
  ja: string;
  jaRm: string;
  ko: string;
  koRm: string;
}

const OFFLINE_PHRASES: OfflinePhrase[] = [
  {
    vi: "xin chào bạn, khỏe không?",
    en: "Hello, how are you?",
    zhS: "你好，你好吗？",
    zhT: "你好，你好嗎？",
    py: "Nǐ hǎo, nǐ hǎo ma?",
    ja: "こんにちは、お元気ですか？",
    jaRm: "Kon'nichiwa, o-genki desu ka?",
    ko: "안녕하세요, 잘 지내세요?",
    koRm: "Annyeonghaseyo, jal jinaeseyo?"
  },
  {
    vi: "ờ, ngày mai bạn có bận gì không?",
    en: "Um, are you busy tomorrow?",
    zhS: "呃，你明天有什么事吗？",
    zhT: "呃，你明天有什麼事嗎？",
    py: "È, nǐ míngtiān yǒu shénme shì ma?",
    ja: "あの、明日は忙しいですか？",
    jaRm: "Ano, ashita wa isogashii desu ka?",
    ko: "저기, 내일 바쁘세요?",
    koRm: "Jeogi, naeil bappeuseyo?"
  },
  {
    vi: "bạn là ai?",
    en: "Who are you?",
    zhS: "你是哪个人？",
    zhT: "你是哪個人？",
    py: "Nǐ shì nǎge rén?",
    ja: "あなたはどなたですか？",
    jaRm: "Anata wa donata desu ka?",
    ko: "누구세요?",
    koRm: "Nuguseyo?"
  },
  {
    vi: "xin chào, rất vui được gặp bạn",
    en: "Hello, nice to meet you",
    zhS: "你好，很高兴认识你",
    zhT: "你好，很高興認識你",
    py: "Nǐ hǎo, hěn gāoxìng rènshi nǐ",
    ja: "こんにちは、初めまして",
    jaRm: "Kon'nichiwa, hajimemashite",
    ko: "안녕하세요, 만나서 반가워요",
    koRm: "Annyeonghaseyo, mannaseo bangawoyo"
  },
  {
    vi: "ngày mai chúng ta họp lúc 9 giờ sáng nhé",
    en: "Let's meet tomorrow at 9 AM",
    zhS: "明天上午9点我们开会吧",
    zhT: "明天上午9點我們開會吧",
    py: "Míngtiān shàngwǔ 9 diǎn wǒmen kāihuì ba",
    ja: "明日の午前9時に会議しましょう",
    jaRm: "Ashita no gozen 9-ji ni kaigi shimashou",
    ko: "내일 오전 9시에 회의합시다",
    koRm: "Naeil ojeon 9-sie hoeuihapsida"
  },
  {
    vi: "xin chào",
    en: "Hello",
    zhS: "你好",
    zhT: "你好",
    py: "Nǐ hǎo",
    ja: "こんにちは",
    jaRm: "Kon'nichiwa",
    ko: "안녕하세요",
    koRm: "Annyeonghaseyo"
  },
  {
    vi: "cảm ơn bạn rất nhiều",
    en: "Thank you very much",
    zhS: "非常感谢你",
    zhT: "非常感謝你",
    py: "Fēicháng gǎnxiè nǐ",
    ja: "どうもありがとうございます",
    jaRm: "Doumo arigatou gozaimasu",
    ko: "정말 감사합니다",
    koRm: "Jeongmal gamsahamnida"
  },
  {
    vi: "cảm ơn",
    en: "Thank you",
    zhS: "谢谢",
    zhT: "謝謝",
    py: "Xièxie",
    ja: "ありがとうございます",
    jaRm: "Arigatou gozaimasu",
    ko: "감사합니다",
    koRm: "Gamsahamnida"
  },
  {
    vi: "không có gì",
    en: "You're welcome",
    zhS: "不客气",
    zhT: "不客氣",
    py: "Bù kèqi",
    ja: "どういたしまして",
    jaRm: "Douitashimashite",
    ko: "천만에요",
    koRm: "Cheonmaneyo"
  },
  {
    vi: "xin lỗi",
    en: "Excuse me / Sorry",
    zhS: "对不起",
    zhT: "對不起",
    py: "Duìbuqǐ",
    ja: "すみません",
    jaRm: "Sumimasen",
    ko: "죄송합니다",
    koRm: "Joesonghamnida"
  },
  {
    vi: "tạm biệt",
    en: "Goodbye",
    zhS: "再见",
    zhT: "再見",
    py: "Zàijiàn",
    ja: "さようなら",
    jaRm: "Sayounara",
    ko: "안녕히 가세요",
    koRm: "Annyeonghi gaseyo"
  },
  {
    vi: "cái này giá bao nhiêu?",
    en: "How much is this?",
    zhS: "这个多少钱？",
    zhT: "這個多少錢？",
    py: "Zhège duōshao qián?",
    ja: "これはいくらですか？",
    jaRm: "Kore wa ikura desu ka?",
    ko: "이것은 얼마예요?",
    koRm: "Igeoseun eolmayeyo?"
  },
  {
    vi: "tôi không hiểu",
    en: "I don't understand",
    zhS: "我听不懂",
    zhT: "我聽不懂",
    py: "Wǒ tīng bù dǒng",
    ja: "分かりません",
    jaRm: "Wakarimasen",
    ko: "잘 모르겠어요",
    koRm: "Jal moreugesseoyo"
  },
  {
    vi: "xin hãy nói chậm hơn",
    en: "Please speak more slowly",
    zhS: "请说慢一点",
    zhT: "請說慢一點",
    py: "Qǐng shuō màn yīdiǎn",
    ja: "もう少しゆっくり話してください",
    jaRm: "Mou sukoshi yukkuri hanashite kudasai",
    ko: "조금 더 천천히 말해 주세요",
    koRm: "Jogeum deo cheoncheonhi malhae juseyo"
  },
  {
    vi: "sân bay ở đâu?",
    en: "Where is the airport?",
    zhS: "机场在哪里？",
    zhT: "機場在哪裡？",
    py: "Jīchǎng zài nǎlǐ?",
    ja: "空港はどこですか？",
    jaRm: "Kuukou wa doko desu ka?",
    ko: "공항이 어디에 있나요?",
    koRm: "Gonghangi eodie innayo?"
  },
  {
    vi: "tôi đi ga tokyo, đi tàu nào thì tiện nhất?",
    en: "I'm going to Tokyo Station, which train is best?",
    zhS: "我去东京站，坐哪趟电车最方便？",
    zhT: "我去東京站，坐哪趟電車最方便？",
    py: "Wǒ qù Dōngjīng zhàn, zuò nǎ tàng diànchē zuì fāngbiàn?",
    ja: "東京駅に行きたいのですが、どの電車が一番便利ですか？",
    jaRm: "Toukyou-eki ni ikitai no desu ga, dono densha ga ichiban benri desu ka?",
    ko: "도쿄역에 가려고 하는데 어떤 열차가 가장 편한가요?",
    koRm: "Dokyoyeoge garyeogo haneunde eotteon yeolchaga gajang pyeonhangayo?"
  },
  {
    vi: "lịch họp hôm nay bắt đầu lúc mấy giờ?",
    en: "What time does today's meeting start?",
    zhS: "今天的会议几点开始？",
    zhT: "今天的會議幾點開始？",
    py: "Jīntiān de huìyì jǐ diǎn kāishǐ?",
    ja: "今日の会議は何時からですか？",
    jaRm: "Kyou no kaigi wa nan-ji kara desu ka?",
    ko: "오늘 회의는 몇 시에 시작하나요?",
    koRm: "Oneul hoeuineun myeot sie sijakanayo?"
  }
];

const CHAR_PY: Record<string, string> = {
  "你": "nǐ", "您": "nín", "好": "hǎo", "我": "wǒ", "们": "men", "們": "men", "他": "tā", "她": "tā", "的": "de", "是": "shì", "不": "bù", "在": "zài",
  "有": "yǒu", "这": "zhè", "這": "zhè", "个": "gè", "個": "gè", "人": "rén", "哪": "nǎ", "呃": "è", "事": "shì", "中": "zhōng", "国": "guó", "國": "guó",
  "文": "wén", "越": "yuè", "南": "nán", "语": "yǔ", "語": "yǔ", "英": "yīng", "明": "míng", "天": "tiān", "今": "jīn", "早": "zǎo", "上": "shàng",
  "下": "xià", "午": "wǔ", "晚": "wǎn", "点": "diǎn", "點": "diǎn", "开": "kāi", "開": "kāi", "会": "huì", "會": "huì", "见": "jiàn", "見": "jiàn",
  "谢": "xiè", "謝": "xiè", "请": "qǐng", "請": "qǐng", "问": "wèn", "問": "wèn", "多": "duō", "少": "shǎo", "钱": "qián", "錢": "qián", "很": "hěn",
  "高": "gāo", "兴": "xìng", "興": "xìng", "认": "rèn", "認": "rèn", "识": "shi", "識": "shi", "公": "gōng", "司": "sī", "合": "hé", "作": "zuò",
  "同": "tóng", "河": "hé", "内": "nèi", "內": "nèi", "货": "huò", "貨": "huò", "物": "wù", "什": "shén", "么": "me", "麼": "me", "时": "shí", "時": "shí",
  "候": "hòu", "可": "kě", "以": "yǐ", "发": "fā", "發": "fā", "往": "wǎng", "吗": "ma", "嗎": "ma", "吧": "ba", "去": "qù", "来": "lái", "來": "lái"
};

export interface TranslationResult {
  text: string;
  tRoman: string;
  sRoman: string;
  pinyin: string;
  detectedLang: string;
}

function fallbackPinyin(str: string): string {
  if (!/[\u4e00-\u9fff]/.test(str)) return "";
  const out: string[] = [];
  for (const ch of str) out.push(CHAR_PY[ch] || ch);
  return out.join(" ").replace(/\s+([，。？！,.?!])/g, "$1").replace(/\s{2,}/g, " ").trim();
}

function offlineLookup(text: string, src: LangCode, tgt: LangCode): TranslationResult {
  const norm = text.trim().toLowerCase().replace(/[.!?。！？]+$/g, "").trim();
  const pick = (e: OfflinePhrase, c: LangCode): string => {
    if (c === "vi") return e.vi.charAt(0).toUpperCase() + e.vi.slice(1);
    if (c === "en") return e.en;
    if (c === "ja") return e.ja;
    if (c === "ko") return e.ko;
    if (c === "zh-Hant") return e.zhT;
    return e.zhS;
  };
  const pickRm = (e: OfflinePhrase, c: LangCode): string => {
    if (c === "ja") return e.jaRm || "";
    if (c === "ko") return e.koRm || "";
    if (c.startsWith("zh")) return e.py || "";
    return "";
  };

  for (const e of OFFLINE_PHRASES) {
    const pool = [e.vi, e.en, e.zhS, e.zhT, e.ja, e.ko]
      .filter(Boolean)
      .map((s) => s.toLowerCase().replace(/[.!?。！？]+$/g, "").trim());
    if (pool.includes(norm)) {
      const outText = pick(e, tgt);
      const sRm = pickRm(e, src);
      const tRm = pickRm(e, tgt);
      return {
        text: outText,
        tRoman: tRm,
        sRoman: sRm,
        pinyin: tRm || sRm,
        detectedLang: src
      };
    }
  }

  let out = text;
  for (const e of OFFLINE_PHRASES) {
    const key = pick(e, src);
    if (!key || key.length < 2) continue;
    const rx = new RegExp(key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
    if (rx.test(out)) out = out.replace(rx, pick(e, tgt));
  }
  const fallbackRm = tgt.startsWith("zh") ? fallbackPinyin(out) : "";
  const fallbackSrcRm = src.startsWith("zh") ? fallbackPinyin(text) : "";
  return {
    text: out,
    tRoman: fallbackRm,
    sRoman: fallbackSrcRm,
    pinyin: fallbackRm || fallbackSrcRm,
    detectedLang: src
  };
}

// ========================================================================
// HIGH-SPEED PARALLEL TRANSLATION ENGINE + LRU CACHE
// ========================================================================
const CACHE_STORAGE_KEY = "hc_tx_cache_v3";
const CACHE_MAX = 1000;
const cache = new Map<string, TranslationResult>();

try {
  const saved = sessionStorage.getItem(CACHE_STORAGE_KEY);
  if (saved) {
    const entries = JSON.parse(saved);
    if (Array.isArray(entries)) {
      for (const [k, v] of entries) cache.set(k, v);
    }
  }
} catch (_) {
  // Ignore sessionStorage errors
}

let cacheSaveTimer: ReturnType<typeof setTimeout> | null = null;
function setCache(key: string, val: TranslationResult): void {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, val);
  while (cache.size > CACHE_MAX) {
    const firstKey = cache.keys().next().value;
    if (firstKey !== undefined) cache.delete(firstKey);
  }
  if (cacheSaveTimer) clearTimeout(cacheSaveTimer);
  cacheSaveTimer = setTimeout(() => {
    try {
      sessionStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(Array.from(cache.entries()).slice(-200)));
    } catch (_) {
      // Ignore storage quota errors
    }
  }, 300);
}

interface RawTranslation {
  text: string;
  tRoman: string;
  sRoman: string;
  detectedLang: string;
}

export async function fetchGtx(
  text: string,
  sl: string,
  tl: string,
  signal?: AbortSignal
): Promise<RawTranslation> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&dt=rm&q=${encodeURIComponent(text)}`;
  const res = await fetch(url, { method: "GET", signal });
  if (!res.ok) throw new Error(`gtx ${res.status}`);
  const data = await res.json();
  let translated = "";
  const tRms: string[] = [];
  const sRms: string[] = [];
  if (Array.isArray(data) && Array.isArray(data[0])) {
    for (const seg of data[0]) {
      if (!Array.isArray(seg)) continue;
      if (typeof seg[0] === "string") {
        translated += seg[0];
      } else if (seg[0] === null && seg[1] === null) {
        if (typeof seg[2] === "string" && seg[2].trim()) tRms.push(seg[2].trim());
        if (typeof seg[3] === "string" && seg[3].trim()) sRms.push(seg[3].trim());
      }
    }
  }
  if (!translated.trim()) throw new Error("empty gtx");
  return {
    text: translated.trim(),
    tRoman: tRms.join(" ").trim(),
    sRoman: sRms.join(" ").trim(),
    detectedLang: typeof data[2] === "string" ? data[2] : sl
  };
}

export async function fetchClients5(
  text: string,
  sl: string,
  tl: string,
  signal?: AbortSignal
): Promise<RawTranslation> {
  const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(text)}`;
  const res = await fetch(url, { method: "GET", signal });
  if (!res.ok) throw new Error(`clients5 ${res.status}`);
  const data = await res.json();
  let translated = "";
  let detected = sl;
  if (Array.isArray(data) && data.length > 0) {
    if (typeof data[0] === "string") {
      translated = data[0];
    } else if (Array.isArray(data[0]) && typeof data[0][0] === "string") {
      translated = data[0][0];
      if (typeof data[0][1] === "string") detected = data[0][1];
    }
  }
  if (!translated.trim()) throw new Error("empty clients5");
  return {
    text: translated.trim(),
    tRoman: "",
    sRoman: "",
    detectedLang: detected
  };
}

function buildTranslationResult(
  raw: Partial<RawTranslation> & { text: string },
  text: string,
  srcCode: LangCode,
  tgtCode: LangCode
): TranslationResult {
  const tRoman = raw.tRoman || (tgtCode.startsWith("zh") ? fallbackPinyin(raw.text) : "");
  const sRoman = raw.sRoman || (srcCode.startsWith("zh") ? fallbackPinyin(text) : "");
  const pinyin = LANGS[tgtCode]?.hasRoman
    ? tRoman
    : LANGS[srcCode]?.hasRoman
      ? sRoman
      : "";
  return {
    text: raw.text,
    tRoman,
    sRoman,
    pinyin,
    detectedLang: raw.detectedLang || ""
  };
}

export interface TranslatePairOpts {
  signal?: AbortSignal;
  showPinyin?: boolean;
  fastInterim?: boolean;
  onFastText?: (fastText: string) => void;
}

export async function translatePair(
  text: string,
  srcCode: LangCode,
  tgtCode: LangCode,
  opts: TranslatePairOpts = {}
): Promise<TranslationResult> {
  const { signal, onFastText, showPinyin = true, fastInterim = false } = opts;

  const clean = text.trim();
  if (!clean) {
    return { text: "", tRoman: "", sRoman: "", pinyin: "", detectedLang: "" };
  }

  const sl = LANGS[srcCode]?.gtx || "auto";
  const tl = LANGS[tgtCode]?.gtx || "vi";
  const key = `${sl}|${tl}|${clean}`;
  if (cache.has(key)) {
    const hit = cache.get(key)!;
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }

  // During live speech streaming (fastInterim), never wait extra 1200ms for gtx romanization;
  // resolve immediately on whichever endpoint (gtx or clients5) responds first!
  const needsRoman =
    !fastInterim && showPinyin && Boolean(LANGS[srcCode]?.hasRoman || LANGS[tgtCode]?.hasRoman);

  try {
    const gtxCtrl = new AbortController();
    const c5Ctrl = new AbortController();
    const onOuterAbort = () => {
      gtxCtrl.abort();
      c5Ctrl.abort();
    };
    if (signal) {
      if (signal.aborted) throw new DOMException("Aborted", "AbortError");
      signal.addEventListener("abort", onOuterAbort, { once: true });
    }

    try {
      const pGtx = fetchGtx(clean, sl, tl, gtxCtrl.signal);
      const pC5 = fetchClients5(clean, sl, tl, c5Ctrl.signal);

      if (!needsRoman) {
        const winner = await Promise.any([pGtx, pC5]);
        gtxCtrl.abort();
        c5Ctrl.abort();
        const out = buildTranslationResult(winner, clean, srcCode, tgtCode);
        // Only cache full results (or non-roman pairs) so final utterances still get full Pinyin/Romaji
        if (!fastInterim || !showPinyin || (!LANGS[srcCode]?.hasRoman && !LANGS[tgtCode]?.hasRoman) || out.pinyin) {
          setCache(key, out);
        }
        return out;
      }

      let c5Fast: RawTranslation | null = null;
      const pC5Wrapped = pC5.then((r) => {
        c5Fast = r;
        if (onFastText && r.text) onFastText(r.text);
        return r;
      });

      try {
        const first = await Promise.any([
          pGtx.then((r) => ({ src: "gtx" as const, val: r })),
          pC5Wrapped.then((r) => ({ src: "c5" as const, val: r }))
        ]);

        if (first.src === "gtx") {
          c5Ctrl.abort();
          const out = buildTranslationResult(first.val, clean, srcCode, tgtCode);
          setCache(key, out);
          return out;
        }

        const timedGtx = await Promise.race([
          pGtx.then((r) => r).catch(() => null),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 1200))
        ]);
        if (signal && signal.aborted) {
          throw new DOMException("Aborted", "AbortError");
        }
        if (timedGtx) {
          const out = buildTranslationResult(timedGtx, clean, srcCode, tgtCode);
          setCache(key, out);
          return out;
        }
        gtxCtrl.abort();
        const out = buildTranslationResult(c5Fast!, clean, srcCode, tgtCode);
        setCache(key, out);
        return out;
      } catch (aggErr) {
        if (signal && signal.aborted) {
          throw new DOMException("Aborted", "AbortError");
        }
        if (c5Fast) {
          const out = buildTranslationResult(c5Fast, clean, srcCode, tgtCode);
          setCache(key, out);
          return out;
        }
        throw aggErr;
      }
    } finally {
      if (signal) signal.removeEventListener("abort", onOuterAbort);
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
  }

  return offlineLookup(clean, srcCode, tgtCode);
}

// ========================================================================
// 5-LANGUAGE AUTOMATIC 2-WAY DIRECTION DETECTION (VI · EN · ZH · JA · KO)
// ========================================================================
export const HANGUL_RE = /[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/;
export const KANA_RE = /[\u3040-\u30FF\u31F0-\u31FF\uFF66-\uFF9F]/;
export const HAN_RE = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/;
const ZH_COMMON_RE = /[你您们這这那没什嗎吗呢吧謝谢請请說说聽听個个們们會会見见這]/;
export const VI_DIACRITIC_RE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
export const VI_WORDS_RE = /(?:xin\s+chao|cam\s+on|chung\s+ta|chao\s+ban|ngay\s+mai|bao\s+nhieu|tam\s+biet)|\b(khong|duoc|nhieu|khoe|nguoi|tieng|viet|minh|chao|ngay)\b/i;

export function fam(code: string | null | undefined): string {
  return code && code.startsWith("zh") ? "zh" : code || "";
}

export interface DetectedDirection {
  src: LangCode;
  tgt: LangCode;
  speaker: 1 | 2;
}

export function detectDirection(
  text: string,
  langLeft: LangCode,
  langRight: LangCode,
  audioLangHint?: string | null
): DetectedDirection {
  const fLeft = fam(langLeft);
  const fRight = fam(langRight);

  const pickSide = (targetFam: string): DetectedDirection | null => {
    if (fLeft === targetFam) return { src: langLeft, tgt: langRight, speaker: 1 };
    if (fRight === targetFam) return { src: langRight, tgt: langLeft, speaker: 2 };
    return null;
  };

  if (HANGUL_RE.test(text)) {
    const m = pickSide("ko");
    if (m) return m;
  }
  if (KANA_RE.test(text)) {
    const m = pickSide("ja");
    if (m) return m;
  }
  if (VI_DIACRITIC_RE.test(text)) {
    const m = pickSide("vi");
    if (m) return m;
  }

  if (audioLangHint) {
    const m = pickSide(audioLangHint);
    if (m) return m;
  }

  const hasHan = HAN_RE.test(text);
  const hasNonLatin = hasHan || KANA_RE.test(text) || HANGUL_RE.test(text);
  if (hasHan) {
    const hasZh = fLeft === "zh" || fRight === "zh";
    const hasJa = fLeft === "ja" || fRight === "ja";
    if (hasZh && !hasJa) return pickSide("zh")!;
    if (hasJa && !hasZh) return pickSide("ja")!;
    if (hasZh && hasJa) {
      return pickSide(ZH_COMMON_RE.test(text) ? "zh" : "ja")!;
    }
  }

  const nonLatinSet = new Set(["zh", "ja", "ko"]);
  const leftNonLatin = nonLatinSet.has(fLeft);
  const rightNonLatin = nonLatinSet.has(fRight);
  if (!hasNonLatin) {
    if (leftNonLatin && !rightNonLatin) return { src: langRight, tgt: langLeft, speaker: 2 };
    if (rightNonLatin && !leftNonLatin) return { src: langLeft, tgt: langRight, speaker: 1 };
  }

  if (VI_WORDS_RE.test(text)) {
    const m = pickSide("vi");
    if (m) return m;
  } else if (fLeft === "en" || fRight === "en") {
    const m = pickSide("en");
    if (m) return m;
  }

  return { src: langLeft, tgt: langRight, speaker: 1 };
}

// ========================================================================
// STUDIO 16kHz AUDIO DSP HELPERS
// ========================================================================
export function resampleTo16k(input: Float32Array, inputRate: number): Float32Array {
  if (inputRate === 16000) return new Float32Array(input);
  const ratio = inputRate / 16000;
  const outLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outLen);
  const inLen = input.length;
  for (let i = 0; i < outLen; i++) {
    const start = i * ratio;
    const end = start + ratio;
    const i0 = Math.floor(start);
    const i1 = Math.min(inLen - 1, Math.ceil(end));
    let sum = 0;
    let weight = 0;
    for (let j = i0; j <= i1; j++) {
      const w = Math.min(end, j + 1) - Math.max(start, j);
      if (w > 0) {
        sum += input[j] * w;
        weight += w;
      }
    }
    out[i] = weight > 0 ? sum / weight : input[Math.min(i0, inLen - 1)];
  }
  return out;
}

export function prepareSpeechSegment(raw16k: Float32Array): Float32Array | null {
  if (!raw16k || raw16k.length < 1600) return null;
  const n = raw16k.length;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const s = raw16k[i];
    sum += Number.isFinite(s) ? s : 0;
  }
  const mean = sum / n;

  let peak = 0;
  let sq = 0;
  for (let i = 0; i < n; i++) {
    const s = Number.isFinite(raw16k[i]) ? raw16k[i] : 0;
    const v = s - mean;
    const av = Math.abs(v);
    if (av > peak) peak = av;
    sq += v * v;
  }
  const rms = Math.sqrt(sq / n);
  if (!Number.isFinite(rms) || !Number.isFinite(peak) || rms < 0.0022 || peak < 0.0075) return null;

  const gain = Math.min(5.0, 0.78 / peak);
  const pad = 2400; // 150ms clean silence pad at 16kHz
  const out = new Float32Array(n + pad * 2);
  for (let i = 0; i < n; i++) {
    const s = Number.isFinite(raw16k[i]) ? raw16k[i] : 0;
    const scaled = (s - mean) * gain;
    out[pad + i] = scaled > 0.98 ? 0.98 : scaled < -0.98 ? -0.98 : scaled;
  }
  return out;
}

export function encodeWav16kBase64(samples: Float32Array): string {
  const numSamples = samples.length;
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, 16000, true); // sample rate
  view.setUint32(28, 32000, true); // byte rate (16000 * 1 * 2)
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x2000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + chunkSize, bytes.length)));
  }
  return btoa(binary);
}

export function encodePcm16kBase64(samples: Float32Array): string {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(numSamples * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < numSamples; i++) {
    const raw = Number.isFinite(samples[i]) ? samples[i] : 0;
    const clamped = Math.max(-1, Math.min(1, raw));
    view.setInt16(i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x2000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + chunkSize, bytes.length)));
  }
  return btoa(binary);
}

const DEGENERATE_BANG_RE = /(?:!![^a-zA-Z0-9\u00C0-\u024F\u1E00-\u1EFF\u3040-\u9FFF\uAC00-\uD7AF]?){3,}/;
const ASCII_SYMBOL_RE = /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/g;

export function isCorruptedTranscript(text: string): boolean {
  const cleaned = text.trim();
  if (!cleaned) return true;
  if (DEGENERATE_BANG_RE.test(cleaned)) return true;
  const compact = cleaned.replace(/\s+/g, "");
  if (compact.length >= 6) {
    const symbols = (compact.match(ASCII_SYMBOL_RE) || []).length;
    if (symbols / compact.length > 0.42) return true;
  }
  return false;
}

export function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const secs = String(totalSec % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}
