/* ==========================================================================
   Hai Chiều — Live Bidirectional Translator Web App (VI ⇄ EN ⇄ ZH ⇄ JA ⇄ KO)
   Hybrid Cloud + Whisper-Small Dual-Language Speech Engine + Parallel GTX
   ========================================================================== */

(function () {
  "use strict";

  const LANGS = {
    "vi": {
      code: "VI",
      whisper: "vi",
      gtx: "vi",
      name: "Tiếng Việt",
      shortName: "Tiếng Việt",
      speech: "vi-VN",
      hasRoman: false
    },
    "en": {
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
    "ja": {
      code: "JA",
      whisper: "ja",
      gtx: "ja",
      name: "Tiếng Nhật",
      shortName: "Tiếng Nhật",
      speech: "ja-JP",
      hasRoman: true
    },
    "ko": {
      code: "KO",
      whisper: "ko",
      gtx: "ko",
      name: "Tiếng Hàn",
      shortName: "Tiếng Hàn",
      speech: "ko-KR",
      hasRoman: true
    }
  };

  // Offline / Sandboxed Fallback Dictionary + Character Pinyin
  const OFFLINE_PHRASES = [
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

  const CHAR_PY = {
    "你":"nǐ","您":"nín","好":"hǎo","我":"wǒ","们":"men","們":"men","他":"tā","她":"tā","的":"de","是":"shì","不":"bù","在":"zài",
    "有":"yǒu","这":"zhè","這":"zhè","个":"gè","個":"gè","人":"rén","哪":"nǎ","呃":"è","事":"shì","中":"zhōng","国":"guó","國":"guó",
    "文":"wén","越":"yuè","南":"nán","语":"yǔ","語":"yǔ","英":"yīng","明":"míng","天":"tiān","今":"jīn","早":"zǎo","上":"shàng",
    "下":"xià","午":"wǔ","晚":"wǎn","点":"diǎn","點":"diǎn","开":"kāi","開":"kāi","会":"huì","會":"huì","见":"jiàn","見":"jiàn",
    "谢":"xiè","謝":"xiè","请":"qǐng","請":"qǐng","问":"wèn","問":"wèn","多":"duō","少":"shǎo","钱":"qián","錢":"qián","很":"hěn",
    "高":"gāo","兴":"xìng","興":"xìng","认":"rèn","認":"rèn","识":"shi","識":"shi","公":"gōng","司":"sī","合":"hé","作":"zuò",
    "同":"tóng","河":"hé","内":"nèi","內":"nèi","货":"huò","貨":"huò","物":"wù","什":"shén","么":"me","麼":"me","时":"shí","時":"shí",
    "候":"hòu","可":"kě","以":"yǐ","发":"fā","發":"fā","往":"wǎng","吗":"ma","嗎":"ma","吧":"ba","去":"qù","来":"lái","來":"lái"
  };

  function fallbackPinyin(str) {
    if (!/[\u4e00-\u9fff]/.test(str)) return "";
    const out = [];
    for (const ch of str) out.push(CHAR_PY[ch] || ch);
    return out.join(" ").replace(/\s+([，。？！,.?!])/g, "$1").replace(/\s{2,}/g, " ").trim();
  }

  function offlineLookup(text, src, tgt) {
    const norm = text.trim().toLowerCase().replace(/[.!?。！？]+$/g, "").trim();
    const pick = (e, c) => {
      if (c === "vi") return e.vi.charAt(0).toUpperCase() + e.vi.slice(1);
      if (c === "en") return e.en;
      if (c === "ja") return e.ja;
      if (c === "ko") return e.ko;
      if (c === "zh-Hant") return e.zhT;
      return e.zhS;
    };
    const pickRm = (e, c) => {
      if (!c) return "";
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
  const cache = new Map();

  try {
    const saved = sessionStorage.getItem(CACHE_STORAGE_KEY);
    if (saved) {
      const entries = JSON.parse(saved);
      if (Array.isArray(entries)) {
        for (const [k, v] of entries) cache.set(k, v);
      }
    }
  } catch (_) {}

  let cacheSaveTimer = null;
  function setCache(key, val) {
    if (cache.has(key)) cache.delete(key);
    cache.set(key, val);
    while (cache.size > CACHE_MAX) {
      const firstKey = cache.keys().next().value;
      cache.delete(firstKey);
    }
    clearTimeout(cacheSaveTimer);
    cacheSaveTimer = setTimeout(() => {
      try {
        sessionStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(Array.from(cache.entries()).slice(-200)));
      } catch (_) {}
    }, 300);
  }

  async function fetchGtx(text, sl, tl, signal) {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&dt=rm&q=${encodeURIComponent(text)}`;
    const res = await fetch(url, { method: "GET", signal });
    if (!res.ok) throw new Error(`gtx ${res.status}`);
    const data = await res.json();
    let translated = "";
    const tRms = [];
    const sRms = [];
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

  async function fetchClients5(text, sl, tl, signal) {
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

  function buildTranslationResult(raw, text, srcCode, tgtCode) {
    const tRoman = raw.tRoman || (tgtCode.startsWith("zh") ? fallbackPinyin(raw.text) : "");
    const sRoman = raw.sRoman || (srcCode.startsWith("zh") ? fallbackPinyin(text) : "");
    const pinyin = LANGS[tgtCode]?.hasRoman
      ? tRoman
      : (LANGS[srcCode]?.hasRoman ? sRoman : "");
    return {
      text: raw.text,
      tRoman,
      sRoman,
      pinyin,
      detectedLang: raw.detectedLang || ""
    };
  }

  async function translatePair(text, srcCode, tgtCode, signalOrOpts) {
    const opts = signalOrOpts && typeof signalOrOpts === "object" && "aborted" in signalOrOpts
      ? { signal: signalOrOpts }
      : (signalOrOpts || {});
    const { signal, onFastText } = opts;

    const clean = text.trim();
    if (!clean) {
      return { text: "", tRoman: "", sRoman: "", pinyin: "", detectedLang: "" };
    }

    const sl = LANGS[srcCode]?.gtx || "auto";
    const tl = LANGS[tgtCode]?.gtx || "vi";
    const key = `${sl}|${tl}|${clean}`;
    if (cache.has(key)) {
      const hit = cache.get(key);
      cache.delete(key);
      cache.set(key, hit);
      return hit;
    }

    const needsRoman = state.showPinyin && Boolean(LANGS[srcCode]?.hasRoman || LANGS[tgtCode]?.hasRoman);

    // Tier 1: Race Google GTX and Clients5 concurrently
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
          if (winner === undefined) throw new Error("race empty");
          gtxCtrl.abort();
          c5Ctrl.abort();
          const out = buildTranslationResult(winner, clean, srcCode, tgtCode);
          setCache(key, out);
          return out;
        }

        let c5Fast = null;
        const pC5Wrapped = pC5.then((r) => {
          c5Fast = r;
          if (onFastText && r.text) onFastText(r.text);
          return r;
        });

        try {
          const first = await Promise.any([
            pGtx.then((r) => ({ src: "gtx", val: r })),
            pC5Wrapped.then((r) => ({ src: "c5", val: r }))
          ]);

          if (first.src === "gtx") {
            c5Ctrl.abort();
            const out = buildTranslationResult(first.val, clean, srcCode, tgtCode);
            setCache(key, out);
            return out;
          }

          const timedGtx = await Promise.race([
            pGtx.then((r) => r).catch(() => null),
            new Promise((resolve) => setTimeout(() => resolve(null), 1200))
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
          const out = buildTranslationResult(c5Fast, clean, srcCode, tgtCode);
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
      if (err && err.name === "AbortError") throw err;
    }

    // Tier 2: Optional local /api/translate fallback on localhost dev environments
    if (location.hostname === "localhost" || location.hostname === "127.0.0.1") {
      try {
        const res = await fetch("/api/translate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: clean, source_lang: srcCode, target_langs: [tgtCode] }),
          signal
        });
        if (res.ok) {
          const data = await res.json();
          const item = data.translations?.[tgtCode] || { text: "", pinyin: "" };
          const out = buildTranslationResult(
            {
              text: item.text,
              tRoman: tgtCode.startsWith("zh") ? item.pinyin : "",
              sRoman: data.source_pinyin || ""
            },
            clean,
            srcCode,
            tgtCode
          );
          setCache(key, out);
          return out;
        }
      } catch (err) {
        if (err && err.name === "AbortError") throw err;
      }
    }

    // Tier 3: Offline dictionary fallback
    return offlineLookup(clean, srcCode, tgtCode);
  }

  // ========================================================================
  // 5-LANGUAGE AUTOMATIC 2-WAY DIRECTION DETECTION (VI · EN · ZH · JA · KO)
  // ========================================================================
  const HANGUL_RE = /[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/;
  const KANA_RE = /[\u3040-\u30FF\u31F0-\u31FF\uFF66-\uFF9F]/;
  const HAN_RE = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/;
  const ZH_COMMON_RE = /[你您们這这那没什嗎吗呢吧謝谢請请說说聽听個个們们會会見见這]/;
  const VI_DIACRITIC_RE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
  const VI_WORDS_RE = /(?:xin\s+chao|cam\s+on|chung\s+ta|chao\s+ban|ngay\s+mai|bao\s+nhieu|tam\s+biet)|\b(khong|duoc|nhieu|khoe|nguoi|tieng|viet|minh|chao|ngay)\b/i;

  function fam(code) {
    return code && code.startsWith("zh") ? "zh" : code;
  }

  function detectDirection(text, langLeft, langRight, audioLangHint) {
    const fLeft = fam(langLeft);
    const fRight = fam(langRight);

    const pickSide = (targetFam) => {
      if (fLeft === targetFam) return { src: langLeft, tgt: langRight, speaker: 1 };
      if (fRight === targetFam) return { src: langRight, tgt: langLeft, speaker: 2 };
      return null;
    };

    // 1. Unambiguous script checks override acoustic ambiguity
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

    // 2. Acoustic / Whisper language detection hint restricted to pair
    if (audioLangHint) {
      const m = pickSide(audioLangHint);
      if (m) return m;
    }

    // 3. Pure Han character check (handles ZH, JA Kanji, or ZH⇄JA)
    const hasHan = HAN_RE.test(text);
    const hasNonLatin = hasHan || KANA_RE.test(text) || HANGUL_RE.test(text);
    if (hasHan) {
      const hasZh = fLeft === "zh" || fRight === "zh";
      const hasJa = fLeft === "ja" || fRight === "ja";
      if (hasZh && !hasJa) return pickSide("zh");
      if (hasJa && !hasZh) return pickSide("ja");
      if (hasZh && hasJa) {
        return pickSide(ZH_COMMON_RE.test(text) ? "zh" : "ja");
      }
    }

    // 4. Non-Latin vs Latin exclusion
    const nonLatinSet = new Set(["zh", "ja", "ko"]);
    const leftNonLatin = nonLatinSet.has(fLeft);
    const rightNonLatin = nonLatinSet.has(fRight);
    if (!hasNonLatin) {
      if (leftNonLatin && !rightNonLatin) return { src: langRight, tgt: langLeft, speaker: 2 };
      if (rightNonLatin && !leftNonLatin) return { src: langLeft, tgt: langRight, speaker: 1 };
    }

    // 5. Latin pair (VI ⇄ EN)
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
  // APP STATE
  // ========================================================================
  const savedEngine = localStorage.getItem("hc_rec_engine_v3");
  const savedModel = localStorage.getItem("hc_whisper_model_v3");

  const state = {
    screen: "home", // 'home' | 'stream'
    langA: localStorage.getItem("hc_lang_a") || "zh-Hans",
    langB: localStorage.getItem("hc_lang_b") || "vi",
    zhScript: localStorage.getItem("hc_zh_script") || "zh-Hans",
    listenSide: "BOTH", // 'BOTH' | 'A' | 'B' — defaults to simultaneous 2-way listening
    cloudActiveSide: "B", // Active Cloud SpeechRecognition side ('B' or 'A'), auto-prioritizes VI & follows detected speaker
    recEngine: savedEngine === "browser" ? "browser" : "hybrid", // 'hybrid' | 'browser'
    whisperModel: savedModel === "base" ? "base" : "small", // 'small' (high accuracy) | 'base'
    whisperStatus: "idle", // 'idle' | 'loading' | 'ready' | 'error'
    whisperDevice: "wasm",
    whisperProgress: 0,
    showPinyin: localStorage.getItem("hc_pinyin") !== "false",
    autoSpeak: false,
    isPaused: false,
    showKeyboard: true,
    largeFont: localStorage.getItem("hc_font") === "large",
    theme: localStorage.getItem("hc_theme") || "light",
    sessionStartedAt: 0,
    utterances: [],
    recognition: null,
    micShouldRun: false
  };

  const $ = (id) => document.getElementById(id);

  const el = {
    frame: $("app-frame"),
    homeTitle: $("home-title"),
    compactPill: $("compact-pair-pill"),
    btnCodeLeft: $("btn-code-left"),
    btnCodeRight: $("btn-code-right"),
    btnCompactSwap: $("btn-compact-swap"),
    btnSparkle: $("btn-pinyin-sparkle"),
    btnSettings: $("btn-settings"),
    btnMenu: $("btn-menu"),

    langRow: $("lang-selector-row"),
    selA: $("select-lang-a"),
    selB: $("select-lang-b"),
    btnHomeSwap: $("btn-home-swap"),

    screenHome: $("screen-home"),
    screenStream: $("screen-stream"),
    homeBottom: $("home-bottom"),
    micLaunchGroup: $("mic-launch-group"),
    sessionDock: $("session-dock"),

    btnStartMic: $("btn-start-mic"),
    btnStartKeyboard: $("btn-start-keyboard"),
    btnDemoViZh: $("btn-demo-vi-zh"),
    btnDemoViJa: $("btn-demo-vi-ja"),
    btnDemoViKo: $("btn-demo-vi-ko"),
    btnDemoViEn: $("btn-demo-vi-en"),

    utteranceList: $("utterance-list"),
    aiProgressWrap: $("ai-progress-wrap"),
    aiProgressText: $("ai-progress-text"),
    aiProgressPct: $("ai-progress-pct"),
    aiProgressFill: $("ai-progress-fill"),
    listeningRow: $("listening-row"),
    listeningText: $("listening-text"),

    quickComposer: $("quick-composer"),
    quickInput: $("quick-input"),
    btnDockMute: $("btn-dock-mute"),
    iconSpeakerOff: $("icon-speaker-off"),
    iconSpeakerOn: $("icon-speaker-on"),
    btnDockPause: $("btn-dock-pause"),
    iconPause: $("icon-pause"),
    iconResume: $("icon-resume"),
    btnDockStop: $("btn-dock-stop"),
    btnToggleKeyboard: $("btn-toggle-keyboard"),

    menuBackdrop: $("menu-backdrop"),
    btnCloseMenu: $("btn-close-menu"),
    btnMenuSample: $("btn-menu-sample"),
    btnMenuCopyAll: $("btn-menu-copy-all"),
    btnMenuClearAll: $("btn-menu-clear-all"),

    settingsBackdrop: $("settings-backdrop"),
    btnCloseSettings: $("btn-close-settings"),
    setRecDual: $("set-rec-dual"),
    setRecBrowser: $("set-rec-browser"),
    setModelSmall: $("set-model-small"),
    setModelBase: $("set-model-base"),
    setPyOn: $("set-py-on"),
    setPyOff: $("set-py-off"),
    setZhHans: $("set-zh-hans"),
    setZhHant: $("set-zh-hant"),
    setFontNormal: $("set-font-normal"),
    setFontLarge: $("set-font-large"),
    setThemeLight: $("set-theme-light"),
    setThemeDark: $("set-theme-dark"),

    toast: $("toast-pill")
  };

  let toastTimer = null;
  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add("is-shown");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove("is-shown"), 2300);
  }

  function formatElapsed(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const mins = String(Math.floor(totalSec / 60)).padStart(2, "0");
    const secs = String(totalSec % 60).padStart(2, "0");
    return `${mins}:${secs}`;
  }

  function pickPreferredCloudSide() {
    if (state.listenSide === "B") return "B";
    if (state.listenSide === "A") return "A";
    if (fam(state.langB) === "vi") return "B";
    if (fam(state.langA) === "vi") return "A";
    return "B";
  }

  function getActivePairWhisperCodes() {
    if (state.listenSide === "B") return [LANGS[state.langB].whisper];
    if (state.listenSide === "A") return [LANGS[state.langA].whisper];
    return [LANGS[state.langB].whisper, LANGS[state.langA].whisper];
  }

  // Sync Top & Screen Chrome
  function syncUI() {
    if (!LANGS[state.langA]) state.langA = "zh-Hans";
    if (!LANGS[state.langB]) state.langB = "vi";

    document.documentElement.setAttribute("data-theme", state.theme);
    el.frame.classList.toggle("font-large", state.largeFont);

    el.selA.value = state.langA;
    el.selB.value = state.langB;

    const isDual = state.listenSide === "BOTH" && state.recEngine === "hybrid";
    const activeSingleSide = state.listenSide === "BOTH" ? state.cloudActiveSide : state.listenSide;

    el.btnCodeLeft.textContent = LANGS[state.langB].code;
    el.btnCodeRight.textContent = LANGS[state.langA].code;
    el.compactPill.classList.toggle("is-dual-listening", isDual);
    el.btnCodeLeft.classList.toggle("is-listening-lang", isDual || activeSingleSide === "B");
    el.btnCodeRight.classList.toggle("is-listening-lang", isDual || activeSingleSide === "A");

    el.btnSparkle.classList.toggle("is-off", !state.showPinyin);

    const isStream = state.screen === "stream";
    const isHome = state.screen === "home";

    el.homeTitle.hidden = isStream;
    el.homeTitle.textContent = "Hai chiều";
    el.compactPill.hidden = !isStream;
    el.langRow.hidden = isStream;

    el.screenHome.hidden = !isHome;
    el.screenStream.hidden = !isStream;

    el.homeBottom.hidden = isStream;
    el.micLaunchGroup.style.display = isHome ? "flex" : "none";
    el.sessionDock.hidden = !isStream;

    el.quickComposer.hidden = !state.showKeyboard;
    el.btnToggleKeyboard.classList.toggle("is-active", state.showKeyboard);
    el.quickInput.placeholder = `Gõ ${LANGS[state.langB].shortName} hoặc ${LANGS[state.langA].shortName} để dịch tức thì...`;

    el.iconSpeakerOff.hidden = state.autoSpeak;
    el.iconSpeakerOn.hidden = !state.autoSpeak;
    el.iconPause.hidden = state.isPaused;
    el.iconResume.hidden = !state.isPaused;
    el.listeningRow.classList.toggle("is-paused", state.isPaused);

    const showProgress =
      isStream &&
      state.recEngine === "hybrid" &&
      state.listenSide === "BOTH" &&
      state.micShouldRun &&
      state.whisperStatus === "loading";
    el.aiProgressWrap.hidden = !showProgress;
    if (showProgress) {
      const hasCloud = Boolean(state.recognition);
      el.aiProgressText.textContent = hasCloud
        ? "Đang tải AI nghe chiều thứ 2 (bạn có thể nói ngay)..."
        : "Đang tải mô hình AI Whisper độ chính xác cao...";
      el.aiProgressPct.textContent = `${state.whisperProgress}%`;
      el.aiProgressFill.style.width = `${Math.max(4, state.whisperProgress)}%`;
    }

    if (state.isPaused) {
      el.listeningText.textContent = "Đã tạm dừng";
    } else if (!state.micShouldRun) {
      el.listeningText.textContent = `Sẵn sàng dịch (${LANGS[state.langB].code} ⇄ ${LANGS[state.langA].code})...`;
    } else if (isDual) {
      el.listeningText.textContent = `Đang nghe rõ song ngữ ${LANGS[state.langB].code} ⇄ ${LANGS[state.langA].code}...`;
    } else {
      const activeListenLang = activeSingleSide === "B" ? state.langB : state.langA;
      el.listeningText.textContent = `Đang lắng nghe (${LANGS[activeListenLang].shortName})...`;
    }

    el.setRecDual.classList.toggle("is-on", state.recEngine === "hybrid");
    el.setRecBrowser.classList.toggle("is-on", state.recEngine === "browser");
    if (el.setModelSmall) el.setModelSmall.classList.toggle("is-on", state.whisperModel === "small");
    el.setModelBase.classList.toggle("is-on", state.whisperModel === "base");
    el.setPyOn.classList.toggle("is-on", state.showPinyin);
    el.setPyOff.classList.toggle("is-on", !state.showPinyin);
    el.setZhHans.classList.toggle("is-on", state.zhScript === "zh-Hans");
    el.setZhHant.classList.toggle("is-on", state.zhScript === "zh-Hant");
    el.setFontNormal.classList.toggle("is-on", !state.largeFont);
    el.setFontLarge.classList.toggle("is-on", state.largeFont);
    el.setThemeLight.classList.toggle("is-on", state.theme === "light");
    el.setThemeDark.classList.toggle("is-on", state.theme === "dark");

    document.querySelectorAll(".utterance-pinyin-stream").forEach((node) => {
      node.hidden = !state.showPinyin || !node.textContent.trim();
    });
  }

  // ========================================================================
  // STREAM SESSION & LIVE UTTERANCE RENDERING (WITH IN-PLACE UPGRADE)
  // ========================================================================
  function ensureSessionStarted() {
    if (!state.sessionStartedAt) {
      state.sessionStartedAt = Date.now();
    }
  }

  let interimCard = null;
  let interimAbort = null;
  let lastInterimTransAt = 0;

  function clearInterimCard() {
    if (interimAbort) {
      interimAbort.abort();
      interimAbort = null;
    }
    if (interimCard && interimCard.row) {
      interimCard.row.remove();
      interimCard = null;
    }
  }

  async function updateInterimDraft(rawText, audioLangHint) {
    const text = rawText.trim();
    if (!text) return;
    ensureSessionStarted();

    const dir = detectDirection(text, state.langB, state.langA, audioLangHint);
    if (!interimCard) {
      const row = document.createElement("article");
      row.id = "live-interim-row";
      row.className = "utterance-item is-interim";

      const meta = document.createElement("div");
      meta.className = "utterance-meta";

      const metaLeft = document.createElement("span");
      metaLeft.className = "utterance-meta-left";

      const badge = document.createElement("span");
      badge.className = "utterance-dir-badge";

      const pOrig = document.createElement("p");
      pOrig.className = "utterance-original";

      const pTrans = document.createElement("p");
      pTrans.className = "utterance-translated";
      pTrans.textContent = "Đang dịch trực tiếp...";

      meta.appendChild(metaLeft);
      meta.appendChild(badge);
      row.appendChild(meta);
      row.appendChild(pOrig);
      row.appendChild(pTrans);
      el.utteranceList.appendChild(row);
      interimCard = { row, metaLeft, badge, pOrig, pTrans, lastText: "" };
    }

    interimCard.metaLeft.textContent = `Người nói ${dir.speaker} • Đang nói...`;
    interimCard.badge.textContent = `${LANGS[dir.src].code} → ${LANGS[dir.tgt].code}`;
    interimCard.pOrig.textContent = text;
    el.screenStream.scrollTop = el.screenStream.scrollHeight;

    const now = performance.now();
    if (text === interimCard.lastText && now - lastInterimTransAt < 280) return;
    if (now - lastInterimTransAt < 260) return;

    lastInterimTransAt = now;
    interimCard.lastText = text;
    if (interimAbort) interimAbort.abort();
    const ctrl = new AbortController();
    interimAbort = ctrl;

    try {
      const res = await translatePair(text, dir.src, dir.tgt, {
        signal: ctrl.signal,
        onFastText: (fastText) => {
          if (interimCard && !ctrl.signal.aborted) {
            interimCard.pTrans.textContent = fastText;
          }
        }
      });
      if (interimCard && !ctrl.signal.aborted && res.text) {
        interimCard.pTrans.textContent = res.text;
        el.screenStream.scrollTop = el.screenStream.scrollHeight;
      }
    } catch (_) {}
  }

  async function addUtterance(rawText, customElapsedStr, metaOpts) {
    const text = rawText.trim();
    if (!text) return null;
    ensureSessionStarted();
    clearInterimCard();

    const opts = metaOpts || {};
    const dir = detectDirection(text, state.langB, state.langA, opts.audioLangHint);
    const timeLabel = customElapsedStr || formatElapsed(Date.now() - state.sessionStartedAt);

    const item = {
      id: Date.now() + Math.random(),
      speaker: dir.speaker,
      time: timeLabel,
      srcLang: dir.src,
      tgtLang: dir.tgt,
      original: text,
      translated: "Đang dịch...",
      pinyin: ""
    };
    state.utterances.push(item);

    const row = document.createElement("article");
    row.className = "utterance-item";

    const meta = document.createElement("div");
    meta.className = "utterance-meta";

    const metaLeft = document.createElement("span");
    metaLeft.className = "utterance-meta-left";

    const speakerSpan = document.createElement("span");
    speakerSpan.textContent = `Người nói ${item.speaker} • ${item.time}`;

    const dirBadge = document.createElement("span");
    dirBadge.className = "utterance-dir-badge";
    dirBadge.textContent = `${LANGS[item.srcLang].code} → ${LANGS[item.tgtLang].code}`;

    const latSpan = document.createElement("span");
    latSpan.className = "utterance-latency";

    metaLeft.appendChild(speakerSpan);
    metaLeft.appendChild(dirBadge);
    metaLeft.appendChild(latSpan);

    const actions = document.createElement("div");
    actions.className = "utterance-actions";

    const btnSpeak = document.createElement("button");
    btnSpeak.type = "button";
    btnSpeak.className = "mini-icon-action";
    btnSpeak.title = "Nghe bản dịch";
    btnSpeak.textContent = "🔊";

    const btnCopy = document.createElement("button");
    btnCopy.type = "button";
    btnCopy.className = "mini-icon-action";
    btnCopy.title = "Sao chép";
    btnCopy.textContent = "📋";

    btnSpeak.addEventListener("click", () => speakText(item.translated, item.tgtLang));
    btnCopy.addEventListener("click", () => copyText(`${item.original}\n${item.translated}`));

    actions.appendChild(btnSpeak);
    actions.appendChild(btnCopy);
    meta.appendChild(metaLeft);
    meta.appendChild(actions);

    const pOrig = document.createElement("p");
    pOrig.className = "utterance-original";
    pOrig.textContent = item.original;

    const pTrans = document.createElement("p");
    pTrans.className = "utterance-translated";
    pTrans.textContent = item.translated;

    const pPy = document.createElement("p");
    pPy.className = "utterance-pinyin utterance-pinyin-stream";
    pPy.hidden = true;

    row.appendChild(meta);
    row.appendChild(pOrig);
    row.appendChild(pTrans);
    row.appendChild(pPy);
    el.utteranceList.appendChild(row);
    el.screenStream.scrollTop = el.screenStream.scrollHeight;

    let currentTxSeq = 0;

    async function runTranslationForItem() {
      const seq = ++currentTxSeq;
      const txStart = performance.now();
      try {
        const res = await translatePair(item.original, item.srcLang, item.tgtLang, {
          onFastText: (fastText) => {
            if (seq === currentTxSeq) pTrans.textContent = fastText;
          }
        });
        if (seq !== currentTxSeq) return item;
        const txMs = Math.round(performance.now() - txStart);
        item.translated = res.text || item.original;
        item.pinyin = res.pinyin || "";

        pTrans.textContent = item.translated;
        if (txMs > 0) latSpan.textContent = `${txMs}ms`;
        if (item.pinyin) {
          pPy.textContent = item.pinyin;
          pPy.hidden = !state.showPinyin;
        } else {
          pPy.textContent = "";
          pPy.hidden = true;
        }

        el.screenStream.scrollTop = el.screenStream.scrollHeight;
        if (state.autoSpeak && item.translated) {
          speakText(item.translated, item.tgtLang);
        }
      } catch (_) {
        if (seq === currentTxSeq) {
          pTrans.textContent = "Không thể dịch câu này.";
        }
      }
      return item;
    }

    async function updateInPlace(newText, newLangHint) {
      const cleaned = (newText || "").trim();
      if (!cleaned) return item;
      const newDir = detectDirection(cleaned, state.langB, state.langA, newLangHint);
      item.original = cleaned;
      item.speaker = newDir.speaker;
      item.srcLang = newDir.src;
      item.tgtLang = newDir.tgt;
      item.translated = "Đang dịch...";
      item.pinyin = "";

      speakerSpan.textContent = `Người nói ${item.speaker} • ${item.time}`;
      dirBadge.textContent = `${LANGS[item.srcLang].code} → ${LANGS[item.tgtLang].code}`;
      pOrig.textContent = item.original;
      pTrans.textContent = "Đang dịch...";
      pPy.hidden = true;
      return runTranslationForItem();
    }

    if (typeof opts.onHandle === "function") {
      opts.onHandle({ item, updateInPlace });
    }

    await runTranslationForItem();
    return item;
  }

  // ========================================================================
  // HYBRID CLOUD + WHISPER-SMALL SPEECH ENGINE & STUDIO 16kHz AUDIO DSP
  // ========================================================================
  let whisperWorker = null;
  let whisperWorkerUrl = null;
  let whisperLoadedModel = null;
  let jobCounter = 0;
  const pendingJobs = new Map();
  const fileProgressMap = new Map();

  let mediaStream = null;
  let audioCtx = null;
  let sourceNode = null;
  let processorNode = null;
  let muteGainNode = null;
  let ttsMuteUntil = 0;

  let concurrentMicSupported = true;
  let lastCloudCommit = null; // { at, langFam, confidence, handle, replaced }

  function alignCloudSideToDetectedLang(detectedFam) {
    if (!detectedFam || state.listenSide !== "BOTH") return;
    const fB = fam(state.langB);
    const fA = fam(state.langA);
    const targetSide = detectedFam === fB ? "B" : (detectedFam === fA ? "A" : null);
    if (!targetSide || targetSide === state.cloudActiveSide) return;

    state.cloudActiveSide = targetSide;
    if (state.micShouldRun && !state.isPaused && state.recognition && concurrentMicSupported) {
      // Restart Cloud SpeechRecognition on the newly detected speaker's language
      try {
        state.recognition.stop();
      } catch (_) {}
    }
  }

  function ensureWhisperWorker() {
    if (whisperWorker) return whisperWorker;

    try {
      if (typeof window.__HC_INLINE_WORKER_SRC === "string" && window.__HC_INLINE_WORKER_SRC.length > 0) {
        const blob = new Blob([window.__HC_INLINE_WORKER_SRC], { type: "text/javascript" });
        whisperWorkerUrl = URL.createObjectURL(blob);
        whisperWorker = new Worker(whisperWorkerUrl, { type: "module" });
      } else {
        whisperWorker = new Worker("./whisper-worker.js", { type: "module" });
      }
    } catch (err) {
      state.whisperStatus = "error";
      syncUI();
      throw err;
    }

    whisperWorker.addEventListener("message", (event) => {
      const msg = event.data || {};
      if (msg.type === "loading") {
        state.whisperStatus = "loading";
        state.whisperProgress = 2;
        fileProgressMap.clear();
        syncUI();
      } else if (msg.type === "progress") {
        if (msg.file && typeof msg.progress === "number") {
          fileProgressMap.set(msg.file, msg.progress);
          const vals = Array.from(fileProgressMap.values());
          const avg = Math.round(vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length));
          state.whisperProgress = Math.max(state.whisperProgress, Math.min(99, avg));
        }
        if (state.whisperStatus === "loading") syncUI();
      } else if (msg.type === "ready") {
        state.whisperStatus = "ready";
        state.whisperProgress = 100;
        state.whisperDevice = msg.device || "wasm";
        whisperLoadedModel = msg.modelKey || state.whisperModel;
        syncUI();
        // Activate dual-language 16kHz acoustic capture seamlessly once model is ready
        if (
          state.micShouldRun &&
          !state.isPaused &&
          state.screen === "stream" &&
          state.recEngine === "hybrid" &&
          state.listenSide === "BOTH" &&
          !mediaStream
        ) {
          startWhisperAudioCapture();
        }
      } else if (msg.type === "verified") {
        const meta = pendingJobs.get(msg.id);
        if (meta) {
          pendingJobs.delete(msg.id);
          if (meta.resolve) meta.resolve(msg);
        }
      } else if (msg.type === "result") {
        const meta = pendingJobs.get(msg.id);
        if (meta) pendingJobs.delete(msg.id);

        if (msg.isPartial) {
          if (msg.text && state.micShouldRun && !state.isPaused && !state.recognition) {
            updateInterimDraft(msg.text, msg.detectedLang);
          }
          if (meta && meta.resolve) meta.resolve(msg);
          return;
        }

        const segStart = meta && meta.segmentStartedAt ? meta.segmentStartedAt : 0;
        const linked =
          (meta && meta.linkedCloudCommit) ||
          (lastCloudCommit && segStart > 0 && lastCloudCommit.at >= segStart - 700 ? lastCloudCommit : null);

        if (!msg.text) {
          if (meta && meta.resolve) meta.resolve(msg);
          return;
        }

        // Coordinate with Cloud SpeechRecognition if both were active during this utterance
        if (linked && !linked.replaced) {
          if (linked.langFam === msg.detectedLang && linked.confidence >= 0.55) {
            // Cloud SpeechRecognition already captured the right language with high accuracy — keep it!
            if (meta && meta.resolve) meta.resolve({ ...msg, keptCloud: true });
            return;
          }
          // Spoken language differed from Cloud recognizer's active lang (or Cloud had very low confidence):
          // Upgrade the utterance bubble in-place with Whisper-Small's transcription!
          linked.replaced = true;
          clearInterimCard();
          alignCloudSideToDetectedLang(msg.detectedLang);
          if (linked.handle && typeof linked.handle.updateInPlace === "function") {
            linked.handle.updateInPlace(msg.text, msg.detectedLang).then((item) => {
              if (meta && meta.resolve) meta.resolve({ ...msg, utterance: item, upgradedInPlace: true });
            });
            return;
          }
        }

        clearInterimCard();
        alignCloudSideToDetectedLang(msg.detectedLang);
        addUtterance(msg.text, null, { audioLangHint: msg.detectedLang, asrMs: msg.elapsedMs })
          .then((item) => {
            if (meta && meta.resolve) meta.resolve({ ...msg, utterance: item });
          });
      } else if (msg.type === "error") {
        const meta = msg.id ? pendingJobs.get(msg.id) : null;
        if (meta) {
          pendingJobs.delete(msg.id);
          if (meta.reject) meta.reject(new Error(msg.message || "Worker error"));
        } else {
          state.whisperStatus = "error";
          syncUI();
        }
      }
    });

    whisperWorker.addEventListener("error", (err) => {
      state.whisperStatus = "error";
      syncUI();
      for (const [, meta] of pendingJobs) {
        if (meta.reject) meta.reject(err);
      }
      pendingJobs.clear();
    });

    return whisperWorker;
  }

  function preloadWhisper(modelKey) {
    try {
      const target = modelKey || state.whisperModel;
      if (state.whisperStatus === "ready" && whisperLoadedModel === target) {
        return;
      }
      const worker = ensureWhisperWorker();
      state.whisperStatus = "loading";
      worker.postMessage({ type: "preload", modelKey: target });
    } catch (_) {}
  }

  function dispatchAudioToWhisper(float32Audio, jobOpts) {
    const opts = typeof jobOpts === "boolean" ? { isPartial: jobOpts } : (jobOpts || {});
    const worker = ensureWhisperWorker();
    const id = ++jobCounter;
    const pairCodes = getActivePairWhisperCodes();
    const copy = new Float32Array(float32Audio);
    return new Promise((resolve, reject) => {
      pendingJobs.set(id, {
        resolve,
        reject,
        isPartial: Boolean(opts.isPartial),
        segmentStartedAt: opts.segmentStartedAt || 0,
        linkedCloudCommit: opts.linkedCloudCommit || null
      });
      worker.postMessage(
        {
          type: "transcribe",
          id,
          audio: copy,
          pairCodes,
          modelKey: state.whisperModel,
          isPartial: Boolean(opts.isPartial),
          hintCloudLang: opts.hintCloudLang || null,
          skipDecodeIfLangMatches: Boolean(opts.skipDecodeIfLangMatches)
        },
        [copy.buffer]
      );
    });
  }

  // Anti-aliased boxcar integration resampler (eliminates high-frequency folding distortion from 48kHz/44.1kHz -> 16kHz)
  function resampleTo16k(input, inputRate) {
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

  // DC offset removal + Peak normalization (target 0.85, max 10x gain) + 160ms front/back clean silence pad
  function prepareSpeechSegment(raw16k) {
    if (!raw16k || raw16k.length < 1600) return null;
    const n = raw16k.length;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += raw16k[i];
    const mean = sum / n;

    let peak = 0;
    let sq = 0;
    for (let i = 0; i < n; i++) {
      const v = raw16k[i] - mean;
      const av = Math.abs(v);
      if (av > peak) peak = av;
      sq += v * v;
    }
    const rms = Math.sqrt(sq / n);
    if (rms < 0.0045 || peak < 0.012) return null;

    const gain = Math.min(10.0, 0.85 / peak);
    const pad = 2560; // 160ms at 16kHz so initial plosives & trailing tones never clip
    const out = new Float32Array(n + pad * 2);
    for (let i = 0; i < n; i++) {
      const scaled = (raw16k[i] - mean) * gain;
      out[pad + i] = scaled > 0.98 ? 0.98 : (scaled < -0.98 ? -0.98 : scaled);
    }
    return out;
  }

  async function startWhisperAudioCapture() {
    if (mediaStream) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;

    preloadWhisper(state.whisperModel);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          // Keep raw tonal clarity unless auto-speak TTS speaker is on
          echoCancellation: Boolean(state.autoSpeak),
          noiseSuppression: false,
          autoGainControl: true
        }
      });

      if (!state.micShouldRun || state.isPaused || state.screen !== "stream") {
        for (const t of stream.getTracks()) {
          try { t.stop(); } catch (_) {}
        }
        return;
      }

      mediaStream = stream;
      const Ctx = window.AudioContext || window.webkitAudioContext;
      try {
        audioCtx = new Ctx({ sampleRate: 16000 });
      } catch (_) {
        audioCtx = new Ctx();
      }
      if (audioCtx.state === "suspended") {
        await audioCtx.resume();
      }

      const bufSize = audioCtx.sampleRate <= 24000 ? 2048 : 4096;
      sourceNode = audioCtx.createMediaStreamSource(mediaStream);
      processorNode = audioCtx.createScriptProcessor(bufSize, 1, 1);
      muteGainNode = audioCtx.createGain();
      muteGainNode.gain.value = 0;

      const RATE = 16000;
      const PRE_RING_MAX = Math.round(0.38 * RATE); // 380ms pre-speech buffer
      const MIN_SPEECH_SAMPLES = Math.round(0.42 * RATE); // 420ms min speech (filters clicks/coughs)
      const SILENCE_FLUSH_SAMPLES = Math.round(0.76 * RATE); // 760ms natural clause pause tolerance
      const PARTIAL_INTERVAL_SAMPLES = Math.round(1.5 * RATE);
      const MAX_SEGMENT_SAMPLES = Math.round(14.0 * RATE); // 14s full sentence capacity

      let ringChunks = [];
      let ringLength = 0;
      let speechChunks = [];
      let speechSamples = 0;
      let silenceSamples = 0;
      let samplesSincePartial = 0;
      let speaking = false;
      let segmentStartedAt = 0;
      let noiseFloor = 0.0035;
      let zeroSignalSamples = 0;

      const flattenChunks = (chunks, maxTail) => {
        let total = 0;
        for (const c of chunks) total += c.length;
        const out = new Float32Array(total);
        let off = 0;
        for (const c of chunks) {
          out.set(c, off);
          off += c.length;
        }
        if (maxTail && out.length > maxTail) {
          return out.subarray(out.length - maxTail);
        }
        return out;
      };

      const flushSegment = (sendPartialOnly) => {
        if (!speechSamples) return;
        if (sendPartialOnly) {
          if (state.whisperDevice !== "webgpu" || state.recognition) return;
          const partialBuf = prepareSpeechSegment(flattenChunks(speechChunks, 6 * RATE));
          if (partialBuf) {
            dispatchAudioToWhisper(partialBuf, { isPartial: true }).catch(() => {});
          }
          return;
        }

        const totalSamples = speechSamples;
        const segStart = segmentStartedAt;
        const rawCombined = flattenChunks(speechChunks);
        speechChunks = [];
        speechSamples = 0;
        silenceSamples = 0;
        samplesSincePartial = 0;
        speaking = false;

        if (totalSamples < MIN_SPEECH_SAMPLES) return;
        const prepared = prepareSpeechSegment(rawCombined);
        if (!prepared) return;

        const recentCloud =
          lastCloudCommit &&
          !lastCloudCommit.replaced &&
          lastCloudCommit.at >= segStart - 700
            ? lastCloudCommit
            : null;

        const cloudActiveLang = state.cloudActiveSide === "B" ? state.langB : state.langA;
        const hintCloudLang = state.recognition ? LANGS[cloudActiveLang].whisper : null;
        const skipDecodeIfLangMatches = Boolean(
          recentCloud &&
          recentCloud.confidence >= 0.58 &&
          hintCloudLang &&
          recentCloud.langFam === hintCloudLang
        );

        dispatchAudioToWhisper(prepared, {
          isPartial: false,
          segmentStartedAt: segStart,
          linkedCloudCommit: recentCloud,
          hintCloudLang,
          skipDecodeIfLangMatches
        }).catch(() => {});
      };

      processorNode.onaudioprocess = (e) => {
        if (!state.micShouldRun || state.isPaused || state.screen !== "stream") return;

        const ttsActive = "speechSynthesis" in window && window.speechSynthesis.speaking;
        if (ttsActive) {
          ttsMuteUntil = performance.now() + 280;
          return;
        }
        if (performance.now() < ttsMuteUntil) return;

        const raw = e.inputBuffer.getChannelData(0);
        let rawPeak = 0;
        for (let i = 0; i < raw.length; i++) {
          const a = Math.abs(raw[i]);
          if (a > rawPeak) rawPeak = a;
        }

        // Detect OS mic starvation if SpeechRecognition holds exclusive lock
        if (rawPeak < 0.000005 && state.recognition) {
          zeroSignalSamples += raw.length;
          if (zeroSignalSamples > audioCtx.sampleRate * 2.2 && lastCloudCommit) {
            stopWhisperAudioCapture();
            return;
          }
        } else {
          zeroSignalSamples = 0;
        }

        const frame = resampleTo16k(raw, audioCtx.sampleRate);

        let sumSq = 0;
        for (let i = 0; i < frame.length; i++) {
          sumSq += frame[i] * frame[i];
        }
        const rms = Math.sqrt(sumSq / frame.length);
        const threshold = Math.max(0.011, noiseFloor * 2.4);

        if (!speaking) {
          noiseFloor = noiseFloor * 0.96 + Math.min(rms, 0.025) * 0.04;
          ringChunks.push(frame);
          ringLength += frame.length;
          while (ringLength > PRE_RING_MAX && ringChunks.length > 1) {
            ringLength -= ringChunks.shift().length;
          }

          if (rms > threshold) {
            speaking = true;
            segmentStartedAt = performance.now() - 380;
            silenceSamples = 0;
            samplesSincePartial = 0;
            speechChunks = [...ringChunks];
            speechSamples = ringLength;
            ringChunks = [];
            ringLength = 0;
          }
          return;
        }

        speechChunks.push(frame);
        speechSamples += frame.length;
        samplesSincePartial += frame.length;

        if (rms > threshold * 0.72) {
          silenceSamples = 0;
        } else {
          silenceSamples += frame.length;
        }

        if (speechSamples >= MAX_SEGMENT_SAMPLES) {
          flushSegment(false);
        } else if (silenceSamples >= SILENCE_FLUSH_SAMPLES) {
          flushSegment(false);
        } else if (samplesSincePartial >= PARTIAL_INTERVAL_SAMPLES) {
          samplesSincePartial = 0;
          flushSegment(true);
        }
      };

      sourceNode.connect(processorNode);
      processorNode.connect(muteGainNode);
      muteGainNode.connect(audioCtx.destination);
    } catch (err) {
      stopWhisperAudioCapture();
      if (!state.recognition && (err && (err.name === "NotAllowedError" || err.name === "PermissionDeniedError"))) {
        state.micShouldRun = false;
        state.showKeyboard = true;
        syncUI();
        el.quickInput.focus();
        showToast("Chưa cấp quyền micro — bạn có thể gõ trực tiếp bên dưới");
      }
    }
  }

  function stopWhisperAudioCapture() {
    if (processorNode) {
      try {
        processorNode.onaudioprocess = null;
        processorNode.disconnect();
      } catch (_) {}
      processorNode = null;
    }
    if (muteGainNode) {
      try { muteGainNode.disconnect(); } catch (_) {}
      muteGainNode = null;
    }
    if (sourceNode) {
      try { sourceNode.disconnect(); } catch (_) {}
      sourceNode = null;
    }
    if (audioCtx) {
      try { audioCtx.close(); } catch (_) {}
      audioCtx = null;
    }
    if (mediaStream) {
      for (const t of mediaStream.getTracks()) {
        try { t.stop(); } catch (_) {}
      }
      mediaStream = null;
    }
  }

  // Pick sharpest SpeechRecognition alternative using confidence + target language script bonus
  function pickBestSpeechAlternative(result, listenLangCode) {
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

  // ========================================================================
  // CLOUD SPEECH RECOGNITION (GOOGLE / APPLE NATIVE ENGINE)
  // ========================================================================
  function startCloudSpeechRecognizer() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return false;

    let quickAbortCount = 0;

    const launchRecognizer = () => {
      if (!state.micShouldRun || state.isPaused || state.screen !== "stream") return;
      if (state.recEngine === "hybrid" && state.listenSide === "BOTH" && !concurrentMicSupported && mediaStream) {
        return;
      }

      try {
        const rec = new SR();
        const activeSide = state.listenSide === "BOTH" ? state.cloudActiveSide : state.listenSide;
        const listenLang = activeSide === "B" ? state.langB : state.langA;
        const startedAt = performance.now();
        let gotAnyAudioOrResult = false;

        rec.lang = LANGS[listenLang]?.speech || "vi-VN";
        rec.interimResults = true;
        rec.continuous = true;
        rec.maxAlternatives = 3;
        state.recognition = rec;

        rec.onaudiostart = () => {
          gotAnyAudioOrResult = true;
          quickAbortCount = 0;
        };

        rec.onresult = (event) => {
          gotAnyAudioOrResult = true;
          quickAbortCount = 0;
          let interim = "";
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const resItem = event.results[i];
            if (resItem.isFinal) {
              const picked = pickBestSpeechAlternative(resItem, listenLang);
              if (picked.transcript) {
                const pairHasEn = fam(state.langA) === "en" || fam(state.langB) === "en";
                const looksEnglishInViMode =
                  listenLang === "vi" &&
                  pairHasEn &&
                  !VI_DIACRITIC_RE.test(picked.transcript) &&
                  !VI_WORDS_RE.test(picked.transcript);
                const effectiveFam = looksEnglishInViMode ? "en" : LANGS[listenLang].whisper;

                const commitRecord = {
                  at: performance.now(),
                  langFam: effectiveFam,
                  confidence: picked.confidence,
                  handle: null,
                  replaced: false
                };
                lastCloudCommit = commitRecord;
                addUtterance(picked.transcript, null, {
                  audioLangHint: effectiveFam,
                  onHandle: (h) => {
                    commitRecord.handle = h;
                  }
                });
              }
              syncUI();
            } else {
              interim += resItem[0].transcript;
            }
          }
          if (interim.trim()) {
            el.listeningText.textContent = interim.trim();
            updateInterimDraft(interim.trim(), LANGS[listenLang].whisper);
          }
        };

        rec.onerror = (e) => {
          if (e.error === "not-allowed" || e.error === "service-not-allowed") {
            if (!mediaStream) {
              state.micShouldRun = false;
              state.showKeyboard = true;
              syncUI();
              showToast("Micro chưa được cấp quyền — bạn có thể gõ trực tiếp bên dưới");
            }
            return;
          }

          if (e.error === "audio-capture") {
            if (mediaStream) {
              // Mobile OS prohibits concurrent SpeechRecognition + getUserMedia:
              // Let Whisper-Small handle dual-language audio cleanly without fighting for the mic!
              concurrentMicSupported = false;
              if (state.recognition === rec) state.recognition = null;
              try {
                rec.onend = null;
                rec.stop();
              } catch (_) {}
              syncUI();
              return;
            }
            state.micShouldRun = false;
            state.showKeyboard = true;
            syncUI();
            showToast("Không truy cập được micro — bạn có thể gõ trực tiếp bên dưới");
          }
        };

        rec.onend = () => {
          if (state.recognition === rec) state.recognition = null;
          const livedMs = performance.now() - startedAt;
          if (!gotAnyAudioOrResult && livedMs < 480 && mediaStream) {
            quickAbortCount += 1;
            if (quickAbortCount >= 2) {
              concurrentMicSupported = false;
              syncUI();
              return;
            }
          }
          if (state.micShouldRun && !state.isPaused && state.screen === "stream") {
            if (state.recEngine === "hybrid" && state.listenSide === "BOTH" && !concurrentMicSupported && mediaStream) {
              return;
            }
            setTimeout(launchRecognizer, 60);
          }
        };

        rec.start();
      } catch (_) {
        state.recognition = null;
      }
    };

    launchRecognizer();
    return true;
  }

  function startMicrophone() {
    stopMicrophoneInstance();
    state.micShouldRun = true;
    state.isPaused = false;
    state.cloudActiveSide = pickPreferredCloudSide();

    const hasSR = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

    // Pure Single-Language Lock OR "Google Chuẩn" mode: exclusive Cloud SpeechRecognition (0 contention, max clarity)
    if (state.recEngine === "browser" || state.listenSide !== "BOTH") {
      if (hasSR) {
        startCloudSpeechRecognizer();
        syncUI();
        return;
      }
      // Fallback for Firefox / browsers without Web Speech API
      startWhisperAudioCapture();
      syncUI();
      return;
    }

    // Default Hybrid 2-Way Simultaneous Mode ("Song ngữ"):
    // 1. Start Cloud SpeechRecognition immediately (0.0s wait, 99%+ accuracy on primary/Vietnamese speech)
    if (hasSR) {
      startCloudSpeechRecognizer();
    }
    // 2. Preload Whisper-Small; if already loaded (or no SR), start 16kHz dual-language monitor right away
    preloadWhisper(state.whisperModel);
    if (state.whisperStatus === "ready" || !hasSR) {
      startWhisperAudioCapture();
    }
    syncUI();
  }

  function stopMicrophoneInstance() {
    stopWhisperAudioCapture();
    clearInterimCard();
    if (state.recognition) {
      const r = state.recognition;
      state.recognition = null;
      try {
        r.onend = null;
        r.stop();
      } catch (_) {}
    }
  }

  function enterLiveSession(withMic) {
    state.screen = "stream";
    ensureSessionStarted();
    state.isPaused = false;
    if (withMic) {
      startMicrophone();
    } else {
      state.micShouldRun = false;
      state.showKeyboard = true;
      syncUI();
      setTimeout(() => el.quickInput.focus(), 60);
    }
  }

  function stopLiveSession() {
    state.micShouldRun = false;
    state.isPaused = false;
    stopMicrophoneInstance();
    state.screen = "home";
    syncUI();
  }

  // ========================================================================
  // TTS & CLIPBOARD
  // ========================================================================
  function speakText(text, langCode) {
    if (!text || !text.trim()) return;
    if (!("speechSynthesis" in window)) {
      showToast("Trình duyệt không hỗ trợ phát âm");
      return;
    }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const bcp = LANGS[langCode]?.speech || "vi-VN";
    u.lang = bcp;
    u.rate = LANGS[langCode]?.hasRoman ? 0.94 : 1.0;
    const voices = window.speechSynthesis.getVoices();
    const matched = voices.find((v) => v.lang.toLowerCase().startsWith(bcp.toLowerCase()))
      || voices.find((v) => v.lang.toLowerCase().startsWith(bcp.split("-")[0]));
    if (matched) u.voice = matched;
    u.onend = () => {
      ttsMuteUntil = performance.now() + 280;
    };
    window.speechSynthesis.speak(u);
  }

  async function copyText(text) {
    if (!text || !text.trim()) {
      showToast("Chưa có nội dung để sao chép");
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
    } catch (_) {
      const t = document.createElement("textarea");
      t.value = text;
      document.body.appendChild(t);
      t.select();
      document.execCommand("copy");
      t.remove();
    }
    showToast("Đã sao chép");
  }

  // Demo Conversation Loader
  async function loadSampleConversation(langA, langB, turns) {
    state.langA = langA;
    state.langB = langB;
    state.listenSide = "BOTH";
    state.cloudActiveSide = pickPreferredCloudSide();
    localStorage.setItem("hc_lang_a", langA);
    localStorage.setItem("hc_lang_b", langB);
    state.utterances = [];
    el.utteranceList.innerHTML = "";
    state.sessionStartedAt = Date.now();
    state.screen = "stream";
    state.micShouldRun = false;
    state.isPaused = false;
    state.showKeyboard = true;
    syncUI();

    for (const turn of turns) {
      await addUtterance(turn.text, turn.time);
    }
  }

  function swapLanguages() {
    const tmp = state.langA;
    state.langA = state.langB;
    state.langB = tmp;
    if (state.listenSide === "A") state.listenSide = "B";
    else if (state.listenSide === "B") state.listenSide = "A";
    state.cloudActiveSide = pickPreferredCloudSide();
    localStorage.setItem("hc_lang_a", state.langA);
    localStorage.setItem("hc_lang_b", state.langB);

    if (state.micShouldRun && !state.isPaused) {
      startMicrophone();
    } else {
      syncUI();
    }
  }

  function setChineseScript(scriptCode) {
    state.zhScript = scriptCode;
    localStorage.setItem("hc_zh_script", scriptCode);
    if (state.langA.startsWith("zh")) state.langA = scriptCode;
    if (state.langB.startsWith("zh")) state.langB = scriptCode;
    localStorage.setItem("hc_lang_a", state.langA);
    localStorage.setItem("hc_lang_b", state.langB);
    syncUI();
  }

  // ========================================================================
  // EVENT LISTENERS
  // ========================================================================
  let quickPrewarmTimer = null;
  let quickPrewarmAbort = null;

  function bindEvents() {
    el.selA.addEventListener("change", () => {
      if (fam(el.selA.value) === fam(state.langB)) {
        state.langB = state.langA;
      }
      state.langA = el.selA.value;
      state.cloudActiveSide = pickPreferredCloudSide();
      localStorage.setItem("hc_lang_a", state.langA);
      localStorage.setItem("hc_lang_b", state.langB);
      syncUI();
    });

    el.selB.addEventListener("change", () => {
      if (fam(el.selB.value) === fam(state.langA)) {
        state.langA = state.langB;
      }
      state.langB = el.selB.value;
      state.cloudActiveSide = pickPreferredCloudSide();
      localStorage.setItem("hc_lang_a", state.langA);
      localStorage.setItem("hc_lang_b", state.langB);
      syncUI();
    });

    el.btnHomeSwap.addEventListener("click", swapLanguages);
    el.btnCompactSwap.addEventListener("click", swapLanguages);

    el.btnCodeLeft.addEventListener("click", () => {
      if (state.recEngine === "browser") {
        state.listenSide = "B";
        state.cloudActiveSide = "B";
      } else {
        state.listenSide = state.listenSide === "B" ? "BOTH" : "B";
        state.cloudActiveSide = "B";
      }
      if (state.micShouldRun && !state.isPaused) startMicrophone();
      else syncUI();
      showToast(
        state.listenSide === "BOTH" && state.recEngine === "hybrid"
          ? `Nghe song song ${LANGS[state.langB].code} ⇄ ${LANGS[state.langA].code}`
          : `Đang nghe chuẩn ${LANGS[state.langB].shortName}${state.recEngine === "hybrid" ? " (nhấn lại để mở song ngữ)" : ""}`
      );
    });

    el.btnCodeRight.addEventListener("click", () => {
      if (state.recEngine === "browser") {
        state.listenSide = "A";
        state.cloudActiveSide = "A";
      } else {
        state.listenSide = state.listenSide === "A" ? "BOTH" : "A";
        state.cloudActiveSide = "A";
      }
      if (state.micShouldRun && !state.isPaused) startMicrophone();
      else syncUI();
      showToast(
        state.listenSide === "BOTH" && state.recEngine === "hybrid"
          ? `Nghe song song ${LANGS[state.langB].code} ⇄ ${LANGS[state.langA].code}`
          : `Đang nghe chuẩn ${LANGS[state.langA].shortName}${state.recEngine === "hybrid" ? " (nhấn lại để mở song ngữ)" : ""}`
      );
    });

    el.btnSparkle.addEventListener("click", () => {
      state.showPinyin = !state.showPinyin;
      localStorage.setItem("hc_pinyin", String(state.showPinyin));
      syncUI();
      showToast(state.showPinyin ? "Đã bật phiên âm Pinyin / Romaji / Hàn" : "Đã ẩn phiên âm");
    });

    el.btnStartMic.addEventListener("click", () => enterLiveSession(true));
    el.btnStartKeyboard.addEventListener("click", () => enterLiveSession(false));

    el.btnDemoViZh.addEventListener("click", () => {
      loadSampleConversation(state.zhScript, "vi", [
        { text: "Xin chào bạn, khỏe không?", time: "00:00" },
        { text: "Ờ, ngày mai bạn có bận gì không?", time: "00:04" },
        { text: "你是哪个人?", time: "00:08" }
      ]);
    });

    el.btnDemoViJa.addEventListener("click", () => {
      loadSampleConversation("ja", "vi", [
        { text: "Xin chào, rất vui được gặp bạn", time: "00:00" },
        { text: "こんにちは、お元気ですか？", time: "00:04" },
        { text: "Lịch họp hôm nay bắt đầu lúc mấy giờ?", time: "00:08" }
      ]);
    });

    el.btnDemoViKo.addEventListener("click", () => {
      loadSampleConversation("ko", "vi", [
        { text: "Xin chào, rất vui được gặp bạn", time: "00:00" },
        { text: "안녕하세요, 잘 지내세요?", time: "00:04" },
        { text: "Ngày mai chúng ta họp lúc 9 giờ sáng nhé", time: "00:08" }
      ]);
    });

    el.btnDemoViEn.addEventListener("click", () => {
      loadSampleConversation("en", "vi", [
        { text: "Xin chào, ngày mai chúng ta họp lúc 9 giờ sáng nhé!", time: "00:00" },
        { text: "Sounds great! Could you send me the agenda before Friday?", time: "00:05" },
        { text: "Chắc chắn rồi, tôi sẽ gửi ngay chiều nay.", time: "00:09" }
      ]);
    });

    // Quick composer with 150ms background cache pre-warm while typing
    el.quickInput.addEventListener("input", () => {
      clearTimeout(quickPrewarmTimer);
      const val = el.quickInput.value.trim();
      if (val.length < 3) return;
      quickPrewarmTimer = setTimeout(() => {
        if (quickPrewarmAbort) quickPrewarmAbort.abort();
        quickPrewarmAbort = new AbortController();
        const dir = detectDirection(val, state.langB, state.langA);
        translatePair(val, dir.src, dir.tgt, { signal: quickPrewarmAbort.signal }).catch(() => {});
      }, 150);
    });

    el.quickComposer.addEventListener("submit", (e) => {
      e.preventDefault();
      clearTimeout(quickPrewarmTimer);
      const val = el.quickInput.value.trim();
      if (!val) return;
      el.quickInput.value = "";
      addUtterance(val);
    });

    el.btnDockMute.addEventListener("click", () => {
      state.autoSpeak = !state.autoSpeak;
      syncUI();
      showToast(state.autoSpeak ? "Tự động đọc bản dịch: Bật" : "Tự động đọc bản dịch: Tắt");
    });

    el.btnDockPause.addEventListener("click", () => {
      state.isPaused = !state.isPaused;
      if (state.isPaused) {
        stopMicrophoneInstance();
      } else if (state.micShouldRun) {
        startMicrophone();
      }
      syncUI();
    });

    el.btnDockStop.addEventListener("click", stopLiveSession);

    el.btnToggleKeyboard.addEventListener("click", () => {
      state.showKeyboard = !state.showKeyboard;
      syncUI();
      if (state.showKeyboard) el.quickInput.focus();
    });

    // Menu Sheet
    el.btnMenu.addEventListener("click", () => { el.menuBackdrop.hidden = false; });
    el.btnCloseMenu.addEventListener("click", () => { el.menuBackdrop.hidden = true; });
    el.menuBackdrop.addEventListener("click", (e) => {
      if (e.target === el.menuBackdrop) el.menuBackdrop.hidden = true;
    });

    document.querySelectorAll(".quick-pair-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        const a = btn.dataset.a.startsWith("zh") ? state.zhScript : btn.dataset.a;
        const b = btn.dataset.b.startsWith("zh") ? state.zhScript : btn.dataset.b;
        state.langB = a;
        state.langA = b;
        state.cloudActiveSide = pickPreferredCloudSide();
        localStorage.setItem("hc_lang_a", state.langA);
        localStorage.setItem("hc_lang_b", state.langB);
        el.menuBackdrop.hidden = true;
        if (state.micShouldRun && !state.isPaused) {
          startMicrophone();
        } else {
          syncUI();
        }
        showToast(`Đã chọn ${LANGS[a].code} ⇄ ${LANGS[b].code}`);
      });
    });

    el.btnMenuSample.addEventListener("click", () => {
      el.menuBackdrop.hidden = true;
      el.btnDemoViZh.click();
    });

    el.btnMenuCopyAll.addEventListener("click", () => {
      el.menuBackdrop.hidden = true;
      if (!state.utterances.length) {
        showToast("Chưa có hội thoại nào để sao chép");
        return;
      }
      const full = state.utterances
        .map((u) => `[Người nói ${u.speaker} • ${u.time}]\n${u.original}\n${u.translated}`)
        .join("\n\n");
      copyText(full);
    });

    el.btnMenuClearAll.addEventListener("click", () => {
      el.menuBackdrop.hidden = true;
      state.utterances = [];
      state.sessionStartedAt = 0;
      el.utteranceList.innerHTML = "";
      showToast("Đã xóa hội thoại");
    });

    // Settings Sheet
    el.btnSettings.addEventListener("click", () => { el.settingsBackdrop.hidden = false; });
    el.btnCloseSettings.addEventListener("click", () => { el.settingsBackdrop.hidden = true; });
    el.settingsBackdrop.addEventListener("click", (e) => {
      if (e.target === el.settingsBackdrop) el.settingsBackdrop.hidden = true;
    });

    el.setRecDual.addEventListener("click", () => {
      state.recEngine = "hybrid";
      state.listenSide = "BOTH";
      concurrentMicSupported = true;
      localStorage.setItem("hc_rec_engine_v3", "hybrid");
      if (state.micShouldRun && !state.isPaused) startMicrophone();
      else syncUI();
      showToast("Đã bật nhận diện Song ngữ tự động (Cloud + AI)");
    });
    el.setRecBrowser.addEventListener("click", () => {
      state.recEngine = "browser";
      state.cloudActiveSide = pickPreferredCloudSide();
      localStorage.setItem("hc_rec_engine_v3", "browser");
      if (state.micShouldRun && !state.isPaused) startMicrophone();
      else syncUI();
      showToast("Đã chọn Google Chuẩn siêu nét (chạm mã ngôn ngữ trên cùng để đổi bên)");
    });
    if (el.setModelSmall) {
      el.setModelSmall.addEventListener("click", () => {
        state.whisperModel = "small";
        localStorage.setItem("hc_whisper_model_v3", "small");
        if (state.recEngine === "hybrid") preloadWhisper("small");
        syncUI();
        showToast("Đã chọn AI Chính xác cao (Whisper Small)");
      });
    }
    el.setModelBase.addEventListener("click", () => {
      state.whisperModel = "base";
      localStorage.setItem("hc_whisper_model_v3", "base");
      if (state.recEngine === "hybrid") preloadWhisper("base");
      syncUI();
      showToast("Đã chọn AI Nhẹ (Whisper Base)");
    });

    el.setPyOn.addEventListener("click", () => { state.showPinyin = true; localStorage.setItem("hc_pinyin", "true"); syncUI(); });
    el.setPyOff.addEventListener("click", () => { state.showPinyin = false; localStorage.setItem("hc_pinyin", "false"); syncUI(); });
    el.setZhHans.addEventListener("click", () => setChineseScript("zh-Hans"));
    el.setZhHant.addEventListener("click", () => setChineseScript("zh-Hant"));
    el.setFontNormal.addEventListener("click", () => { state.largeFont = false; localStorage.setItem("hc_font", "normal"); syncUI(); });
    el.setFontLarge.addEventListener("click", () => { state.largeFont = true; localStorage.setItem("hc_font", "large"); syncUI(); });
    el.setThemeLight.addEventListener("click", () => { state.theme = "light"; localStorage.setItem("hc_theme", "light"); syncUI(); });
    el.setThemeDark.addEventListener("click", () => { state.theme = "dark"; localStorage.setItem("hc_theme", "dark"); syncUI(); });
  }

  window.__hcInjectPcm16k = async (pcmFloat32) => {
    state.screen = "stream";
    ensureSessionStarted();
    syncUI();
    const prepared = prepareSpeechSegment(pcmFloat32) || pcmFloat32;
    return dispatchAudioToWhisper(prepared, { isPartial: false });
  };

  window.__hcPreloadWhisper = () => preloadWhisper(state.whisperModel);

  function init() {
    if (fam(state.langA) === fam(state.langB)) {
      state.langA = "zh-Hans";
      state.langB = "vi";
    }
    state.cloudActiveSide = pickPreferredCloudSide();
    bindEvents();
    syncUI();

    if ("serviceWorker" in navigator && location.protocol.startsWith("http") && !window.__HC_INLINE_WORKER_SRC) {
      window.addEventListener("load", () => {
        navigator.serviceWorker.register("./sw.js").catch(() => {});
      });
    }

    setTimeout(() => {
      if (navigator.onLine !== false) {
        fetchGtx("ok", "en", "vi").catch(() => {});
        fetchClients5("ok", "en", "vi").catch(() => {});
        if (state.recEngine === "hybrid") {
          preloadWhisper(state.whisperModel);
        }
      }
    }, 1500);
  }

  init();
})();
